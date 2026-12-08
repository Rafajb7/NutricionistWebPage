import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MakingWeightTrackingCharts, WeightEvolution } from "@/components/admin/making-weight-tracking";
import { WeightChart } from "@/components/making-weight-fields";
import type { PeakModeDailyLogRow } from "@/lib/google/sheets";

let renderer: ReactTestRenderer;
beforeEach(() => vi.stubGlobal("React", React));
afterEach(() => { if (renderer) act(() => renderer.unmount()); vi.unstubAllGlobals(); });
const row = (fecha: string, pesoAyunasKg: number, pesoNocturnoKg = 80): PeakModeDailyLogRow => ({
  fecha, timestamp: `${fecha}T22:00:00Z`, pesoAyunasKg, pesoNocturnoKg, pasosDiarios: 5000,
  usuario: "athlete", nombre: "Atleta", modo: "titan", aguaLitros: 3, frutaPiezas: 2,
  verduraRaciones: 2, cerealesIntegralesRaciones: 1, hambreEscala: 3, descansoEscala: 4,
  horasSueno: 8, estresEscala: 0, molestiasDigestivasEscala: 0, cumplimientoPlanEscala: 4,
  tuvoEntreno: true, dobleSesion: false,
});

describe("Making Weight tracking", () => {
  it("compares each weight with its previous available measurement, skipping missing days", () => {
    const rows = [row("2026-12-01", 76), { ...row("2026-12-02", 75), missingFields: ["pesoAyunasKg"] }, row("2026-12-03", 75)];
    act(() => { renderer = create(<WeightEvolution row={rows[2]} rows={rows} field="pesoAyunasKg" target={74} />); });
    const indicator = renderer.root.findAllByType("span").find((s) => s.props["aria-label"]);
    expect(indicator?.props["aria-label"]).toContain("-1 kg respecto al 2026-12-01");
    expect(indicator?.props.className).toContain("text-emerald-400");
    act(() => { renderer.update(<WeightEvolution row={rows[1]} rows={rows} field="pesoAyunasKg" target={74} />); });
    expect(renderer.toJSON()).toMatchObject({ children: ["-"] });
    act(() => { renderer.update(<WeightEvolution row={rows[2]} rows={rows} field="pesoNocturnoKg" target={74} />); });
    expect(JSON.stringify(renderer.toJSON())).toContain("0 kg respecto al 2026-12-02");
  });

  it("marks increasing excess red but does not reward further losses within category", () => {
    const previous = row("2026-12-01", 73);
    act(() => { renderer = create(<WeightEvolution row={row("2026-12-02", 75)} rows={[previous]} field="pesoAyunasKg" target={74} />); });
    expect(JSON.stringify(renderer.toJSON())).toContain("text-red-400");
    act(() => { renderer.update(<WeightEvolution row={row("2026-12-02", 72)} rows={[previous]} field="pesoAyunasKg" target={74} />); });
    const output = JSON.stringify(renderer.toJSON());
    expect(output).toContain("Dentro de categoría");
    expect(output).not.toContain("text-emerald-400");
  });

  it("renders exactly seven tiles and breaks lines at missing measurements and missing days", () => {
    const rows = [row("2026-12-01", 76), { ...row("2026-12-02", 0), missingFields: ["pesoAyunasKg"] }, row("2026-12-03", 75), row("2026-12-05", 74.5)];
    act(() => { renderer = create(<MakingWeightTrackingCharts rows={rows} />); });
    const charts = renderer.root.findAllByType(WeightChart);
    expect(charts.map((c) => c.props.title)).toEqual(["Ayunas", "Noche", "Pasos", "Agua", "Calidad del sueño", "Estrés", "Hambre"]);
    expect(charts[0].props.series[0].points[1].value).toBeNull();
    expect(charts[0].findAllByType("circle")).toHaveLength(3);
    const path = charts[0].findByType("path").props.d;
    expect(path.match(/M/g)).toHaveLength(3);
    expect(path).not.toContain("L");
    expect(charts[5].findAllByType("circle")).toHaveLength(4); // Zero stress is a valid measurement.
    expect(JSON.stringify(renderer.toJSON())).not.toContain("NaN");
  });
});
