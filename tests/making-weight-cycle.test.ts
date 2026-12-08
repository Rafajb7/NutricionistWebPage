import { describe, expect, it } from "vitest";
import { emptyMakingWeightPlan, makingWeightPlanSchema, publicMakingWeightPlan } from "@/lib/making-weight-plan";
import { cycleCompetitionWindow, cycleDateOffset, cycleEstimationIssue, cycleMonthDays, estimateCycleDay, type MenstrualTracking } from "@/lib/making-weight-cycle";

const cycle: MenstrualTracking = { ...emptyMakingWeightPlan("c").menstrual, status: "tracking", lastPeriodDate: "2026-11-15", cycleLengthDays: 28, bleedingDays: 5, regularity: "regular" };
const reference = "2026-12-07";
describe("Menstrual calendar interpretation", () => {
  it("marks late luteal days and early bleeding around a competition, including a separate weigh-in", () => {
    const result = cycleCompetitionWindow(cycle, "2026-12-14", "2026-12-13", reference);
    expect(result.days.map((d) => d.date)).toEqual(["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13", "2026-12-14"]);
    expect(result.days[0]).toMatchObject({ phase: "luteal", cycleDay: 23, possibleRetention: true });
    expect(result.weighIn).toMatchObject({ phase: "menstruation", cycleDay: 1, reportedStart: false, projectedCycles: 1 });
    expect(result.attentionDates).toHaveLength(8);
    expect(result.uncertain).toBe(false);
  });
  it("includes the weigh-in even when it falls outside the seven days before competition", () => {
    const result = cycleCompetitionWindow(cycle, "2026-12-25", "2026-12-13", reference);
    expect(result.days.every((d) => !d.possibleRetention)).toBe(true);
    expect(result.attentionDates).toEqual(["2026-12-13"]);
  });
  it("uses the athlete's length instead of imposing a 28 day cycle", () => {
    const longer = { ...cycle, cycleLengthDays: 32 };
    expect(estimateCycleDay(longer, "2026-12-13", reference)).toMatchObject({ phase: "luteal", cycleDay: 29 });
    expect(estimateCycleDay(longer, "2026-12-17", reference)).toMatchObject({ phase: "menstruation", cycleDay: 1 });
    expect(estimateCycleDay(longer, "2026-12-02", reference)).toMatchObject({ phase: "ovulatory", cycleDay: 18 });
    expect(estimateCycleDay(longer, "2026-11-23", reference).phase).toBe("follicular");
  });
  it.each<Partial<MenstrualTracking>>([
    { status: "unknown" }, { status: "not_applicable" }, { regularity: "unknown" }, { regularity: "irregular" }, { regularity: "absent" },
    { cycleLengthDays: null },
    { lastPeriodDate: "2026-12-08" }, { lastPeriodDate: "2026-02-30" }, { lastPeriodDate: "2026-09-01" },
    { cycleLengthDays: 60 }, { cycleLengthDays: 28.5 },
  ])("does not manufacture phases from unsuitable or incomplete data: %s", (change) => {
    const input = { ...cycle, ...change };
    expect(cycleEstimationIssue(input, reference)).toBeTruthy();
    const result = cycleCompetitionWindow(input, "2026-12-14", "2026-12-13", reference);
    expect(result.uncertain).toBe(true);
    expect(result.attentionDates).toEqual([]);
    expect(result.days.every((d) => d.phase === "unknown")).toBe(true);
  });
  it("does not infer earlier cycles or extrapolate beyond three cycles", () => {
    expect(estimateCycleDay(cycle, "2026-11-14", reference).phase).toBe("unknown");
    expect(estimateCycleDay(cycle, "2027-02-07", reference).phase).toBe("unknown");
    expect(cycleCompetitionWindow(cycle, "2027-02-07", "2027-02-07", reference).uncertain).toBe(true);
  });
  it("works without bleeding duration and never invents its end date", () => {
    const withoutDuration = { ...cycle, bleedingDays: null };
    expect(cycleEstimationIssue(withoutDuration, reference)).toBeNull();
    expect(estimateCycleDay(withoutDuration, "2026-12-13", reference)).toMatchObject({ phase: "menstruation", cycleDay: 1, possibleRetention: true });
    expect(estimateCycleDay(withoutDuration, "2026-12-14", reference)).toMatchObject({ phase: "follicular", cycleDay: 2, possibleRetention: true });
    expect(cycleCompetitionWindow(withoutDuration, "2026-12-14", "2026-12-13", reference).attentionDates).toHaveLength(8);
    expect(estimateCycleDay({ ...cycle, bleedingDays: 10 }, "2026-11-20", reference)).toEqual(estimateCycleDay(withoutDuration, "2026-11-20", reference));
  });
  it("handles leap days, year boundaries and Monday-first month layouts without timezone drift", () => {
    expect(cycleDateOffset("2028-03-01", -1)).toBe("2028-02-29");
    expect(cycleDateOffset("2026-12-31", 1)).toBe("2027-01-01");
    expect(cycleDateOffset("2026-03-29", 1)).toBe("2026-03-30");
    expect(cycleMonthDays("2026-12")[0]).toBe("2026-11-30");
    expect(cycleMonthDays("2026-12")).toHaveLength(42);
    expect(cycleMonthDays("2026-13")).toEqual([]);
  });
  it("loads old protocols without inventing bleeding duration, regularity, and keeps cycle data private", () => {
    const plan = makingWeightPlanSchema.parse({ competitionId: "c", menstrual: { status: "tracking", lastPeriodDate: "2026-11-15", cycleLengthDays: 28, history: [{ date: "2026-11-14", phase: "Lútea", response: "Hinchazón" }] } });
    expect(plan.menstrual).toMatchObject({ bleedingDays: null, regularity: "unknown", history: [{ response: "Hinchazón" }] });
    plan.menstrual = cycle;
    expect(publicMakingWeightPlan({ plan, updatedAt: "", updatedBy: "coach" }, reference)).not.toHaveProperty("menstrual");
    expect(makingWeightPlanSchema.safeParse({ ...plan, menstrual: { ...cycle, bleedingDays: 0 } }).success).toBe(false);
  });
});
