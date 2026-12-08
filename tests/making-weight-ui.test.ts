import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MakingWeightPanel } from "@/components/admin/making-weight-panel";
import { Field, Choice, Check } from "@/components/making-weight-fields";
import { nutritionPlanSaveSchema } from "@/lib/nutrition/validation";
import { emptyMakingWeightPlan } from "@/lib/making-weight-plan";
import { MakingWeightTrackingCharts } from "@/components/admin/making-weight-tracking";
import { MakingWeightCycleCalendar } from "@/components/admin/making-weight-cycle-calendar";
import type { PeakModeDailyLogRow } from "@/lib/google/sheets";

vi.mock("next/link", () => ({
  default: (p: React.ComponentProps<"a">) => React.createElement("a", p),
}));
vi.mock("@/components/ui/brand-button", () => ({
  BrandButton: (p: React.ComponentProps<"button">) =>
    React.createElement("button", p),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
let renderer: ReactTestRenderer;
let writes: Array<{ method: string; body: unknown }>;
let failSave: boolean;
const plan = emptyMakingWeightPlan("c");
plan.privateNotes = "Nota guardada";
const competitions = [
  {
    id: "c",
    title: "Campeonato",
    date: "2099-12-20",
    weighInDate: "2099-12-20",
    weighInTime: "09:00",
    targetWeightKg: 74,
    location: "Madrid",
    description: "",
    createdAt: "",
  },
];
beforeEach(() => {
  writes = [];
  failSave = false;
  vi.stubGlobal("React", React);
  vi.stubGlobal("window", {
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    setTimeout: (callback: () => void) => callback(),
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async (
        _url: string,
        options: { method?: string; body?: string } = {},
      ) => {
        if (_url.endsWith("/recipes-pdf")) {
          writes.push({ method: options.method!, body: JSON.parse(options.body!) });
          return { ok: true, blob: async () => new Blob(["%PDF-test"], { type: "application/pdf" }) };
        }
        if (_url.endsWith("/foods")) return { ok: true, json: async () => ({ foods: [] }) };
        if (options.method === "POST" || (_url.includes("/nutrition-management/plans/") && options.method === "PUT")) {
          const body = JSON.parse(options.body!);
          writes.push({ method: options.method!, body });
          return { ok: true, json: async () => ({ plan: body.plan ?? body }) };
        }
        if (options.method === "PUT") {
          const body = JSON.parse(options.body!);
          writes.push({ method: options.method, body });
          return {
            ok: !failSave,
            json: async () =>
              failSave
                ? { error: "No guardado" }
                : {
                    saved: {
                      plan: body.plan,
                      updatedAt: "2026-12-01T10:01:00Z",
                      updatedBy: "coach",
                    },
                  },
          };
        }
        if (options.method === "PATCH") {
          const body = JSON.parse(options.body!);
          writes.push({ method: options.method, body });
          return {
            ok: true,
            json: async () => ({
              profile: {
                tools: { competitions: body.makingWeightCompetition?.id ? competitions : [...competitions, { ...competitions[0], id: "new" }], peakModeLogs: [] },
                dashboard: { revisions: [] },
              },
            }),
          };
        }
        return {
          ok: true,
          json: async () => ({
            plans: [
              { plan, updatedAt: "2026-12-01T10:00:00Z", updatedBy: "coach" },
            ],
          }),
        };
      },
    ),
  );
});
afterEach(() => {
  if (renderer) act(() => renderer.unmount());
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});
async function mount(
  overrides: Partial<React.ComponentProps<typeof MakingWeightPanel>> = {},
) {
  await act(async () => {
    renderer = create(
      React.createElement(MakingWeightPanel, {
        username: "athlete",
        sex: "female",
        competitions,
        logs: [],
        revisions: [],
        nutritionPlans: [],
        restrictions: [],
        onDataChange: vi.fn(),
        ...overrides,
      }),
    );
  });
}
function button(text: string) {
  return renderer.root
    .findAllByType("button")
    .find((b) => b.children.includes(text))!;
}
function field(label: string) {
  return renderer.root
    .findAllByType(Field)
    .find((f) => f.props.label === label)!;
}

describe("Making Weight editing workflows", () => {
  it("keeps Profile 360 limited to the summary and a competition-specific tool link", async () => {
    await mount({ summaryOnly: true });
    expect(button("Protocolos")).toBeUndefined();
    expect(button("Guardar protocolo")).toBeUndefined();
    expect(renderer.root.findAllByType("a").some((a) => a.props.href === "/tools/making-weight?athlete=athlete&competition=c")).toBe(true);
  });
  it.each(["male", ""] as const)("hides the menstrual calendar for %s profiles", async (sex) => {
    await mount({ sex });
    act(() => button("Evaluación inicial").props.onClick());
    expect(renderer.root.findAllByType(MakingWeightCycleCalendar)).toHaveLength(0);
  });
  it("prefills the rate, persists a manual override and can return to automatic calculation", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2099-12-06T12:00:00Z"));
    await mount({ logs: [{ fecha: "2099-12-06", timestamp: "2099-12-06T10:00:00Z", pesoAyunasKg: 80, pesoNocturnoKg: 0, missingFields: ["pesoNocturnoKg"] } as PeakModeDailyLogRow] });
    act(() => button("Evaluación inicial").props.onClick());
    expect(field("Ritmo planificado (%/semana)").props.value).toBe(3.75);
    act(() => field("Ritmo planificado (%/semana)").props.onChange("0.7"));
    await act(async () => { await button("Guardar protocolo").props.onClick(); });
    expect(writes.at(-1)?.body).toMatchObject({ plan: { plannedWeeklyLossAutomatic: false, plannedWeeklyLossPercent: 0.7 } });
    expect(field("Ritmo planificado (%/semana)").props.value).toBe(0.7);
    act(() => button("Usar cálculo automático").props.onClick());
    await act(async () => { await button("Guardar protocolo").props.onClick(); });
    expect(writes.at(-1)?.body).toMatchObject({ plan: { plannedWeeklyLossAutomatic: true, plannedWeeklyLossPercent: 3.75 } });
  });
  it("saves the nutritionist's explicit scenario visibility selection", async () => {
    await mount();
    act(() => button("Protocolos").props.onClick());
    act(() => button("Añadir escenario").props.onClick());
    const visibility = () => renderer.root.findAllByType(Check).find((c) => c.props.label === "Permitir que el atleta vea este escenario")!;
    expect(visibility().props.checked).toBe(false);
    act(() => visibility().props.onChange(true));
    await act(async () => { await button("Guardar protocolo").props.onClick(); });
    expect(writes.at(-1)?.body).toMatchObject({ plan: { scenarios: [{ shared: true }] } });
  });
  it("saves menstrual calendar settings through the existing protocol editor", async () => {
    await mount();
    act(() => button("Evaluación inicial").props.onClick());
    const calendar = renderer.root.findByType(MakingWeightCycleCalendar);
    const menstrual = { ...plan.menstrual, status: "tracking", regularity: "regular", lastPeriodDate: "2026-12-01", cycleLengthDays: 28, bleedingDays: 5 };
    act(() => calendar.props.onChange(menstrual));
    await act(async () => { await button("Guardar protocolo").props.onClick(); });
    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatchObject({ method: "PUT", body: { plan: { menstrual } } });
    act(() => button("Resumen").props.onClick());
    act(() => button("Evaluación inicial").props.onClick());
    expect(renderer.root.findByType(MakingWeightCycleCalendar).props.value).toEqual(menstrual);
  });
  it("shows all logs since the cut started, including records older than thirty days, without a period selector", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-07T12:00:00Z"));
    const previousStart = plan.startDate;
    plan.startDate = "2026-10-01";
    try {
      await mount({ logs: ["2026-09-30", "2026-10-01", "2026-12-07"].map((fecha) => ({ fecha, timestamp: `${fecha}T10:00:00Z`, pesoAyunasKg: 75, pesoNocturnoKg: 76, pasosDiarios: 8000 }) as PeakModeDailyLogRow) });
      act(() => button("Seguimiento").props.onClick());
      expect(renderer.root.findAllByType(Choice).some((c) => c.props.label === "Periodo de gráficas y registros")).toBe(false);
      expect(renderer.root.findByType(MakingWeightTrackingCharts).props.rows.map((r: PeakModeDailyLogRow) => r.fecha)).toEqual(["2026-10-01", "2026-12-07"]);
      const table = renderer.root.findByType("tbody");
      expect(table.findAllByType("tr")).toHaveLength(2);
    } finally { plan.startDate = previousStart; }
  });
  it("downloads unsaved recipes without saving the protocol or sending private scenario notes", async () => {
    const link = { href: "", download: "", click: vi.fn(), remove: vi.fn() };
    vi.stubGlobal("document", { createElement: vi.fn(() => link), body: { appendChild: vi.fn() } });
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:recipe-pdf");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    await mount();
    act(() => button("Recetario").props.onClick());
    expect(button("Exportar recetario a PDF").props.disabled).toBe(true);
    act(() => button("Añadir receta").props.onClick());
    act(() => field("Nombre de la receta").props.onChange("Receta sin guardar"));
    act(() => field("Ingredientes, cantidades y opciones").props.onChange("Arroz 100 g"));
    await act(async () => { button("Exportar recetario a PDF").props.onClick(); });
    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatchObject({ method: "POST", body: { competitionId: "c", recipes: [{ name: "Receta sin guardar", ingredients: "Arroz 100 g" }] } });
    expect(writes[0].body).not.toHaveProperty("privateNotes");
    expect(link.click).toHaveBeenCalledOnce();
    expect(link.download).toBe("recetario-making-weight-athlete.pdf");
    expect(button("Guardar protocolo").props.disabled).toBe(false);
  });
  it("saves all four destination facilities with a newly created competition", async () => {
    await mount();
    act(() => button("Registrar competición").props.onClick());
    act(() => {
      field("Nombre de competición").props.onChange("Nueva competición");
      field("Día de competición").props.onChange("2099-12-20");
      field("Hora local del pesaje").props.onChange("09:00");
      field("Límite de categoría (kg)").props.onChange("74");
      field("Ubicación").props.onChange("Madrid");
      for (const label of ["Cocina", "Sauna", "Supermercado", "Bañera"]) {
        renderer.root.findAllByType(Check).find((c) => c.props.label === label)!.props.onChange(true);
      }
    });
    await act(async () => { button("Guardar competición y activación").props.onClick(); });
    expect(writes[0]).toMatchObject({ method: "PATCH", body: { makingWeightCompetition: { competitionName: "Nueva competición" } } });
    expect(writes[1]).toMatchObject({ method: "PUT", body: { plan: { competitionId: "new", kitchen: true, sauna: true, supermarket: true, bathtub: true }, expectedUpdatedAt: "" } });
    expect((writes[1].body as { plan: { privateNotes: string } }).plan.privateNotes).toBe("");
  });
  it("creates, re-edits and links a separate scenario diet without navigating away", async () => {
    const base = nutritionPlanSaveSchema.parse({ id: "source-plan", athleteUsername: "athlete", athleteName: "Atleta", name: "Dieta base", status: "published", targetProteinG: 100, targetCarbsG: 150, targetFatG: 60, meals: [{ name: "Comida", entries: [{ foodName: "Arroz", quantityG: 100, quantityUnit: "g", proteinPer100g: 5, carbsPer100g: 80, fatPer100g: 1, sodiumPer100g: 0, waterPer100g: 0 }] }] });
    await mount({ nutritionPlans: [base] });
    act(() => button("Protocolos").props.onClick());
    act(() => renderer.root.findAllByType(Choice).find((field) => field.props.label === "Plan nutricional vinculado")!.props.onChange(base.id));
    act(() => button("Añadir escenario").props.onClick());
    await act(async () => { button("Crear alternativa desde la dieta base").props.onClick(); });
    act(() => field("Cantidad (g) · Arroz").props.onChange("80"));
    await act(async () => { button("Guardar como plan independiente").props.onClick(); });
    const variant = (writes[0].body as { plan: { id: string } }).plan;
    expect(variant.id).not.toBe(base.id);
    expect(writes[0]).toMatchObject({ method: "POST", body: { sourcePlanId: base.id, plan: { status: "review", meals: [{ entries: [{ quantityG: 80 }] }] } } });
    await act(async () => { button("Editar dieta del escenario aquí").props.onClick(); });
    act(() => field("Cantidad (g) · Arroz").props.onChange("70"));
    await act(async () => { button("Guardar cambios del plan").props.onClick(); });
    expect(writes[1]).toMatchObject({ method: "PUT", body: { id: variant.id, meals: [{ entries: [{ quantityG: 70 }] }] } });
    await act(async () => { button("Guardar protocolo").props.onClick(); });
    expect(writes[2]).toMatchObject({ method: "PUT", body: { plan: { nutritionPlanId: base.id, scenarios: [{ nutritionPlanId: variant.id }] } } });
    expect(base.meals[0].entries[0].quantityG).toBe(100);
  });
  it("uses the complete latest revision as the initial reference without asking about diet", async () => {
    await mount({
      revisions: [
        {
          fecha: "2026-12-01",
          nombre: "Atleta",
          usuario: "athlete",
          pregunta: "Peso actual",
          respuesta: "80",
          imageUrl: null,
        },
        {
          fecha: "2026-12-02",
          nombre: "Atleta",
          usuario: "athlete",
          pregunta: "Peso actual",
          respuesta: "79,5",
          imageUrl: null,
        },
        {
          fecha: "2026-12-02",
          nombre: "Atleta",
          usuario: "athlete",
          pregunta: "Sensaciones",
          respuesta: "Entreno con energía",
          imageUrl: null,
        },
      ],
    });
    act(() => button("Evaluación inicial").props.onClick());
    const output = JSON.stringify(renderer.toJSON());
    expect(output).toContain("Entreno con energía");
    expect(output).not.toContain("Solicitar al atleta el cuestionario");
    expect(output).not.toContain("Hábitos intestinales");
    act(() => button("Usar última revisión como inicio").props.onClick());
    expect(field("Inicio del corte").props.value).toBe("2026-12-02");
    expect(field("Peso inicial (kg)").props.value).toBe(79.5);
    await act(async () => {
      button("Guardar protocolo").props.onClick();
    });
    expect(writes.at(-1)?.body).toMatchObject({
      plan: { startDate: "2026-12-02", startWeightKg: 79.5 },
    });
  });
  it("retains private protocol edits when saving fails and persists them on retry", async () => {
    await mount();
    act(() => button("Protocolos").props.onClick());
    act(() =>
      field("Notas clínicas privadas y criterios de revisión").props.onChange(
        "Ajuste pendiente",
      ),
    );
    failSave = true;
    await act(async () => {
      button("Guardar protocolo").props.onClick();
    });
    expect(
      field("Notas clínicas privadas y criterios de revisión").props.value,
    ).toBe("Ajuste pendiente");
    expect(
      renderer.root.findAllByProps({ role: "alert" })[0].children,
    ).toContain("No guardado");
    failSave = false;
    await act(async () => {
      button("Guardar protocolo").props.onClick();
    });
    expect(writes.at(-1)?.body).toMatchObject({
      plan: { privateNotes: "Ajuste pendiente", competitionId: "c" },
      expectedUpdatedAt: "2026-12-01T10:00:00Z",
    });
    expect(button("Guardar protocolo").props.disabled).toBe(true);
  });
  it("submits the configured daily start date through the existing competition endpoint", async () => {
    await mount();
    act(() => button("Competición").props.onClick());
    act(() =>
      field(
        "Abrir seguimiento desde (vacío = 21 días antes del pesaje)",
      ).props.onChange("2099-11-01"),
    );
    await act(async () => {
      button("Guardar competición y activación").props.onClick();
    });
    expect(writes[0]).toMatchObject({
      method: "PATCH",
      body: {
        makingWeightCompetition: {
          id: "c",
          trackingStartDate: "2099-11-01",
          targetWeightKg: 74,
        },
      },
    });
  });
  it("supports adding a scenario, editing its targets and saving it with the protocol", async () => {
    await mount();
    act(() => button("Protocolos").props.onClick());
    act(() => button("Añadir escenario").props.onClick());
    act(() => field("Nombre del escenario").props.onChange("Peso en objetivo"));
    act(() =>
      field(
        "Indicaciones que verá el atleta al compartir este escenario",
      ).props.onChange("Mantén las comidas acordadas"),
    );
    await act(async () => {
      button("Guardar protocolo").props.onClick();
    });
    expect(writes[0].body).toMatchObject({
      plan: {
        scenarios: [
          expect.objectContaining({
            name: "Peso en objetivo",
            athleteInstructions: "Mantén las comidas acordadas",
          }),
        ],
      },
    });
  });
});
