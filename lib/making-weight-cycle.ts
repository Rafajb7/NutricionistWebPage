import type { MakingWeightPlan } from "@/lib/making-weight-plan";
import { daysUntilDate } from "@/lib/making-weight";

export type MenstrualTracking = MakingWeightPlan["menstrual"];
export type CyclePhase = "menstruation" | "follicular" | "ovulatory" | "luteal" | "unknown";
export const cyclePhases: Record<CyclePhase, { label: string; short: string; impact: string }> = {
  menstruation: { label: "Inicio de menstruación", short: "Inicio", impact: "Puede persistir la retención de líquido, especialmente al inicio del sangrado. Su descenso posterior varía; una subida puntual no demuestra ganancia de grasa." },
  follicular: { label: "Fase folicular", short: "Folicular", impact: "Puede incluir días de sangrado; no se estima cuándo termina. Comprueba la evolución del peso y los síntomas individuales: esta fase no garantiza dar el peso." },
  ovulatory: { label: "Ventana ovulatoria estimada", short: "Ovulat.", impact: "Puede haber hinchazón transitoria. El calendario no confirma la ovulación ni permite predecir cuántos kilos cambiará el peso." },
  luteal: { label: "Fase lútea", short: "Lútea", impact: "En los días previos al sangrado pueden aparecer retención de líquido, cambios de apetito o molestias digestivas. Contrasta los síntomas con el peso y los antecedentes de la atleta." },
  unknown: { label: "Sin estimación de fase", short: "Sin fase", impact: "Interpreta el peso con los registros y síntomas reales. No se puede atribuir una fluctuación al ciclo con estos datos." },
};

export function cycleDateOffset(date: string, days: number) {
  if (daysUntilDate(date, date) !== 0) return "";
  const parsed = new Date(`${date}T00:00:00Z`);
  parsed.setUTCDate(parsed.getUTCDate() + days);
  return parsed.toISOString().slice(0, 10);
}

export function cycleEstimationIssue(cycle: MenstrualTracking, referenceDate: string): string | null {
  if (cycle.status === "not_applicable") return "Seguimiento del ciclo marcado como no aplicable.";
  if (cycle.status !== "tracking") return "Activa el seguimiento y completa los datos para ver la orientación del calendario.";
  if (cycle.regularity === "absent") return "Sin menstruación actual: no se proyectan fases. Valora la causa y la disponibilidad energética antes de intensificar el corte.";
  if (cycle.regularity === "irregular") return "Con ciclos irregulares las fechas no permiten proyectar fases con suficiente fiabilidad. Usa los síntomas y observaciones registrados.";
  if (cycle.regularity !== "regular") return "Confirma la regularidad del ciclo antes de estimar las fases.";
  const elapsed = daysUntilDate(referenceDate, cycle.lastPeriodDate);
  if (elapsed === null || elapsed < 0) return "Indica un inicio de menstruación válido, anterior o igual a la fecha analizada.";
  if (!cycle.cycleLengthDays) return "Completa la duración habitual del ciclo; no se presupone un ciclo de 28 días.";
  if (!Number.isInteger(cycle.cycleLengthDays)) return "Revisa la duración del ciclo: utiliza días enteros.";
  // Deliberately limited calendar model. This does not classify the athlete's health.
  if (cycle.cycleLengthDays < 21 || cycle.cycleLengthDays > 35) return "Esta orientación utiliza ciclos de 21 a 35 días. Conserva los registros y valora individualmente este patrón.";
  if (elapsed > cycle.cycleLengthDays + 7) return "Actualiza el inicio de la última menstruación: la fecha registrada está desactualizada para proyectar el ciclo.";
  return null;
}

export type CycleDay = {
  date: string;
  phase: CyclePhase;
  cycleDay: number | null;
  possibleRetention: boolean;
  reportedStart: boolean;
  projectedCycles: number;
};

export function estimateCycleDay(cycle: MenstrualTracking, date: string, referenceDate: string): CycleDay {
  const result: CycleDay = { date, phase: "unknown", cycleDay: null, possibleRetention: false, reportedStart: date === cycle.lastPeriodDate, projectedCycles: 0 };
  if (cycleEstimationIssue(cycle, referenceDate)) return result;
  const elapsed = daysUntilDate(date, cycle.lastPeriodDate);
  const length = cycle.cycleLengthDays!;
  // Never extrapolate backwards or indefinitely from one reported period.
  if (elapsed === null || elapsed < 0 || elapsed >= length * 3) return result;
  const day = elapsed % length + 1;
  const ovulation = length - 14;
  // Only mark the onset; no bleeding end date is inferred or required.
  const phase: CyclePhase = day === 1 ? "menstruation"
    : day < ovulation - 1 ? "follicular"
    : day <= ovulation + 1 ? "ovulatory" : "luteal";
  return { ...result, phase, cycleDay: day, projectedCycles: Math.floor(elapsed / length),
    possibleRetention: day <= 2 || (phase === "luteal" && day > length - 7) };
}

export function cycleCompetitionWindow(cycle: MenstrualTracking, competitionDate: string, weighInDate: string, referenceDate: string) {
  const days = Array.from({ length: 8 }, (_, i) => estimateCycleDay(cycle, cycleDateOffset(competitionDate, i - 7), referenceDate));
  const weighIn = estimateCycleDay(cycle, weighInDate || competitionDate, referenceDate);
  const attentionDates = [...new Set([...days, weighIn].filter((d) => d.possibleRetention).map((d) => d.date))].sort();
  return { days, weighIn, attentionDates, uncertain: [...days, weighIn].some((d) => d.phase === "unknown"), issue: cycleEstimationIssue(cycle, referenceDate) };
}

export function cycleMonthDays(month: string) {
  const first = `${month}-01`;
  if (daysUntilDate(first, first) !== 0) return [];
  const weekday = (new Date(`${first}T00:00:00Z`).getUTCDay() + 6) % 7;
  return Array.from({ length: 42 }, (_, i) => cycleDateOffset(first, i - weekday));
}
