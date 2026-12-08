"use client";

import Link from "next/link";
import { ArrowUpRight, Beef, Droplets, Flame, Wheat, CalendarDays, CircleCheck, TriangleAlert, CircleAlert } from "lucide-react";
import {
  Metric,
  WeightChart,
  mwCard,
  mwFormat,
} from "@/components/making-weight-fields";
import { calculateMakingWeightStatus, daysUntilDate } from "@/lib/making-weight";
import {
  makingWeightMetrics,
  type MakingWeightPlan,
} from "@/lib/making-weight-plan";
import { calculatePlanTotals } from "@/lib/nutrition/calculations";
import type { NutritionPlanFull } from "@/lib/nutrition/types";
import type { CompetitionCalendarEvent } from "@/lib/google/calendar";

export function MakingWeightSummary({
  username,
  today,
  referenceDate,
  competition,
  plan,
  metrics,
  current,
  nutritionPlans,
}: {
  username: string;
  today: string;
  referenceDate: string;
  competition: CompetitionCalendarEvent;
  plan: MakingWeightPlan;
  metrics: ReturnType<typeof makingWeightMetrics>;
  current: { weightKg: number; date: string } | null;
  nutritionPlans: NutritionPlanFull[];
}) {
  const firstMorning = metrics.rows.find((row) => row.pesoAyunasKg > 0);
  const startWeight = plan.startWeightKg ?? firstMorning?.pesoAyunasKg;
  const startDate = plan.startWeightKg ? plan.startDate : firstMorning?.fecha;
  const gap =
    current && competition.targetWeightKg
      ? current.weightKg - competition.targetWeightKg
      : null;
  const days = daysUntilDate(competition.date, today);
  const latestPlan = [...nutritionPlans].sort((a, b) =>
    (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt),
  )[0];
  const totals = latestPlan ? calculatePlanTotals(latestPlan) : null;
  const nutritionUrl = `/tools/nutrition-management?athlete=${encodeURIComponent(username)}`;
  const status = calculateMakingWeightStatus({ competition, currentWeightKg: current?.weightKg ?? null, fromDate: referenceDate });
  const age = current ? daysUntilDate(referenceDate, current.date) : null;
  const unavailable = age === null || age < 0 || age > 2 || status.cutRatioPercent === null || status.daysUntilWeighIn === null;
  const danger = !unavailable && (status.risk === "critical" || (status.daysUntilWeighIn! <= 0 && gap !== null && gap > 0));
  const attention = unavailable || status.risk === "moderate";
  const StatusIcon = danger ? CircleAlert : attention ? TriangleAlert : CircleCheck;
  const statusColor = danger ? "text-red-400 border-red-400/30 bg-red-400/5" : attention
    ? "text-amber-300 border-amber-300/30 bg-amber-300/5" : "text-emerald-400 border-emerald-400/30 bg-emerald-400/5";
  const statusLabel = danger ? "Objetivo en peligro" : attention ? "Prestar atención" : "Según lo previsto";
  const statusReason = unavailable
    ? age !== null && age > 2 ? `Último peso del ${current!.date}. Actualiza el registro para valorar la evolución.` : "Faltan datos actuales de peso, categoría o pesaje."
    : gap !== null && gap <= 0 ? "El último peso está dentro del límite de categoría."
    : `${mwFormat(gap, " kg")} por encima de categoría · ${status.daysUntilWeighIn} días hasta el pesaje.`;

  return (
    <div className="space-y-5">
      {referenceDate !== today && (
        <p className="text-sm text-brand-muted">
          Histórico a fecha del pesaje: {referenceDate}.
        </p>
      )}
      <div className="grid items-start gap-4 lg:grid-cols-3">
        <aside className={`${mwCard} min-w-0 lg:col-span-1`} aria-label="Resumen de competición">
          <div className="flex items-center gap-2 text-brand-accent">
            <CalendarDays aria-hidden="true" className="h-5 w-5 shrink-0" />
            <h3 className="font-semibold">{competition.title}</h3>
          </div>
          <dl className="space-y-3 text-sm">
            {[
              ["Competición", competition.date],
              ["Pesaje", `${competition.weighInDate || competition.date}${competition.weighInTime ? ` · ${competition.weighInTime}` : ""}`],
              ["Categoría", [plan.category, competition.targetWeightKg ? `Límite ${mwFormat(competition.targetWeightKg, " kg")}` : "Por definir"].filter(Boolean).join(" · ")],
              ["Lugar", competition.location || "Por confirmar"],
              ["Federación", plan.federation],
              ["Recuperación", plan.recoveryHours !== null ? mwFormat(plan.recoveryHours, " h") : ""],
            ].filter(([, value]) => value).map(([label, value]) => <div key={label}>
              <dt className="text-brand-muted">{label}</dt><dd className="mt-0.5 break-words">{value}</dd>
            </div>)}
          </dl>
          <div className="flex flex-wrap gap-2 text-xs text-brand-muted">
            {([["kitchen", "Cocina"], ["sauna", "Sauna"], ["supermarket", "Supermercado"], ["bathtub", "Bañera"]] as const)
              .filter(([key]) => plan[key]).map(([key, label]) => <span className="rounded-lg border border-white/10 px-2 py-1" key={key}>{label}</span>)}
          </div>
        </aside>
        <div className="min-w-0 space-y-3 lg:col-span-2">
          <div className={`rounded-xl border p-3 ${statusColor}`} role="status">
            <p className="flex items-center gap-2 font-semibold"><StatusIcon aria-hidden="true" className="h-5 w-5 shrink-0" />{statusLabel}</p>
            <p className="mt-1 text-sm">{statusReason}</p>
            <p className="mt-1 text-xs text-brand-muted">Indicador de seguimiento según el peso disponible y la proximidad del pesaje.</p>
            {!unavailable && gap !== null && gap > 0 && <p className="mt-1 text-xs text-brand-muted">
              Criterios actuales de la plataforma: atención desde {mwFormat(status.moderateThresholdPercent, "%")} sobre el límite; peligro desde {mwFormat(status.criticalThresholdPercent, "%")} o si llega el pesaje fuera de categoría.
            </p>}
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <Metric
          label="Primer día vs hoy"
          value={mwFormat(
            current && startWeight ? current.weightKg - startWeight : null,
            " kg",
          )}
          detail={
            startWeight && current
              ? `${mwFormat(startWeight, " kg")} (${startDate || "inicio"}) → ${mwFormat(current.weightKg, " kg")} (${current.date})`
              : "Pendiente de peso inicial y actual"
          }
        />
        <Metric
          label="Ayunas vs anterior"
          value={mwFormat(metrics.morningDelta, " kg")}
          detail={
            metrics.previousMorningDate
              ? `Frente al ${metrics.previousMorningDate}`
              : "Sin registro previo"
          }
        />
        <Metric
          label="Noche vs anterior"
          value={mwFormat(metrics.nightDelta, " kg")}
          detail={
            metrics.previousNightDate
              ? `Frente al ${metrics.previousNightDate}`
              : "Sin registro previo"
          }
        />
        <Metric
          label="Ayunas vs noche"
          value={mwFormat(
            metrics.overnightLoss == null ? null : -metrics.overnightLoss,
            " kg",
          )}
          detail="Ayunas de hoy menos precama de ayer"
        />
        <Metric
          label="Media de pasos semanal"
          value={mwFormat(metrics.averageSteps, " pasos/día")}
          detail="Últimos 7 días · registros disponibles"
        />
        <Metric
          label="Distancia a la categoría"
          value={mwFormat(gap, " kg")}
          detail={
            competition.targetWeightKg
              ? `Límite: ${mwFormat(competition.targetWeightKg, " kg")}${gap !== null && gap <= 0 ? " · Dentro de categoría" : ""}`
              : "Define el límite de categoría"
          }
        />
        <Metric
          label="Días restantes hasta la competición"
          value={
            days === null
              ? "Sin fecha"
              : days < 0
                ? "Finalizada"
                : `${days} días`
          }
          detail={competition.date}
        />
      </div>
        </div>
      </div>

      {latestPlan && totals ? (
        <Link
          href={`${nutritionUrl}&plan=${encodeURIComponent(latestPlan.id)}`}
          className={`${mwCard} block transition hover:border-brand-accent/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-accent`}
          aria-label={`Modificar plan nutricional: ${latestPlan.name}`}
        >
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm text-brand-muted">
                Último plan nutricional ·{" "}
                {latestPlan.status === "published"
                  ? "Publicado"
                  : "En revisión"}
              </p>
              <h3 className="font-semibold">{latestPlan.name}</h3>
            </div>
            <span className="flex items-center gap-1 text-sm text-brand-accent">
              Modificar plan{" "}
              <ArrowUpRight aria-hidden="true" className="h-4 w-4" />
            </span>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              {
                label: "Kcal",
                value: totals.caloriesKcal,
                unit: " kcal",
                icon: Flame,
                color: "text-orange-300",
              },
              {
                label: "Proteínas",
                value: totals.proteinG,
                unit: " g",
                icon: Beef,
                color: "text-rose-300",
              },
              {
                label: "Carbohidratos",
                value: totals.carbsG,
                unit: " g",
                icon: Wheat,
                color: "text-amber-300",
              },
              {
                label: "Grasas",
                value: totals.fatG,
                unit: " g",
                icon: Droplets,
                color: "text-sky-300",
              },
            ].map(({ label, value, unit, icon: Icon, color }) => (
              <div key={label} className="rounded-xl bg-white/[0.03] p-3">
                <div className="flex items-center gap-2 text-sm text-brand-muted">
                  <Icon aria-hidden="true" className={`h-5 w-5 ${color}`} />
                  {label}
                </div>
                <p className="mt-2 text-xl font-semibold">
                  {mwFormat(value, unit)}
                </p>
              </div>
            ))}
          </div>
          <p className="text-xs text-brand-muted">
            Totales de las comidas incluidas, usando la primera opción de cada
            comida.
          </p>
        </Link>
      ) : (
        <div className={mwCard}>
          <h3 className="font-semibold">Último plan nutricional</h3>
          <p className="text-sm text-brand-muted">
            Este atleta todavía no tiene un plan nutricional.
          </p>
          <Link href={nutritionUrl} className="text-sm text-brand-accent">
            Crear plan nutricional →
          </Link>
        </div>
      )}

      <WeightChart
        title="Peso y pasos"
        unit="kg"
        series={[
          { name: "Peso en ayunas", color: "#60a5fa", key: "pesoAyunasKg" },
          { name: "Peso precama", color: "#34d399", key: "pesoNocturnoKg" },
        ].map((series) => ({
          name: series.name,
          color: series.color,
          points: metrics.rows.map((row) => {
            const value = row[series.key as "pesoAyunasKg" | "pesoNocturnoKg"];
            return { date: row.fecha, value: value > 0 ? value : null };
          }),
        }))}
        columns={{
          name: "Pasos",
          color: "#f7cc2f",
          points: metrics.rows.map((row) => ({
            date: row.fecha,
            value:
              Number.isFinite(row.pasosDiarios) && row.pasosDiarios >= 0
                ? row.pasosDiarios
                : null,
          })),
        }}
      />
    </div>
  );
}
