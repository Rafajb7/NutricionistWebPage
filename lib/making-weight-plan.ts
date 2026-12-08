import { z } from "zod";
import { daysUntilDate } from "@/lib/making-weight";
import type { PeakModeDailyLogRow } from "@/lib/google/sheets";

export const realDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => daysUntilDate(value, value) === 0, "Fecha no válida");
const optionalDate = z.union([realDateSchema, z.literal("")]).default("");
const amount = (max: number) =>
  z.number().finite().min(0).max(max).nullable().default(null);
const note = z.string().max(2000).default("");

export const nutrientTargetsSchema = z.object({
  caloriesKcal: amount(15000),
  proteinG: amount(600),
  carbsG: amount(2000),
  fatG: amount(600),
  fiberG: amount(150),
  sodiumMg: amount(20000),
  waterLiters: amount(20),
});
export const baselineSchema = z.object({
  recordedOn: optionalDate,
  nutrients: nutrientTargetsSchema.default({}),
  fruitServings: amount(30),
  vegetableServings: amount(30),
  wholegrainServings: amount(30),
  bowelHabits: note,
  digestion: note,
  previousCuts: note,
  training: note,
  supplements: note,
  foodPreferences: note,
});
export const scenarioSchema = z
  .object({
    id: z.string().min(1).max(100),
    name: z.string().trim().min(1).max(120),
    trigger: note,
    action: note,
    recovery: note,
    athleteInstructions: note,
    shared: z.boolean().optional(),
    nutritionPlanId: z.string().max(120).optional(),
    startsOn: optionalDate,
    endsOn: optionalDate,
    nutrients: nutrientTargetsSchema.default({}),
  })
  .refine(
    (v) => !v.startsOn || !v.endsOn || v.startsOn <= v.endsOn,
    "Revisa las fechas del escenario",
  );
export const recipeSchema = z.object({
  id: z.string().min(1).max(100),
  name: z.string().trim().min(1).max(120),
  scenarioId: z.string().max(100).default(""),
  ingredients: z.string().max(2000).default(""),
  preparation: note,
  mealId: z.string().max(100).default(""),
  shared: z.boolean().default(false),
  imageFileId: z.string().regex(/^[A-Za-z0-9_-]{10,200}$/).optional(),
});
export const makingWeightPlanSchema = z
  .object({
    competitionId: z.string().min(1).max(200),
    sport: z.string().max(100).default("Powerlifting"),
    federation: z.string().max(100).default(""),
    category: z.string().max(80).default(""),
    recoveryHours: amount(72),
    travelDate: optionalDate,
    accommodation: z
      .enum(["unknown", "home", "hotel", "apartment"])
      .default("unknown"),
    logistics: note,
    supermarket: z.boolean().default(false),
    kitchen: z.boolean().default(false),
    sauna: z.boolean().default(false),
    bathtub: z.boolean().default(false),
    startDate: optionalDate,
    startWeightKg: amount(400),
    weekBeforeWeightKg: amount(400),
    plannedWeeklyLossPercent: amount(700),
    plannedWeeklyLossAutomatic: z.boolean().optional(),
    nutritionPlanId: z.string().max(200).default(""),
    nutritionSnapshot: z
      .object({
        planId: z.string().max(200),
        name: z.string().max(200),
        version: z.number().int().min(0),
        capturedAt: z.string().max(80),
        nutrients: nutrientTargetsSchema,
      })
      .nullable()
      .default(null),
    baselineRequested: z.boolean().default(false),
    baseline: baselineSchema.default({}),
    menstrual: z
      .object({
        status: z
          .enum(["unknown", "tracking", "not_applicable"])
          .default("unknown"),
        lastPeriodDate: optionalDate,
        cycleLengthDays: z
          .number()
          .int()
          .min(15)
          .max(90)
          .nullable()
          .default(null),
        bleedingDays: z.number().int().min(1).max(10).nullable().default(null),
        regularity: z.enum(["unknown", "regular", "irregular", "absent"]).default("unknown"),
        phase: z.string().max(100).default(""),
        notes: note,
        history: z
          .array(
            z.object({
              date: realDateSchema,
              phase: z.string().max(100),
              response: note,
            }),
          )
          .max(12)
          .default([]),
      })
      .default({}),
    scenarios: z.array(scenarioSchema).max(8).default([]),
    activeScenarioId: z.string().max(100).default(""),
    recipes: z.array(recipeSchema).max(16).default([]),
    privateNotes: note,
  })
  .superRefine((v, ctx) => {
    const ids = v.scenarios.map((s) => s.id);
    if (
      new Set(ids).size !== ids.length ||
      new Set(v.recipes.map((r) => r.id)).size !== v.recipes.length
    )
      ctx.addIssue({ code: "custom", message: "Identificadores duplicados" });
    if (v.activeScenarioId && !ids.includes(v.activeScenarioId))
      ctx.addIssue({
        code: "custom",
        message: "El escenario activo no existe",
      });
    if (v.recipes.some((r) => r.scenarioId && !ids.includes(r.scenarioId)))
      ctx.addIssue({
        code: "custom",
        message: "Una receta apunta a un escenario inexistente",
      });
    if (JSON.stringify(v).length > 45000)
      ctx.addIssue({
        code: "custom",
        message: "El protocolo es demasiado extenso (máximo 45.000 caracteres)",
      });
  });
