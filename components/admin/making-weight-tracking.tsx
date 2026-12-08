"use client";

import { ArrowDown, ArrowUp, Minus } from "lucide-react";
import { WeightChart, mwFormat } from "@/components/making-weight-fields";
import type { PeakModeDailyLogRow } from "@/lib/google/sheets";
import type { MakingWeightChartRow } from "@/lib/making-weight-tracking";

export const trackingFields = [
  ["pesoAyunasKg", "Ayunas (kg)"],
  ["pesoNocturnoKg", "Noche (kg)"],
  ["pasosDiarios", "Pasos"],
  ["aguaLitros", "Agua (L)"],
  ["frutaPiezas", "Fruta"],
  ["verduraRaciones", "Verdura"],
  ["cerealesIntegralesRaciones", "Integrales"],
  ["hambreEscala", "Hambre"],
  ["descansoEscala", "Calidad del sueño"],
  ["horasSueno", "Sueño (h)"],
  ["estresEscala", "Estrés"],
  ["molestiasDigestivasEscala", "Molestias digestivas"],
  ["cumplimientoPlanEscala", "Cumplimiento"],
] as const;

type WeightKey = "pesoAyunasKg" | "pesoNocturnoKg";
export function recordedWeight(row: Pick<MakingWeightChartRow, WeightKey | "missingFields">, field: WeightKey) {
  const value = row[field];
  return !row.missingFields?.includes(field) && typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null;
}

export function WeightEvolution({ row, field, rows, target }: {
  row: PeakModeDailyLogRow;
  field: WeightKey;
  rows: PeakModeDailyLogRow[];
  target: number | null;
}) {
  const value = recordedWeight(row, field);
  if (value === null) return <span>-</span>;
  const previous = [...rows].filter((r) => r.fecha < row.fecha && recordedWeight(r, field) !== null)
    .sort((a, b) => b.fecha.localeCompare(a.fecha))[0];
  if (!previous) return <span>{mwFormat(value)}</span>;
  const before = recordedWeight(previous, field)!;
  const delta = Math.round((value - before) * 100) / 100;
  // A weight category is an upper limit, not a goal to keep losing below.
  const difference = target && target > 0
    ? Math.max(0, value - target) - Math.max(0, before - target)
    : null;
  const meaning = difference === null ? "Sin categoría definida" : difference < 0
    ? "Mejora: más cerca del límite" : difference > 0 ? "Empeora: más lejos del límite"
    : value <= target! ? "Dentro de categoría" : "Sin cambio respecto al límite";
  const color = difference === null || difference === 0 ? "text-brand-muted"
    : difference < 0 ? "text-emerald-400" : "text-red-400";
  const Icon = delta < 0 ? ArrowDown : delta > 0 ? ArrowUp : Minus;
  const description = `${meaning}. ${delta > 0 ? "+" : ""}${mwFormat(delta, " kg")} respecto al ${previous.fecha}`;
  return <div className="space-y-1">
    <span>{mwFormat(value)}</span>
    <span className={`flex items-center gap-1 text-xs ${color}`} title={description} aria-label={description}>
      <Icon aria-hidden="true" className="h-3.5 w-3.5" />
      {delta > 0 ? "+" : ""}{mwFormat(delta, " kg")}
    </span>
  </div>;
}

const charts = [
  ["pesoAyunasKg", "Ayunas", "kg", "#60a5fa"],
  ["pesoNocturnoKg", "Noche", "kg", "#a78bfa"],
  ["pasosDiarios", "Pasos", "pasos", "#facc15"],
  ["aguaLitros", "Agua", "L", "#22d3ee"],
  ["descansoEscala", "Calidad del sueño", "", "#34d399"],
  ["estresEscala", "Estrés", "", "#fb923c"],
  ["hambreEscala", "Hambre", "", "#f472b6"],
] as const;

export function MakingWeightTrackingCharts({ rows }: { rows: MakingWeightChartRow[] }) {
  return <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
    {charts.map(([key, title, unit, color]) => <WeightChart
      key={key} title={title} unit={unit} compact
      series={[{ name: title, color, points: rows.map((row) => ({
        date: row.fecha,
        value: key === "pesoAyunasKg" || key === "pesoNocturnoKg" ? recordedWeight(row, key)
          : !row.missingFields?.includes(key) && Number.isFinite(row[key]) ? row[key] : null,
      })) }]}
    />)}
  </div>;
}
