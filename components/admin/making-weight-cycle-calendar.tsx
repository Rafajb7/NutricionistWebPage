"use client";

import { useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, CircleAlert, Info, Droplets, Flag, Scale } from "lucide-react";
import { Choice, Field, mwFormat, numberOrNull } from "@/components/making-weight-fields";
import { cycleCompetitionWindow, cycleDateOffset, cycleMonthDays, cyclePhases, estimateCycleDay, type CyclePhase, type MenstrualTracking } from "@/lib/making-weight-cycle";
import type { CompetitionCalendarEvent } from "@/lib/google/calendar";
import type { PeakModeDailyLogRow } from "@/lib/google/sheets";
import type { RevisionEntry } from "@/lib/google/types";

const colors: Record<CyclePhase, string> = {
  menstruation: "border-rose-300/30 bg-rose-400/15 text-rose-100",
  follicular: "border-teal-300/30 bg-teal-400/15 text-teal-100",
  ovulatory: "border-violet-300/30 bg-violet-400/15 text-violet-100",
  luteal: "border-sky-300/30 bg-sky-400/15 text-sky-100",
  unknown: "border-white/10 bg-white/5 text-brand-muted",
};
const dateLabel = (date: string) => date ? date.split("-").reverse().join("/") : "Sin fecha";
const monthLabel = (month: string) => new Date(`${month}-01T12:00:00Z`).toLocaleDateString("es-ES", { month: "long", year: "numeric", timeZone: "UTC" });
const control = "rounded-lg border border-white/15 px-3 py-2 text-sm hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-accent";

type Props = {
  value: MenstrualTracking;
  onChange: (value: MenstrualTracking) => void;
  competition: CompetitionCalendarEvent;
  referenceDate: string;
  logs: PeakModeDailyLogRow[];
  revisions: RevisionEntry[];
};

