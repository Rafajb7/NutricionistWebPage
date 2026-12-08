import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminSession } from "@/lib/auth/require-session";
import { listCompetitionEventsForUser } from "@/lib/google/calendar";
import {
  listMakingWeightPlans,
  saveMakingWeightPlan,
  listNutritionPlansForAthlete,
  listPublishedNutritionPlansForAthlete,
  createIndependentNutritionPlan,
} from "@/lib/google/nutrition-management";
import {
  readUsersFromSheetCached,
  listPeakModeDailyLogsForUser,
  upsertPeakModeDailyLogForUser,
  updateRevisionAnswerForUser,
} from "@/lib/google/sheets";
import {
  makingWeightPlanSchema,
  realDateSchema,
} from "@/lib/making-weight-plan";
import { deleteMemoryCache } from "@/lib/cache/memory-cache";
import { todayIsoDate } from "@/lib/finance/calculations";
import { logError } from "@/lib/logger";
import { getMakingWeightRecipeImageOwner } from "@/lib/google/drive";
import { calculatePlanTotals } from "@/lib/nutrition/calculations";
import { nutritionPlanSaveSchema } from "@/lib/nutrition/validation";

type Context = { params: Promise<{ username: string }> };
const normalize = (s: string) => s.trim().replace(/^@/, "").toLowerCase();
async function target(context: Context) {
  const { username } = await context.params;
  return (await readUsersFromSheetCached()).find(
    (u) => normalize(u.username) === normalize(username),
  );
}
function invalidate(username: string) {
  deleteMemoryCache(`admin:athlete-profile:${normalize(username)}`);
  deleteMemoryCache(`making-weight:${normalize(username)}`);
  deleteMemoryCache(`nutrition-energy-data:${normalize(username)}`);
  deleteMemoryCache("admin:making-weight-critical-alerts");
}
function failure(error: unknown) {
  if (error instanceof Error && error.message === "MAKING_WEIGHT_CONFLICT")
    return NextResponse.json(
      {
        error: "El protocolo cambió en otra sesión. Recarga antes de guardar.",
      },
      { status: 409 },
    );
  logError("Making Weight operation failed", { error });
  return NextResponse.json(
    {
      error:
        "No se pudo guardar o cargar Making Weight. Tus cambios siguen en el formulario.",
    },
    { status: 500 },
  );
}
export async function GET(_req: Request, context: Context) {
  const auth = await requireAdminSession();
  if (!auth.session) return auth.response;
  try {
    const user = await target(context);
    if (!user)
      return NextResponse.json(
        { error: "Atleta no encontrado" },
        { status: 404 },
      );
    const [plans, publishedNutritionPlans] = await Promise.all([
      listMakingWeightPlans(user.username),
      listPublishedNutritionPlansForAthlete(user.username),
    ]);
    return NextResponse.json({ plans, publishedNutritionPlans });
  } catch (error) {
    return failure(error);
  }
}
export async function PUT(req: Request, context: Context) {
  const auth = await requireAdminSession();
  if (!auth.session) return auth.response;
  try {
    const parsed = z
      .object({
        plan: makingWeightPlanSchema,
        expectedUpdatedAt: z.string().max(80),
      })
      .safeParse(await req.json());
    if (!parsed.success)
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Datos no válidos" },
        { status: 400 },
      );
    const user = await target(context);
    if (!user)
      return NextResponse.json(
        { error: "Atleta no encontrado" },
        { status: 404 },
      );
    const competitions = await listCompetitionEventsForUser(user.username, {
      includePast: true,
    });
    const competition = competitions.find(
      (c) => c.id === parsed.data.plan.competitionId,
    );
    if (!competition)
      return NextResponse.json(
        { error: "Competición no encontrada para este atleta" },
        { status: 404 },
      );
    const plan = parsed.data.plan;
    for (const recipe of plan.recipes) {
      if (!recipe.imageFileId) continue;
      const owner = await getMakingWeightRecipeImageOwner(recipe.imageFileId);
      if (!owner || owner.username !== normalize(user.username) || owner.competitionId !== plan.competitionId) return NextResponse.json({ error: "La imagen no pertenece a esta preparación." }, { status: 400 });
    }
    if (plan.scenarios.some((scenario) => scenario.nutritionPlanId)) {
      const ownedPlans = await listNutritionPlansForAthlete(user.username);
      if (
        plan.scenarios.some(
          (scenario) =>
            scenario.nutritionPlanId &&
            !ownedPlans.some((owned) => owned.id === scenario.nutritionPlanId),
        )
      )
        return NextResponse.json(
          { error: "El plan del escenario no pertenece a este atleta." },
          { status: 400 },
        );
    }
    if (
      plan.startDate &&
      plan.startDate > (competition.weighInDate || competition.date)
    )
      return NextResponse.json(
        { error: "El inicio del corte debe ser anterior al pesaje" },
        { status: 400 },
      );
    if (plan.nutritionPlanId) {
      const nutrition = (
        await listNutritionPlansForAthlete(user.username)
      ).find((p) => p.id === plan.nutritionPlanId);
      if (
        !nutrition ||
        plan.recipes.some(
          (r) => r.mealId && !nutrition.meals.some((m) => m.id === r.mealId),
        )
      )
        return NextResponse.json(
          { error: "El plan o la comida vinculada no pertenece a este atleta" },
          { status: 400 },
        );
      if (
        !plan.nutritionSnapshot ||
        plan.nutritionSnapshot.planId !== nutrition.id
      ) {
        const totals = calculatePlanTotals(nutrition);
        plan.nutritionSnapshot = {
          planId: nutrition.id,
          name: nutrition.name,
          version: nutrition.versionNumber,
          capturedAt: new Date().toISOString(),
          nutrients: {
            caloriesKcal: totals.caloriesKcal,
            proteinG: totals.proteinG,
            carbsG: totals.carbsG,
            fatG: totals.fatG,
            fiberG: totals.fiberG,
            sodiumMg: totals.sodiumMg,
            waterLiters: plan.baseline.nutrients.waterLiters,
          },
        };
      }
    } else if (plan.recipes.some((r) => r.mealId)) {
      return NextResponse.json(
        { error: "Selecciona el plan de las recetas vinculadas" },
        { status: 400 },
      );
    } else {
      plan.nutritionSnapshot = null;
    }
    const saved = await saveMakingWeightPlan({
      username: user.username,
      ...parsed.data,
      updatedBy: auth.session.username,
    });
    invalidate(user.username);
    return NextResponse.json({ saved });
  } catch (error) {
    return failure(error);
  }
}

