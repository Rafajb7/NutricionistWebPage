import { describe, expect, it } from "vitest";
import {
  emptyMakingWeightPlan,
  makingWeightMetrics,
  makingWeightPlanSchema,
  publicMakingWeightPlan,
  realDateSchema,
} from "@/lib/making-weight-plan";
import { getActiveCompetitionMode } from "@/lib/competition-mode";
import { getLatestRevisionWeight } from "@/lib/making-weight";
import type { PeakModeDailyLogRow } from "@/lib/google/sheets";

const log = (
  date: string,
  morning: number,
  night: number,
  overrides: Partial<PeakModeDailyLogRow> = {},
): PeakModeDailyLogRow => ({
  timestamp: `${date}T20:00:00Z`,
  fecha: date,
  nombre: "Atleta",
  usuario: "atleta",
  modo: "titan",
  pesoAyunasKg: morning,
  pesoNocturnoKg: night,
  pasosDiarios: 5000,
  aguaLitros: 3,
  frutaPiezas: 2,
  verduraRaciones: 2,
  cerealesIntegralesRaciones: 1,
  hambreEscala: 3,
  descansoEscala: 4,
  horasSueno: 8,
  estresEscala: 1,
  molestiasDigestivasEscala: 0,
  cumplimientoPlanEscala: 4,
  tuvoEntreno: true,
  dobleSesion: false,
  ...overrides,
});
describe("Making Weight clinical calculations", () => {
  it("pairs the previous evening with this morning, never the current evening", () => {
    const m = makingWeightMetrics(
      [log("2026-11-30", 75, 76), log("2026-12-01", 74.8, 75.8)],
      "2026-12-01",
    );
    expect(m.overnightLoss).toBeCloseTo(1.2);
    expect(m.morningDelta).toBeCloseTo(-0.2);
    expect(m.nightDelta).toBeCloseTo(-0.2);
    expect(m.adherencePercent).toBe(80);
  });
  it("does not infer overnight loss across a missing day", () => {
    const m = makingWeightMetrics(
      [log("2026-11-29", 75, 76), log("2026-12-01", 74.8, 75.8)],
      "2026-12-01",
    );
    expect(m.overnightLoss).toBeNull();
    expect(m.morningDelta).toBeCloseTo(-0.2);
    expect(m.previousMorningDate).toBe("2026-11-29");
  });
  it("keeps missing values out of averages while accepting actual zero water", () => {
    const m = makingWeightMetrics(
      [
        log("2026-11-30", 75, 0, {
          aguaLitros: 0,
          missingFields: ["pesoNocturnoKg", "aguaLitros"],
        }),
        log("2026-12-01", 74.8, 75.8, { aguaLitros: 0 }),
      ],
      "2026-12-01",
    );
    expect(m.averageWater).toBe(0);
    expect(m.overnightLoss).toBeNull();
    expect(m.averageCount).toBe(2);
    expect(m.weeklyLossPercent).toBeNull();
  });
  it("deduplicates days and excludes future and pre-cut logs", () => {
    const m = makingWeightMetrics(
      [
        log("2026-11-20", 80, 81),
        log("2026-12-01", 75, 76),
        log("2026-12-01", 74, 75, { timestamp: "2026-12-01T22:00:00Z" }),
        log("2026-12-02", 70, 71),
      ],
      "2026-12-01",
      "2026-11-25",
    );
    expect(m.average).toBe(74);
    expect(m.averageCount).toBe(1);
    expect(m.rows).toHaveLength(1);
  });
  it("requires measurements on both weeks for an observed weekly rate", () => {
    const logs = [22, 23, 24].map((d) => log(`2026-11-${d}`, 80, 81));
    logs.push(...[28, 29, 30].map((d) => log(`2026-11-${d}`, 79.2, 80)));
    expect(
      makingWeightMetrics(logs, "2026-12-01").weeklyLossPercent,
    ).toBeCloseTo(1);
  });
  it("does not treat a target-weight answer as a measured weight", () => {
    expect(
      getLatestRevisionWeight([
        {
          fecha: "2026-12-01",
          pregunta: "Peso objetivo",
          respuesta: "74",
          nombre: "A",
          usuario: "a",
        },
      ]),
    ).toBeNull();
  });
});
describe("Making Weight protocol validation and privacy", () => {
  it("shares selected alternatives only and hides recipes belonging to hidden scenarios", () => {
    const plan = emptyMakingWeightPlan("c");
    const scenario = { id: "hidden", name: "Hidden", trigger: "PRIVATE", action: "PRIVATE", recovery: "PRIVATE", athleteInstructions: "HIDDEN", startsOn: "", endsOn: "", nutrients: plan.baseline.nutrients };
    plan.scenarios = [scenario, { ...scenario, id: "visible", name: "Visible", shared: true, athleteInstructions: "Visible instructions" }];
    plan.activeScenarioId = "hidden";
    const recipe = { id: "a", name: "Recipe", scenarioId: "hidden", mealId: "", ingredients: "", preparation: "", shared: true, imageFileId: "private-image-123" };
    plan.recipes = [recipe, { ...recipe, id: "b", scenarioId: "visible", imageFileId: "shared-image-123" }];
    const exposed = publicMakingWeightPlan({ plan, updatedAt: "", updatedBy: "coach" }, "2026-12-07");
    expect(exposed.instructions).toBe("");
    expect(exposed.scenarios).toEqual([{ id: "visible", name: "Visible", instructions: "Visible instructions", startsOn: "", endsOn: "", active: false }]);
    expect(exposed.recipes.map((r) => r.id)).toEqual(["b"]);
    expect(JSON.stringify(exposed)).not.toMatch(/PRIVATE|HIDDEN|private-image/);
  });
  it("rejects calendar rollover and incompatible references", () => {
    expect(realDateSchema.safeParse("2026-02-30").success).toBe(false);
    expect(
      makingWeightPlanSchema.safeParse({
        ...emptyMakingWeightPlan("c"),
        activeScenarioId: "missing",
      }).success,
    ).toBe(false);
    expect(
      makingWeightPlanSchema.safeParse({
        ...emptyMakingWeightPlan("c"),
        baseline: { nutrients: { waterLiters: -1 } },
      }).success,
    ).toBe(false);
  });
  it("exposes only the active scenario instructions and explicitly shared recipes", () => {
    const plan = emptyMakingWeightPlan("c");
    plan.privateNotes = "secret";
    plan.menstrual.notes = "private cycle";
    plan.scenarios = [
      {
        id: "s",
        name: "En objetivo",
        trigger: "private trigger",
        action: "private action",
        recovery: "private recovery",
        athleteInstructions: "Tu indicación",
        shared: true,
        startsOn: "2026-12-01",
        endsOn: "2026-12-02",
        nutrients: plan.baseline.nutrients,
      },
    ];
    plan.activeScenarioId = "s";
    plan.recipes = [
      {
        id: "a",
        name: "Compartida",
        scenarioId: "s",
        ingredients: "Arroz",
        preparation: "Cocinar",
        mealId: "",
        shared: true,
      },
      {
        id: "b",
        name: "Borrador",
        scenarioId: "",
        ingredients: "",
        preparation: "",
        mealId: "",
        shared: false,
      },
    ];
    const exposed = publicMakingWeightPlan(
      { plan, updatedAt: "1", updatedBy: "coach" },
      "2026-12-01",
    );
    expect(exposed.instructions).toBe("Tu indicación");
    expect(exposed.recipes.map((r) => r.id)).toEqual(["a"]);
    expect(exposed).not.toHaveProperty("privateNotes");
    expect(exposed.scenarios).toEqual([{ id: "s", name: "En objetivo", instructions: "Tu indicación", startsOn: "2026-12-01", endsOn: "2026-12-02", active: true }]);
    expect(exposed).not.toHaveProperty("menstrual");
    expect(exposed).not.toHaveProperty("baseline");
    expect(exposed).not.toHaveProperty("baselineRequested");
    expect(JSON.stringify(exposed)).not.toContain("private");
    expect(
      publicMakingWeightPlan(
        { plan, updatedAt: "1", updatedBy: "coach" },
        "2026-12-03",
      ).instructions,
    ).toBe("");
  });
});
describe("Custom daily tracking windows", () => {
  const date = new Date("2026-12-01T12:00:00");
  it("opens early on the date selected by the nutritionist", () => {
    const mode = getActiveCompetitionMode(
      [{ date: "2027-01-15", trackingStartDate: "2026-12-01" }],
      date,
    );
    expect(mode).toMatchObject({
      mode: "titan",
      startsOn: "2026-12-01",
      endsOn: "2027-01-15",
    });
  });
  it("honors postponed or disabled tracking", () => {
    expect(
      getActiveCompetitionMode(
        [{ date: "2026-12-05", trackingStartDate: "2026-12-02" }],
        date,
      ),
    ).toBeNull();
    expect(
      getActiveCompetitionMode(
        [{ date: "2026-12-05", trackingDisabled: true }],
        date,
      ),
    ).toBeNull();
  });
  it("uses weigh-in date when it differs from competition date", () => {
    expect(
      getActiveCompetitionMode(
        [{ date: "2026-12-10", weighInDate: "2026-12-08" }],
        date,
      )?.mode,
    ).toBe("diablo");
  });
});
