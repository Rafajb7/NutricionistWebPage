"use client";
import { useId, type ReactNode } from "react";
import type {
  MakingWeightBaseline,
  NutrientTargets,
} from "@/lib/making-weight-plan";

export const mwInput =
  "mt-1 w-full min-w-0 rounded-xl border border-white/15 bg-black/30 px-3 py-2.5 text-base text-brand-text outline-none focus:border-brand-accent disabled:opacity-50";
export const mwCard =
  "rounded-2xl border border-white/10 bg-black/20 p-4 sm:p-5 space-y-4";
export function Field({
  label,
  value,
  onChange,
  type = "text",
  multiline = false,
  min,
  max,
}: {
  label: string;
  value: string | number | null;
  onChange: (value: string) => void;
  type?: string;
  multiline?: boolean;
  min?: number;
  max?: number;
}) {
  const id = useId();
  return (
    <label htmlFor={id} className="block min-w-0 text-sm text-brand-muted">
      {label}
      {multiline ? (
        <textarea
          id={id}
          className={mwInput}
          rows={3}
          value={
            value == null ||
            (typeof value === "number" && !Number.isFinite(value))
              ? ""
              : value
          }
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <input
          id={id}
          className={mwInput}
          type={type}
          step={type === "number" ? "any" : undefined}
          min={min}
          max={max}
          value={
            value == null ||
            (typeof value === "number" && !Number.isFinite(value))
              ? ""
              : value
          }
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </label>
  );
}
export function Choice({
  label,
  value,
  onChange,
  children,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <label htmlFor={id} className="block min-w-0 text-sm text-brand-muted">
      {label}
      <select
        id={id}
        className={mwInput}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {children}
      </select>
    </label>
  );
}
export function Check({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex items-center gap-2 text-sm text-brand-text">
      <input
        type="checkbox"
        className="h-4 w-4 accent-yellow-400"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      {label}
    </label>
  );
}
export const numberOrNull = (value: string) =>
  value.trim() === "" ? null : Number(value.replace(",", "."));
export const nutrientLabels: Record<keyof NutrientTargets, string> = {
  caloriesKcal: "Energía (kcal)",
  proteinG: "Proteínas (g)",
  carbsG: "Hidratos (g)",
  fatG: "Grasas (g)",
  fiberG: "Fibra (g)",
  sodiumMg: "Sodio (mg)",
  waterLiters: "Agua bebida (L)",
};
export function NutrientFields({
  value,
  onChange,
}: {
  value: NutrientTargets;
  onChange: (v: NutrientTargets) => void;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {(Object.keys(nutrientLabels) as Array<keyof NutrientTargets>).map(
        (key) => (
          <Field
            key={key}
            label={nutrientLabels[key]}
            type="number"
            min={0}
            value={value[key]}
            onChange={(v) => onChange({ ...value, [key]: numberOrNull(v) })}
          />
        ),
      )}
    </div>
  );
}
export function BaselineFields({
  value,
  onChange,
}: {
  value: MakingWeightBaseline;
  onChange: (v: MakingWeightBaseline) => void;
}) {
  const patch = <K extends keyof MakingWeightBaseline>(
    key: K,
    v: MakingWeightBaseline[K],
  ) => onChange({ ...value, [key]: v });
  return (
    <div className="space-y-4">
      <p className="text-sm text-brand-muted">
        Describe tu alimentación habitual antes del corte. Deja en blanco lo que
        desconozcas; un campo vacío no equivale a cero.
      </p>
      <Field
        label="Fecha de evaluación"
        type="date"
        value={value.recordedOn}
        onChange={(v) => patch("recordedOn", v)}
      />
      <NutrientFields
        value={value.nutrients}
        onChange={(v) => patch("nutrients", v)}
      />
      <div className="grid gap-3 sm:grid-cols-3">
        {(
          [
            ["fruitServings", "Fruta (piezas/día)"],
            ["vegetableServings", "Verdura (raciones/día)"],
            ["wholegrainServings", "Integrales (raciones/día)"],
          ] as const
        ).map(([key, label]) => (
          <Field
            key={key}
            label={label}
            type="number"
            min={0}
            value={value[key]}
            onChange={(v) => patch(key, numberOrNull(v))}
          />
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {(
          [
            ["bowelHabits", "Ritmo intestinal"],
            ["digestion", "Digestión y tolerancia de alimentos"],
            ["previousCuts", "Experiencia con cortes y recuperación"],
            ["training", "Entrenamiento, actividad y rendimiento"],
            ["supplements", "Suplementos y medicación relevante"],
            ["foodPreferences", "Preferencias y restricciones alimentarias"],
          ] as const
        ).map(([key, label]) => (
          <Field
            key={key}
            label={label}
            multiline
            value={value[key]}
            onChange={(v) => patch(key, v)}
          />
        ))}
      </div>
    </div>
  );
}
export function Metric({
  label,
  value,
  detail,
}: {
  label: string;
  value: string;
  detail?: string;
}) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
      <p className="text-sm text-brand-muted">{label}</p>
      <p className="mt-1 text-xl font-semibold text-brand-text">{value}</p>
      {detail && <p className="mt-1 text-xs text-brand-muted">{detail}</p>}
    </div>
  );
}
export const mwFormat = (n: number | null | undefined, suffix = "") =>
  n == null || !Number.isFinite(n)
    ? "Sin datos"
    : `${new Intl.NumberFormat("es-ES", { maximumFractionDigits: 2 }).format(n)}${suffix}`;

export function WeightChart({
  title,
  unit,
  series,
  targets = [],
  columns,
  compact = false,
}: {
  title: string;
  unit: string;
  compact?: boolean;
  series: {
    name: string;
    color: string;
    points: { date: string; value: number | null }[];
  }[];
  targets?: { name: string; value: number }[];
  columns?: {
    name: string;
    color: string;
    points: { date: string; value: number | null }[];
  };
}) {
  const values = [
    ...series.flatMap((s) =>
      s.points
        .map((p) => p.value)
        .filter((v): v is number => v !== null && Number.isFinite(v)),
    ),
    ...targets.map((t) => t.value),
  ];
  const columnPoints =
    columns?.points.filter(
      (point) =>
        point.value !== null &&
        Number.isFinite(point.value) &&
        point.value >= 0,
    ) ?? [];
  const dates = [
    ...new Set([
      ...series.flatMap((s) => s.points.map((p) => p.date)),
      ...columnPoints.map((p) => p.date),
    ]),
  ].sort();
  if ((!values.length && !columnPoints.length) || !dates.length)
    return (
      <div className={`${mwCard} ${compact ? "min-w-0 aspect-square flex flex-col" : ""}`}>
        <h4 className="font-semibold">{title}</h4>
        <p className="text-sm text-brand-muted">
          Todavía no hay registros suficientes.
        </p>
      </div>
    );
  const low = values.length ? Math.min(...values) : 0,
    high = values.length ? Math.max(...values) : 1,
    padding = Math.max((high - low) * 0.15, 0.5);
  const min = low - padding,
    max = high + padding;
  const start = Date.parse(dates[0]),
    span = Math.max(Date.parse(dates[dates.length - 1]) - start, 86400000);
  const plotWidth = compact ? 300 : 660;
  const bottom = compact ? 215 : 185;
  const height = compact ? 180 : 155;
  const x = (date: string) => 62 + ((Date.parse(date) - start) / span) * plotWidth;
  const y = (v: number) => bottom - ((v - min) / (max - min)) * height;
  const columnMax = Math.max(
    1000,
    Math.ceil(Math.max(0, ...columnPoints.map((p) => p.value!)) / 1000) * 1000,
  );
  const columnY = (value: number) => 185 - (value / columnMax) * 155;
  const columnWidth = Math.max(
    1,
    Math.min(24, ((660 * 86400000) / span) * 0.65),
  );
  return (
    <div className={`${mwCard} ${compact ? "min-w-0 aspect-square flex flex-col" : ""}`}>
      <h4 className="font-semibold">{title}</h4>
      {!compact && <div className="flex flex-wrap gap-3 text-sm">
        {series.map((s) => (
          <span key={s.name} style={{ color: s.color }}>
            {s.name}
          </span>
        ))}
        {columns && (
          <span style={{ color: columns.color }}>
            {columns.name} · columnas
          </span>
        )}
        {targets.map((t) => (
          <span key={t.name}>
            {t.name}: {mwFormat(t.value, ` ${unit}`)}
          </span>
        ))}
      </div>}
      <div className={columns ? "overflow-x-auto" : compact ? "flex flex-1 items-center" : undefined}>
        <svg
          viewBox={columns ? "0 0 840 240" : compact ? "0 0 400 260" : "0 0 760 220"}
          role="img"
          aria-label={`${title}. Líneas en ${unit}${columns ? ` y columnas de ${columns.name.toLowerCase()} en el eje derecho` : ""}. Los huecos indican días sin registro.`}
          className={columns ? "w-full min-w-[600px]" : "w-full"}
        >
          {compact && <text x="3" y="16" fill="#b8b8b8" fontSize="14">{unit}</text>}
          {columns && (
            <>
              <text x="3" y="16" fill="#b8b8b8" fontSize="12">
                {unit}
              </text>
              <text x="742" y="16" fill={columns.color} fontSize="12">
                {columns.name}
              </text>
              {[0, 0.5, 1].map((fraction) => (
                <text
                  key={fraction}
                  x="742"
                  y={columnY(columnMax * fraction) + 4}
                  fill="#b8b8b8"
                  fontSize="12"
                >
                  {mwFormat(columnMax * fraction)}
                </text>
              ))}
              {columnPoints.map((point) => (
                <rect
                  key={point.date}
                  x={x(point.date) - columnWidth / 2}
                  y={columnY(point.value!)}
                  width={columnWidth}
                  height={185 - columnY(point.value!)}
                  fill={columns.color}
                  fillOpacity="0.2"
                  rx="1"
                >
                  <title>
                    {point.date}: {columns.name} {mwFormat(point.value)}
                  </title>
                </rect>
              ))}
            </>
          )}
          {[0, 0.5, 1].map((f) => {
            const v = min + (max - min) * f;
            return (
              <g key={f}>
                <line x1="60" x2={65 + plotWidth} y1={y(v)} y2={y(v)} stroke="#ffffff18" />
                {values.length > 0 && (
                  <text x="3" y={y(v) + 4} fill="#b8b8b8" fontSize="12">
                    {mwFormat(v)}
                  </text>
                )}
              </g>
            );
          })}
          {targets.map((t) => (
            <line
              key={t.name}
              x1="60"
              x2={65 + plotWidth}
              y1={y(t.value)}
              y2={y(t.value)}
              stroke="#f7cc2f"
              strokeDasharray="5 5"
            >
              <title>
                {t.name}: {t.value}
              </title>
            </line>
          ))}
          {series.map((s) => {
            let previous: { date: string; value: number } | null = null;
            let d = "";
            s.points.forEach((p) => {
              if (p.value === null || !Number.isFinite(p.value)) {
                previous = null;
                return;
              }
              const contiguous =
                previous &&
                Date.parse(p.date) - Date.parse(previous.date) <= 86400000;
              d += `${contiguous ? "L" : "M"}${x(p.date)},${y(p.value)} `;
              previous = { date: p.date, value: p.value };
            });
            return (
              <g key={s.name}>
                <path d={d} fill="none" stroke={s.color} strokeWidth="2.5" />
                {s.points
                  .filter((p) => p.value !== null && Number.isFinite(p.value))
                  .map((p) => (
                    <circle
                      key={p.date}
                      cx={x(p.date)}
                      cy={y(p.value!)}
                      r="3"
                      fill={s.color}
                    >
                      <title>
                        {p.date}: {s.name} {mwFormat(p.value, ` ${unit}`)}
                      </title>
                    </circle>
                  ))}
              </g>
            );
          })}
          <text x="62" y={bottom + 27} fill="#b8b8b8" fontSize="12">
            {dates[0]}
          </text>
          <text x={62 + plotWidth} y={bottom + 27} textAnchor="end" fill="#b8b8b8" fontSize="12">
            {dates[dates.length - 1]}
          </text>
        </svg>
      </div>
    </div>
  );
}
