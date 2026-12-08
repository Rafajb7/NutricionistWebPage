import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";
import { emptyMakingWeightPlan } from "@/lib/making-weight-plan";
import { nutritionPlanSaveSchema } from "@/lib/nutrition/validation";
const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  users: vi.fn(),
  competitions: vi.fn(),
  plans: vi.fn(),
  save: vi.fn(),
  nutrition: vi.fn(),
  publishedNutrition: vi.fn(),
  createVariant: vi.fn(),
  logs: vi.fn(),
  upsert: vi.fn(),
  revision: vi.fn(),
  imageOwner: vi.fn(),
}));
vi.mock("@/lib/google/drive", () => ({ getMakingWeightRecipeImageOwner: mocks.imageOwner }));
vi.mock("@/lib/auth/require-session", () => ({
  requireAdminSession: mocks.auth,
  requireSession: mocks.auth,
}));
vi.mock("@/lib/google/calendar", () => ({
  listCompetitionEventsForUser: mocks.competitions,
}));
vi.mock("@/lib/google/nutrition-management", () => ({
  listMakingWeightPlans: mocks.plans,
  saveMakingWeightPlan: mocks.save,
  listNutritionPlansForAthlete: mocks.nutrition,
  listPublishedNutritionPlansForAthlete: mocks.publishedNutrition,
  createIndependentNutritionPlan: mocks.createVariant,
}));
vi.mock("@/lib/google/sheets", () => ({
  readUsersFromSheetCached: mocks.users,
  listPeakModeDailyLogsForUser: mocks.logs,
  upsertPeakModeDailyLogForUser: mocks.upsert,
  updateRevisionAnswerForUser: mocks.revision,
}));
vi.mock("@/lib/logger", () => ({ logError: vi.fn() }));
import {
  GET,
  PUT,
  PATCH,
  POST,
} from "@/app/api/admin/athlete-profile/[username]/making-weight/route";
import {
  GET as athleteGet,
  POST as athletePost,
} from "@/app/api/tools/making-weight-plan/route";
const context = { params: Promise.resolve({ username: "athlete" }) };
const req = (method: string, body: unknown) =>
  new Request("http://localhost", {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
beforeEach(() => {
  vi.resetAllMocks();
  mocks.auth.mockResolvedValue({ session: { username: "coach" } });
  mocks.users.mockResolvedValue([{ username: "athlete", name: "Athlete" }]);
  mocks.competitions.mockResolvedValue([
    { id: "c", date: "2026-12-20", weighInDate: "2026-12-20" },
  ]);
  mocks.plans.mockResolvedValue([]);
  mocks.logs.mockResolvedValue([]);
  mocks.nutrition.mockResolvedValue([]);
  mocks.publishedNutrition.mockResolvedValue([]);
  mocks.save.mockImplementation(async (v) => ({
    plan: v.plan,
    updatedAt: "now",
    updatedBy: v.updatedBy,
  }));
});
describe("admin Making Weight routes", () => {
  it("rejects image references owned by another athlete or competition", async () => {
    const plan = emptyMakingWeightPlan("c");
    plan.recipes = [{ id: "r", name: "Dish", ingredients: "", preparation: "", scenarioId: "", mealId: "", shared: true, imageFileId: "private-image-123" }];
    mocks.imageOwner.mockResolvedValue({ username: "other", competitionId: "c" });
    expect((await PUT(req("PUT", { plan, expectedUpdatedAt: "" }), context)).status).toBe(400);
    mocks.imageOwner.mockResolvedValue({ username: "athlete", competitionId: "other" });
    expect((await PUT(req("PUT", { plan, expectedUpdatedAt: "" }), context)).status).toBe(400);
    expect(mocks.save).not.toHaveBeenCalled();
    mocks.imageOwner.mockResolvedValue({ username: "athlete", competitionId: "c" });
    expect((await PUT(req("PUT", { plan, expectedUpdatedAt: "" }), context)).status).toBe(200);
  });
  it("creates a private diet variant for the athlete and rejects source overwrites and foreign plans", async () => {
    const draft = nutritionPlanSaveSchema.parse({
      id: "variant-plan",
      athleteUsername: "athlete",
      athleteName: "Atleta",
      name: "Viaje",
      status: "published",
      targetProteinG: 100,
      targetCarbsG: 150,
      targetFatG: 60,
      meals: [{ name: "Comida", entries: [] }],
    });
    mocks.nutrition.mockResolvedValue([{ id: "source-plan" }]);
    mocks.createVariant.mockImplementation(async (plan) => plan);
    expect(
      (
        await POST(
          req("POST", { sourcePlanId: "source-plan", plan: draft }),
          context,
        )
      ).status,
    ).toBe(201);
    expect(mocks.createVariant).toHaveBeenCalledWith(
      expect.objectContaining({ status: "review", athleteUsername: "athlete" }),
    );
    expect(
      (
        await POST(
          req("POST", {
            sourcePlanId: "source-plan",
            plan: { ...draft, id: "source-plan" },
          }),
          context,
        )
      ).status,
    ).toBe(409);
    expect(
      (
        await POST(
          req("POST", { sourcePlanId: "foreign-plan", plan: draft }),
          context,
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await POST(
          req("POST", {
            sourcePlanId: "source-plan",
            plan: { ...draft, athleteUsername: "other" },
          }),
          context,
        )
      ).status,
    ).toBe(403);
    expect(mocks.createVariant).toHaveBeenCalledTimes(1);
  });
  it("rejects scenario links to another athlete's diet", async () => {
    const plan = emptyMakingWeightPlan("c");
    plan.scenarios = [
      {
        id: "s",
        name: "Viaje",
        nutritionPlanId: "foreign",
        trigger: "",
        action: "",
        recovery: "",
        athleteInstructions: "",
        startsOn: "",
        endsOn: "",
        nutrients: plan.baseline.nutrients,
      },
    ];
    expect(
      (await PUT(req("PUT", { plan, expectedUpdatedAt: "" }), context)).status,
    ).toBe(400);
    expect(mocks.save).not.toHaveBeenCalled();
  });
  it("loads published diet references only for the selected athlete", async () => {
    mocks.publishedNutrition.mockResolvedValue([
      { id: "published", name: "Plan enviado" },
    ]);
    const response = await GET(new Request("http://localhost"), context);
    expect(await response.json()).toMatchObject({
      publishedNutritionPlans: [{ id: "published" }],
    });
    expect(mocks.publishedNutrition).toHaveBeenCalledWith("athlete");
  });
  it("blocks reads and writes for non-admin sessions", async () => {
    mocks.auth.mockResolvedValue({
      session: null,
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    });
    expect((await GET(new Request("http://localhost"), context)).status).toBe(
      403,
    );
    expect((await PUT(req("PUT", {}), context)).status).toBe(403);
    expect((await POST(req("POST", {}), context)).status).toBe(403);
    expect(mocks.plans).not.toHaveBeenCalled();
    expect(mocks.save).not.toHaveBeenCalled();
  });
  it("rejects another athlete's competition and nutrition plan", async () => {
    expect(
      (
        await PUT(
          req("PUT", {
            plan: emptyMakingWeightPlan("other"),
            expectedUpdatedAt: "",
          }),
          context,
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await PUT(
          req("PUT", {
            plan: { ...emptyMakingWeightPlan("c"), nutritionPlanId: "other" },
            expectedUpdatedAt: "",
          }),
          context,
        )
      ).status,
    ).toBe(400);
    expect(mocks.save).not.toHaveBeenCalled();
  });
  it("persists a validated protocol with editor identity and detects stale writes", async () => {
    expect(
      (
        await PUT(
          req("PUT", {
            plan: emptyMakingWeightPlan("c"),
            expectedUpdatedAt: "",
          }),
          context,
        )
      ).status,
    ).toBe(200);
    expect(mocks.save).toHaveBeenCalledWith(
      expect.objectContaining({
        username: "athlete",
        updatedBy: "coach",
        expectedUpdatedAt: "",
      }),
    );
    mocks.save.mockRejectedValueOnce(new Error("MAKING_WEIGHT_CONFLICT"));
    expect(
      (
        await PUT(
          req("PUT", {
            plan: emptyMakingWeightPlan("c"),
            expectedUpdatedAt: "old",
          }),
          context,
        )
      ).status,
    ).toBe(409);
  });
  it("captures the linked diet as a historical reference", async () => {
    mocks.nutrition.mockResolvedValue([
      { id: "nutrition", name: "Dieta base", versionNumber: 2, meals: [] },
    ]);
    const plan = {
      ...emptyMakingWeightPlan("c"),
      nutritionPlanId: "nutrition",
    };
    const response = await PUT(
      req("PUT", { plan, expectedUpdatedAt: "" }),
      context,
    );
    expect(response.status).toBe(200);
    expect(mocks.save).toHaveBeenCalledWith(
      expect.objectContaining({
        plan: expect.objectContaining({
          nutritionSnapshot: expect.objectContaining({
            planId: "nutrition",
            name: "Dieta base",
            version: 2,
            nutrients: expect.objectContaining({ caloriesKcal: 0 }),
          }),
        }),
      }),
    );
  });
  it("corrects only the requested daily values, preserving missing fields", async () => {
    mocks.logs.mockResolvedValue([
      {
        fecha: "2026-01-01",
        usuario: "athlete",
        pesoAyunasKg: 75,
        pesoNocturnoKg: 0,
        missingFields: ["pesoNocturnoKg"],
        tuvoEntreno: false,
        dobleSesion: false,
      },
    ]);
    const response = await PATCH(
      req("PATCH", {
        kind: "daily",
        date: "2026-01-01",
        changes: { pesoAyunasKg: 74.8, aguaLitros: null },
      }),
      context,
    );
    expect(response.status).toBe(200);
    expect(mocks.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        row: expect.objectContaining({
          pesoAyunasKg: 74.8,
          missingFields: ["pesoNocturnoKg", "aguaLitros"],
        }),
      }),
    );
  });
});
describe("athlete Making Weight boundary", () => {
  it("returns only the session athlete's chart values within each cut, with gaps and no clinical notes", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-08T12:00:00Z"));
    try {
      mocks.auth.mockResolvedValue({ session: { username: "athlete", permission: "user" } });
      const plan = emptyMakingWeightPlan("c");
      plan.startDate = "2026-10-01";
      plan.privateNotes = "PRIVATE_NOTES";
      mocks.plans.mockResolvedValue([{ plan, updatedAt: "", updatedBy: "coach" }, { plan: emptyMakingWeightPlan("foreign-competition"), updatedAt: "", updatedBy: "coach" }]);
      const row = (fecha: string, extra = {}) => ({ fecha, timestamp: `${fecha}T10:00:00Z`, usuario: "athlete", nombre: "PRIVATE_NAME", modo: "titan", pesoAyunasKg: 80, pesoNocturnoKg: 81, pasosDiarios: 8000, aguaLitros: 3, descansoEscala: 4, estresEscala: 0, hambreEscala: 2, ...extra });
      mocks.logs.mockResolvedValue([
        row("2026-09-30"), row("2026-10-01"), row("2026-10-01", { timestamp: "2026-10-01T22:00:00Z", pesoAyunasKg: 79 }),
        row("2026-12-08", { pesoAyunasKg: 0, missingFields: ["pesoAyunasKg"] }), row("2026-12-09"), row("2026-12-07", { usuario: "other" }),
      ]);
      const response = await athleteGet();
      expect(response.status).toBe(200);
      expect(response.headers.get("Cache-Control")).toBe("private, no-store");
      const json = await response.json();
      expect(json.plans).toHaveLength(1);
      expect(json.plans[0].tracking).toMatchObject({ startDate: "2026-10-01", throughDate: "2026-12-08", rows: [{ fecha: "2026-10-01", pesoAyunasKg: 79 }, { fecha: "2026-12-08", pesoAyunasKg: null, estresEscala: 0 }] });
      expect(Object.keys(json.plans[0].tracking.rows[0]).sort()).toEqual(["fecha", "pesoAyunasKg", "pesoNocturnoKg", "pasosDiarios", "aguaLitros", "descansoEscala", "estresEscala", "hambreEscala"].sort());
      expect(JSON.stringify(json)).not.toContain("PRIVATE");
      expect(mocks.logs).toHaveBeenCalledWith("athlete");
    } finally { vi.useRealTimers(); }
  });
  it("bounds historical charts at weigh-in and uses the configured tracking start when the cut has no start date", async () => {
    mocks.auth.mockResolvedValue({ session: { username: "athlete" } });
    mocks.competitions.mockResolvedValue([{ id: "c", date: "2026-11-20", weighInDate: "2026-11-19", trackingStartDate: "2026-11-01" }]);
    mocks.plans.mockResolvedValue([{ plan: emptyMakingWeightPlan("c"), updatedAt: "", updatedBy: "coach" }]);
    mocks.logs.mockResolvedValue(["2026-10-31", "2026-11-01", "2026-11-19", "2026-11-20"].map((fecha) => ({ fecha, timestamp: `${fecha}T10:00:00Z`, usuario: "athlete", pesoAyunasKg: 80 })));
    const json = await (await athleteGet()).json();
    expect(json.plans[0].tracking.rows.map((r: { fecha: string }) => r.fecha)).toEqual(["2026-11-01", "2026-11-19"]);
    expect(json.plans[0].tracking.throughDate).toBe("2026-11-19");
  });
  it("requires a session before loading tracking data", async () => {
    mocks.auth.mockResolvedValue({ session: null, response: NextResponse.json({}, { status: 401 }) });
    expect((await athleteGet()).status).toBe(401);
    expect(mocks.logs).not.toHaveBeenCalled();
  });
  it("never returns the admin protocol", async () => {
    const plan = emptyMakingWeightPlan("c");
    plan.privateNotes = "secret";
    plan.menstrual.notes = "sensitive";
    mocks.plans.mockResolvedValue([
      { plan, updatedAt: "1", updatedBy: "coach" },
    ]);
    const response = await athleteGet();
    const json = await response.json();
    expect(JSON.stringify(json)).not.toContain("secret");
    expect(JSON.stringify(json)).not.toContain("sensitive");
    expect(mocks.plans).toHaveBeenCalledWith("coach");
  });
  it("retires questionnaire submissions even for previously enabled protocols", async () => {
    const plan = emptyMakingWeightPlan("c");
    plan.baselineRequested = true;
    plan.privateNotes = "preserve";
    mocks.plans.mockResolvedValue([
      { plan, updatedAt: "1", updatedBy: "coach" },
    ]);
    expect(
      (
        await athletePost(
          req("POST", {
            competitionId: "c",
            baseline: {},
            expectedUpdatedAt: "1",
            privateNotes: "tampered",
          }),
        )
      ).status,
    ).toBe(410);
    expect(
      (
        await athletePost(
          req("POST", {
            competitionId: "c",
            baseline: { fruitServings: 3 },
            expectedUpdatedAt: "1",
          }),
        )
      ).status,
    ).toBe(410);
    expect(mocks.save).not.toHaveBeenCalled();
  });
});
