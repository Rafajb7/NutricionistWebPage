"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  Search,
  LogOut,
  Calendar,
  FileText,
  Download,
  Eye,
  BellRing,
  X,
  ImagePlus,
  Pencil,
  Save,
  Scale,
  Footprints,
  Droplets,
  Apple,
  Leaf,
  Wheat,
  UtensilsCrossed,
  MoonStar,
  Clock3,
  Brain,
  Activity,
  ClipboardCheck,
  Dumbbell,
  Repeat2,
  ChevronLeft,
  ChevronRight,
  type LucideIcon
} from "lucide-react";
import { toast } from "sonner";
import { BrandLogo } from "@/components/brand-logo";
import { BrandButton } from "@/components/ui/brand-button";
import { Skeleton } from "@/components/ui/skeleton";
import { MotionPage } from "@/components/ui/motion-page";
import { readResponseErrorMessage, reportClientEvent } from "@/lib/client-events";
import { prepareRevisionPhotoForUpload } from "@/lib/revision-photo-client";
import {
  isLikelyAcceptedRevisionPhotoFile,
  REVISION_PHOTO_ACCEPT_ATTRIBUTE,
  REVISION_PHOTO_MAX_FILES
} from "@/lib/revision-photos";

type SessionUser = {
  username: string;
  name: string;
};

type RevisionEntry = {
  nombre: string;
  fecha: string;
  usuario: string;
  pregunta: string;
  respuesta: string;
  imageUrl: string | null;
};

type RevisionDraft = Record<string, string>;

type DashboardShellProps = {
  user: SessionUser;
};

type NutritionPlan = {
  id: string;
  name: string;
  mimeType: string;
  createdTime: string | null;
  modifiedTime: string | null;
  sizeBytes: number | null;
};

type NewPlanPopupState = {
  latestPlan: NutritionPlan;
  latestSeenTimestamp: number;
  recentCount: number;
};

type MetricKey =
  | "CINTURA"
  | "CADERA"
  | "BRAZO_RELAJADO"
  | "BRAZO_FLEXIONADO"
  | "MUSLO"
  | "PESO_MEDIO";

type MetricPoint = {
  date: string;
  value: number;
};

type ChartUnit = "cm" | "kg" | "pasos";
type ExpandedDashboardChart = "weight" | "body" | "steps";

const METRIC_OPTIONS: Array<{ key: MetricKey; label: string }> = [
  { key: "CINTURA", label: "CINTURA" },
  { key: "CADERA", label: "CADERA" },
  { key: "BRAZO_RELAJADO", label: "BRAZO RELAJADO" },
  { key: "BRAZO_FLEXIONADO", label: "BRAZO FLEXIONADO" },
  { key: "MUSLO", label: "MUSLO" },
  { key: "PESO_MEDIO", label: "PESO MEDIO" }
];

const BODY_METRIC_OPTIONS = METRIC_OPTIONS.filter((option) => option.key !== "PESO_MEDIO");

const METRIC_QUESTION_KEY: Record<string, MetricKey> = {
  CINTURA: "CINTURA",
  CINTURACM: "CINTURA",
  CADERA: "CADERA",
  CADERACM: "CADERA",
  BRAZORELAJADO: "BRAZO_RELAJADO",
  BRAZORELAJADOCM: "BRAZO_RELAJADO",
  BRAZOFLEXIONADO: "BRAZO_FLEXIONADO",
  BRAZOFLEXIONADOCM: "BRAZO_FLEXIONADO",
  MUSLO: "MUSLO",
  MUSLOCM: "MUSLO",
  PESOMEDIOSEMANALKG: "PESO_MEDIO",
  PESOMEDIOKG: "PESO_MEDIO",
  PESOMEDIO: "PESO_MEDIO"
};

const NEW_PLAN_WINDOW_MS = 24 * 60 * 60 * 1000;
const DASHBOARD_CACHE_TTL_MS = 90 * 1000;
const DASHBOARD_CACHE_VERSION = 3;
const REVISION_CALENDAR_WEEKDAYS = ["L", "M", "X", "J", "V", "S", "D"];

type DashboardClientCache = {
  timestamp: number;
  revisions: RevisionEntry[];
  plans: NutritionPlan[];
  dailyTrackerEntries?: DailyTrackerEntry[];
};

type DailyTrackerEntry = {
  id: string;
  timestamp: string;
  nombre: string;
  usuario: string;
  metric: "steps" | "weight";
  date: string;
  value: number;
};

type WeeklyStepsAverage = {
  weekStart: string;
  weekEnd: string;
  averageSteps: number;
  daysCount: number;
};

type PeakMode = "none" | "titan" | "diablo";

type PeakModeDailyLog = {
  missingFields?: string[];
  timestamp: string;
  fecha: string;
  nombre: string;
  usuario: string;
  modo: "titan" | "diablo";
  pesoAyunasKg: number;
  pesoNocturnoKg: number;
  pasosDiarios: number;
  aguaLitros: number;
  frutaPiezas: number;
  verduraRaciones: number;
  cerealesIntegralesRaciones: number;
  hambreEscala: number;
  descansoEscala: number;
  horasSueno: number;
  estresEscala: number;
  molestiasDigestivasEscala: number;
  cumplimientoPlanEscala: number;
  tuvoEntreno: boolean;
  dobleSesion: boolean;
};

type ActivePeakWindow = {
  mode: "titan" | "diablo";
  competitionDate: string;
  daysUntilCompetition: number;
  startsOn: string;
  endsOn: string;
};

type PeakModeDailyResponse = {
  mode: PeakMode;
  activeWindow: ActivePeakWindow | null;
  today: string;
  todayLog: PeakModeDailyLog | null;
  todaySubmitted: boolean;
  selectedDate: string;
  selectedLog: PeakModeDailyLog | null;
  selectedSubmitted: boolean;
  warning?: string;
};

type PeakModeFormState = {
  pesoAyunasKg: string;
  pesoNocturnoKg: string;
  pasosDiarios: string;
  aguaLitros: string;
  frutaPiezas: string;
  verduraRaciones: string;
  cerealesIntegralesRaciones: string;
  hambreEscala: string;
  descansoEscala: string;
  horasSueno: string;
  estresEscala: string;
  molestiasDigestivasEscala: string;
  cumplimientoPlanEscala: string;
  tuvoEntreno: "" | "si" | "no";
  dobleSesion: boolean;
};

function createEmptyPeakModeForm(): PeakModeFormState {
  return {
    pesoAyunasKg: "",
    pesoNocturnoKg: "",
    pasosDiarios: "",
    aguaLitros: "",
    frutaPiezas: "",
    verduraRaciones: "",
    cerealesIntegralesRaciones: "",
    hambreEscala: "",
    descansoEscala: "",
    horasSueno: "",
    estresEscala: "",
    molestiasDigestivasEscala: "",
    cumplimientoPlanEscala: "",
    tuvoEntreno: "",
    dobleSesion: false
  };
}

function toPeakModeFormFromLog(log: PeakModeDailyLog): PeakModeFormState {
  return {
    pesoAyunasKg: log.missingFields?.includes("pesoAyunasKg") || !(log.pesoAyunasKg > 0) ? "" : String(log.pesoAyunasKg),
    pesoNocturnoKg: log.missingFields?.includes("pesoNocturnoKg") || !(log.pesoNocturnoKg > 0) ? "" : String(log.pesoNocturnoKg),
    pasosDiarios: String(log.pasosDiarios),
    aguaLitros: String(log.aguaLitros),
    frutaPiezas: String(log.frutaPiezas),
    verduraRaciones: String(log.verduraRaciones),
    cerealesIntegralesRaciones: String(log.cerealesIntegralesRaciones),
    hambreEscala: String(log.hambreEscala),
    descansoEscala: String(log.descansoEscala),
    horasSueno: String(log.horasSueno),
    estresEscala: String(log.estresEscala),
    molestiasDigestivasEscala: String(log.molestiasDigestivasEscala),
    cumplimientoPlanEscala: String(log.cumplimientoPlanEscala),
    tuvoEntreno: log.tuvoEntreno ? "si" : "no",
    dobleSesion: log.dobleSesion
  };
}

function formatPeakModeName(mode: PeakMode): string {
  if (mode === "diablo") return "Modo diablo";
  if (mode === "titan") return "Modo titan";
  return "Sin modo activo";
}

