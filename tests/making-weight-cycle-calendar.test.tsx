import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { MakingWeightCycleCalendar } from "@/components/admin/making-weight-cycle-calendar";
import { emptyMakingWeightPlan } from "@/lib/making-weight-plan";
import { Choice, Field } from "@/components/making-weight-fields";
import type { PeakModeDailyLogRow } from "@/lib/google/sheets";

const value = { ...emptyMakingWeightPlan("c").menstrual, status: "tracking" as const, lastPeriodDate: "2026-11-15", cycleLengthDays: 28, bleedingDays: 5, regularity: "regular" as const, notes: "Respuesta individual", history: [{ date: "2026-12-07", phase: "Premenstrual comunicada", response: "Hinchazón leve" }] };
const props = {
  value, onChange: vi.fn(), referenceDate: "2026-12-07", logs: [] as PeakModeDailyLogRow[], revisions: [],
  competition: { id: "c", title: "Campeonato", date: "2026-12-14", weighInDate: "2026-12-13", weighInTime: "09:00", targetWeightKg: 63, location: "Madrid", description: "", createdAt: "" },
};
let renderer: ReactTestRenderer;
beforeEach(() => { vi.stubGlobal("React", React); vi.clearAllMocks(); });
afterEach(() => { if (renderer) act(() => renderer.unmount()); vi.unstubAllGlobals(); });
const output = () => JSON.stringify(renderer.toJSON());
const button = (label: string) => renderer.root.findAllByType("button").find((b) => b.props["aria-label"] === label || b.children.includes(label))!;

describe("Cycle calendar for the nutritionist", () => {
  it("highlights the critical week and gives the weigh-in its own phase and date", () => {
    act(() => { renderer = create(<MakingWeightCycleCalendar {...props} />); });
    expect(output()).toContain("Posible retención en fechas clave");
    const week = renderer.root.findByProps({ "aria-label": "Semana de competición y ciclo" });
    expect(week.findAllByType("button")).toHaveLength(8);
    const weighIn = renderer.root.findAllByType("button").find((b) => b.props["aria-label"]?.startsWith("13/12/2026."))!;
    expect(weighIn.props["aria-label"]).toContain("Inicio de menstruación");
    expect(weighIn.props["aria-label"]).toContain("Pesaje");
    expect(weighIn.props["aria-label"]).toContain("Semana previa");
    expect(weighIn.props["aria-label"]).not.toContain("Inicio de sangrado comunicado");
  });
  it("selects a date to show real measurements and historical observations without filling missing weights", () => {
    act(() => { renderer = create(<MakingWeightCycleCalendar {...props} logs={[{ fecha: "2026-12-07", pesoAyunasKg: 63.5, pesoNocturnoKg: 0, missingFields: ["pesoNocturnoKg"] } as PeakModeDailyLogRow]} />); });
    const day = renderer.root.findAllByType("button").find((b) => b.props["aria-label"]?.startsWith("07/12/2026."))!;
    act(() => day.props.onClick());
    const details = JSON.stringify(renderer.root.findByProps({ "aria-label": "Detalle del día seleccionado" }).findAllByType("p").map((p) => p.children));
    expect(details).toContain("63,5 kg");
    expect(details).toContain("Sin registro");
    expect(details).toContain("Hinchazón leve");
    act(() => button("Añadir observación del día seleccionado").props.onClick());
    expect(props.onChange).toHaveBeenLastCalledWith(expect.objectContaining({ history: [...value.history, { date: "2026-12-07", phase: "", response: "" }] }));
  });
  it("navigates months across a year boundary and returns to the weigh-in", () => {
    act(() => { renderer = create(<MakingWeightCycleCalendar {...props} />); });
    act(() => button("Mes siguiente").props.onClick());
    expect(output()).toContain("enero de 2027");
    act(() => button("Ir al pesaje").props.onClick());
    expect(output()).toContain("diciembre de 2026");
    expect(renderer.root.findAllByType("button").find((b) => b.props["aria-label"]?.startsWith("13/12/2026."))!.props["aria-pressed"]).toBe(true);
  });
  it("shows uncertainty rather than reassurance for irregular cycles and preserves existing notes when editing", () => {
    act(() => { renderer = create(<MakingWeightCycleCalendar {...props} value={{ ...value, regularity: "irregular" }} />); });
    expect(output()).toContain("Estimación no disponible o incompleta");
    expect(output()).not.toContain("Posible retención en fechas clave");
    act(() => renderer.root.findAllByType(Choice).find((c) => c.props.label === "Regularidad del ciclo")!.props.onChange("regular"));
    expect(props.onChange).toHaveBeenLastCalledWith(expect.objectContaining({ regularity: "regular", notes: value.notes, history: value.history }));
    expect(renderer.root.findAllByType(Field).some((f) => f.props.label === "Duración habitual del sangrado (días)")).toBe(false);
    act(() => renderer.root.findAllByType(Field).find((f) => f.props.label === "Duración habitual del ciclo (días)")!.props.onChange("30"));
    expect(props.onChange).toHaveBeenLastCalledWith(expect.objectContaining({ cycleLengthDays: 30, notes: value.notes }));
  });
});
