import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MakingWeightAthlete } from "@/components/making-weight-athlete";
import { MakingWeightTrackingCharts } from "@/components/admin/making-weight-tracking";
import { Choice, WeightChart } from "@/components/making-weight-fields";
vi.mock("next/link", () => ({ default: (props: React.ComponentProps<"a">) => <a {...props} /> }));
vi.mock("@/components/brand-logo", () => ({ BrandLogo: () => <span>Power Nutrition</span> }));
vi.mock("@/components/ui/brand-button", () => ({ BrandButton: ({ variant: _variant, ...props }: React.ComponentProps<"button"> & { variant?: string }) => <button {...props} /> }));
vi.mock("@/components/ui/motion-page", () => ({ MotionPage: ({ children }: React.PropsWithChildren) => <div>{children}</div> }));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
let renderer: ReactTestRenderer;
const row = { fecha: "2026-12-01", pesoAyunasKg: 80, pesoNocturnoKg: null, pasosDiarios: 8000, aguaLitros: 3, descansoEscala: 4, estresEscala: 0, hambreEscala: 2 };
const shared = (id: string, rows = [row]) => ({ competitionId: id, competition: { title: `Competición ${id}`, date: "2026-12-20" }, scenarios: [], recipes: [], tracking: { startDate: "2026-12-01", throughDate: "2026-12-08", rows } });
beforeEach(() => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ plans: [shared("first"), shared("second", [])] }) }));
});
afterEach(() => { if (renderer) act(() => renderer.unmount()); vi.unstubAllGlobals(); });
async function mount() { await act(async () => { renderer = create(<MakingWeightAthlete user={{ username: "athlete", name: "Atleta de ejemplo" }} />); }); }
describe("Athlete Making Weight view", () => {
  it("uses platform navigation and shows the seven charts with missing weights left blank", async () => {
    await mount();
    const links = renderer.root.findByType("header").findAllByType("a").map((link) => link.props.href);
    expect(links).toEqual(["/dashboard", "/tools", "/nutrition-plans", "/nutrition"]);
    expect(JSON.stringify(renderer.toJSON())).toContain("Atleta de ejemplo");
    expect(renderer.root.findAllByType(WeightChart).map((chart) => chart.props.title)).toEqual(["Ayunas", "Noche", "Pasos", "Agua", "Calidad del sueño", "Estrés", "Hambre"]);
    expect(renderer.root.findAllByType(WeightChart)[1].props.series[0].points[0].value).toBeNull();
    expect(renderer.root.findAllByType(Choice)).toHaveLength(1);
  });
  it("changes the chart data with the selected competition and explains empty tracking", async () => {
    await mount();
    act(() => renderer.root.findByType(Choice).props.onChange("second"));
    expect(renderer.root.findByType(MakingWeightTrackingCharts).props.rows).toEqual([]);
    expect(JSON.stringify(renderer.toJSON())).toContain("Aún no hay registros diarios");
  });
});