function normalizeMetricQuestion(question: string): string {
  return question
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

function metricKeyFromQuestion(question: string): MetricKey | null {
  const normalized = normalizeMetricQuestion(question);
  const direct = METRIC_QUESTION_KEY[normalized];
  if (direct) return direct;

  const withoutCmSuffix = normalized.replace(/CM$/, "");
  const withoutCm = METRIC_QUESTION_KEY[withoutCmSuffix];
  if (withoutCm) return withoutCm;

  // Fallback tolerant to minor copy/text changes in the sheet question label.
  if (withoutCmSuffix.includes("BRAZO") && withoutCmSuffix.includes("RELAJADO")) {
    return "BRAZO_RELAJADO";
  }
  if (withoutCmSuffix.includes("BRAZO") && withoutCmSuffix.includes("FLEXIONADO")) {
    return "BRAZO_FLEXIONADO";
  }
  if (withoutCmSuffix.includes("CINTURA")) return "CINTURA";
  if (withoutCmSuffix.includes("CADERA")) return "CADERA";
  if (withoutCmSuffix.includes("MUSLO")) return "MUSLO";
  if (
    withoutCmSuffix.includes("PESO") &&
    (withoutCmSuffix.includes("MEDIO") || withoutCmSuffix.includes("PROMEDIO"))
  ) {
    return "PESO_MEDIO";
  }

  return null;
}

function buildNutritionPlanViewerSrc(fileId: string): string {
  return `/api/nutrition-plans/${fileId}#toolbar=1&navpanes=0&statusbar=0&view=Fit&zoom=page-fit&pagemode=none`;
}

function isMobileViewport(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(max-width: 767px)").matches;
}

function parseMetricValue(raw: string): number | null {
  const normalized = raw.replace(",", ".");
  const match = normalized.match(/-?\d+(?:\.\d+)?/);
  if (!match) return null;
  const value = Number(match[0]);
  return Number.isFinite(value) ? value : null;
}

function parseInputNumber(raw: string): number | null {
  const normalized = raw.trim().replace(",", ".");
  if (!normalized) return null;
  const value = Number(normalized);
  return Number.isFinite(value) ? value : null;
}

function formatMetricDate(date: string): string {
  const parsed = new Date(`${date}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return date;
  return parsed.toLocaleDateString("es-ES", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric"
  });
}

function formatDateLabel(date: string): string {
  const parsed = new Date(`${date}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return date;
  return parsed.toLocaleDateString("es-ES", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric"
  });
}

function parseIsoDateOnly(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed;
}

function toIsoDateOnly(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function toLocalDateOnly(value: Date): string {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getMonthKeyFromDate(value: string | null | undefined): string {
  if (value && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value.slice(0, 7);
  return toLocalDateOnly(new Date()).slice(0, 7);
}

function shiftMonthKey(monthKey: string, offset: -1 | 1): string {
  const [yearRaw, monthRaw] = monthKey.split("-").map(Number);
  const year = Number.isFinite(yearRaw) ? yearRaw : new Date().getFullYear();
  const monthIndex = Number.isFinite(monthRaw) ? monthRaw - 1 : new Date().getMonth();
  const shifted = new Date(year, monthIndex + offset, 1);
  return `${shifted.getFullYear()}-${String(shifted.getMonth() + 1).padStart(2, "0")}`;
}

function formatMonthLabel(monthKey: string): string {
  const [yearRaw, monthRaw] = monthKey.split("-").map(Number);
  const parsed = new Date(yearRaw, monthRaw - 1, 1);
  if (Number.isNaN(parsed.getTime())) return monthKey;
  return parsed.toLocaleDateString("es-ES", { month: "long", year: "numeric" });
}

function getRevisionCalendarCells(monthKey: string): Array<string | null> {
  const [yearRaw, monthRaw] = monthKey.split("-").map(Number);
  const year = Number.isFinite(yearRaw) ? yearRaw : new Date().getFullYear();
  const monthIndex = Number.isFinite(monthRaw) ? monthRaw - 1 : new Date().getMonth();
  const firstDay = new Date(year, monthIndex, 1);
  const leadingEmptyCells = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const cells: Array<string | null> = Array.from({ length: leadingEmptyCells }, () => null);

  for (let day = 1; day <= daysInMonth; day += 1) {
    const date = new Date(year, monthIndex, day);
    cells.push(toLocalDateOnly(date));
  }

  return cells;
}

function getRevisionDraftKey(item: RevisionEntry, index: number): string {
  return `${index}:${item.pregunta}`;
}

function normalizeRevisionEditQuestion(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

function isStepsAverageRevisionQuestion(question: string): boolean {
  return normalizeRevisionEditQuestion(question).startsWith("numero de pasos");
}

function shiftDateOnly(value: string, days: number): string | null {
  const parsed = new Date(`${value}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return null;
  parsed.setDate(parsed.getDate() + days);
  return toLocalDateOnly(parsed);
}

function getIsoWeekRange(value: string): { weekStart: string; weekEnd: string } | null {
  const parsed = parseIsoDateOnly(value);
  if (!parsed) return null;

  const dayOfWeek = (parsed.getUTCDay() + 6) % 7;
  const weekStart = new Date(parsed);
  weekStart.setUTCDate(parsed.getUTCDate() - dayOfWeek);
  const weekEnd = new Date(weekStart);
  weekEnd.setUTCDate(weekStart.getUTCDate() + 6);

  return {
    weekStart: toIsoDateOnly(weekStart),
    weekEnd: toIsoDateOnly(weekEnd)
  };
}

function EvolutionChart({
  points,
  unit,
  framed = true
}: {
  points: MetricPoint[];
  unit: ChartUnit;
  framed?: boolean;
}) {
  if (points.length === 0) {
    return (
      <div
        className={
          framed
            ? "rounded-xl border border-white/10 bg-black/25 p-6 text-sm text-brand-muted"
            : "flex min-h-[220px] items-center justify-center rounded-xl border border-white/10 bg-black/20 p-4 text-center text-sm text-brand-muted"
        }
      >
        No hay datos para esta metrica.
      </div>
    );
  }

  const width = 900;
  const height = 320;
  const paddingX = 56;
  const paddingY = 36;

  const minValue = Math.min(...points.map((item) => item.value));
  const maxValue = Math.max(...points.map((item) => item.value));
  const range = Math.max(maxValue - minValue, 1);

  const x = (index: number) =>
    paddingX + (index * (width - paddingX * 2)) / Math.max(points.length - 1, 1);
  const y = (value: number) =>
    height - paddingY - ((value - minValue) * (height - paddingY * 2)) / range;

  const polyline = points.map((item, index) => `${x(index)},${y(item.value)}`).join(" ");

  const tickCount = 4;
  const ticks = Array.from({ length: tickCount + 1 }).map((_, index) => {
    const value = minValue + ((maxValue - minValue) * index) / tickCount;
    return {
      value,
      y: y(value)
    };
  });
  const labelStep = Math.max(1, Math.ceil(points.length / 6));
  const formatYAxisValue = (value: number): string => {
    if (unit === "pasos") return `${Math.round(value)} ${unit}`;
    return `${value.toFixed(1)} ${unit}`;
  };

  return (
    <div className={framed ? "min-w-0 rounded-xl border border-white/10 bg-black/25 p-4" : "min-w-0"}>
      <div className="min-w-0 overflow-hidden">
        <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full">
          {ticks.map((tick, index) => (
            <g key={`tick-${index}`}>
              <line
                x1={paddingX}
                x2={width - paddingX}
                y1={tick.y}
                y2={tick.y}
                stroke="rgba(255,255,255,0.12)"
                strokeDasharray="4 6"
              />
              <text
                x={paddingX - 10}
                y={tick.y + 4}
                textAnchor="end"
                fill="rgba(255,255,255,0.65)"
                fontSize={12}
              >
                {formatYAxisValue(tick.value)}
              </text>
            </g>
          ))}

          <polyline fill="none" stroke="#F7CC2F" strokeWidth={3} points={polyline} />

          {points.map((item, index) => (
            <g key={`${item.date}-${index}`}>
              <circle cx={x(index)} cy={y(item.value)} r={4.5} fill="#F7CC2F" />
              {index % labelStep === 0 || index === points.length - 1 ? (
                <text
                  x={x(index)}
                  y={height - 10}
                  textAnchor="middle"
                  fill="rgba(255,255,255,0.7)"
                  fontSize={11}
                >
                  {formatMetricDate(item.date)}
                </text>
              ) : null}
            </g>
          ))}
        </svg>
      </div>
    </div>
  );
}

function ChartExpandButton({
  label,
  onClick
}: {
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="absolute right-4 top-4 hidden h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-black/35 text-brand-muted outline-none transition hover:border-brand-accent/55 hover:bg-brand-accent/10 hover:text-brand-text focus:border-brand-accent/70 focus:text-brand-text lg:inline-flex"
    >
      <Eye className="h-4 w-4" />
    </button>
  );
}

function getPlanModifiedTimestamp(plan: NutritionPlan): number | null {
  const modified = plan.modifiedTime ? Date.parse(plan.modifiedTime) : Number.NaN;
  const created = plan.createdTime ? Date.parse(plan.createdTime) : Number.NaN;

  const hasModified = !Number.isNaN(modified);
  const hasCreated = !Number.isNaN(created);
  if (!hasModified && !hasCreated) return null;
  if (!hasModified) return created;
  if (!hasCreated) return modified;
  return Math.max(modified, created);
}

function PeakNumberField(props: {
  icon: LucideIcon;
  label: string;
  unit?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  const Icon = props.icon;

  return (
    <label className="rounded-xl border border-white/10 bg-black/20 p-3 text-sm text-brand-muted transition focus-within:border-brand-accent/60 focus-within:bg-black/30">
      <span className="flex items-center gap-2 text-xs uppercase tracking-[0.14em] text-brand-muted">
        <Icon className="h-4 w-4 text-brand-accent" />
        {props.label}
      </span>
      <div className="mt-2 flex items-center gap-2">
        <input
          value={props.value}
          onChange={(event) => props.onChange(event.target.value)}
          inputMode="decimal"
          placeholder={props.placeholder}
          className="w-full rounded-lg border border-white/10 bg-black/25 px-3 py-2.5 text-sm text-brand-text outline-none transition focus:border-brand-accent/60"
        />
        {props.unit ? (
          <span className="rounded-md border border-white/15 bg-black/20 px-2 py-1 text-xs text-brand-muted">
            {props.unit}
          </span>
        ) : null}
      </div>
    </label>
  );
}

function PeakScaleField(props: {
  icon: LucideIcon;
  label: string;
  value: string;
  onChange: (value: string) => void;
  min: number;
  max: number;
}) {
  const Icon = props.icon;

  return (
    <div className="rounded-xl border border-white/10 bg-black/20 p-3">
      <p className="flex items-center gap-2 text-xs uppercase tracking-[0.14em] text-brand-muted">
        <Icon className="h-4 w-4 text-brand-accent" />
        {props.label}
      </p>
      <div className="mt-2 grid grid-cols-6 gap-2">
        <button
          type="button"
          onClick={() => props.onChange("")}
          className={
            props.value === ""
              ? "rounded-lg border border-brand-accent/55 bg-brand-accent/15 px-2 py-2 text-xs font-semibold text-brand-text"
              : "rounded-lg border border-white/20 bg-black/25 px-2 py-2 text-xs text-brand-muted transition hover:border-brand-accent/45 hover:text-brand-text"
          }
        >
          -
        </button>
        {Array.from({ length: props.max - props.min + 1 }).map((_, index) => {
          const optionValue = String(props.min + index);
          const isSelected = props.value === optionValue;
          return (
            <button
              key={`${props.label}-${optionValue}`}
              type="button"
              onClick={() => props.onChange(optionValue)}
              className={
                isSelected
                  ? "rounded-lg border border-brand-accent/55 bg-brand-accent/15 px-2 py-2 text-xs font-semibold text-brand-text"
                  : "rounded-lg border border-white/20 bg-black/25 px-2 py-2 text-xs text-brand-muted transition hover:border-brand-accent/45 hover:text-brand-text"
              }
            >
              {optionValue}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function DashboardShell({ user }: DashboardShellProps) {
  const router = useRouter();
  const [entries, setEntries] = useState<RevisionEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [plansLoading, setPlansLoading] = useState(true);
  const [plans, setPlans] = useState<NutritionPlan[]>([]);
  const [query, setQuery] = useState("");
  const [openDate, setOpenDate] = useState<string | null>(null);
  const [revisionCalendarOpen, setRevisionCalendarOpen] = useState(false);
  const [revisionCalendarMonth, setRevisionCalendarMonth] = useState(() =>
    getMonthKeyFromDate(toLocalDateOnly(new Date()))
  );
  const [editingDate, setEditingDate] = useState<string | null>(null);
  const [revisionDraft, setRevisionDraft] = useState<RevisionDraft>({});
  const [savingRevisionDate, setSavingRevisionDate] = useState<string | null>(null);
  const [uploadingRevisionDate, setUploadingRevisionDate] = useState<string | null>(null);
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);
  const [selectedPlan, setSelectedPlan] = useState<NutritionPlan | null>(null);
  const [newPlanPopup, setNewPlanPopup] = useState<NewPlanPopupState | null>(null);
  const [selectedMetric, setSelectedMetric] = useState<MetricKey>("CINTURA");
  const [expandedChart, setExpandedChart] = useState<ExpandedDashboardChart | null>(null);
  const [dailyTrackerEntries, setDailyTrackerEntries] = useState<DailyTrackerEntry[]>([]);
  const [peakMode, setPeakMode] = useState<PeakMode>("none");
  const [peakActiveWindow, setPeakActiveWindow] = useState<ActivePeakWindow | null>(null);
  const [peakDailyForm, setPeakDailyForm] = useState<PeakModeFormState>(() =>
    createEmptyPeakModeForm()
  );
  const [peakLoading, setPeakLoading] = useState(true);
  const [peakSaving, setPeakSaving] = useState(false);
  const [peakToday, setPeakToday] = useState(() => toLocalDateOnly(new Date()));
  const [peakSelectedDate, setPeakSelectedDate] = useState("");
  const [peakSelectedSubmitted, setPeakSelectedSubmitted] = useState(false);
  const [peakTodaySubmitted, setPeakTodaySubmitted] = useState(false);
  const [showPeakReminder, setShowPeakReminder] = useState(false);
  const [peakWarning, setPeakWarning] = useState("");
  const peakSelectedDateRef = useRef("");
  const peakFormDirtyRef = useRef(false);
  const dashboardCacheKey = useMemo(
    () =>
      `mat:dashboard-cache:v${DASHBOARD_CACHE_VERSION}:${user.username.trim().toLowerCase()}`,
    [user.username]
  );

  const groupedEntries = useMemo(() => {
    const filtered = entries.filter((entry) => {
      if (!query.trim()) return true;
      const q = query.toLowerCase();
      return (
        entry.pregunta.toLowerCase().includes(q) || entry.respuesta.toLowerCase().includes(q)
      );
    });

    const map = new Map<string, RevisionEntry[]>();
    for (const entry of filtered) {
      const list = map.get(entry.fecha) ?? [];
      list.push(entry);
      map.set(entry.fecha, list);
    }

    return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [entries, query]);

  const revisionDayCounts = useMemo(() => {
    return new Map(groupedEntries.map(([fecha, items]) => [fecha, items.length]));
  }, [groupedEntries]);

  const selectedRevisionIndex = useMemo(() => {
    if (!openDate) return -1;
    return groupedEntries.findIndex(([fecha]) => fecha === openDate);
  }, [groupedEntries, openDate]);

  const effectiveSelectedRevisionIndex =
    selectedRevisionIndex >= 0 ? selectedRevisionIndex : groupedEntries.length ? 0 : -1;
  const selectedRevisionGroup =
    effectiveSelectedRevisionIndex >= 0 ? groupedEntries[effectiveSelectedRevisionIndex] : null;
  const canGoToPreviousRevision =
    effectiveSelectedRevisionIndex >= 0 && effectiveSelectedRevisionIndex < groupedEntries.length - 1;
  const canGoToNextRevision = effectiveSelectedRevisionIndex > 0;
  const revisionCalendarCells = useMemo(
    () => getRevisionCalendarCells(revisionCalendarMonth),
    [revisionCalendarMonth]
  );

  useEffect(() => {
    setOpenDate((currentOpenDate) => {
      if (currentOpenDate && groupedEntries.some(([fecha]) => fecha === currentOpenDate)) {
        return currentOpenDate;
      }
      return groupedEntries[0]?.[0] ?? null;
    });
  }, [groupedEntries]);

  useEffect(() => {
    if (!openDate) return;
    setRevisionCalendarMonth(getMonthKeyFromDate(openDate));
  }, [openDate]);

  const metricSeriesByKey = useMemo(() => {
    const initial: Record<MetricKey, MetricPoint[]> = {
      CINTURA: [],
      CADERA: [],
      BRAZO_RELAJADO: [],
      BRAZO_FLEXIONADO: [],
      MUSLO: [],
      PESO_MEDIO: []
    };

    for (const entry of entries) {
      const metricKey = metricKeyFromQuestion(entry.pregunta);
      if (!metricKey) continue;
      const value = parseMetricValue(entry.respuesta);
      if (value === null) continue;
      initial[metricKey].push({ date: entry.fecha, value });
    }

    for (const key of Object.keys(initial) as MetricKey[]) {
      initial[key].sort((a, b) => a.date.localeCompare(b.date));
    }

    return initial;
  }, [entries]);

  const bodyMetricOptionsForSelect = BODY_METRIC_OPTIONS;
  const weightMetricSeries = metricSeriesByKey.PESO_MEDIO;
  const selectedMetricSeries = metricSeriesByKey[selectedMetric];
  const selectedMetricLabel =
    bodyMetricOptionsForSelect.find((option) => option.key === selectedMetric)?.label ??
    "METRICA";
  const peakModeEnabled = peakMode !== "none";
  const peakMaxNavigableDate = useMemo(() => {
    if (!peakActiveWindow) return null;
    return peakActiveWindow.endsOn.localeCompare(peakToday) < 0
      ? peakActiveWindow.endsOn
      : peakToday;
  }, [peakActiveWindow, peakToday]);
  const canGoToPreviousPeakDate = Boolean(
    peakActiveWindow &&
      peakSelectedDate &&
      peakSelectedDate.localeCompare(peakActiveWindow.startsOn) > 0
  );
  const canGoToNextPeakDate = Boolean(
    peakMaxNavigableDate &&
      peakSelectedDate &&
      peakSelectedDate.localeCompare(peakMaxNavigableDate) < 0
  );
  const isViewingTodayPeakDate = Boolean(peakSelectedDate && peakSelectedDate === peakToday);

  const uniqueDailyTrackerSteps = useMemo(() => {
    const byDate = new Map<string, { date: string; value: number; timestamp: string }>();

    for (const entry of dailyTrackerEntries) {
      if (entry.metric !== "steps") continue;
      if (!Number.isFinite(entry.value) || entry.value < 0) continue;
      if (!parseIsoDateOnly(entry.date)) continue;

      const existing = byDate.get(entry.date);
      if (!existing || entry.timestamp.localeCompare(existing.timestamp) > 0) {
        byDate.set(entry.date, {
          date: entry.date,
          value: Math.round(entry.value),
          timestamp: entry.timestamp
        });
      }
    }

    return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
  }, [dailyTrackerEntries]);

  const weeklyStepsAverages = useMemo<WeeklyStepsAverage[]>(() => {
    const byWeek = new Map<
      string,
      { weekStart: string; weekEnd: string; totalSteps: number; daysCount: number }
    >();

    for (const day of uniqueDailyTrackerSteps) {
      const week = getIsoWeekRange(day.date);
      if (!week) continue;

      const bucket = byWeek.get(week.weekStart) ?? {
        weekStart: week.weekStart,
        weekEnd: week.weekEnd,
        totalSteps: 0,
        daysCount: 0
      };
      bucket.totalSteps += day.value;
      bucket.daysCount += 1;
      byWeek.set(week.weekStart, bucket);
    }

    return Array.from(byWeek.values())
      .sort((a, b) => a.weekStart.localeCompare(b.weekStart))
      .map((item) => ({
        weekStart: item.weekStart,
        weekEnd: item.weekEnd,
        averageSteps: item.totalSteps / Math.max(item.daysCount, 1),
        daysCount: item.daysCount
      }));
  }, [uniqueDailyTrackerSteps]);

  const weeklyStepsChartSeries = useMemo<MetricPoint[]>(() => {
    return weeklyStepsAverages.map((item) => ({
      date: item.weekStart,
      value: item.averageSteps
    }));
  }, [weeklyStepsAverages]);

  useEffect(() => {
    router.prefetch("/tools");
    router.prefetch("/nutrition-plans");
    router.prefetch("/revision/new");
  }, [router]);

  const loadPeakModeData = useCallback(
    async (options?: { silent?: boolean; targetDate?: string; forceFormSync?: boolean }) => {
      const silent = Boolean(options?.silent);
      if (!silent) setPeakLoading(true);

      try {
        const requestedDate = options?.targetDate?.trim() ?? peakSelectedDateRef.current;
        const params = new URLSearchParams();
        if (requestedDate) {
          params.set("date", requestedDate);
        }
        const url = params.size
          ? `/api/tools/peak-mode-daily?${params.toString()}`
          : "/api/tools/peak-mode-daily";
        const res = await fetch(url, { cache: "no-store" });
        if (res.status === 401) {
          window.location.href = "/login";
          return;
        }

        const json = (await res.json()) as PeakModeDailyResponse & { error?: string };
        if (!res.ok) {
          throw new Error(json.error ?? "No se pudo cargar el formulario diario.");
        }

        const nextSelectedDate = json.selectedDate?.trim() || json.today || "";
        const shouldSyncForm =
          Boolean(options?.forceFormSync) ||
          !silent ||
          !peakFormDirtyRef.current ||
          requestedDate !== nextSelectedDate;

        setPeakToday(json.today ?? toLocalDateOnly(new Date()));
        setPeakMode(json.mode ?? "none");
        setPeakActiveWindow(json.activeWindow ?? null);
        setPeakTodaySubmitted(Boolean(json.todaySubmitted));
        setPeakSelectedSubmitted(Boolean(json.selectedSubmitted));
        setPeakWarning(json.warning?.trim() ?? "");
        peakSelectedDateRef.current = nextSelectedDate;
        setPeakSelectedDate(nextSelectedDate);

        if (shouldSyncForm) {
          peakFormDirtyRef.current = false;
          if (json.selectedLog) {
            setPeakDailyForm(toPeakModeFormFromLog(json.selectedLog));
          } else {
            setPeakDailyForm(createEmptyPeakModeForm());
          }
        }

        const modeEnabled = json.mode === "titan" || json.mode === "diablo";
        if (!silent) {
          setShowPeakReminder(modeEnabled && !json.todaySubmitted);
        } else if (!modeEnabled) {
          setShowPeakReminder(false);
        }
      } catch (error) {
        console.error(error);
        if (!silent) {
          toast.error("Error al cargar el formulario diario.");
          setPeakToday(toLocalDateOnly(new Date()));
          setPeakMode("none");
          setPeakActiveWindow(null);
          setPeakSelectedDate("");
          setPeakSelectedSubmitted(false);
          setPeakTodaySubmitted(false);
          setShowPeakReminder(false);
          setPeakWarning("");
          peakSelectedDateRef.current = "";
          peakFormDirtyRef.current = false;
        }
      } finally {
        if (!silent) setPeakLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    void loadPeakModeData();

    const intervalId = window.setInterval(() => {
      void loadPeakModeData({ silent: true });
    }, 60_000);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [loadPeakModeData]);

  useEffect(() => {
    const refreshFromCompetitionEvents = () => {
      void loadPeakModeData({ silent: true });
    };

    window.addEventListener("competition-mode:refresh", refreshFromCompetitionEvents);
    window.addEventListener("diablo-mode:refresh", refreshFromCompetitionEvents);

    return () => {
      window.removeEventListener("competition-mode:refresh", refreshFromCompetitionEvents);
      window.removeEventListener("diablo-mode:refresh", refreshFromCompetitionEvents);
    };
  }, [loadPeakModeData]);

  useEffect(() => {
    let active = true;

    try {
      const cachedRaw = window.localStorage.getItem(dashboardCacheKey);
      if (cachedRaw) {
        const cached = JSON.parse(cachedRaw) as DashboardClientCache;
        const isFresh =
          typeof cached?.timestamp === "number" &&
          Date.now() - cached.timestamp <= DASHBOARD_CACHE_TTL_MS;

        if (isFresh) {
          const cachedRevisions = Array.isArray(cached.revisions) ? cached.revisions : [];
          const cachedPlans = Array.isArray(cached.plans) ? cached.plans : [];
          const cachedDailyTrackerEntries = Array.isArray(cached.dailyTrackerEntries)
            ? cached.dailyTrackerEntries
            : [];
          setEntries(cachedRevisions);
          setPlans(cachedPlans);
          setDailyTrackerEntries(cachedDailyTrackerEntries);
          if (cachedRevisions.length) {
            setOpenDate(cachedRevisions[0].fecha);
          }
          setLoading(false);
          setPlansLoading(false);
        }
      }
    } catch {
      // ignore malformed local cache
    }

    async function load() {
      try {
        const [revisionsRes, plansRes, dailyTrackerRes] = await Promise.all([
          fetch("/api/revisions"),
          fetch("/api/nutrition-plans"),
          fetch("/api/tools/daily-tracker", { cache: "no-store" })
        ]);

        if (
          revisionsRes.status === 401 ||
          plansRes.status === 401 ||
          dailyTrackerRes.status === 401
        ) {
          window.location.href = "/login";
          return;
        }

        if (!revisionsRes.ok) throw new Error("No se pudo cargar el historial.");
        if (!plansRes.ok) throw new Error("No se pudieron cargar los planes nutricionales.");

        const revisionsJson = (await revisionsRes.json()) as { revisions: RevisionEntry[] };
        const plansJson = (await plansRes.json()) as { plans: NutritionPlan[] };
        let nextDailyTrackerEntries: DailyTrackerEntry[] = [];
        if (dailyTrackerRes.ok) {
          const dailyTrackerJson = (await dailyTrackerRes.json()) as {
            entries?: DailyTrackerEntry[];
          };
          nextDailyTrackerEntries = Array.isArray(dailyTrackerJson.entries)
            ? dailyTrackerJson.entries
            : [];
        } else {
          console.error("No se pudieron cargar los registros de pasos y peso.");
        }
        const nextEntries = revisionsJson.revisions ?? [];
        const nextPlans = plansJson.plans ?? [];

        if (!active) return;
        setEntries(nextEntries);
        setPlans(nextPlans);
        setDailyTrackerEntries(nextDailyTrackerEntries);
        if (nextEntries.length) {
          setOpenDate(nextEntries[0].fecha);
        }

        try {
          const payload: DashboardClientCache = {
            timestamp: Date.now(),
            revisions: nextEntries,
            plans: nextPlans,
            dailyTrackerEntries: nextDailyTrackerEntries
          };
          window.localStorage.setItem(dashboardCacheKey, JSON.stringify(payload));
        } catch {
          // ignore local storage errors
        }
      } catch (error) {
        console.error(error);
        toast.error("Error al cargar el historial.");
      } finally {
        if (active) {
          setLoading(false);
          setPlansLoading(false);
        }
      }
    }

    load();
    return () => {
      active = false;
    };
  }, [dashboardCacheKey, router]);

  useEffect(() => {
    if (selectedMetric === "PESO_MEDIO") {
      setSelectedMetric("CINTURA");
    }
  }, [selectedMetric]);

  useEffect(() => {
    if (plansLoading || !plans.length) return;

    const now = Date.now();
    const recentPlans = plans
      .flatMap((plan) => {
        const ts = getPlanModifiedTimestamp(plan);
        if (ts === null) return [];
        return [{ plan, ts }];
      })
      .filter((entry) => entry.ts <= now && now - entry.ts <= NEW_PLAN_WINDOW_MS)
      .sort((a, b) => b.ts - a.ts);

    if (!recentPlans.length) return;

    const latestEntry = recentPlans[0];

    const storageKey = `mat:last-seen-plan:${user.username.trim().toLowerCase()}`;
    const seenRaw = window.localStorage.getItem(storageKey);
    const seenTimestamp = seenRaw ? Date.parse(seenRaw) : Number.NaN;
    const shouldShow = Number.isNaN(seenTimestamp) || seenTimestamp < latestEntry.ts;

    if (!shouldShow) return;

    setNewPlanPopup({
      latestPlan: latestEntry.plan,
      latestSeenTimestamp: latestEntry.ts,
      recentCount: recentPlans.length
    });
  }, [plansLoading, plans, user.username]);

  function dismissNewPlanPopup() {
    if (!newPlanPopup) return;
    const storageKey = `mat:last-seen-plan:${user.username.trim().toLowerCase()}`;
    window.localStorage.setItem(storageKey, new Date(newPlanPopup.latestSeenTimestamp).toISOString());
    setNewPlanPopup(null);
  }

  function openLatestNewPlan() {
    if (!newPlanPopup) return;
    openPlanViewer(newPlanPopup.latestPlan);
    const storageKey = `mat:last-seen-plan:${user.username.trim().toLowerCase()}`;
    window.localStorage.setItem(storageKey, new Date(newPlanPopup.latestSeenTimestamp).toISOString());
    setNewPlanPopup(null);
  }

  function openPlanViewer(plan: NutritionPlan) {
    if (isMobileViewport()) {
      window.location.href = `/api/nutrition-plans/${plan.id}`;
      return;
    }
    setSelectedPlan(plan);
  }

  function updatePeakDailyFormField<K extends keyof PeakModeFormState>(
    key: K,
    value: PeakModeFormState[K]
  ) {
    peakFormDirtyRef.current = true;
    setPeakDailyForm((current) => ({
      ...current,
      [key]: value
    }));
  }

  async function goToPeakDate(date: string) {
    await loadPeakModeData({
      silent: true,
      targetDate: date,
      forceFormSync: true
    });
  }

  async function movePeakDate(offset: -1 | 1) {
    if (!peakSelectedDate) return;

    const nextDate = shiftDateOnly(peakSelectedDate, offset);
    if (!nextDate) return;
    if (peakActiveWindow && nextDate.localeCompare(peakActiveWindow.startsOn) < 0) return;
    if (peakMaxNavigableDate && nextDate.localeCompare(peakMaxNavigableDate) > 0) return;

    await goToPeakDate(nextDate);
  }

  async function submitPeakModeDailyForm() {
    if (!peakModeEnabled) {
      toast.error("El formulario diario solo esta disponible en modo titan o diablo.");
      return;
    }

    const requiredTextValues = [
      peakDailyForm.pasosDiarios,
      peakDailyForm.aguaLitros,
      peakDailyForm.frutaPiezas,
      peakDailyForm.verduraRaciones,
      peakDailyForm.cerealesIntegralesRaciones,
      peakDailyForm.hambreEscala,
      peakDailyForm.descansoEscala,
      peakDailyForm.horasSueno,
      peakDailyForm.estresEscala,
      peakDailyForm.molestiasDigestivasEscala,
      peakDailyForm.cumplimientoPlanEscala
    ];

    if (requiredTextValues.some((value) => !value.trim()) || !peakDailyForm.tuvoEntreno) {
      toast.error("Completa los campos del formulario diario. Los dos pesos son opcionales.");
      return;
    }

    const payload = {
      pesoAyunasKg: parseInputNumber(peakDailyForm.pesoAyunasKg),
      pesoNocturnoKg: parseInputNumber(peakDailyForm.pesoNocturnoKg),
      pasosDiarios: parseInputNumber(peakDailyForm.pasosDiarios),
      aguaLitros: parseInputNumber(peakDailyForm.aguaLitros),
      frutaPiezas: parseInputNumber(peakDailyForm.frutaPiezas),
      verduraRaciones: parseInputNumber(peakDailyForm.verduraRaciones),
      cerealesIntegralesRaciones: parseInputNumber(peakDailyForm.cerealesIntegralesRaciones),
      hambreEscala: parseInputNumber(peakDailyForm.hambreEscala),
      descansoEscala: parseInputNumber(peakDailyForm.descansoEscala),
      horasSueno: parseInputNumber(peakDailyForm.horasSueno),
      estresEscala: parseInputNumber(peakDailyForm.estresEscala),
      molestiasDigestivasEscala: parseInputNumber(peakDailyForm.molestiasDigestivasEscala),
      cumplimientoPlanEscala: parseInputNumber(peakDailyForm.cumplimientoPlanEscala),
      tuvoEntreno: peakDailyForm.tuvoEntreno === "si",
      dobleSesion: peakDailyForm.tuvoEntreno === "si" ? peakDailyForm.dobleSesion : false
    };
    const targetDate = peakSelectedDate || peakToday || toLocalDateOnly(new Date());

    if (Object.entries(payload).some(([key, value]) => {
      if (value !== null) return false;
      if (key === "pesoAyunasKg" || key === "pesoNocturnoKg") return peakDailyForm[key].trim() !== "";
      return true;
    })) {
      toast.error("Revisa los valores numericos del formulario diario.");
      return;
    }

    setPeakSaving(true);
    try {
      const res = await fetch("/api/tools/peak-mode-daily", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          date: targetDate,
          ...payload
        })
      });

      if (res.status === 401) {
        window.location.href = "/login";
        return;
      }

      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast.error(json.error ?? "No se pudo guardar el formulario diario.");
        return;
      }

      peakFormDirtyRef.current = false;
      toast.success(
        targetDate === peakToday
          ? "Formulario diario guardado."
          : `Formulario del ${formatDateLabel(targetDate)} guardado.`
      );
      setShowPeakReminder(false);
      await loadPeakModeData({
        silent: true,
        targetDate,
        forceFormSync: true
      });
    } catch (error) {
      console.error(error);
      toast.error("Error al guardar el formulario diario.");
    } finally {
      setPeakSaving(false);
    }
  }

  async function handleLogout() {
    const res = await fetch("/api/logout", { method: "POST" });
    if (!res.ok) {
      toast.error("No se pudo cerrar la sesión.");
      return;
    }
    window.location.href = "/login";
  }

  async function refreshRevisionEntries() {
    const res = await fetch("/api/revisions", { cache: "no-store" });
    if (res.status === 401) {
      window.location.href = "/login";
      return;
    }

    const json = (await res.json()) as { revisions?: RevisionEntry[]; error?: string };
    if (!res.ok) {
      throw new Error(json.error ?? "No se pudieron recargar las revisiones.");
    }

    const nextEntries = Array.isArray(json.revisions) ? json.revisions : [];
    setEntries(nextEntries);
    setOpenDate((currentOpen) => {
      if (currentOpen && nextEntries.some((item) => item.fecha === currentOpen)) {
        return currentOpen;
      }
      return nextEntries[0]?.fecha ?? null;
    });

    try {
      const payload: DashboardClientCache = {
        timestamp: Date.now(),
        revisions: nextEntries,
        plans,
        dailyTrackerEntries
      };
      window.localStorage.setItem(dashboardCacheKey, JSON.stringify(payload));
    } catch {
      // ignore local storage errors
    }
  }

  function goToRevisionByOffset(offset: -1 | 1) {
    if (effectiveSelectedRevisionIndex < 0) return;
    const nextGroup = groupedEntries[effectiveSelectedRevisionIndex + offset];
    if (!nextGroup) return;
    setOpenDate(nextGroup[0]);
    setEditingDate(null);
    setRevisionDraft({});
    setRevisionCalendarOpen(false);
  }

  function selectRevisionDate(fecha: string) {
    if (!revisionDayCounts.has(fecha)) return;
    setOpenDate(fecha);
    setEditingDate(null);
    setRevisionDraft({});
    setRevisionCalendarOpen(false);
  }

  function startEditingRevision(fecha: string, textItems: RevisionEntry[]) {
    const nextDraft: RevisionDraft = {};
    textItems.forEach((item, index) => {
      nextDraft[getRevisionDraftKey(item, index)] = item.respuesta;
    });
    setEditingDate(fecha);
    setRevisionDraft(nextDraft);
  }

  function cancelEditingRevision() {
    setEditingDate(null);
    setRevisionDraft({});
  }

  function updateRevisionDraftValue(item: RevisionEntry, index: number, value: string) {
    const key = getRevisionDraftKey(item, index);
    setRevisionDraft((current) => ({
      ...current,
      [key]: value
    }));
  }

  async function saveRevisionDraft(fecha: string, textItems: RevisionEntry[]) {
    if (!textItems.length) return;

    const answers = textItems.map((item, index) => {
      const key = getRevisionDraftKey(item, index);
      return {
        question: item.pregunta,
        answer: (revisionDraft[key] ?? item.respuesta).trim()
      };
    });

    if (answers.some((item) => !item.answer)) {
      toast.error("Todas las respuestas deben tener contenido antes de guardar.");
      return;
    }

    const syncDerivedMetrics = textItems.some((item, index) => {
      if (!isStepsAverageRevisionQuestion(item.pregunta)) return false;
      const key = getRevisionDraftKey(item, index);
      return (revisionDraft[key] ?? item.respuesta).trim() !== item.respuesta.trim();
    });

    setSavingRevisionDate(fecha);
    try {
      const response = await fetch("/api/revisions/submit", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          revisionDate: fecha,
          answers,
          syncDerivedMetrics
        })
      });

      if (response.status === 401) {
        window.location.href = "/login";
        return;
      }

      const json = (await response.json()) as { error?: string };
      if (!response.ok) {
        toast.error(json.error ?? "No se pudo modificar la revision.");
        return;
      }

      setEditingDate(null);
      setRevisionDraft({});
      toast.success("Revision modificada.");
      await refreshRevisionEntries();
      setOpenDate(fecha);
    } catch (error) {
      console.error(error);
      toast.error("Error al modificar la revision.");
    } finally {
      setSavingRevisionDate(null);
    }
  }

  async function addPhotosToRevision(fecha: string, selectedFiles: File[]) {
    if (!selectedFiles.length) return;
    if (selectedFiles.length > REVISION_PHOTO_MAX_FILES) {
      toast.error(`Puedes subir como máximo ${REVISION_PHOTO_MAX_FILES} fotos cada vez.`);
      return;
    }

    const invalidFile = selectedFiles.find((file) => !isLikelyAcceptedRevisionPhotoFile(file));
    if (invalidFile) {
      toast.error(`Formato no compatible: ${invalidFile.name}`);
      return;
    }

    setUploadingRevisionDate(fecha);
    try {
      const failedUploads: string[] = [];

      for (const file of selectedFiles) {
        try {
          const preparedPhoto = await prepareRevisionPhotoForUpload({ file });
          const form = new FormData();
          form.append("photos", preparedPhoto.file);
          form.append("revisionDate", fecha);

          const res = await fetch("/api/photos/upload", {
            method: "POST",
            body: form
          });
          if (res.status === 401) {
            window.location.href = "/login";
            return;
          }

          if (res.ok) {
            continue;
          }

          const message = await readResponseErrorMessage(
            res,
            `No se pudo subir la foto ${file.name}.`
          );
          failedUploads.push(file.name);
          await reportClientEvent({
            level: "warn",
            category: "dashboard-revision-photo-upload-failed",
            path: "/dashboard",
            message,
            context: {
              fileName: file.name,
              declaredMimeType: file.type || "",
              outputFileName: preparedPhoto.file.name,
              outputMimeType: preparedPhoto.outputMimeType,
              outputSizeBytes: preparedPhoto.outputSizeBytes,
              originalSizeBytes: preparedPhoto.originalSizeBytes,
              wasCompressed: preparedPhoto.wasCompressed,
              responseContentType: res.headers.get("content-type") ?? "",
              revisionDate: fecha,
              sizeBytes: preparedPhoto.outputSizeBytes,
              status: res.status
            }
          });
        } catch (error) {
          failedUploads.push(file.name);
          await reportClientEvent({
            level: "error",
            category: "dashboard-revision-photo-client-error-single",
            path: "/dashboard",
            message: error instanceof Error ? error.message : String(error),
            context: {
              fileName: file.name,
              declaredMimeType: file.type || "",
              revisionDate: fecha,
              sizeBytes: file.size
            }
          });
        }
      }

      if (failedUploads.length) {
        toast.error(
          failedUploads.length === 1
            ? `No se pudo subir 1 foto: ${failedUploads[0]}.`
            : `No se pudieron subir ${failedUploads.length} fotos.`
        );
      } else {
        toast.success(
          selectedFiles.length === 1
            ? "Foto añadida a la revisión."
            : "Fotos añadidas a la revisión."
        );
      }

      await refreshRevisionEntries();
    } catch (error) {
      console.error(error);
      await reportClientEvent({
        level: "error",
        category: "dashboard-revision-photo-client-error",
        path: "/dashboard",
        message: error instanceof Error ? error.message : String(error),
        context: {
          revisionDate: fecha,
          selectedFiles: selectedFiles.map((file) => ({
            name: file.name,
            sizeBytes: file.size,
            type: file.type || ""
          }))
        }
      });
      toast.error("Error al añadir fotos a la revisión.");
    } finally {
      setUploadingRevisionDate(null);
    }
  }

  const selectedRevisionDate = selectedRevisionGroup?.[0] ?? null;
  const selectedRevisionItems = selectedRevisionGroup?.[1] ?? [];
  const selectedTextItems = selectedRevisionItems.filter((item) => !item.imageUrl);
  const selectedImageItems = selectedRevisionItems.filter((item) => item.imageUrl);
  const selectedRevisionIsEditing = Boolean(
    selectedRevisionDate && editingDate === selectedRevisionDate
  );
  const expandedChartDetails =
    expandedChart === "weight"
      ? {
          eyebrow: "Peso medio",
          points: weightMetricSeries,
          unit: "kg" as const
        }
      : expandedChart === "body"
        ? {
            eyebrow: "Metricas corporales",
            points: selectedMetricSeries,
            unit: "cm" as const
          }
        : expandedChart === "steps"
          ? {
              eyebrow: "Pasos medios",
              points: weeklyStepsChartSeries,
              unit: "pasos" as const
            }
          : null;

  return (
    <MotionPage>
      <div className="app-page-container mx-auto w-full space-y-7 px-4 py-8 md:px-8">
        <header className="rounded-2xl border border-white/10 bg-brand-surface/70 p-4 backdrop-blur">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <BrandLogo />
            <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center sm:justify-end">
              <Link href="/dashboard">
                <BrandButton className="w-full justify-center px-4 py-2 sm:w-auto">
                  Dashboard
                </BrandButton>
              </Link>
              <Link href="/tools">
                <BrandButton variant="ghost" className="w-full justify-center px-4 py-2 sm:w-auto">
                  Herramientas
                </BrandButton>
              </Link>
              <Link href="/tools/making-weight">
                <BrandButton variant="ghost" className="w-full justify-center px-4 py-2 sm:w-auto">Making Weight</BrandButton>
              </Link>
              <Link href="/nutrition-plans">
                <BrandButton variant="ghost" className="w-full justify-center px-4 py-2 sm:w-auto">
                  Planes nutricionales
                </BrandButton>
              </Link>
              <div className="px-2 text-left sm:text-right">
                <p className="text-xs uppercase tracking-[0.2em] text-brand-muted">Hola</p>
                <p className="font-semibold text-brand-text">{user.name}</p>
              </div>
              <BrandButton
                variant="ghost"
                className="w-full justify-center px-4 py-2 sm:w-auto"
                onClick={handleLogout}
              >
                <LogOut className="mr-2 h-4 w-4" />
                Logout
              </BrandButton>
            </div>
          </div>
        </header>

        <motion.section
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.08, duration: 0.45 }}
          className="rounded-3xl border border-brand-accent/25 bg-brand-surface p-6 shadow-glow"
        >
          <p className="text-xs uppercase tracking-[0.25em] text-brand-muted">Seguimiento</p>
          <h1 className="mt-2 text-3xl font-bold text-brand-text">Control semanal de revisión</h1>
          <p className="mt-3 max-w-2xl text-sm text-brand-muted">
            Registra respuestas, sube fotos opcionales y consulta la evolución completa con filtros
            y búsqueda.
          </p>
          <div className="mt-6">
            <Link href="/revision/new">
              <BrandButton>Nueva revisión</BrandButton>
            </Link>
          </div>
        </motion.section>

        {peakLoading ? (
          <section className="rounded-2xl border border-white/10 bg-brand-surface/70 p-4">
            <Skeleton className="h-5 w-56" />
            <Skeleton className="mt-3 h-4 w-full" />
            <div className="mt-4 grid gap-3 md:grid-cols-2">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          </section>
        ) : peakModeEnabled ? (
          <section
            id="peak-daily-form"
            className={
              peakMode === "diablo"
                ? "rounded-2xl border border-red-400/30 bg-red-950/20 p-4"
                : "rounded-2xl border border-violet-400/30 bg-violet-950/20 p-4"
            }
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs uppercase tracking-[0.22em] text-brand-muted">
                  {formatPeakModeName(peakMode)}
                </p>
                <h2 className="mt-1 text-lg font-semibold text-brand-text">
                  Registro diario obligatorio
                </h2>
                {peakActiveWindow ? (
                  <p className="mt-1 text-xs text-brand-muted">
                    Ventana activa: {formatDateLabel(peakActiveWindow.startsOn)} -{" "}
                    {formatDateLabel(peakActiveWindow.endsOn)} | Competicion:{" "}
                    {formatDateLabel(peakActiveWindow.competitionDate)}
                  </p>
                ) : null}
              </div>
              <div className="flex flex-col items-stretch gap-2 sm:items-end">
                <div className="flex items-center gap-2 self-end rounded-xl border border-white/10 bg-black/20 p-1">
                  <button
                    type="button"
                    onClick={() => void movePeakDate(-1)}
                    disabled={!canGoToPreviousPeakDate}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-black/20 text-brand-text transition hover:border-brand-accent/45 hover:bg-black/30 disabled:cursor-not-allowed disabled:opacity-40"
                    aria-label="Ver dia anterior"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <div className="min-w-[168px] px-2 text-center">
                    <p className="text-[10px] uppercase tracking-[0.18em] text-brand-muted">
                      Fecha del registro
                    </p>
                    <p className="mt-0.5 text-sm font-semibold text-brand-text">
                      {peakSelectedDate ? formatDateLabel(peakSelectedDate) : formatDateLabel(peakToday)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void movePeakDate(1)}
                    disabled={!canGoToNextPeakDate}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-black/20 text-brand-text transition hover:border-brand-accent/45 hover:bg-black/30 disabled:cursor-not-allowed disabled:opacity-40"
                    aria-label="Ver dia siguiente"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
                <span
                  className={
                    peakSelectedSubmitted
                      ? "rounded-lg border border-emerald-300/30 bg-emerald-500/10 px-3 py-1.5 text-center text-xs font-semibold text-emerald-200"
                      : "rounded-lg border border-amber-300/30 bg-amber-500/10 px-3 py-1.5 text-center text-xs font-semibold text-amber-200"
                  }
                >
                  {peakSelectedSubmitted
                    ? isViewingTodayPeakDate
                      ? "Completado hoy"
                      : "Registro existente"
                    : isViewingTodayPeakDate
                      ? "Pendiente hoy"
                      : "Sin registro"}
                </span>
              </div>
            </div>

            <div className="mt-4 rounded-xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-brand-muted">
              {peakSelectedSubmitted
                ? "Ya existe un registro para esta fecha. Si lo guardas de nuevo, se sobrescribira."
                : "No hay registro guardado para esta fecha. Puedes completarlo ahora si esta dentro de la ventana activa."}
            </div>

            <p className="mt-3 text-sm text-brand-muted">Los pesos son opcionales. Si no te has podido pesar, deja ese campo vacío.</p>
            <div className="mt-4 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              <PeakNumberField
                icon={Scale}
                label="Peso en ayunas (Kg)"
                unit="kg"
                value={peakDailyForm.pesoAyunasKg}
                onChange={(value) => updatePeakDailyFormField("pesoAyunasKg", value)}
                placeholder="Ej: 82.4"
              />
              <PeakNumberField
                icon={Scale}
                label="Peso nocturno (Kg)"
                unit="kg"
                value={peakDailyForm.pesoNocturnoKg}
                onChange={(value) => updatePeakDailyFormField("pesoNocturnoKg", value)}
                placeholder="Ej: 83.1"
              />
              <PeakNumberField
                icon={Footprints}
                label="Pasos diarios"
                unit="pasos"
                value={peakDailyForm.pasosDiarios}
                onChange={(value) => updatePeakDailyFormField("pasosDiarios", value)}
                placeholder="Ej: 9600"
              />
              <PeakNumberField
                icon={Droplets}
                label="Ingesta de agua (L)"
                unit="L"
                value={peakDailyForm.aguaLitros}
                onChange={(value) => updatePeakDailyFormField("aguaLitros", value)}
                placeholder="Ej: 3.5"
              />
              <PeakNumberField
                icon={Apple}
                label="Piezas de fruta"
                unit="r"
                value={peakDailyForm.frutaPiezas}
                onChange={(value) => updatePeakDailyFormField("frutaPiezas", value)}
                placeholder="Ej: 3"
              />
              <PeakNumberField
                icon={Leaf}
                label="Raciones de verdura"
                unit="r"
                value={peakDailyForm.verduraRaciones}
                onChange={(value) => updatePeakDailyFormField("verduraRaciones", value)}
                placeholder="Ej: 2"
              />
              <PeakNumberField
                icon={Wheat}
                label="Raciones de cereales integrales"
                unit="r"
                value={peakDailyForm.cerealesIntegralesRaciones}
                onChange={(value) => updatePeakDailyFormField("cerealesIntegralesRaciones", value)}
                placeholder="Ej: 2"
              />
              <PeakScaleField
                icon={UtensilsCrossed}
                label="Escala de hambre (1-5)"
                value={peakDailyForm.hambreEscala}
                onChange={(value) => updatePeakDailyFormField("hambreEscala", value)}
                min={1}
                max={5}
              />
              <PeakScaleField
                icon={MoonStar}
                label="Escala de descanso (1-5)"
                value={peakDailyForm.descansoEscala}
                onChange={(value) => updatePeakDailyFormField("descansoEscala", value)}
                min={1}
                max={5}
              />
              <PeakNumberField
                icon={Clock3}
                label="Horas de sueno"
                unit="h"
                value={peakDailyForm.horasSueno}
                onChange={(value) => updatePeakDailyFormField("horasSueno", value)}
                placeholder="Ej: 7.5"
              />
              <PeakScaleField
                icon={Brain}
                label="Escala de estres (0-5)"
                value={peakDailyForm.estresEscala}
                onChange={(value) => updatePeakDailyFormField("estresEscala", value)}
                min={0}
                max={5}
              />
              <PeakScaleField
                icon={Activity}
                label="Molestias digestivas (0-5)"
                value={peakDailyForm.molestiasDigestivasEscala}
                onChange={(value) =>
                  updatePeakDailyFormField("molestiasDigestivasEscala", value)
                }
                min={0}
                max={5}
              />
              <PeakScaleField
                icon={ClipboardCheck}
                label="Cumplimiento del plan (1-5)"
                value={peakDailyForm.cumplimientoPlanEscala}
                onChange={(value) => updatePeakDailyFormField("cumplimientoPlanEscala", value)}
                min={1}
                max={5}
              />
            </div>

            {peakWarning ? (
              <div className="mt-4 rounded-xl border border-amber-300/35 bg-amber-500/10 px-4 py-3 text-sm text-amber-100">
                {peakWarning}
              </div>
            ) : null}

            <div className="mt-4 rounded-xl border border-white/10 bg-black/25 p-4">
              <p className="flex items-center gap-2 text-xs uppercase tracking-[0.14em] text-brand-muted">
                <Dumbbell className="h-4 w-4 text-brand-accent" />
                Sesion de entreno
              </p>
              <div className="mt-3 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => updatePeakDailyFormField("tuvoEntreno", "si")}
                  className={
                    peakDailyForm.tuvoEntreno === "si"
                      ? "inline-flex items-center gap-1 rounded-lg border border-brand-accent/60 bg-brand-accent/15 px-3 py-2 text-xs font-semibold text-brand-text"
                      : "inline-flex items-center gap-1 rounded-lg border border-white/20 bg-black/25 px-3 py-2 text-xs text-brand-text transition hover:border-brand-accent/45"
                  }
                >
                  <Dumbbell className="h-3.5 w-3.5" />
                  SI
                </button>
                <button
                  type="button"
                  onClick={() => {
                    updatePeakDailyFormField("tuvoEntreno", "no");
                    updatePeakDailyFormField("dobleSesion", false);
                  }}
                  className={
                    peakDailyForm.tuvoEntreno === "no"
                      ? "inline-flex items-center gap-1 rounded-lg border border-brand-accent/60 bg-brand-accent/15 px-3 py-2 text-xs font-semibold text-brand-text"
                      : "inline-flex items-center gap-1 rounded-lg border border-white/20 bg-black/25 px-3 py-2 text-xs text-brand-text transition hover:border-brand-accent/45"
                  }
                >
                  <X className="h-3.5 w-3.5" />
                  NO
                </button>
              </div>
              <label className="mt-3 inline-flex items-center gap-2 rounded-lg border border-white/15 bg-black/20 px-3 py-2 text-xs text-brand-muted">
                <input
                  type="checkbox"
                  checked={peakDailyForm.dobleSesion}
                  disabled={peakDailyForm.tuvoEntreno !== "si"}
                  onChange={(event) =>
                    updatePeakDailyFormField("dobleSesion", event.target.checked)
                  }
                  className="h-4 w-4 rounded border-white/20 bg-black/20 accent-brand-accent"
                />
                <Repeat2 className="h-3.5 w-3.5 text-brand-accent" />
                Entrenamiento con doble sesion
              </label>
            </div>

            <div className="mt-4">
              <BrandButton onClick={submitPeakModeDailyForm} disabled={peakSaving}>
                {peakSaving ? "Guardando..." : "Guardar formulario diario"}
              </BrandButton>
            </div>
          </section>
        ) : null}

        <section className="rounded-2xl border border-white/10 bg-brand-surface/70 p-4">
          <div className="mb-4">
            <p className="text-xs uppercase tracking-[0.2em] text-brand-muted">Evolucion</p>
            <h2 className="mt-1 text-lg font-semibold text-brand-text">
              Graficas de seguimiento
            </h2>
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <article className="relative rounded-2xl border border-white/10 bg-black/20 p-4">
              <ChartExpandButton
                label="Ver grafica de peso medio ampliada"
                onClick={() => setExpandedChart("weight")}
              />
              <div className="mb-3 min-h-[4.5rem] pr-12 lg:pr-10">
                <p className="text-xs uppercase tracking-[0.18em] text-brand-muted">
                  Peso medio
                </p>
              </div>
              <EvolutionChart points={weightMetricSeries} unit="kg" framed={false} />
            </article>

            <article className="relative rounded-2xl border border-white/10 bg-black/20 p-4">
              <ChartExpandButton
                label="Ver grafica de metricas ampliada"
                onClick={() => setExpandedChart("body")}
              />
              <div className="mb-3 flex min-h-[4.5rem] flex-col gap-3 pr-12 sm:flex-row sm:items-start sm:justify-between lg:pr-10">
                <div>
                  <p className="text-xs uppercase tracking-[0.18em] text-brand-muted">
                    Metricas corporales
                  </p>
                </div>
                <label className="w-full text-xs text-brand-muted sm:max-w-[13rem]">
                  <select
                    value={selectedMetric}
                    onChange={(event) => setSelectedMetric(event.target.value as MetricKey)}
                    aria-label="Seleccionar metrica corporal"
                    className="mt-1 w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-sm text-brand-text outline-none transition focus:border-brand-accent/60"
                  >
                    {bodyMetricOptionsForSelect.map((option) => (
                      <option key={option.key} value={option.key}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <EvolutionChart points={selectedMetricSeries} unit="cm" framed={false} />
            </article>

            <article className="relative rounded-2xl border border-white/10 bg-black/20 p-4">
              <ChartExpandButton
                label="Ver grafica de pasos ampliada"
                onClick={() => setExpandedChart("steps")}
              />
              <div className="mb-3 min-h-[4.5rem] pr-12 lg:pr-10">
                <p className="text-xs uppercase tracking-[0.18em] text-brand-muted">
                  Pasos medios
                </p>
              </div>
              <EvolutionChart points={weeklyStepsChartSeries} unit="pasos" framed={false} />
            </article>
          </div>
        </section>

        <section className="space-y-4">
          <div className="rounded-2xl border border-white/10 bg-brand-surface/70 p-4">
            <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_auto]">
              <label className="relative min-w-0 w-full">
                <Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-brand-muted" />
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Buscar por pregunta o respuesta"
                  className="min-w-0 w-full max-w-full rounded-xl border border-white/10 bg-black/20 py-3 pl-10 pr-3 text-sm text-brand-text outline-none transition focus:border-brand-accent/60"
                />
              </label>
              <div className="relative min-w-0">
                <button
                  type="button"
                  onClick={() => setRevisionCalendarOpen((current) => !current)}
                  className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-brand-text outline-none transition hover:border-brand-accent/50 hover:bg-black/30 md:w-auto"
                  aria-label="Abrir calendario de revisiones"
                >
                  <Calendar className="h-4 w-4 text-brand-accent" />
                  <span>{selectedRevisionDate ? formatDateLabel(selectedRevisionDate) : "Calendario"}</span>
                </button>

                {revisionCalendarOpen ? (
                  <div className="absolute right-0 top-full z-30 mt-2 w-[min(92vw,22rem)] rounded-xl border border-white/10 bg-[#111114] p-3 shadow-glow">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setRevisionCalendarMonth((current) => shiftMonthKey(current, -1))
                        }
                        className="rounded-lg border border-white/15 p-2 text-brand-text transition hover:bg-white/10"
                        aria-label="Mes anterior"
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </button>
                      <p className="text-sm font-semibold capitalize text-brand-text">
                        {formatMonthLabel(revisionCalendarMonth)}
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          setRevisionCalendarMonth((current) => shiftMonthKey(current, 1))
                        }
                        className="rounded-lg border border-white/15 p-2 text-brand-text transition hover:bg-white/10"
                        aria-label="Mes siguiente"
                      >
                        <ChevronRight className="h-4 w-4" />
                      </button>
                    </div>

                    <div className="mt-3 grid grid-cols-7 gap-1 text-center text-[11px] uppercase tracking-[0.14em] text-brand-muted">
                      {REVISION_CALENDAR_WEEKDAYS.map((day) => (
                        <span key={day} className="py-1">
                          {day}
                        </span>
                      ))}
                    </div>
                    <div className="mt-1 grid grid-cols-7 gap-1">
                      {revisionCalendarCells.map((cell, index) => {
                        if (!cell) {
                          return <div key={`empty-${index}`} className="aspect-square" />;
                        }

                        const hasRevision = revisionDayCounts.has(cell);
                        const isSelected = selectedRevisionDate === cell;
                        return (
                          <button
                            key={cell}
                            type="button"
                            onClick={() => selectRevisionDate(cell)}
                            disabled={!hasRevision}
                            className={
                              isSelected
                                ? "aspect-square rounded-lg border border-brand-accent/70 bg-brand-accent/15 text-sm font-semibold text-brand-text"
                                : hasRevision
                                  ? "aspect-square rounded-lg border border-red-400/35 bg-red-500/10 text-sm font-semibold text-red-200 transition hover:bg-red-500/20"
                                  : "aspect-square rounded-lg border border-transparent text-sm text-brand-muted/45"
                            }
                          >
                            {Number(cell.slice(8))}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          </div>

          {loading ? (
            <div className="space-y-3">
              {Array.from({ length: 3 }).map((_, index) => (
                <div key={index} className="rounded-2xl border border-white/10 bg-brand-surface/70 p-4">
                  <Skeleton className="h-5 w-40" />
                  <Skeleton className="mt-3 h-4 w-full" />
                  <Skeleton className="mt-2 h-4 w-4/5" />
                </div>
              ))}
            </div>
          ) : groupedEntries.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-brand-surface/70 p-8 text-center text-brand-muted">
              No hay revisiones para los filtros actuales.
            </div>
          ) : selectedRevisionDate ? (
            <motion.article
              key={selectedRevisionDate}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="overflow-hidden rounded-2xl border border-white/10 bg-brand-surface/75 transition hover:border-brand-accent/40 hover:shadow-glow"
            >
              <div className="grid grid-cols-[2.75rem_minmax(0,1fr)_2.75rem] items-center gap-2 px-4 py-4">
                <button
                  type="button"
                  onClick={() => goToRevisionByOffset(1)}
                  disabled={!canGoToPreviousRevision}
                  className="inline-flex aspect-square items-center justify-center rounded-xl border border-white/15 text-brand-text transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-35"
                  aria-label="Revision anterior"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>
                <div className="min-w-0 text-center">
                  <p className="text-xs uppercase tracking-[0.2em] text-brand-muted">
                    Revision seleccionada
                  </p>
                  <h2 className="mt-1 truncate text-lg font-semibold text-brand-text">
                    {formatDateLabel(selectedRevisionDate)}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => goToRevisionByOffset(-1)}
                  disabled={!canGoToNextRevision}
                  className="inline-flex aspect-square items-center justify-center rounded-xl border border-white/15 text-brand-text transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-35"
                  aria-label="Revision posterior"
                >
                  <ChevronRight className="h-5 w-5" />
                </button>
              </div>

              <div className="border-t border-white/10">
                <div className="space-y-3 p-4">
                  <div className="flex flex-wrap justify-end gap-2">
                    <label
                      className={
                        uploadingRevisionDate === selectedRevisionDate
                          ? "inline-flex items-center gap-1 rounded-lg border border-brand-accent/35 bg-brand-accent/10 px-3 py-1.5 text-xs font-medium text-brand-text opacity-65"
                          : "inline-flex cursor-pointer items-center gap-1 rounded-lg border border-brand-accent/35 bg-brand-accent/10 px-3 py-1.5 text-xs font-medium text-brand-text transition hover:bg-brand-accent/20"
                      }
                    >
                      <ImagePlus className="h-3.5 w-3.5" />
                      {uploadingRevisionDate === selectedRevisionDate ? "Subiendo..." : "Anadir fotos"}
                      <input
                        type="file"
                        accept={REVISION_PHOTO_ACCEPT_ATTRIBUTE}
                        multiple
                        className="hidden"
                        disabled={uploadingRevisionDate === selectedRevisionDate}
                        onChange={(event) => {
                          const selectedFiles = Array.from(event.currentTarget.files ?? []);
                          event.currentTarget.value = "";
                          void addPhotosToRevision(selectedRevisionDate, selectedFiles);
                        }}
                      />
                    </label>

                    {selectedTextItems.length ? (
                      selectedRevisionIsEditing ? (
                        <>
                          <button
                            type="button"
                            onClick={() => void saveRevisionDraft(selectedRevisionDate, selectedTextItems)}
                            disabled={savingRevisionDate === selectedRevisionDate}
                            className="inline-flex items-center gap-1 rounded-lg border border-brand-accent/40 bg-brand-accent/10 px-3 py-1.5 text-xs font-medium text-brand-text transition hover:bg-brand-accent/20 disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            <Save className="h-3.5 w-3.5" />
                            {savingRevisionDate === selectedRevisionDate ? "Guardando..." : "Guardar cambios"}
                          </button>
                          <button
                            type="button"
                            onClick={cancelEditingRevision}
                            disabled={savingRevisionDate === selectedRevisionDate}
                            className="inline-flex items-center gap-1 rounded-lg border border-white/20 px-3 py-1.5 text-xs text-brand-text transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            <X className="h-3.5 w-3.5" />
                            Cancelar
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => startEditingRevision(selectedRevisionDate, selectedTextItems)}
                          disabled={uploadingRevisionDate === selectedRevisionDate}
                          className="inline-flex items-center gap-1 rounded-lg border border-white/20 px-3 py-1.5 text-xs text-brand-text transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Modificar
                        </button>
                      )
                    ) : null}
                  </div>

                  {selectedTextItems.map((item, itemIndex) => {
                    const draftKey = getRevisionDraftKey(item, itemIndex);
                    return (
                      <div
                        key={`${selectedRevisionDate}-${itemIndex}`}
                        className="rounded-xl border border-white/10 bg-black/25 p-4"
                      >
                        <p className="text-xs uppercase tracking-[0.18em] text-brand-muted">
                          {item.pregunta}
                        </p>
                        {selectedRevisionIsEditing ? (
                          <textarea
                            value={revisionDraft[draftKey] ?? item.respuesta}
                            onChange={(event) =>
                              updateRevisionDraftValue(item, itemIndex, event.target.value)
                            }
                            rows={3}
                            className="mt-2 w-full rounded-lg border border-white/10 bg-black/30 p-3 text-sm text-brand-text outline-none transition focus:border-brand-accent/60"
                          />
                        ) : (
                          <p className="mt-2 whitespace-pre-wrap text-sm text-brand-text">
                            {item.respuesta}
                          </p>
                        )}
                      </div>
                    );
                  })}

                  {selectedImageItems.length ? (
                    <div className="rounded-xl border border-white/10 bg-black/25 p-4">
                      <p className="text-xs uppercase tracking-[0.18em] text-brand-muted">
                        Galeria de fotos
                      </p>
                      <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
                        {selectedImageItems.map((item, itemIndex) => (
                          <button
                            key={`${selectedRevisionDate}-img-${itemIndex}`}
                            type="button"
                            onClick={() => setLightboxImage(item.imageUrl)}
                            className="overflow-hidden rounded-lg border border-white/15"
                          >
                            <img
                              src={item.imageUrl ?? ""}
                              alt={item.pregunta}
                              className="h-28 w-full object-cover transition duration-300 hover:scale-[1.05]"
                            />
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>
              </div>
            </motion.article>
          ) : null}
        </section>
      </div>

      <AnimatePresence>
        {showPeakReminder && peakModeEnabled && !peakTodaySubmitted ? (
          <motion.div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowPeakReminder(false)}
          >
            <motion.div
              initial={{ scale: 0.95, y: 12 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.98, opacity: 0 }}
              transition={{ type: "spring", stiffness: 240, damping: 24 }}
              className="w-full max-w-md rounded-2xl border border-brand-accent/35 bg-brand-surface/95 p-5 shadow-glow backdrop-blur"
              onClick={(event) => event.stopPropagation()}
            >
              <p className="text-xs uppercase tracking-[0.2em] text-brand-muted">
                Recordatorio diario
              </p>
              <h3 className="mt-2 text-lg font-semibold text-brand-text">
                Completa tu formulario de {formatPeakModeName(peakMode).toLowerCase()}
              </h3>
              <p className="mt-2 text-sm text-brand-muted">
                Aun no has registrado los datos de hoy. Este registro es obligatorio y diario en
                semanas de precompeticion/competicion.
              </p>
              <div className="mt-4 flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowPeakReminder(false);
                    void goToPeakDate(peakToday || toLocalDateOnly(new Date()));
                    document.getElementById("peak-daily-form")?.scrollIntoView({
                      behavior: "smooth",
                      block: "start"
                    });
                  }}
                  className="inline-flex items-center rounded-lg border border-brand-accent/45 bg-brand-accent/10 px-3 py-1.5 text-xs font-medium text-brand-text transition hover:bg-brand-accent/20"
                >
                  Completar ahora
                </button>
                <button
                  type="button"
                  onClick={() => setShowPeakReminder(false)}
                  className="inline-flex items-center rounded-lg border border-white/20 px-3 py-1.5 text-xs text-brand-text transition hover:bg-white/10"
                >
                  Cerrar
                </button>
              </div>
            </motion.div>
          </motion.div>
        ) : null}

        {newPlanPopup ? (
          <motion.aside
            initial={{ opacity: 0, y: 26, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.98 }}
            transition={{ type: "spring", stiffness: 260, damping: 24 }}
            className="fixed bottom-5 right-5 z-40 w-[min(92vw,380px)] rounded-2xl border border-brand-accent/40 bg-brand-surface/95 p-4 shadow-glow backdrop-blur"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2">
                <BellRing className="mt-0.5 h-5 w-5 text-brand-accent" />
                <div>
                  <p className="text-sm font-semibold text-brand-text">
                    Nuevo plan nutricional disponible
                  </p>
                  <p className="mt-1 text-xs text-brand-muted">
                    Se detecto{" "}
                    <span className="font-semibold text-brand-text">{newPlanPopup.recentCount}</span>{" "}
                    documento
                    {newPlanPopup.recentCount > 1 ? "s" : ""} nuevo
                    {newPlanPopup.recentCount > 1 ? "s" : ""} en las ultimas 24h.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={dismissNewPlanPopup}
                className="rounded-md border border-white/15 p-1 text-brand-muted transition hover:bg-white/10 hover:text-brand-text"
                aria-label="Cerrar aviso"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={openLatestNewPlan}
                className="inline-flex items-center gap-1 rounded-lg border border-brand-accent/45 bg-brand-accent/10 px-3 py-1.5 text-xs font-medium text-brand-text transition hover:bg-brand-accent/20"
              >
                <Eye className="h-3.5 w-3.5" />
                Ver ahora
              </button>
              <button
                type="button"
                onClick={dismissNewPlanPopup}
                className="inline-flex items-center rounded-lg border border-white/20 px-3 py-1.5 text-xs text-brand-text transition hover:bg-white/10"
              >
                Mas tarde
              </button>
            </div>
          </motion.aside>
        ) : null}

        {expandedChartDetails ? (
          <motion.div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 lg:p-6"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setExpandedChart(null)}
          >
            <motion.div
              initial={{ scale: 0.96, y: 14 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.98, opacity: 0 }}
              transition={{ type: "spring", stiffness: 210, damping: 24 }}
              className="w-[min(92vw,72rem)] max-h-[86vh] overflow-y-auto rounded-2xl border border-brand-accent/30 bg-[#0f0f11] p-5 shadow-glow"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <p className="text-xs uppercase tracking-[0.2em] text-brand-muted">
                    {expandedChartDetails.eyebrow}
                  </p>
                  {expandedChart === "body" ? (
                    <p className="mt-1 text-sm font-semibold text-brand-text">
                      {selectedMetricLabel}
                    </p>
                  ) : null}
                </div>
                <div className="flex flex-wrap items-end justify-end gap-2">
                  {expandedChart === "body" ? (
                    <label className="w-48 text-xs text-brand-muted">
                      <select
                        value={selectedMetric}
                        onChange={(event) => setSelectedMetric(event.target.value as MetricKey)}
                        aria-label="Seleccionar metrica corporal"
                        className="mt-1 w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-sm text-brand-text outline-none transition focus:border-brand-accent/60"
                      >
                        {bodyMetricOptionsForSelect.map((option) => (
                          <option key={option.key} value={option.key}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => setExpandedChart(null)}
                    className="inline-flex h-10 items-center gap-2 rounded-xl border border-white/15 bg-black/20 px-3 text-sm text-brand-text outline-none transition hover:border-brand-accent/55 hover:bg-white/10 focus:border-brand-accent/70"
                  >
                    <X className="h-4 w-4" />
                    Cerrar
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-white/10 bg-black/25 p-4">
                <EvolutionChart
                  points={expandedChartDetails.points}
                  unit={expandedChartDetails.unit}
                  framed={false}
                />
              </div>
            </motion.div>
          </motion.div>
        ) : null}

        {selectedPlan ? (
          <motion.div
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/85 p-2 sm:items-center sm:p-5"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setSelectedPlan(null)}
          >
            <motion.div
              initial={{ scale: 0.96, y: 10 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.98, opacity: 0 }}
              transition={{ type: "spring", stiffness: 210, damping: 24 }}
              className="flex h-[92dvh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-brand-accent/35 bg-[#0f0f11] sm:h-[86vh]"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="flex flex-col gap-2 border-b border-white/10 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2 text-sm text-brand-text">
                  <FileText className="h-4 w-4 text-brand-accent" />
                  <span className="truncate">{selectedPlan.name}</span>
                </div>
                <div className="flex w-full flex-wrap items-center justify-end gap-2 sm:w-auto">
                  <a
                    href={`/api/nutrition-plans/${selectedPlan.id}?download=1`}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/20 px-3 py-1.5 text-xs text-brand-text transition hover:bg-white/10"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Descargar
                  </a>
                  <a
                    href={`/api/nutrition-plans/${selectedPlan.id}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-brand-accent/40 px-3 py-1.5 text-xs text-brand-text transition hover:bg-brand-accent/10"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    Abrir
                  </a>
                  <button
                    type="button"
                    onClick={() => setSelectedPlan(null)}
                    className="rounded-lg border border-white/20 px-3 py-1.5 text-xs text-brand-text transition hover:bg-white/10"
                  >
                    Cerrar
                  </button>
                </div>
              </div>
              <div className="flex-1 min-h-0 bg-white">
                <iframe
                  title={selectedPlan.name}
                  src={buildNutritionPlanViewerSrc(selectedPlan.id)}
                  className="h-full w-full border-0 bg-white"
                />
              </div>
            </motion.div>
          </motion.div>
        ) : null}

        {lightboxImage ? (
          <motion.div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-5"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setLightboxImage(null)}
          >
            <motion.img
              src={lightboxImage}
              alt="Revision"
              initial={{ scale: 0.92, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.96, opacity: 0 }}
              transition={{ type: "spring", stiffness: 220, damping: 24 }}
              className="max-h-[88vh] w-auto max-w-5xl rounded-xl border border-brand-accent/35"
              onClick={(event) => event.stopPropagation()}
            />
          </motion.div>
        ) : null}
      </AnimatePresence>
    </MotionPage>
  );
}
