"use client";
import Link from "next/link";
import Image from "next/image";
import { trackingFields as dailyFields, WeightEvolution, MakingWeightTrackingCharts } from "@/components/admin/making-weight-tracking";
import { MakingWeightCycleCalendar } from "@/components/admin/making-weight-cycle-calendar";
import { MakingWeightSummary } from "@/components/admin/making-weight-summary";
import { calculateMakingWeightRate } from "@/lib/making-weight-rate";
import { MakingWeightDietEditor } from "@/components/admin/making-weight-diet-editor";
import { makeNutritionVariant } from "@/lib/nutrition/variant";
import { nutritionPlanSaveSchema } from "@/lib/nutrition/validation";
import { MakingWeightInitialAssessment } from "@/components/admin/making-weight-initial-assessment";
import {
  initialMakingWeightPlan,
  latestMakingWeightRevision,
} from "@/lib/making-weight-initial-assessment";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Scale, Save, Plus, LockKeyhole, CalendarDays, Download } from "lucide-react";
import { toast } from "sonner";
import { BrandButton } from "@/components/ui/brand-button";
import {
  Check,
  Choice,
  Field,
  NutrientFields,
  mwCard,
  mwFormat,
  nutrientLabels,
  numberOrNull,
} from "@/components/making-weight-fields";
import {
  emptyMakingWeightPlan,
  makingWeightMetrics,
  makingWeightPlanSchema,
  nutrientTargetsSchema,
  type MakingWeightPlan,
  type StoredMakingWeightPlan,
  type NutrientTargets,
} from "@/lib/making-weight-plan";
import {
  getCurrentMakingWeightValue,
} from "@/lib/making-weight";
import { todayIsoDate } from "@/lib/finance/calculations";
import { calculatePlanTotals } from "@/lib/nutrition/calculations";
import type { CompetitionCalendarEvent } from "@/lib/google/calendar";
import type { PeakModeDailyLogRow } from "@/lib/google/sheets";
import type { RevisionEntry } from "@/lib/google/types";
import type {
  NutritionAthleteRestriction,
  NutritionPlanFull,
} from "@/lib/nutrition/types";

type ProfileData = {
  tools: {
    competitions: CompetitionCalendarEvent[];
    peakModeLogs: PeakModeDailyLogRow[];
  };
  dashboard: { revisions: RevisionEntry[] };
};
type Props = {
  summaryOnly?: boolean;
  initialCompetitionId?: string;
  onPendingChange?: (pending: boolean) => void;
  username: string;
  sex: string;
  competitions: CompetitionCalendarEvent[];
  logs: PeakModeDailyLogRow[];
  revisions: RevisionEntry[];
  nutritionPlans: NutritionPlanFull[];
  restrictions: NutritionAthleteRestriction[];
  onDataChange: (data: ProfileData) => void;
};
const tabs = [
  "Resumen",
  "Competición",
  "Evaluación inicial",
  "Protocolos",
  "Seguimiento",
  "Recetario",
] as const;
type CompetitionForm = {
  id?: string;
  competitionName: string;
  competitionDate: string;
  weighInDate: string;
  weighInTime: string;
  targetWeightKg: string;
  location: string;
  description: string;
  trackingStartDate: string;
  trackingDisabled: boolean;
  kitchen: boolean;
  sauna: boolean;
  supermarket: boolean;
  bathtub: boolean;
};
const competitionForm = (c?: CompetitionCalendarEvent): CompetitionForm => ({
  id: c?.id,
  competitionName: c?.title ?? "",
  competitionDate: c?.date ?? "",
  weighInDate: c?.weighInDate ?? "",
  weighInTime: c?.weighInTime ?? "",
  targetWeightKg: c?.targetWeightKg?.toString() ?? "",
  location: c?.location ?? "",
  description: c?.description ?? "",
  trackingStartDate: c?.trackingStartDate ?? "",
  trackingDisabled: c?.trackingDisabled ?? false,
  kitchen: false,
  sauna: false,
  supermarket: false,
  bathtub: false,
});

