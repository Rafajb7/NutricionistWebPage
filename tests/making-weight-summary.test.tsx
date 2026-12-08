import React from "react";
import { create, act, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MakingWeightSummary } from "@/components/admin/making-weight-summary";
import { Metric, WeightChart } from "@/components/making-weight-fields";
import { emptyMakingWeightPlan, makingWeightMetrics } from "@/lib/making-weight-plan";
import type { PeakModeDailyLogRow } from "@/lib/google/sheets";
import type { NutritionPlanFull } from "@/lib/nutrition/types";

vi.mock("next/link", () => ({ default: (p: React.ComponentProps<"a">) => <a {...p} /> }));
let renderer: ReactTestRenderer;
beforeEach(() => vi.stubGlobal("React", React));
afterEach(() => { if (renderer) act(() => renderer.unmount()); vi.unstubAllGlobals(); });
const log = (fecha: string, pesoAyunasKg: number, pesoNocturnoKg: number, pasosDiarios: number): PeakModeDailyLogRow => ({
  fecha, timestamp: `${fecha}T22:00:00Z`, pesoAyunasKg, pesoNocturnoKg, pasosDiarios,
  usuario: "athlete", nombre: "Atleta", modo: "titan", aguaLitros: 3, frutaPiezas: 2,
  verduraRaciones: 2, cerealesIntegralesRaciones: 1, hambreEscala: 3, descansoEscala: 4,
  horasSueno: 8, estresEscala: 1, molestiasDigestivasEscala: 0, cumplimientoPlanEscala: 4,
  tuvoEntreno: true, dobleSesion: false,
});
const props = {
  username: "athlete", today: "2026-12-02", referenceDate: "2026-12-02",
  competition: { id: "c", title: "Campeonato", date: "2026-12-10", weighInDate: "2026-12-09", weighInTime: "09:00", targetWeightKg: 74, location: "Madrid", description: "", createdAt: "" },
  plan: emptyMakingWeightPlan("c"), current: { weightKg: 74.8, date: "2026-12-02" },
  metrics: makingWeightMetrics([log("2026-12-01", 75, 76, 4000), log("2026-12-02", 74.8, 75.8, 6000)], "2026-12-02"),
  nutritionPlans: [] as NutritionPlanFull[],
};

describe("Making Weight simplified summary", () => {
  it.each([
    [74, "2026-12-02", "Según lo previsto"],
    [76, "2026-12-02", "Prestar atención"],
    [78, "2026-12-02", "Objetivo en peligro"],
    [74, "2026-11-01", "Prestar atención"],
  ])("shows a reasoned status for weight %s recorded on %s", (weightKg, date, label) => {
    act(() => { renderer = create(<MakingWeightSummary {...props} current={{ weightKg, date }} />); });
    const status = renderer.root.findByProps({ role: "status" });
    expect(status.findByType("svg")).toBeDefined();
    expect(status.findAllByType("p")[0].children).toContain(label);
    if (date === "2026-11-01") expect(status.findAllByType("p")[1].children.join("")).toContain("Actualiza el registro");
  });

  it("shows seven measurements, overnight change and days until competition rather than weigh-in", () => {
    act(() => { renderer = create(<MakingWeightSummary {...props} />); });
    const metrics = renderer.root.findAllByType(Metric);
    expect(metrics.map((m) => m.props.label)).toEqual([
      "Primer día vs hoy", "Ayunas vs anterior", "Noche vs anterior", "Ayunas vs noche",
      "Media de pasos semanal", "Distancia a la categoría", "Días restantes hasta la competición",
    ]);
    expect(metrics.map((m) => m.props.value)).toEqual(["-0,2 kg", "-0,2 kg", "-0,2 kg", "-1,2 kg", "5000 pasos/día", "0,8 kg", "8 días"]);
    expect(renderer.root.findByType(WeightChart).props.columns.points).toEqual([
      { date: "2026-12-01", value: 4000 }, { date: "2026-12-02", value: 6000 },
    ]);
  });

  it("links to the most recently saved plan and calculates its food totals instead of using a historical snapshot", () => {
    const latest = {
      id: "latest", name: "Plan actualizado", athleteUsername: "athlete", updatedAt: "2026-12-02T10:00:00Z", createdAt: "2026-10-01", status: "review",
      meals: [{ included: true, entries: [{ quantityG: 100, proteinPer100g: 20, carbsPer100g: 30, fatPer100g: 10, fiberPer100g: 0, sodiumPer100g: 0, waterPer100g: 0, mealOption: 1 }] }],
    } as NutritionPlanFull;
    act(() => { renderer = create(<MakingWeightSummary {...props} nutritionPlans={[
      { ...latest, id: "old", name: "Plan antiguo", updatedAt: "2026-12-01T10:00:00Z" }, latest,
    ]} />); });
    expect(renderer.root.findByType("a").props.href).toBe("/tools/nutrition-management?athlete=athlete&plan=latest");
    const output = JSON.stringify(renderer.toJSON());
    for (const text of ["290 kcal", "20 g", "30 g", "10 g", "En revisión"]) expect(output).toContain(text);
    expect(output).not.toContain("Plan antiguo");
  });

  it("draws steps behind weight lines on an independent scale and excludes missing steps", () => {
    act(() => { renderer = create(<WeightChart title="Peso y pasos" unit="kg"
      series={[{ name: "Ayunas", color: "blue", points: [{ date: "2026-12-01", value: 75 }, { date: "2026-12-02", value: 74.8 }] }]}
      columns={{ name: "Pasos", color: "yellow", points: [{ date: "2026-12-01", value: 10000 }, { date: "2026-12-02", value: null }, { date: "2026-12-03", value: 0 }] }} />); });
    const bars = renderer.root.findAllByType("rect");
    expect(bars).toHaveLength(2);
    expect(bars[0].props.height).toBe(155);
    expect(bars[1].props.height).toBe(0);
    const output = JSON.stringify(renderer.toJSON());
    expect(output.indexOf('"type":"rect"')).toBeLessThan(output.indexOf('"type":"path"'));
    expect(output).not.toContain("NaN");
    expect(renderer.root.findByType("svg").props["aria-label"]).toContain("eje derecho");
  });
});
