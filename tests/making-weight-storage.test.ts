import { beforeEach, describe, expect, it, vi } from "vitest";
import { emptyMakingWeightPlan } from "@/lib/making-weight-plan";
const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  batchGet: vi.fn(),
  update: vi.fn(),
  append: vi.fn(),
  batchUpdate: vi.fn(),
  valuesBatchUpdate: vi.fn(),
  valuesGet: vi.fn(),
}));
vi.mock("googleapis", () => ({
  google: {
    sheets: () => ({
      spreadsheets: {
        get: mocks.get,
        batchUpdate: mocks.batchUpdate,
        values: {
          get: mocks.valuesGet,
          batchGet: mocks.batchGet,
          update: mocks.update,
          append: mocks.append,
          batchUpdate: mocks.valuesBatchUpdate,
        },
      },
    }),
  },
}));
vi.mock("@/lib/google/auth", () => ({ getGoogleAuth: () => ({}) }));
vi.mock("@/lib/env", () => ({
  getEnv: () => ({
    GOOGLE_NUTRITION_MANAGEMENT_SPREADSHEET_ID:
      "making-weight-test-spreadsheet",
  }),
}));
let rows: string[][];
beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  rows = [];
  const titles = [
    "Foods",
    "Plans",
    "Meals",
    "PlanFoods",
    "PlanVersions",
    "AthleteRestrictions",
    "AthletePrivateNotes",
    "AthleteRoadmapSteps",
    "MealCompletions",
    "ChangeRequests",
    "MakingWeight",
  ];
  mocks.get.mockResolvedValue({
    data: {
      sheets: titles.map((title, sheetId) => ({
        properties: { title, sheetId },
      })),
    },
  });
  mocks.batchGet.mockResolvedValue({ data: { valueRanges: [] } });
  mocks.valuesGet.mockImplementation(async () => ({
    data: { values: structuredClone(rows) },
  }));
  mocks.append.mockImplementation(async ({ requestBody }) => {
    rows.push(...structuredClone(requestBody.values));
    return { data: {} };
  });
  mocks.update.mockImplementation(async ({ range, requestBody }) => {
    rows[Number(range.match(/!A(\d+)/)[1]) - 2] = structuredClone(
      requestBody.values[0],
    );
    return { data: {} };
  });
});
describe("Making Weight Sheets persistence", () => {
  it("round-trips an athlete protocol and isolates another athlete's competition", async () => {
    const { saveMakingWeightPlan, listMakingWeightPlans } = await import(
      "@/lib/google/nutrition-management"
    );
    const plan = emptyMakingWeightPlan("same-competition");
    plan.privateNotes = "Confidencial";
    plan.menstrual = { ...plan.menstrual, status: "tracking", lastPeriodDate: "2026-11-15", regularity: "regular", cycleLengthDays: 28, bleedingDays: 5 };
    const saved = await saveMakingWeightPlan({
      username: "Athlete",
      plan,
      expectedUpdatedAt: "",
      updatedBy: "coach",
    });
    await saveMakingWeightPlan({
      username: "other",
      plan: { ...plan, privateNotes: "Otro atleta" },
      expectedUpdatedAt: "",
      updatedBy: "coach",
    });
    expect(await listMakingWeightPlans("athlete")).toEqual([saved]);
    expect(rows).toHaveLength(2);
    const changed = await saveMakingWeightPlan({
      username: "athlete",
      plan: { ...plan, privateNotes: "Revisado" },
      expectedUpdatedAt: saved.updatedAt,
      updatedBy: "coach",
    });
    expect((await listMakingWeightPlans("athlete"))[0].plan.privateNotes).toBe(
      "Revisado",
    );
    expect(rows).toHaveLength(2);
    expect(mocks.update).toHaveBeenLastCalledWith(
      expect.objectContaining({ valueInputOption: "RAW" }),
    );
    await expect(
      saveMakingWeightPlan({
        username: "athlete",
        plan,
        expectedUpdatedAt: "old",
        updatedBy: "coach",
      }),
    ).rejects.toThrow("MAKING_WEIGHT_CONFLICT");
    expect(changed.updatedBy).toBe("coach");
  });
  it("serializes overlapping creates for the same athlete and competition", async () => {
    const { saveMakingWeightPlan } = await import(
      "@/lib/google/nutrition-management"
    );
    const input = {
      username: "athlete",
      plan: emptyMakingWeightPlan("c"),
      expectedUpdatedAt: "",
      updatedBy: "coach",
    };
    const result = await Promise.allSettled([
      saveMakingWeightPlan(input),
      saveMakingWeightPlan(input),
    ]);
    expect(result.map((r) => r.status)).toEqual(["fulfilled", "rejected"]);
    expect(rows).toHaveLength(1);
  });
});