async function request(url: string, method = "GET", body?: unknown) {
  const res = await fetch(url, {
    method,
    cache: "no-store",
    ...(body
      ? {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {}),
  });
  const data = await res.json();
  if (!res.ok)
    throw new Error(data.error || "No se pudo completar la operación");
  return data;
}
export function MakingWeightPanel(props: Props) {
  const {
    username,
    competitions,
    logs,
    revisions,
    nutritionPlans: profileNutritionPlans,
    restrictions,
    onPendingChange,
  } = props;
  const today = todayIsoDate();
  const profileUrl = `/api/admin/athlete-profile/${encodeURIComponent(username)}`;
  const url = `${profileUrl}/making-weight`;
  const orderedCompetitions = useMemo(
    () => [...competitions].sort((a, b) => a.date.localeCompare(b.date)),
    [competitions],
  );
  const initialId =
    orderedCompetitions.find((c) => c.id === props.initialCompetitionId)?.id ??
    orderedCompetitions.find((c) => c.date >= today)?.id ??
    orderedCompetitions.at(-1)?.id ??
    "";
  const [selectedId, setSelectedId] = useState(initialId);
  const [savedPlans, setSavedPlans] = useState<StoredMakingWeightPlan[]>([]);
  const [editedNutritionPlans, setEditedNutritionPlans] = useState<
    NutritionPlanFull[]
  >([]);
  const nutritionPlans = useMemo(
    () => [
      ...editedNutritionPlans,
      ...profileNutritionPlans.filter(
        (plan) => !editedNutritionPlans.some((edited) => edited.id === plan.id),
      ),
    ],
    [editedNutritionPlans, profileNutritionPlans],
  );
  const [dietEditor, setDietEditor] = useState<{
    scenarioId: string;
    source: NutritionPlanFull;
    draft: NutritionPlanFull;
    editing: boolean;
  } | null>(null);
  const [publishedNutritionPlans, setPublishedNutritionPlans] = useState<
    NutritionPlanFull[]
  >([]);
  const [plan, setPlan] = useState<MakingWeightPlan>(() =>
    emptyMakingWeightPlan(initialId || "unassigned"),
  );
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [tab, setTab] = useState<(typeof tabs)[number]>("Resumen");
  const [compForm, setCompForm] = useState(() =>
    competitionForm(competitions.find((c) => c.id === initialId)),
  );
  const [compDirty, setCompDirty] = useState(false);
  const [dailyDraft, setDailyDraft] = useState<PeakModeDailyLogRow | null>(
    null,
  );
  const [dailyChanges, setDailyChanges] = useState<
    Record<string, number | boolean | null>
  >({});
  const [revisionDraft, setRevisionDraft] = useState<{
    row: RevisionEntry;
    answer: string;
  } | null>(null);
  const competition = competitions.find((c) => c.id === selectedId);
  const referenceDate =
    competition && (competition.weighInDate || competition.date) < today
      ? competition.weighInDate || competition.date
      : today;
  const latestRevision = useMemo(
    () => latestMakingWeightRevision(revisions, referenceDate),
    [revisions, referenceDate],
  );
  const latestPublishedPlan =
    publishedNutritionPlans.find(
      (p) => p.publishedAt.slice(0, 10) <= referenceDate,
    ) ?? null;
  const saved = savedPlans.find((p) => p.plan.competitionId === selectedId);
  const pending =
    dirty || compDirty || !!dailyDraft || !!revisionDraft || !!dietEditor;
  useEffect(() => { onPendingChange?.(pending); }, [pending, onPendingChange]);
  const load = useCallback(async () => {
    setError("");
    setLoaded(false);
    try {
      const data = await request(url);
      setSavedPlans(data.plans);
      setPublishedNutritionPlans(data.publishedNutritionPlans ?? []);
      setLoaded(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error al cargar");
    }
  }, [url]);
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    if (loaded && !dirty)
      setPlan(
        saved?.plan ??
          initialMakingWeightPlan(
            selectedId || "unassigned",
            revisions,
            referenceDate,
          ),
      );
  }, [loaded, saved, selectedId, dirty, revisions, referenceDate]);
  useEffect(() => {
    if (!pending) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [pending]);
  const patch = <K extends keyof MakingWeightPlan>(
    key: K,
    value: MakingWeightPlan[K],
  ) => {
    setPlan((p) => ({ ...p, [key]: value }));
    setDirty(true);
  };
  const patchCompetition = <K extends keyof CompetitionForm>(
    key: K,
    value: CompetitionForm[K],
  ) => {
    setCompForm((p) => ({ ...p, [key]: value }));
    setCompDirty(true);
  };
  function choose(id: string) {
    setSelectedId(id);
    setCompForm(competitionForm(competitions.find((c) => c.id === id)));
  }
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (e) {
      const message = e instanceof Error ? e.message : "Error al guardar";
      setError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }
  async function exportRecipes() {
    await run(async () => {
      const response = await fetch(`${url}/recipes-pdf`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ competitionId: selectedId, recipes: plan.recipes,
          scenarios: plan.scenarios.map(({ id, name }) => ({ id, name })) }),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || "No se pudo exportar el recetario.");
      }
      const objectUrl = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = `recetario-making-weight-${username.replace(/[^a-zA-Z0-9_-]/g, "-")}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      toast.success("Recetario exportado");
    });
  }
  async function attachRecipeImage(recipeId: string, file: File) {
    await run(async () => {
      if (file.size > 5 * 1024 * 1024) throw new Error("La imagen debe ocupar como máximo 5 MB.");
      const form = new FormData();
      form.append("competitionId", selectedId);
      form.append("image", file);
      const response = await fetch(`${url}/recipe-images`, { method: "POST", body: form });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "No se pudo adjuntar la imagen.");
      setPlan((p) => ({ ...p, recipes: p.recipes.map((r) => r.id === recipeId ? { ...r, imageFileId: data.imageFileId } : r) }));
      setDirty(true);
    });
  }
  async function savePlan() {
    const parsed = makingWeightPlanSchema.safeParse({ ...plan, plannedWeeklyLossAutomatic: automaticRate, plannedWeeklyLossPercent: automaticRate ? suggestedRate : plan.plannedWeeklyLossPercent });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || "Revisa el protocolo");
      return;
    }
    await run(async () => {
      const { saved: next } = await request(url, "PUT", {
        plan: parsed.data,
        expectedUpdatedAt: saved?.updatedAt ?? "",
      });
      setSavedPlans((ps) => [
        ...ps.filter((p) => p.plan.competitionId !== selectedId),
        next,
      ]);
      setDirty(false);
      toast.success("Protocolo guardado");
    });
  }
  async function saveScenarioDiet() {
    if (!dietEditor) return;
    const totals = calculatePlanTotals(dietEditor.draft);
    const parsed = nutritionPlanSaveSchema.safeParse({
      ...dietEditor.draft,
      status: "review",
      targetCaloriesKcal: totals.caloriesKcal,
      targetProteinG: totals.proteinG,
      targetCarbsG: totals.carbsG,
      targetFatG: totals.fatG,
    });
    if (!parsed.success || !parsed.data.name.trim()) {
      setError(
        "Revisa el nombre del plan, las comidas y las cantidades antes de guardar.",
      );
      return;
    }
    await run(async () => {
      const data = dietEditor.editing
        ? await request(
            `/api/admin/nutrition-management/plans/${encodeURIComponent(parsed.data.id)}`,
            "PUT",
            parsed.data,
          )
        : await request(url, "POST", {
            sourcePlanId: dietEditor.source.id,
            plan: parsed.data,
          });
      const next = data.plan as NutritionPlanFull;
      const nextTotals = calculatePlanTotals(next);
      setEditedNutritionPlans((plans) => [
        next,
        ...plans.filter((plan) => plan.id !== next.id),
      ]);
      setPlan((plan) => ({
        ...plan,
        scenarios: plan.scenarios.map((scenario) =>
          scenario.id === dietEditor.scenarioId
            ? {
                ...scenario,
                nutritionPlanId: next.id,
                nutrients: { ...scenario.nutrients, ...nextTotals },
              }
            : scenario,
        ),
      }));
      setDirty(true);
      setDietEditor(null);
      toast.success(
        "Plan independiente guardado en revisión. Guarda el protocolo para conservar su vínculo con el escenario.",
      );
    });
  }
  async function saveCompetition() {
    if (
      !compForm.competitionName.trim() ||
      !compForm.competitionDate ||
      !compForm.weighInTime ||
      !compForm.location.trim() ||
      !numberOrNull(compForm.targetWeightKg)
    ) {
      setError(
        "Completa nombre, fecha, hora de pesaje, categoría y ubicación.",
      );
      return;
    }
    await run(async () => {
      const { kitchen, sauna, supermarket, bathtub, ...eventForm } = compForm;
      const data = await request(profileUrl, "PATCH", {
        makingWeightCompetition: {
          ...eventForm,
          targetWeightKg: numberOrNull(compForm.targetWeightKg),
        },
      });
      props.onDataChange(data.profile);
      const c: CompetitionCalendarEvent | undefined = compForm.id
        ? data.profile.tools.competitions.find(
            (c: CompetitionCalendarEvent) => c.id === compForm.id,
          )
        : data.profile.tools.competitions.find(
            (c: CompetitionCalendarEvent) =>
              !competitions.some((old) => old.id === c.id),
          );
      if (c) {
        setSelectedId(c.id);
        setCompForm(competitionForm(c));
      }
      setCompDirty(false);
      if (c && !compForm.id) {
        const newPlan = { ...initialMakingWeightPlan(c.id, revisions, today), kitchen, sauna, supermarket, bathtub };
        setPlan(newPlan);
        setDirty(true);
        // Keep the new competition selected and the protocol editable if this separate save fails.
        const { saved: next } = await request(url, "PUT", { plan: newPlan, expectedUpdatedAt: "" });
        setSavedPlans((ps) => [...ps.filter((p) => p.plan.competitionId !== c.id), next]);
        setDirty(false);
      }
      toast.success("Competición y seguimiento guardados");
    });
  }
  const metrics = useMemo(
    () => makingWeightMetrics(logs, referenceDate, plan.startDate),
    [logs, referenceDate, plan.startDate],
  );
  const current = getCurrentMakingWeightValue({
    revisions: revisions.filter(
      (r) =>
        r.fecha <= referenceDate &&
        (!plan.startDate || r.fecha >= plan.startDate),
    ),
    peakModeLogs: metrics.rows,
  });
  const target = competition?.targetWeightKg ?? null;
  const automaticRate = plan.plannedWeeklyLossAutomatic ?? (plan.plannedWeeklyLossPercent === null);
  const suggestedRate = calculateMakingWeightRate(current?.weightKg ?? null, target, competition?.weighInDate || competition?.date || "", referenceDate);
  const linkedPlan =
    nutritionPlans.find((p) => p.id === plan.nutritionPlanId) ??
    latestPublishedPlan;
  const totals = linkedPlan ? calculatePlanTotals(linkedPlan) : null;
  const baseTargets: NutrientTargets =
    plan.nutritionSnapshot?.nutrients ??
    (totals
      ? { ...totals, waterLiters: plan.baseline.nutrients.waterLiters }
      : plan.baseline.nutrients);
  const chartRows = metrics.rows;

  if (props.summaryOnly) return (
    <section id="making-weight" className={`${mwCard} border-brand-accent/25`}>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold">Making Weight</h2>
        <Link className="rounded-xl bg-brand-accent px-4 py-2 text-sm font-semibold text-black" href={`/tools/making-weight?athlete=${encodeURIComponent(username)}${selectedId ? `&competition=${encodeURIComponent(selectedId)}` : ""}`}>Abrir herramienta Making Weight</Link>
      </header>
      {orderedCompetitions.length > 1 && <Choice label="Competición / historial de cortes" value={selectedId} onChange={choose}>{orderedCompetitions.map((c) => <option key={c.id} value={c.id}>{c.title} · {c.date}</option>)}</Choice>}
      {error ? <p role="alert">{error}<button className="ml-2 underline" onClick={() => void load()}>Reintentar</button></p>
        : !loaded ? <p role="status">Cargando resumen…</p>
        : competition ? <MakingWeightSummary username={username} today={today} referenceDate={referenceDate} competition={competition} plan={plan} metrics={metrics} current={current} nutritionPlans={nutritionPlans} />
        : <p className="text-brand-muted">Registra una competición en la herramienta Making Weight para comenzar.</p>}
    </section>
  );

  return (
    <section
      id="making-weight"
      className="rounded-2xl border border-brand-accent/25 bg-brand-surface/80 p-4 sm:p-6 space-y-5"
    >
      <header className="flex flex-wrap justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Scale className="h-5 w-5 text-brand-accent" />
            <h2 className="text-xl font-semibold">Making Weight</h2>
          </div>
          <p className="mt-1 text-sm text-brand-muted">
            Preparación, pesaje y recuperación
          </p>
        </div>
        <span className="flex items-center gap-2 text-sm text-brand-muted">
          <LockKeyhole className="h-4 w-4" />
          Área de trabajo del nutricionista
        </span>
      </header>
      <div className="grid items-end gap-3 md:grid-cols-[1fr_auto]">
        <fieldset disabled={busy || pending} className="min-w-0">
          <Choice
            label="Competición / historial de cortes"
            value={selectedId}
            onChange={choose}
          >
            <option value="">Selecciona una competición</option>
            {orderedCompetitions.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title} · {c.date}
                {c.date < today ? " · finalizada" : ""}
              </option>
            ))}
          </Choice>
        </fieldset>
        <BrandButton
          variant="ghost"
          disabled={busy || pending}
          onClick={() => {
            setCompForm(competitionForm());
            setCompDirty(true);
            setTab("Competición");
          }}
        >
          <Plus className="mr-2 h-4 w-4" />
          Registrar competición
        </BrandButton>
      </div>
      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-400/40 bg-red-500/10 p-3 text-sm text-red-100"
        >
          {error}
          {!loaded && (
            <button className="ml-3 underline" onClick={() => void load()}>
              Reintentar
            </button>
          )}
        </div>
      )}
      {!loaded && !error && (
        <p role="status" className="text-brand-muted">
          Cargando protocolos…
        </p>
      )}
      {pending && (
        <p className="text-sm text-amber-200">
          Hay cambios sin guardar. Guarda o descarta cada formulario antes de
          cambiar de competición.
        </p>
      )}
      <nav
        aria-label="Apartados de Making Weight"
        className="flex flex-wrap gap-2"
      >
        {tabs.map((t) => (
          <button
            type="button"
            key={t}
            disabled={!!dietEditor && t !== "Protocolos"}
            aria-pressed={tab === t}
            onClick={() => setTab(t)}
            className={`rounded-xl border px-3 py-2 text-sm ${tab === t ? "border-brand-accent bg-brand-accent text-black" : "border-white/15 text-brand-muted hover:text-white"}`}
          >
            {t}
          </button>
        ))}
      </nav>
      <fieldset disabled={busy} className="min-w-0 space-y-5">
        {tab === "Competición" && (
          <div className={mwCard}>
            <h3 className="flex items-center gap-2 font-semibold">
              <CalendarDays className="h-4 w-4" />
              {compForm.id ? "Editar competición" : "Nueva competición"}
            </h3>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              <Field
                label="Nombre de competición"
                value={compForm.competitionName}
                onChange={(v) => patchCompetition("competitionName", v)}
              />
              <Field
                label="Día de competición"
                type="date"
                value={compForm.competitionDate}
                onChange={(v) => patchCompetition("competitionDate", v)}
              />
              <Field
                label="Día de pesaje (vacío = competición)"
                type="date"
                value={compForm.weighInDate}
                onChange={(v) => patchCompetition("weighInDate", v)}
              />
              <Field
                label="Hora local del pesaje"
                type="time"
                value={compForm.weighInTime}
                onChange={(v) => patchCompetition("weighInTime", v)}
              />
              <Field
                label="Límite de categoría (kg)"
                type="number"
                min={1}
                value={compForm.targetWeightKg}
                onChange={(v) => patchCompetition("targetWeightKg", v)}
              />
              <Field
                label="Ubicación"
                value={compForm.location}
                onChange={(v) => patchCompetition("location", v)}
              />
            </div>
            <Field
              label="Observaciones de competición"
              multiline
              value={compForm.description}
              onChange={(v) => patchCompetition("description", v)}
            />
            {!compForm.id && <div className="space-y-2">
              <p className="text-sm text-brand-muted">Disponibilidad en destino</p>
              <div className="flex flex-wrap gap-5">
                {([["kitchen", "Cocina"], ["sauna", "Sauna"], ["supermarket", "Supermercado"], ["bathtub", "Bañera"]] as const).map(([key, label]) =>
                  <Check key={key} label={label} checked={compForm[key]} onChange={(value) => patchCompetition(key, value)} />
                )}
              </div>
            </div>}
            <div className="rounded-xl border border-brand-accent/20 p-4 space-y-3">
              <h4 className="font-semibold">Activación del Modo Titán</h4>
              <Field
                label="Abrir seguimiento desde (vacío = 21 días antes del pesaje)"
                type="date"
                value={compForm.trackingStartDate}
                onChange={(v) => patchCompetition("trackingStartDate", v)}
              />
              <Check
                label="Desactivar seguimiento para esta competición"
                checked={compForm.trackingDisabled}
                onChange={(v) => patchCompetition("trackingDisabled", v)}
              />
              <p className="text-sm text-brand-muted">
                La fecha personalizada controla el acceso real al formulario
                diario. Durante los últimos 7 días se muestra como Modo Diablo.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <BrandButton
                disabled={dirty}
                onClick={() => void saveCompetition()}
              >
                Guardar competición y activación
              </BrandButton>
              <BrandButton
                variant="ghost"
                onClick={() => {
                  setCompForm(competitionForm(competition));
                  setCompDirty(false);
                }}
              >
                Descartar cambios de competición
              </BrandButton>
            </div>
          </div>
        )}
        {(!competition || !loaded) && tab !== "Competición" ? (
          <p className="text-brand-muted">
            {loaded
              ? "Registra o selecciona una competición para preparar su corte."
              : "Esperando los protocolos guardados…"}
          </p>
        ) : (
          competition &&
          loaded && (
            <>
              {tab === "Resumen" && (
                <MakingWeightSummary
                  username={username}
                  today={today}
                  referenceDate={referenceDate}
                  competition={competition}
                  plan={plan}
                  metrics={metrics}
                  current={current}
                  nutritionPlans={nutritionPlans}
                />
              )}
              {((tab === "Competición" && !!compForm.id) || tab === "Evaluación inicial") && (
                <div className={mwCard}>
                  <h3 className="font-semibold">
                    {tab === "Competición"
                      ? "Contexto del pesaje y logística"
                      : "Punto de partida y objetivos"}
                  </h3>
                  {tab === "Competición" ? (
                    <>
                      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                        <Field
                          label="Deporte"
                          value={plan.sport}
                          onChange={(v) => patch("sport", v)}
                        />
                        <Field
                          label="Federación / reglamento"
                          value={plan.federation}
                          onChange={(v) => patch("federation", v)}
                        />
                        <Field
                          label="Categoría / división"
                          value={plan.category}
                          onChange={(v) => patch("category", v)}
                        />
                        <Field
                          label="Horas entre pesaje y competición"
                          type="number"
                          min={0}
                          value={plan.recoveryHours}
                          onChange={(v) =>
                            patch("recoveryHours", numberOrNull(v))
                          }
                        />
                        <Field
                          label="Fecha del viaje"
                          type="date"
                          value={plan.travelDate}
                          onChange={(v) => patch("travelDate", v)}
                        />
                        <Choice
                          label="Alojamiento"
                          value={plan.accommodation}
                          onChange={(v) =>
                            patch(
                              "accommodation",
                              v as MakingWeightPlan["accommodation"],
                            )
                          }
                        >
                          <option value="unknown">Por confirmar</option>
                          <option value="home">En casa</option>
                          <option value="hotel">Hotel</option>
                          <option value="apartment">Apartamento</option>
                        </Choice>
                      </div>
                      <div className="flex flex-wrap gap-5">
                        {(
                          [
                            ["kitchen", "Cocina"],
                            ["sauna", "Sauna"],
                            ["supermarket", "Supermercado"],
                            ["bathtub", "Bañera"],
                          ] as const
                        ).map(([k, label]) => (
                          <Check
                            key={k}
                            label={label}
                            checked={plan[k]}
                            onChange={(v) => patch(k, v)}
                          />
                        ))}
                      </div>
                      <p className="text-sm text-brand-muted">
                        La disponibilidad de instalaciones describe la
                        logística; no activa estrategias de deshidratación.
                      </p>
                      <Field
                        label="Viaje, equipamiento, horarios y detalles del pesaje"
                        multiline
                        value={plan.logistics}
                        onChange={(v) => patch("logistics", v)}
                      />
                    </>
                  ) : (
                    <>
                      <MakingWeightInitialAssessment
                        username={username}
                        revision={latestRevision}
                        nutritionPlan={latestPublishedPlan}
                      />
                      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                        <Field
                          label="Inicio del corte"
                          type="date"
                          value={plan.startDate}
                          onChange={(v) => patch("startDate", v)}
                        />
                        <Field
                          label="Peso inicial (kg)"
                          type="number"
                          value={plan.startWeightKg}
                          onChange={(v) =>
                            patch("startWeightKg", numberOrNull(v))
                          }
                        />
                        <Field
                          label="Objetivo una semana antes (kg)"
                          type="number"
                          value={plan.weekBeforeWeightKg}
                          onChange={(v) =>
                            patch("weekBeforeWeightKg", numberOrNull(v))
                          }
                        />
                        <Field
                          label="Ritmo planificado (%/semana)"
                          type="number"
                          value={automaticRate ? suggestedRate : plan.plannedWeeklyLossPercent}
                          onChange={(v) => { setPlan((p) => ({ ...p, plannedWeeklyLossPercent: numberOrNull(v), plannedWeeklyLossAutomatic: false })); setDirty(true); }}
                        />
                      </div>
                      <div className="space-y-2 text-sm text-brand-muted">
                        <p>{automaticRate ? "Cálculo automático" : "Ajuste del nutricionista"}: diferencia respecto al peso objetivo, como porcentaje del peso actual, dividida entre las semanas hasta el pesaje.</p>
                        {suggestedRate === null ? <p>Faltan datos válidos de peso, objetivo o días restantes para calcular el ritmo.</p> : <p>Ritmo calculado: {mwFormat(suggestedRate, " %/semana")}. Es una referencia matemática que debe valorar el nutricionista.</p>}
                        {!automaticRate && <button type="button" className="text-brand-accent underline" onClick={() => patch("plannedWeeklyLossAutomatic", true)}>Usar cálculo automático</button>}
                      </div>
                      <BrandButton
                        variant="ghost"
                        disabled={!latestRevision.date}
                        onClick={() => {
                          if (latestRevision.date) {
                            setPlan((p) => ({
                              ...p,
                              startDate: latestRevision.date,
                              startWeightKg:
                                latestRevision.weight?.weightKg ?? null,
                            }));
                            setDirty(true);
                          }
                        }}
                      >
                        Usar última revisión como inicio
                      </BrandButton>
                      {props.sex === "female" && (
                        <MakingWeightCycleCalendar
                          key={competition.id}
                          value={plan.menstrual}
                          onChange={(value) => patch("menstrual", value)}
                          competition={competition}
                          referenceDate={referenceDate}
                          logs={metrics.rows}
                          revisions={revisions}
                        />
                      )}
                    </>
                  )}
                </div>
              )}
              {tab === "Protocolos" && (
                <div className="space-y-5">
                  <div className={mwCard}>
                    <h3 className="font-semibold">
                      Dieta base y comparación · Solo administrador
                    </h3>
                    <Choice
                      label="Plan nutricional vinculado"
                      value={plan.nutritionPlanId}
                      onChange={(v) => {
                        setPlan((p) => ({
                          ...p,
                          nutritionPlanId: v,
                          nutritionSnapshot: null,
                          recipes: p.recipes.map((r) => ({ ...r, mealId: "" })),
                        }));
                        setDirty(true);
                      }}
                    >
                      <option value="">
                        {latestPublishedPlan
                          ? `Último plan enviado: ${latestPublishedPlan.name}`
                          : "Sin plan base disponible"}
                      </option>
                      {nutritionPlans.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ·{" "}
                          {p.status === "published" ? "publicado" : "borrador"}{" "}
                          · v{p.versionNumber}
                        </option>
                      ))}
                    </Choice>
                    {plan.nutritionSnapshot && (
                      <p className="text-sm text-brand-muted">
                        Referencia conservada: {plan.nutritionSnapshot.name} · v
                        {plan.nutritionSnapshot.version} ·{" "}
                        {new Date(
                          plan.nutritionSnapshot.capturedAt,
                        ).toLocaleDateString("es-ES")}
                        . Se mantiene aunque cambie el plan nutricional.
                      </p>
                    )}
                    {linkedPlan && (
                      <BrandButton
                        variant="ghost"
                        onClick={() => patch("nutritionSnapshot", null)}
                      >
                        Actualizar referencia desde el plan al guardar
                      </BrandButton>
                    )}
                    <Link
                      className="inline-block text-sm text-brand-accent underline"
                      href={`/tools/nutrition-management?athlete=${encodeURIComponent(username)}`}
                    >
                      Abrir gestión nutricional de este atleta
                    </Link>
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <caption className="mb-2 text-left text-brand-muted">
                          Plan base y objetivos de cada escenario. Un guion
                          indica un valor no definido.
                        </caption>
                        <thead>
                          <tr>
                            <th className="p-2 text-left">Variable</th>
                            <th className="p-2 text-left">
                              {linkedPlan ? "Plan base" : "Sin plan base"}
                            </th>
                            {plan.scenarios.map((s) => (
                              <th key={s.id} className="p-2 text-left">
                                {s.name}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {(
                            Object.keys(nutrientLabels) as Array<
                              keyof NutrientTargets
                            >
                          ).map((k) => (
                            <tr key={k} className="border-t border-white/10">
                              <th className="p-2 text-left font-normal">
                                {nutrientLabels[k]}
                              </th>
                              <td className="p-2">
                                {mwFormat(baseTargets[k])}
                              </td>
                              {plan.scenarios.map((s) => (
                                <td key={s.id} className="p-2">
                                  {mwFormat(s.nutrients[k])}
                                  {s.nutrients[k] !== null &&
                                    baseTargets[k] !== null && (
                                      <span className="block text-xs text-brand-muted">
                                        Δ{" "}
                                        {mwFormat(
                                          s.nutrients[k]! - baseTargets[k]!,
                                        )}
                                      </span>
                                    )}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <p className="text-sm text-brand-muted">
                      Los totales del plan usan la primera opción de cada comida
                      incluida. El agua bebida se registra aparte; el sodio de
                      la sal añadida debe contemplarse en la evaluación.
                    </p>
                    <Choice
                      label="Escenario activo del corte"
                      value={plan.activeScenarioId}
                      onChange={(v) => patch("activeScenarioId", v)}
                    >
                      <option value="">Ninguno</option>
                      {plan.scenarios.map((s) => (
                        <option value={s.id} key={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </Choice>
                    <p className="text-sm text-brand-muted">Selecciona en cada escenario si puede verlo el atleta. Activarlo no lo comparte automáticamente; los demás escenarios visibles se mostrarán como alternativas.</p>
                  </div>
                  {dietEditor && (
                    <MakingWeightDietEditor
                      draft={dietEditor.draft}
                      base={dietEditor.source}
                      restrictions={restrictions}
                      onChange={(draft) =>
                        setDietEditor({ ...dietEditor, draft })
                      }
                      onSave={() => void saveScenarioDiet()}
                      onCancel={() => setDietEditor(null)}
                      saving={busy}
                      editing={dietEditor.editing}
                    />
                  )}
                  {plan.scenarios.map((scenario, index) => {
                    const change = (value: Partial<typeof scenario>) =>
                      patch(
                        "scenarios",
                        plan.scenarios.map((s, i) =>
                          i === index ? { ...s, ...value } : s,
                        ),
                      );
                    return (
                      <div key={scenario.id} className={mwCard}>
                        <Check label="Permitir que el atleta vea este escenario" checked={!!scenario.shared} onChange={(v) => change({ shared: v })} />
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <h3 className="font-semibold">{scenario.name}</h3>
                          <button
                            type="button"
                            disabled={!!dietEditor}
                            className="text-sm text-red-200"
                            onClick={() => {
                              setPlan((p) => ({
                                ...p,
                                scenarios: p.scenarios.filter(
                                  (s) => s.id !== scenario.id,
                                ),
                                activeScenarioId:
                                  p.activeScenarioId === scenario.id
                                    ? ""
                                    : p.activeScenarioId,
                                recipes: p.recipes.map((r) =>
                                  r.scenarioId === scenario.id
                                    ? { ...r, scenarioId: "", shared: false }
                                    : r,
                                ),
                              }));
                              setDirty(true);
                            }}
                          >
                            Eliminar escenario
                          </button>
                        </div>
                        <div className="grid gap-3 sm:grid-cols-3">
                          <Field
                            label="Nombre del escenario"
                            value={scenario.name}
                            onChange={(v) => change({ name: v })}
                          />
                          <Field
                            label="Desde (opcional)"
                            type="date"
                            value={scenario.startsOn}
                            onChange={(v) => change({ startsOn: v })}
                          />
                          <Field
                            label="Hasta (opcional)"
                            type="date"
                            value={scenario.endsOn}
                            onChange={(v) => change({ endsOn: v })}
                          />
                        </div>
                        <Field
                          label="Cuándo aplicar / criterio de decisión (privado)"
                          multiline
                          value={scenario.trigger}
                          onChange={(v) => change({ trigger: v })}
                        />
                        <div className="space-y-3 rounded-xl border border-brand-accent/20 p-3">
                          <Choice
                            label="Plan independiente del escenario"
                            value={scenario.nutritionPlanId ?? ""}
                            onChange={(nutritionPlanId) => {
                              const selected = nutritionPlans.find(
                                (plan) => plan.id === nutritionPlanId,
                              );
                              change({
                                nutritionPlanId,
                                ...(selected
                                  ? {
                                      nutrients: {
                                        ...scenario.nutrients,
                                        ...calculatePlanTotals(selected),
                                      },
                                    }
                                  : {}),
                              });
                            }}
                          >
                            <option value="">Sin plan asociado</option>
                            {nutritionPlans.map((plan) => (
                              <option key={plan.id} value={plan.id}>
                                {plan.name} ·{" "}
                                {plan.status === "published"
                                  ? "Publicado"
                                  : "En revisión"}
                              </option>
                            ))}
                          </Choice>
                          <div className="flex flex-wrap gap-3">
                            <BrandButton
                              variant="ghost"
                              disabled={!linkedPlan || !!dietEditor}
                              onClick={() => {
                                if (linkedPlan)
                                  setDietEditor({
                                    scenarioId: scenario.id,
                                    source: linkedPlan,
                                    draft: makeNutritionVariant(
                                      linkedPlan,
                                      `${linkedPlan.name} · ${scenario.name}`.slice(
                                        0,
                                        120,
                                      ),
                                    ),
                                    editing: false,
                                  });
                              }}
                            >
                              Crear alternativa desde la dieta base
                            </BrandButton>
                            {scenario.nutritionPlanId &&
                              nutritionPlans.find(
                                (plan) => plan.id === scenario.nutritionPlanId,
                              )?.status === "review" && (
                                <BrandButton
                                  variant="ghost"
                                  disabled={
                                    !!dietEditor ||
                                    scenario.nutritionPlanId === linkedPlan?.id
                                  }
                                  onClick={() => {
                                    const selected = nutritionPlans.find(
                                      (plan) =>
                                        plan.id === scenario.nutritionPlanId,
                                    );
                                    if (selected)
                                      setDietEditor({
                                        scenarioId: scenario.id,
                                        source: linkedPlan ?? selected,
                                        draft: structuredClone(selected),
                                        editing: true,
                                      });
                                  }}
                                >
                                  Editar dieta del escenario aquí
                                </BrandButton>
                              )}
                          </div>
                          <p className="text-xs text-brand-muted">
                            Guardar la dieta crea un plan en revisión. Marca el
                            escenario como visible para compartir sus indicaciones y recetas; el
                            plan se envía al atleta al publicarlo desde Gestión
                            nutricional.
                          </p>
                          {scenario.nutritionPlanId && (
                            <Link
                              className="text-sm text-brand-accent underline"
                              href={`/tools/nutrition-management?athlete=${encodeURIComponent(username)}&plan=${encodeURIComponent(scenario.nutritionPlanId)}`}
                            >
                              Abrir este plan en Gestión nutricional
                            </Link>
                          )}
                        </div>
                        <NutrientFields
                          value={scenario.nutrients}
                          onChange={(v) => change({ nutrients: v })}
                        />
                        <div className="grid gap-3 sm:grid-cols-2">
                          <Field
                            label="Plan de acción y ajustes (privado)"
                            multiline
                            value={scenario.action}
                            onChange={(v) => change({ action: v })}
                          />
                          <Field
                            label="Recuperación tras el pesaje (privado)"
                            multiline
                            value={scenario.recovery}
                            onChange={(v) => change({ recovery: v })}
                          />
                        </div>
                        <Field
                          label="Indicaciones que verá el atleta al compartir este escenario"
                          multiline
                          value={scenario.athleteInstructions}
                          onChange={(v) => change({ athleteInstructions: v })}
                        />
                      </div>
                    );
                  })}
                  <BrandButton
                    variant="ghost"
                    disabled={plan.scenarios.length >= 8}
                    onClick={() =>
                      patch("scenarios", [
                        ...plan.scenarios,
                        {
                          id: crypto.randomUUID(),
                          name: `Escenario ${plan.scenarios.length + 1}`,
                          trigger: "",
                          action: "",
                          recovery: "",
                          athleteInstructions: "",
                          shared: false,
                          startsOn: "",
                          endsOn: "",
                          nutrients: nutrientTargetsSchema.parse({}),
                        },
                      ])
                    }
                  >
                    <Plus className="mr-2 h-4 w-4" />
                    Añadir escenario
                  </BrandButton>
                  <Field
                    label="Notas clínicas privadas y criterios de revisión"
                    multiline
                    value={plan.privateNotes}
                    onChange={(v) => patch("privateNotes", v)}
                  />
                </div>
              )}
              {tab === "Seguimiento" && (
                <div className="space-y-5">
                  <p className="text-sm text-brand-muted">Registros y gráficas desde el inicio del corte.</p>
                  <div className={`${mwCard} overflow-x-auto`}>
                    <h3 className="font-semibold">
                      Registros del Modo Titán / Diablo
                    </h3>
                    <p className="text-sm text-brand-muted">
                      Los cambios se guardan en el seguimiento original del
                      atleta.
                    </p>
                    <table className="w-full whitespace-nowrap text-sm">
                      <thead>
                        <tr>
                          {[
                            "Fecha",
                            ...dailyFields.map(([, label]) => label),
                            "Entreno",
                            "Doble sesión",
                            "Acción",
                          ].map((label) => (
                            <th key={label} className="p-2 text-left">
                              {label}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {[...chartRows].reverse().map((r) => (
                          <tr
                            key={r.fecha}
                            className="border-t border-white/10"
                          >
                            <td className="p-2">{r.fecha}</td>
                            {dailyFields.map(([key]) => (
                              <td key={key} className="p-2">
                                {key === "pesoAyunasKg" || key === "pesoNocturnoKg"
                                  ? <WeightEvolution row={r} field={key} rows={metrics.rows} target={target} />
                                  : Number.isFinite(r[key]) ? mwFormat(r[key]) : "-"}
                              </td>
                            ))}
                            <td className="p-2">
                              {r.tuvoEntreno ? "Sí" : "No"}
                            </td>
                            <td className="p-2">
                              {r.dobleSesion ? "Sí" : "No"}
                            </td>
                            <td className="p-2">
                              <button
                                className="text-brand-accent underline"
                                disabled={!!dailyDraft}
                                onClick={() => {
                                  setDailyDraft(r);
                                  setDailyChanges({});
                                }}
                              >
                                Editar
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {!chartRows.length && (
                      <p className="text-brand-muted">
                        Sin registros en este periodo.
                      </p>
                    )}
                  </div>
                  <MakingWeightTrackingCharts rows={chartRows} />
                  {dailyDraft && (
                    <div className={mwCard}>
                      <h4 className="font-semibold">
                        Editar seguimiento del {dailyDraft.fecha}
                      </h4>
                      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                        {dailyFields.map(([key, label]) => (
                          <Field
                            key={key}
                            label={label}
                            type="number"
                            value={
                              key in dailyChanges
                                ? (dailyChanges[key] as number | null)
                                : dailyDraft[key]
                            }
                            onChange={(v) =>
                              setDailyChanges((c) => ({
                                ...c,
                                [key]: numberOrNull(v),
                              }))
                            }
                          />
                        ))}
                      </div>
                      <div className="flex gap-4">
                        <Check
                          label="Entrenó"
                          checked={
                            (dailyChanges.tuvoEntreno as boolean) ??
                            dailyDraft.tuvoEntreno
                          }
                          onChange={(v) =>
                            setDailyChanges((c) => ({ ...c, tuvoEntreno: v }))
                          }
                        />
                        <Check
                          label="Doble sesión"
                          checked={
                            (dailyChanges.dobleSesion as boolean) ??
                            dailyDraft.dobleSesion
                          }
                          onChange={(v) =>
                            setDailyChanges((c) => ({ ...c, dobleSesion: v }))
                          }
                        />
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <BrandButton
                          onClick={() =>
                            void run(async () => {
                              await request(url, "PATCH", {
                                kind: "daily",
                                date: dailyDraft.fecha,
                                changes: dailyChanges,
                              });
                              const data = await request(profileUrl);
                              props.onDataChange(data.profile);
                              setDailyDraft(null);
                              toast.success("Registro corregido");
                            })
                          }
                        >
                          Guardar registro
                        </BrandButton>
                        <BrandButton
                          variant="ghost"
                          onClick={() => setDailyDraft(null)}
                        >
                          Cancelar edición
                        </BrandButton>
                      </div>
                    </div>
                  )}
                  <details className={mwCard}>
                    <summary className="cursor-pointer font-semibold">
                      Revisiones del atleta · editar respuestas
                    </summary>
                    <p className="text-sm text-brand-muted">
                      Se conserva la fecha y la pregunta original. Las fotos no
                      se editan aquí.
                    </p>
                    {revisions
                      .filter((r) => !r.imageUrl)
                      .map((r, i) => (
                        <div
                          key={`${r.fecha}-${i}`}
                          className="border-t border-white/10 pt-3"
                        >
                          <p className="text-sm text-brand-muted">
                            {r.fecha} · {r.pregunta}
                          </p>
                          <p className="whitespace-pre-wrap text-sm">
                            {r.respuesta}
                          </p>
                          <button
                            disabled={!!revisionDraft}
                            className="mt-1 text-sm text-brand-accent underline"
                            onClick={() =>
                              setRevisionDraft({ row: r, answer: r.respuesta })
                            }
                          >
                            Editar respuesta
                          </button>
                        </div>
                      ))}
                  </details>
                  {revisionDraft && (
                    <div className={mwCard}>
                      <Field
                        label={`${revisionDraft.row.fecha} · ${revisionDraft.row.pregunta}`}
                        multiline
                        value={revisionDraft.answer}
                        onChange={(v) =>
                          setRevisionDraft({ ...revisionDraft, answer: v })
                        }
                      />
                      <div className="flex flex-wrap gap-2">
                        <BrandButton
                          onClick={() =>
                            void run(async () => {
                              await request(url, "PATCH", {
                                kind: "revision",
                                date: revisionDraft.row.fecha,
                                question: revisionDraft.row.pregunta,
                                answer: revisionDraft.answer,
                                expectedAnswer: revisionDraft.row.respuesta,
                              });
                              const data = await request(profileUrl);
                              props.onDataChange(data.profile);
                              setRevisionDraft(null);
                              toast.success("Revisión corregida");
                            })
                          }
                        >
                          Guardar respuesta
                        </BrandButton>
                        <BrandButton
                          variant="ghost"
                          onClick={() => setRevisionDraft(null)}
                        >
                          Cancelar edición
                        </BrandButton>
                      </div>
                    </div>
                  )}
                </div>
              )}
              {tab === "Recetario" && (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-sm text-brand-muted">Exporta todas las recetas, incluidos los cambios sin guardar.</p>
                    <BrandButton variant="ghost" disabled={busy || !plan.recipes.length} onClick={() => void exportRecipes()}>
                      <Download aria-hidden="true" className="mr-2 h-4 w-4" />
                      Exportar recetario a PDF
                    </BrandButton>
                  </div>
                  <p className="text-sm text-brand-muted">
                    Crea recetas a partir de las comidas del plan vinculado o
                    introduce los ingredientes. Solo se comparten las recetas
                    marcadas y asociadas a escenarios visibles para el atleta.
                  </p>
                  {restrictions.length > 0 && (
                    <div className="rounded-xl border border-amber-300/30 p-3 text-sm">
                      Restricciones del atleta:{" "}
                      {restrictions.map((r) => r.label).join(" · ")}. Revisa
                      ingredientes y cantidades antes de compartir.
                    </div>
                  )}
                  {plan.recipes.map((recipe, index) => {
                    const change = (v: Partial<typeof recipe>) =>
                      patch(
                        "recipes",
                        plan.recipes.map((r, i) =>
                          i === index ? { ...r, ...v } : r,
                        ),
                      );
                    return (
                      <div key={recipe.id} className={mwCard}>
                        <div className="space-y-2">
                          {recipe.imageFileId && <Image unoptimized src={`/api/tools/making-weight-images/${recipe.imageFileId}`} alt={`Plato: ${recipe.name}`} width={600} height={400} className="max-h-64 w-full rounded-xl object-contain" />}
                          <label className="block text-sm text-brand-muted">Imagen del plato<input type="file" accept="image/jpeg,image/png,image/webp" className="mt-2 block w-full text-sm" onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) void attachRecipeImage(recipe.id, file); }} /></label>
                          <p className="text-xs text-brand-muted">JPG, PNG o WebP · hasta 5 MB. Guarda el protocolo para conservar la imagen en la receta.</p>
                          {recipe.imageFileId && <button type="button" className="text-sm text-red-200" onClick={() => change({ imageFileId: undefined })}>Quitar imagen</button>}
                        </div>
                        <div className="grid gap-3 sm:grid-cols-2">
                          <Field
                            label="Nombre de la receta"
                            value={recipe.name}
                            onChange={(v) => change({ name: v })}
                          />
                          <Choice
                            label="Escenario"
                            value={recipe.scenarioId}
                            onChange={(v) => change({ scenarioId: v })}
                          >
                            <option value="">Todos</option>
                            {plan.scenarios.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.name}
                              </option>
                            ))}
                          </Choice>
                        </div>
                        <Choice
                          label="Usar una comida del plan vinculado"
                          value={recipe.mealId}
                          onChange={(id) => {
                            const meal = linkedPlan?.meals.find(
                              (m) => m.id === id,
                            );
                            change({
                              mealId: id,
                              ...(meal
                                ? {
                                    name: meal.name,
                                    ingredients: meal.entries
                                      .map(
                                        (e) =>
                                          `${e.foodName}: ${e.quantityG} ${e.quantityUnit} (opción ${e.mealOption || 1})`,
                                      )
                                      .join("\n"),
                                  }
                                : {}),
                            });
                          }}
                        >
                          <option value="">Ingredientes manuales</option>
                          {linkedPlan?.meals
                            .filter((m) => m.included)
                            .map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.name}
                              </option>
                            ))}
                        </Choice>
                        <Field
                          label="Ingredientes, cantidades y opciones"
                          multiline
                          value={recipe.ingredients}
                          onChange={(v) => change({ ingredients: v })}
                        />
                        <Field
                          label="Preparación y recomendaciones de tolerancia"
                          multiline
                          value={recipe.preparation}
                          onChange={(v) => change({ preparation: v })}
                        />
                        <Check
                          label="Compartir esta receta con el atleta"
                          checked={recipe.shared}
                          onChange={(v) => change({ shared: v })}
                        />
                        <button
                          className="text-sm text-red-200"
                          onClick={() =>
                            patch(
                              "recipes",
                              plan.recipes.filter((r) => r.id !== recipe.id),
                            )
                          }
                        >
                          Eliminar receta
                        </button>
                      </div>
                    );
                  })}
                  <BrandButton
                    variant="ghost"
                    disabled={plan.recipes.length >= 16}
                    onClick={() =>
                      patch("recipes", [
                        ...plan.recipes,
                        {
                          id: crypto.randomUUID(),
                          name: `Receta ${plan.recipes.length + 1}`,
                          scenarioId: plan.activeScenarioId,
                          mealId: "",
                          ingredients: "",
                          preparation: "",
                          shared: false,
                        },
                      ])
                    }
                  >
                    <Plus className="mr-2 h-4 w-4" />
                    Añadir receta
                  </BrandButton>
                </div>
              )}
              <div className="sticky bottom-3 z-10 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/15 bg-[#151515] p-3 shadow-xl">
                <p className="text-sm text-brand-muted">
                  {dirty
                    ? "Protocolo con cambios pendientes"
                    : saved
                      ? `Guardado ${new Date(saved.updatedAt).toLocaleString("es-ES")}`
                      : "Protocolo aún sin guardar"}
                </p>
                <div className="flex flex-wrap gap-2">
                  {dirty && (
                    <BrandButton
                      variant="ghost"
                      disabled={!!dietEditor}
                      onClick={() => {
                        setPlan(
                          saved?.plan ?? emptyMakingWeightPlan(selectedId),
                        );
                        setDirty(false);
                      }}
                    >
                      Descartar protocolo
                    </BrandButton>
                  )}
                  <BrandButton
                    disabled={!!dietEditor || (!dirty && !!saved)}
                    onClick={() => void savePlan()}
                  >
                    <Save className="mr-2 h-4 w-4" />
                    {busy ? "Guardando…" : "Guardar protocolo"}
                  </BrandButton>
                </div>
              </div>
            </>
          )
        )}
      </fieldset>
    </section>
  );
}