export async function POST(req: Request, context: Context) {
  const auth = await requireAdminSession();
  if (!auth.session) return auth.response;
  try {
    const parsed = z
      .object({
        sourcePlanId: z.string().min(1),
        plan: nutritionPlanSaveSchema,
      })
      .safeParse(await req.json());
    if (!parsed.success || !parsed.data.plan.name.trim())
      return NextResponse.json(
        { error: "Revisa el nombre, las comidas y las cantidades del plan." },
        { status: 400 },
      );
    const user = await target(context);
    if (!user)
      return NextResponse.json(
        { error: "Atleta no encontrado." },
        { status: 404 },
      );
    const plans = await listNutritionPlansForAthlete(user.username);
    if (
      !plans.some((plan) => plan.id === parsed.data.sourcePlanId) ||
      normalize(parsed.data.plan.athleteUsername) !== normalize(user.username)
    )
      return NextResponse.json(
        { error: "La dieta base no pertenece a este atleta." },
        { status: 403 },
      );
    if (plans.some((plan) => plan.id === parsed.data.plan.id))
      return NextResponse.json(
        {
          error:
            "Ese plan ya existe. Abre el plan guardado para editarlo; la dieta base no se ha modificado.",
        },
        { status: 409 },
      );
    const plan = await createIndependentNutritionPlan({
      ...parsed.data.plan,
      athleteUsername: user.username,
      athleteName: user.name,
      status: "review",
    });
    invalidate(user.username);
    return NextResponse.json({ plan }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === "NUTRITION_VARIANT_EXISTS")
      return NextResponse.json(
        { error: "El plan ya se guardó. Recarga para abrirlo." },
        { status: 409 },
      );
    return failure(error);
  }
}