export function MakingWeightCycleCalendar({ value, onChange, competition, referenceDate, logs, revisions }: Props) {
  const [month, setMonth] = useState(competition.date.slice(0, 7));
  const [selected, setSelected] = useState(competition.weighInDate || competition.date);
  const patch = <K extends keyof MenstrualTracking>(key: K, next: MenstrualTracking[K]) => onChange({ ...value, [key]: next });
  const window = cycleCompetitionWindow(value, competition.date, competition.weighInDate || competition.date, referenceDate);
  const selectedDay = estimateCycleDay(value, selected, referenceDate);
  const observations = value.history.filter((entry) => entry.date === selected);
  const log = logs.find((entry) => entry.fecha === selected);
  const weight = (key: "pesoAyunasKg" | "pesoNocturnoKg") => log && !log.missingFields?.includes(key) && Number.isFinite(log[key]) && log[key] > 0 ? mwFormat(log[key], " kg") : "Sin registro";
  const chooseDay = (date: string) => { setSelected(date); setMonth(date.slice(0, 7)); };
  function moveMonth(offset: number) {
    const first = new Date(`${month}-01T00:00:00Z`);
    first.setUTCMonth(first.getUTCMonth() + offset);
    setMonth(first.toISOString().slice(0, 7));
  }
  const critical = (date: string) => date >= cycleDateOffset(competition.date, -7) && date < competition.date;
  const summary = window.issue || (window.uncertain
    ? "Parte de las fechas clave queda fuera de la estimación. Actualiza los datos antes de interpretar el peso de esa semana."
    : window.attentionDates.length
      ? "La semana de competición o el pesaje coincide con días premenstruales o de inicio del sangrado estimados. Puede haber más peso por líquido: revisa la tendencia y los síntomas antes de ajustar el corte."
      : "No se estima coincidencia con los días premenstruales o de inicio del sangrado en las fechas clave. Esto no descarta retención ni garantiza dar el peso.");
  const AttentionIcon = window.issue || window.uncertain || window.attentionDates.length ? CircleAlert : Info;

  return (
    <section aria-label="Calendario del ciclo menstrual" className="space-y-5 rounded-2xl border border-white/15 bg-black/20 p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <CalendarDays className="mt-1 h-5 w-5 shrink-0 text-brand-accent" aria-hidden="true" />
        <div>
          <h4 className="text-lg font-semibold">Ciclo menstrual y corte de peso</h4>
          <p className="text-sm text-brand-muted">Calendario orientativo para el nutricionista · las fases y sus fechas no están confirmadas.</p>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Choice label="Seguimiento del ciclo" value={value.status} onChange={(v) => patch("status", v as MenstrualTracking["status"])}>
          <option value="unknown">Por confirmar</option><option value="tracking">En seguimiento</option><option value="not_applicable">No aplica</option>
        </Choice>
        <Choice label="Regularidad del ciclo" value={value.regularity} onChange={(v) => patch("regularity", v as MenstrualTracking["regularity"])}>
          <option value="unknown">Por confirmar</option><option value="regular">Regular</option><option value="irregular">Irregular</option><option value="absent">Sin menstruación actual</option>
        </Choice>

        <Field label="Inicio de última menstruación" type="date" value={value.lastPeriodDate} onChange={(v) => patch("lastPeriodDate", v)} />
        <Field label="Duración habitual del ciclo (días)" type="number" min={15} max={90} value={value.cycleLengthDays} onChange={(v) => patch("cycleLengthDays", numberOrNull(v))} />
      </div>

      <p className="text-xs text-brand-muted">Se marca el inicio de menstruación en el día 1. La fase folicular puede incluir días de sangrado; no se estima su fecha de fin.</p>

      <div className="space-y-3 rounded-xl border border-amber-300/40 bg-amber-300/5 p-4" aria-label="Semana de competición y ciclo">
        <h5 className="font-semibold text-amber-100">Atención a la semana previa · {dateLabel(cycleDateOffset(competition.date, -7))} – {dateLabel(competition.date)}</h5>
        <div role="status" className="flex items-start gap-2 text-sm">
          <AttentionIcon className="mt-0.5 h-5 w-5 shrink-0 text-amber-200" aria-hidden="true" />
          <div className="space-y-2">
            <p className="font-medium">{window.attentionDates.length ? "Posible retención en fechas clave" : window.issue || window.uncertain ? "Estimación no disponible o incompleta" : "Interpretar junto al seguimiento real"}</p>
            <p>{summary}</p>
            {window.attentionDates.length > 0 && <p className="text-amber-100">Fechas a vigilar: {window.attentionDates.map(dateLabel).join(" · ")}</p>}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-8">
          {window.days.map((day, i) => <button key={day.date} type="button" onClick={() => chooseDay(day.date)} aria-pressed={selected === day.date} className={`min-w-0 space-y-1 rounded-lg border p-2 text-left text-xs ${colors[day.phase]} ${selected === day.date ? "ring-2 ring-brand-accent" : ""}`}>
            <span className="block font-semibold">{i === 7 ? "Competición" : `D-${7 - i}`}</span>
            <span className="block">{dateLabel(day.date).slice(0, 5)}</span>
            <span className="block">{cyclePhases[day.phase].short}</span>
            {day.date === (competition.weighInDate || competition.date) && <span className="block font-semibold text-brand-accent">Pesaje</span>}
            {day.possibleRetention && <span className="flex items-center gap-1 text-amber-200"><Droplets size={12} aria-hidden="true" />Vigilar</span>}
          </button>)}
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          <p className="flex items-center gap-2"><Scale size={16} aria-hidden="true" /><strong>Pesaje {dateLabel(window.weighIn.date)}</strong> · {cyclePhases[window.weighIn.phase].label}</p>
          <p className="flex items-center gap-2"><Flag size={16} aria-hidden="true" />Competición {dateLabel(competition.date)}</p>
        </div>
        <p className="text-xs text-brand-muted">El posible líquido retenido sigue contando en el pesaje oficial. Este aviso no resta kilos al peso registrado ni cambia el plan nutricional.</p>
      </div>

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button type="button" className={control} aria-label="Mes anterior" onClick={() => moveMonth(-1)}><ChevronLeft size={18} /></button>
            <h5 className="min-w-32 text-center font-semibold capitalize" aria-live="polite">{monthLabel(month)}</h5>
            <button type="button" className={control} aria-label="Mes siguiente" onClick={() => moveMonth(1)}><ChevronRight size={18} /></button>
          </div>
          <button type="button" className={control} onClick={() => chooseDay(competition.weighInDate || competition.date)}>Ir al pesaje</button>
        </div>
        <div className="flex flex-wrap gap-2 text-xs" aria-label="Leyenda de fases estimadas">
          {Object.entries(cyclePhases).map(([key, phase]) => <span key={key} className={`rounded-md border px-2 py-1 ${colors[key as CyclePhase]}`}>{phase.label}</span>)}
        </div>
        <p className="text-xs text-brand-muted">Borde amarillo: siete días previos · gota: posible retención · punto: observación guardada. La menstruación forma parte de la fase folicular; se distingue para facilitar la lectura.</p>
        <div className="grid grid-cols-7 gap-1 sm:gap-2" aria-label={`Calendario de ${monthLabel(month)}`}>
          {["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"].map((day) => <span key={day} className="pb-1 text-center text-xs text-brand-muted">{day}</span>)}
          {cycleMonthDays(month).map((date) => {
            const day = estimateCycleDay(value, date, referenceDate);
            const hasObservation = value.history.some((entry) => entry.date === date);
            const weighIn = date === (competition.weighInDate || competition.date);
            const competing = date === competition.date;
            const label = `${dateLabel(date)}. ${cyclePhases[day.phase].label}${day.cycleDay ? `, día ${day.cycleDay} del ciclo estimado` : ""}${critical(date) ? ". Semana previa" : ""}${weighIn ? ". Pesaje" : ""}${competing ? ". Competición" : ""}${day.possibleRetention ? ". Posible retención" : ""}${day.reportedStart ? ". Inicio de sangrado comunicado" : ""}${hasObservation ? ". Hay observaciones" : ""}`;
            return <button key={date} type="button" title={label} aria-label={label} aria-pressed={selected === date} onClick={() => chooseDay(date)} style={critical(date) ? { borderColor: "#fcd34d", borderTopWidth: 4 } : undefined} className={`relative min-h-24 min-w-0 rounded-lg border p-1 text-left sm:p-2 ${colors[day.phase]} ${selected === date ? "ring-2 ring-white" : ""} ${date.slice(0, 7) !== month ? "opacity-50" : ""}`}>
              <span className="flex items-center justify-between gap-1"><span className="text-sm font-semibold">{Number(date.slice(8))}</span>{day.possibleRetention && <Droplets size={13} className="shrink-0 text-amber-200" aria-hidden="true" />}</span>
              <span className="mt-1 block truncate text-[10px] sm:text-xs">{cyclePhases[day.phase].short}</span>
              {day.cycleDay && <span className="hidden text-[10px] sm:block">Día {day.cycleDay}</span>}
              {day.reportedStart && <span className="block text-[10px]">Inicio</span>}
              {weighIn && <span className="block text-[10px] font-bold text-brand-accent">Pesaje</span>}
              {competing && <span className="block text-[10px] font-bold text-brand-accent">Comp.</span>}
              {hasObservation && <span aria-hidden="true" className="absolute bottom-1 right-1 h-1.5 w-1.5 rounded-full bg-white" />}
            </button>;
          })}
        </div>
      </div>

      <div className="space-y-2 rounded-xl border border-white/15 bg-white/5 p-4" aria-label="Detalle del día seleccionado" aria-live="polite">
        <h5 className="font-semibold">{dateLabel(selected)} · {cyclePhases[selectedDay.phase].label}{selectedDay.phase !== "unknown" && " (estimada)"}</h5>
        <p className="text-sm">{cyclePhases[selectedDay.phase].impact}</p>
        {selectedDay.reportedStart && <p className="text-sm text-rose-100">Inicio de sangrado comunicado por la atleta.</p>}
        {selectedDay.projectedCycles > 0 && <p className="text-xs text-amber-100">Proyección de un ciclo posterior, aún no registrado. Actualízala cuando comience el siguiente sangrado.</p>}
        {selectedDay.phase === "unknown" && !window.issue && <p className="text-xs text-brand-muted">No se estiman fechas anteriores al inicio comunicado ni más de tres ciclos desde ese inicio.</p>}
        <p className="text-sm text-brand-muted">Peso registrado · Ayunas: {weight("pesoAyunasKg")} · Noche: {weight("pesoNocturnoKg")}</p>
        {observations.map((entry, i) => <p key={i} className="whitespace-pre-wrap text-sm">Observación: {entry.phase}{entry.phase && " · "}{entry.response}</p>)}
      </div>

      <details className="space-y-3 rounded-xl border border-white/10 p-3">
        <summary className="cursor-pointer text-sm font-medium">Respuesta individual y observaciones ({value.history.length})</summary>
        <Field label="Fase comunicada por la atleta" value={value.phase} onChange={(v) => patch("phase", v)} />
        <p className="text-xs text-brand-muted">La fase comunicada se conserva como nota; no confirma ni sustituye las fases estimadas del calendario.</p>
        <Field label="Síntomas y respuesta del peso" multiline value={value.notes} onChange={(v) => patch("notes", v)} />
        {value.history.map((entry, i) => <div key={i} className="grid gap-3 rounded-lg bg-white/5 p-3 sm:grid-cols-2">
          <Field label="Fecha de observación" type="date" value={entry.date} onChange={(v) => patch("history", value.history.map((r, j) => i === j ? { ...r, date: v } : r))} />
          <Field label="Fase observada o comunicada" value={entry.phase} onChange={(v) => patch("history", value.history.map((r, j) => i === j ? { ...r, phase: v } : r))} />
          <Field label="Respuesta observada" multiline value={entry.response} onChange={(v) => patch("history", value.history.map((r, j) => i === j ? { ...r, response: v } : r))} />
          <button type="button" className="text-sm text-red-200" onClick={() => patch("history", value.history.filter((_, j) => i !== j))}>Quitar observación</button>
        </div>)}
        <button type="button" className={control} disabled={value.history.length >= 12} onClick={() => patch("history", [...value.history, { date: selected, phase: "", response: "" }])}>Añadir observación del día seleccionado</button>
        {revisions.filter((r) => /ciclo|menstrual/i.test(r.pregunta)).slice(0, 4).map((r, i) => <p key={i} className="whitespace-pre-wrap text-sm text-brand-muted">Revisión · {r.fecha}: {r.respuesta}</p>)}
      </details>

      <details className="text-xs text-brand-muted">
        <summary className="cursor-pointer">Cómo interpretar este calendario</summary>
        <div className="mt-3 space-y-2">
          <p>Orientación por fechas, no medición hormonal. Se aproxima la ovulación a la duración del ciclo menos 14 días, con una ventana de ±1 día. Esta ventana no representa un intervalo de certeza: la ovulación real puede quedar fuera. Las fases pueden desplazarse incluso en ciclos regulares.</p>
          <p>Se señalan los últimos siete días del ciclo estimado y los dos primeros del sangrado para prestar atención al peso. Es un recordatorio de revisión, no una predicción de retención. No se asigna un aumento fijo de kilos, un día de peso mínimo ni un descenso garantizado desde el tercer día.</p>
          <p>Compara pesos en las mismas condiciones, síntomas y antecedentes. No aumentes el déficit ni la deshidratación únicamente por esta estimación. Los datos se guardan con «Guardar protocolo» y permanecen en la vista del nutricionista.</p>
          <p>Fuentes: <a className="underline" href="https://pubmed.ncbi.nlm.nih.gov/37395124/" target="_blank" rel="noreferrer">Peso y agua corporal (2023)</a> · <a className="underline" href="https://pmc.ncbi.nlm.nih.gov/articles/PMC3154522/" target="_blank" rel="noreferrer">Retención percibida durante el ciclo (2011)</a> · <a className="underline" href="https://pmc.ncbi.nlm.nih.gov/articles/PMC12458775/" target="_blank" rel="noreferrer">Consenso de seguimiento menstrual en deporte (2025)</a> · <a className="underline" href="https://www.ncbi.nlm.nih.gov/books/NBK279054/" target="_blank" rel="noreferrer">Fases del ciclo menstrual</a>.</p>
        </div>
      </details>
    </section>
  );
}
