import { describe, expect, it } from "vitest";
import { calculateMakingWeightRate as rate } from "@/lib/making-weight-rate";
describe("Automatic weekly planning rate", () => {
  it("uses percentage of current weight and remaining fractional weeks", () => {
    expect(rate(80, 74, "2026-12-21", "2026-12-07")).toBe(3.75);
    expect(rate(80, 74, "2026-12-10", "2026-12-07")).toBe(17.5);
  });
  it("does not ask for more loss when already within category", () => {
    expect(rate(73, 74, "2026-12-21", "2026-12-07")).toBe(0);
  });
  it("has no estimate for missing weights or elapsed weigh-in dates", () => {
    expect(rate(null, 74, "2026-12-21", "2026-12-07")).toBeNull();
    expect(rate(80, null, "2026-12-21", "2026-12-07")).toBeNull();
    expect(rate(80, 74, "2026-12-07", "2026-12-07")).toBeNull();
    expect(rate(80, 74, "2026-12-06", "2026-12-07")).toBeNull();
    expect(rate(80, 74, "", "2026-12-07")).toBeNull();
  });
});