export type MakingWeightPlan = z.infer<typeof makingWeightPlanSchema>;
export type NutrientTargets = z.infer<typeof nutrientTargetsSchema>;
export type MakingWeightBaseline = z.infer<typeof baselineSchema>;
export type StoredMakingWeightPlan = {
  plan: MakingWeightPlan;
  updatedAt: string;
  updatedBy: string;
};
export function emptyMakingWeightPlan(competitionId: string): MakingWeightPlan {
  return makingWeightPlanSchema.parse({ competitionId });
}

// Explicit allowlist: clinical notes and scenario targets never leave the admin API.
// Legacy questionnaire answers stay stored but are no longer requested or shared.
export function publicMakingWeightPlan(
  stored: StoredMakingWeightPlan,
  today: string,
) {
  const { plan } = stored;
  const active = plan.scenarios.find((s) => s.id === plan.activeScenarioId);
  const scenario =
    active && active.shared &&
    (!active.startsOn || active.startsOn <= today) &&
    (!active.endsOn || active.endsOn >= today)
      ? active
      : null;
  return {
    competitionId: plan.competitionId,
    updatedAt: stored.updatedAt,
    instructions: scenario?.athleteInstructions ?? "",
    scenarioName: scenario?.name ?? "",
    scenarios: plan.scenarios.filter((s) => s.shared).map((s) => ({
      id: s.id, name: s.name, instructions: s.athleteInstructions,
      startsOn: s.startsOn, endsOn: s.endsOn, active: s.id === scenario?.id,
    })),
    recipes: plan.recipes
      .filter(
        (r) => r.shared && (!r.scenarioId || plan.scenarios.some((s) => s.id === r.scenarioId && s.shared)),
      )
      .map((r) => ({
        id: r.id,
        name: r.name,
        ingredients: r.ingredients,
        preparation: r.preparation,
        scenarioId: r.scenarioId,
        imageFileId: r.imageFileId,
      })),
  };
}

const valid = (value: unknown, min = 0): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= min;
const mean = (values: number[]) =>
  values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
export function makingWeightMetrics(
  logs: PeakModeDailyLogRow[],
  today: string,
  startDate = "",
) {
  const byDay = new Map<string, PeakModeDailyLogRow>();
  [...logs]
    .sort((a, b) => a.timestamp.localeCompare(b.timestamp))
    .forEach((log) => {
      if (
        daysUntilDate(log.fecha, today) !== null &&
        log.fecha <= today &&
        (!startDate || log.fecha >= startDate)
      )
        byDay.set(
          log.fecha,
          Object.assign(
            {},
            log,
            Object.fromEntries(
              (log.missingFields ?? []).map((key) => [key, Number.NaN]),
            ),
          ),
        );
    });
  const rows = [...byDay.values()].sort((a, b) =>
    a.fecha.localeCompare(b.fecha),
  );
  const current = rows.find((r) => r.fecha === today);
  const before = rows.filter((r) => r.fecha < today);
  const previousMorning = [...before]
    .reverse()
    .find((r) => valid(r.pesoAyunasKg, 1));
  const previousNight = [...before]
    .reverse()
    .find((r) => valid(r.pesoNocturnoKg, 1));
  const yesterday = before.find((r) => daysUntilDate(today, r.fecha) === 1);
  const recent = rows.filter((r) => (daysUntilDate(today, r.fecha) ?? 99) < 7);
  const prior = rows.filter((r) => {
    const age = daysUntilDate(today, r.fecha) ?? 99;
    return age >= 7 && age < 14;
  });
  const morning = recent
    .filter((r) => valid(r.pesoAyunasKg, 1))
    .map((r) => r.pesoAyunasKg);
  const priorMorning = prior
    .filter((r) => valid(r.pesoAyunasKg, 1))
    .map((r) => r.pesoAyunasKg);
  const average = mean(morning),
    previousAverage = mean(priorMorning);
  const delta = (a: unknown, b: unknown) =>
    valid(a, 1) && valid(b, 1) ? a - b : null;
  const latest = [...rows].reverse().find((r) => valid(r.pesoAyunasKg, 1));
  return {
    rows,
    current,
    latest,
    average,
    averageCount: morning.length,
    morningDelta: delta(current?.pesoAyunasKg, previousMorning?.pesoAyunasKg),
    nightDelta: delta(current?.pesoNocturnoKg, previousNight?.pesoNocturnoKg),
    previousMorningDate: previousMorning?.fecha,
    previousNightDate: previousNight?.fecha,
    // Overnight loss pairs yesterday evening with today's morning, never the same day's evening.
    overnightLoss: delta(yesterday?.pesoNocturnoKg, current?.pesoAyunasKg),
    weeklyLossPercent:
      morning.length >= 3 &&
      priorMorning.length >= 3 &&
      average &&
      previousAverage
        ? ((previousAverage - average) / previousAverage) * 100
        : null,
    averageSteps: mean(
      recent.filter((r) => valid(r.pasosDiarios)).map((r) => r.pasosDiarios),
    ),
    averageWater: mean(
      recent.filter((r) => valid(r.aguaLitros)).map((r) => r.aguaLitros),
    ),
    adherencePercent: mean(
      recent
        .filter(
          (r) =>
            valid(r.cumplimientoPlanEscala, 1) && r.cumplimientoPlanEscala <= 5,
        )
        .map((r) => (r.cumplimientoPlanEscala / 5) * 100),
    ),
    averageFruit: mean(
      recent.filter((r) => valid(r.frutaPiezas)).map((r) => r.frutaPiezas),
    ),
    averageVegetables: mean(
      recent
        .filter((r) => valid(r.verduraRaciones))
        .map((r) => r.verduraRaciones),
    ),
    staleDays: latest ? daysUntilDate(today, latest.fecha) : null,
  };
}