const logChanges = z
  .object({
    pesoAyunasKg: z.number().min(20).max(400).nullable().optional(),
    pesoNocturnoKg: z.number().min(20).max(400).nullable().optional(),
    pasosDiarios: z.number().int().min(0).max(100000).nullable().optional(),
    aguaLitros: z.number().min(0).max(20).nullable().optional(),
    frutaPiezas: z.number().min(0).max(30).nullable().optional(),
    verduraRaciones: z.number().min(0).max(30).nullable().optional(),
    cerealesIntegralesRaciones: z.number().min(0).max(30).nullable().optional(),
    hambreEscala: z.number().int().min(1).max(5).nullable().optional(),
    descansoEscala: z.number().int().min(1).max(5).nullable().optional(),
    horasSueno: z.number().min(0).max(24).nullable().optional(),
    estresEscala: z.number().int().min(0).max(5).nullable().optional(),
    molestiasDigestivasEscala: z
      .number()
      .int()
      .min(0)
      .max(5)
      .nullable()
      .optional(),
    cumplimientoPlanEscala: z
      .number()
      .int()
      .min(1)
      .max(5)
      .nullable()
      .optional(),
    tuvoEntreno: z.boolean().optional(),
    dobleSesion: z.boolean().optional(),
  })
  .strict();
export async function PATCH(req: Request, context: Context) {
  const auth = await requireAdminSession();
  if (!auth.session) return auth.response;
  try {
    const parsed = z
      .discriminatedUnion("kind", [
        z.object({
          kind: z.literal("daily"),
          date: realDateSchema,
          changes: logChanges,
        }),
        z.object({
          kind: z.literal("revision"),
          date: z.string().min(1).max(80),
          question: z.string().min(1).max(1000),
          answer: z.string().max(6000),
          expectedAnswer: z.string().max(6000),
        }),
      ])
      .safeParse(await req.json());
    if (!parsed.success)
      return NextResponse.json(
        { error: "Valores de registro no válidos" },
        { status: 400 },
      );
    const user = await target(context);
    if (!user)
      return NextResponse.json(
        { error: "Atleta no encontrado" },
        { status: 404 },
      );
    const data = parsed.data;
    if (data.kind === "daily") {
      if (data.date > todayIsoDate())
        return NextResponse.json(
          { error: "No se pueden registrar días futuros" },
          { status: 400 },
        );
      const existing = (await listPeakModeDailyLogsForUser(user.username))
        .filter((r) => r.fecha === data.date)
        .sort((a, b) => b.timestamp.localeCompare(a.timestamp))[0];
      if (!existing)
        return NextResponse.json(
          { error: "Registro no encontrado" },
          { status: 404 },
        );
      const changes = Object.fromEntries(
        Object.entries(data.changes).map(([key, value]) => [key, value ?? 0]),
      );
      const missingFields = [
        ...(existing.missingFields ?? []).filter(
          (key) => !(key in data.changes),
        ),
        ...Object.entries(data.changes)
          .filter(([, v]) => v === null)
          .map(([key]) => key),
      ];
      const row = {
        ...existing,
        ...changes,
        missingFields,
        timestamp: new Date().toISOString(),
      };
      if (row.dobleSesion && !row.tuvoEntreno)
        return NextResponse.json(
          { error: "La doble sesión requiere entrenamiento" },
          { status: 400 },
        );
      await upsertPeakModeDailyLogForUser({ username: user.username, row });
    } else {
      await updateRevisionAnswerForUser({ username: user.username, ...data });
    }
    invalidate(user.username);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return failure(error);
  }
}
