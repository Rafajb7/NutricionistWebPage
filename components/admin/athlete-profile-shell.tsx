"use client";

import Link from "next/link";
import { MakingWeightPanel } from "@/components/admin/making-weight-panel";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import {
  ArrowLeft,
  ArrowDown,
  ArrowUp,
  Camera,
  ClipboardList,
  Eye,
  FileText,
  LogOut,
  Map as MapIcon,
  Pencil,
  Plus,
  Save,
  ShieldAlert,
  Trash2,
  Utensils,
  WalletCards,
} from "lucide-react";
import { toast } from "sonner";
import { BrandLogo } from "@/components/brand-logo";
import { BrandButton } from "@/components/ui/brand-button";
import { MotionPage } from "@/components/ui/motion-page";
import { Skeleton } from "@/components/ui/skeleton";
import { parseHeightCmInput, type AthleteSex } from "@/lib/athlete-profile";
import { calculatePlanTotals } from "@/lib/nutrition/calculations";
import {
  formatCents,
  getComputedPaymentStatus,
  todayIsoDate,
} from "@/lib/finance/calculations";
import type { CompetitionCalendarEvent } from "@/lib/google/calendar";
import type { PeakModeDailyLogRow, RoutineLogRow } from "@/lib/google/sheets";
import type { RevisionEntry } from "@/lib/google/types";
import type { StrengthGoal, StrengthMark } from "@/lib/google/achievements";
import type { FinanceContract, FinancePayment } from "@/lib/finance/types";
import type {
  AthletePrivateNote,
  AthleteRoadmapStep,
  AthleteRoadmapStepStatus,
  NutritionAthleteRestriction,
  NutritionPlanFull,
} from "@/lib/nutrition/types";

type SessionUser = {
  username: string;
  name: string;
};

type AthleteProfileShellProps = {
  user: SessionUser;
  athleteUsername: string;
};

type NutritionPdf = {
  id: string;
  name: string;
  mimeType: string;
  createdTime: string | null;
  modifiedTime: string | null;
  sizeBytes: number | null;
};

export type AthleteProfile = {
  user: {
    username: string;
    name: string;
    email: string;
    permission: "user" | "admin";
    birthDate: string;
    sex: AthleteSex;
    heightCm: number | null;
  };
  dashboard: {
    revisions: RevisionEntry[];
  };
  nutrition: {
    plans: NutritionPlanFull[];
    restrictions: NutritionAthleteRestriction[];
    pdfs: NutritionPdf[];
    roadmapSteps: AthleteRoadmapStep[];
  };
  tools: {
    routines: RoutineLogRow[];
    competitions: CompetitionCalendarEvent[];
    peakModeLogs: PeakModeDailyLogRow[];
    achievements: {
      marks: StrengthMark[];
      goals: StrengthGoal[];
    };
  };
  finance: {
    contracts: FinanceContract[];
    payments: FinancePayment[];
    summary: {
      activeContractsCount: number;
      pendingCents: number;
      overdueCount: number;
      paidCents: number;
      nextPayment: FinancePayment | null;
    };
  };
  privateNotes: AthletePrivateNote;
};

type ProfileResponse = {
  profile?: AthleteProfile;
  error?: string;
};

type DeleteNutritionPdfResponse = {
  ok?: boolean;
  deleted?: NutritionPdf;
  pdfs?: NutritionPdf[];
  error?: string;
};

function formatDateLabel(value: string | null | undefined): string {
  if (!value) return "-";
  const hasTime = value.includes("T");
  const parsed = new Date(hasTime ? value : `${value}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString("es-ES", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

function formatDateTimeLabel(value: string | null | undefined): string {
  if (!value) return "-";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return formatDateLabel(value);
  return parsed.toLocaleString("es-ES", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function normalizeUsername(value: string): string {
  return value.trim().replace(/^@/, "").toLowerCase();
}

function formatNumber(value: number, suffix = ""): string {
  if (!Number.isFinite(value)) return `0${suffix}`;
  return `${new Intl.NumberFormat("es-ES", { maximumFractionDigits: 1 }).format(value)}${suffix}`;
}

function getRevisionQuestionValue(
  entries: RevisionEntry[],
  terms: string[],
): string {
  const normalizedTerms = terms.map((term) => term.toLowerCase());
  const item = entries.find((entry) => {
    const question = entry.pregunta
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .toLowerCase();
    return normalizedTerms.some((term) => question.includes(term));
  });
  return item?.respuesta ?? "-";
}

function groupByDate<T extends { fecha?: string; date?: string }>(
  items: T[],
): Array<[string, T[]]> {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const date = item.fecha ?? item.date ?? "";
    if (!date) continue;
    const list = map.get(date) ?? [];
    list.push(item);
    map.set(date, list);
  }
  return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]));
}

function SectionTitle({ eyebrow, title }: { eyebrow: string; title: string }) {
  return (
    <div className="min-w-0">
      <p className="text-xs uppercase tracking-[0.14em] text-brand-muted sm:tracking-[0.2em]">
        {eyebrow}
      </p>
      <h2 className="mt-1 break-words text-base font-semibold text-brand-text sm:text-lg">
        {title}
      </h2>
    </div>
  );
}

function MetricCard({
  label,
  value,
  detail,
}: {
  label: string;
  value: string;
  detail?: string;
}) {
  return (
    <article className="min-w-0 rounded-xl border border-white/10 bg-black/20 p-3 sm:p-4">
      <p className="break-words text-xs uppercase tracking-[0.12em] text-brand-muted sm:tracking-[0.16em]">
        {label}
      </p>
      <p className="mt-2 break-words text-xl font-semibold text-brand-text sm:text-2xl">
        {value}
      </p>
      {detail ? (
        <p className="mt-1 break-words text-xs text-brand-muted">{detail}</p>
      ) : null}
    </article>
  );
}

function getRoadmapStatusLabel(status: AthleteRoadmapStepStatus): string {
  if (status === "completed") return "Completada";
  if (status === "current") return "Actual";
  return "Pendiente";
}

function getRoadmapStatusClass(status: AthleteRoadmapStepStatus): string {
  if (status === "completed")
    return "border-emerald-300/40 bg-emerald-500/10 text-emerald-100";
  if (status === "current")
    return "border-brand-accent/45 bg-brand-accent/10 text-brand-text";
  return "border-white/15 bg-white/5 text-brand-muted";
}

function createLocalRoadmapStep(position: number): AthleteRoadmapStep {
  const now = new Date().toISOString();
  return {
    id: `local-roadmap-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    athleteUsername: "",
    title: `Etapa ${position}`,
    description: "",
    status: position === 1 ? "current" : "pending",
    startDate: "",
    endDate: "",
    position,
    createdAt: now,
    updatedAt: now,
  };
}

function RoadmapPreview({ steps }: { steps: AthleteRoadmapStep[] }) {
  const ordered = [...steps].sort((a, b) => a.position - b.position);
  if (!ordered.length) {
    return (
      <div className="rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-sm text-brand-muted">
        Sin etapas definidas.
      </div>
    );
  }

  return (
    <ol className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
      {ordered.map((step, index) => (
        <li
          key={step.id}
          className="min-w-0 rounded-lg border border-white/10 bg-black/20 px-3 py-2"
        >
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-[11px] font-bold ${getRoadmapStatusClass(
                step.status,
              )}`}
            >
              {index + 1}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-brand-text">
                {step.title}
              </p>
              <p className="mt-0.5 truncate text-[11px] text-brand-muted">
                {getRoadmapStatusLabel(step.status)}
                {step.startDate || step.endDate ? " | " : ""}
                {step.startDate || step.endDate
                  ? `${step.startDate ? formatDateLabel(step.startDate) : "Sin inicio"} - ${
                      step.endDate ? formatDateLabel(step.endDate) : "sin cierre"
                    }`
                  : ""}
              </p>
            </div>
          </div>
          {step.description ? (
            <p className="mt-2 break-words text-[11px] text-brand-muted">
              {step.description}
            </p>
          ) : null}
        </li>
      ))}
    </ol>
  );
}

export function AthleteProfileShell({
  user,
  athleteUsername,
}: AthleteProfileShellProps) {
  const router = useRouter();
  const [profile, setProfile] = useState<AthleteProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingUser, setSavingUser] = useState(false);
  const [savingNotes, setSavingNotes] = useState(false);
  const [savingRoadmap, setSavingRoadmap] = useState(false);
  const [deletingNutritionPdfId, setDeletingNutritionPdfId] = useState<
    string | null
  >(null);
  const [nameDraft, setNameDraft] = useState("");
  const [emailDraft, setEmailDraft] = useState("");
  const [birthDateDraft, setBirthDateDraft] = useState("");
  const [sexDraft, setSexDraft] = useState<AthleteSex>("");
  const [heightCmDraft, setHeightCmDraft] = useState("");
  const [permissionDraft, setPermissionDraft] = useState<"user" | "admin">(
    "user",
  );
  const [notesDraft, setNotesDraft] = useState("");
  const [roadmapDraft, setRoadmapDraft] = useState<AthleteRoadmapStep[]>([]);
  const [roadmapEditorOpen, setRoadmapEditorOpen] = useState(false);
  const loadProfile = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(
        `/api/admin/athlete-profile/${encodeURIComponent(normalizeUsername(athleteUsername))}`,
        { cache: "no-store" },
      );
      if (res.status === 401) {
        window.location.href = "/login";
        return;
      }
      if (res.status === 403) {
        toast.error("No tienes permisos de administrador.");
        window.location.href = "/dashboard";
        return;
      }

      const json = (await res.json()) as ProfileResponse;
      if (!res.ok || !json.profile) {
        throw new Error(json.error ?? "No se pudo cargar la ficha 360.");
      }
      setProfile(json.profile);
      setNameDraft(json.profile.user.name);
      setEmailDraft(json.profile.user.email);
      setBirthDateDraft(json.profile.user.birthDate ?? "");
      setSexDraft(json.profile.user.sex ?? "");
      setHeightCmDraft(
        json.profile.user.heightCm === null || json.profile.user.heightCm === undefined
          ? ""
          : String(json.profile.user.heightCm),
      );
      setPermissionDraft(json.profile.user.permission);
      setNotesDraft(json.profile.privateNotes.notes);
      const nextRoadmapSteps = [...(json.profile.nutrition.roadmapSteps ?? [])].sort(
        (a, b) => a.position - b.position,
      );
      setRoadmapDraft(nextRoadmapSteps);
      setRoadmapEditorOpen(nextRoadmapSteps.length === 0);
    } catch (error) {
      console.error(error);
      toast.error("Error cargando la ficha 360.");
    } finally {
      setLoading(false);
    }
  }, [athleteUsername]);

  useEffect(() => {
    router.prefetch("/tools");
    router.prefetch("/tools/nutrition-management");
    router.prefetch("/tools/finance");
    void loadProfile();
  }, [loadProfile, router]);

  const revisionGroups = useMemo(
    () => groupByDate(profile?.dashboard.revisions ?? []),
    [profile?.dashboard.revisions],
  );
  const latestRevision = revisionGroups[0]?.[1] ?? [];
  const latestPhotos = useMemo(
    () =>
      (profile?.dashboard.revisions ?? [])
        .filter((item) => item.imageUrl)
        .slice(0, 8),
    [profile?.dashboard.revisions],
  );
  const orderedPeakLogs = useMemo(
    () =>
      [...(profile?.tools.peakModeLogs ?? [])].sort((a, b) =>
        b.fecha.localeCompare(a.fecha),
      ),
    [profile?.tools.peakModeLogs],
  );
  const latestPeakLog = orderedPeakLogs[0] ?? null;
  const today = todayIsoDate();
  const nextCompetition = useMemo(
    () =>
      [...(profile?.tools.competitions ?? [])]
        .filter((item) => (item.weighInDate || item.date) >= today)
        .sort((a, b) =>
          (a.weighInDate || a.date).localeCompare(b.weighInDate || b.date),
        )[0] ?? null,
    [profile?.tools.competitions, today],
  );
  const nutritionPlans = useMemo(
    () =>
      [...(profile?.nutrition.plans ?? [])].sort((a, b) => {
        const statusOrder = { published: 0, review: 1 } as const;
        const byStatus = statusOrder[a.status] - statusOrder[b.status];
        if (byStatus !== 0) return byStatus;
        return a.name.localeCompare(b.name, "es");
      }),
    [profile?.nutrition.plans],
  );

  async function handleLogout() {
    const res = await fetch("/api/logout", { method: "POST" });
    if (!res.ok) {
      toast.error("No se pudo cerrar la sesion.");
      return;
    }
    window.location.href = "/login";
  }

  async function saveUserProfile() {
    if (!profile) return;
    const parsedHeight = parseHeightCmInput(heightCmDraft);
    if (
      parsedHeight !== null &&
      (!Number.isFinite(parsedHeight) || parsedHeight < 50 || parsedHeight > 260)
    ) {
      toast.error("Introduce una altura valida entre 50 y 260 cm.");
      return;
    }
    setSavingUser(true);
    try {
      const res = await fetch(
        `/api/admin/athlete-profile/${profile.user.username}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            user: {
              name: nameDraft,
              email: emailDraft,
              birthDate: birthDateDraft,
              sex: sexDraft,
              heightCm: parsedHeight,
              permission: permissionDraft,
            },
          }),
        },
      );
      const json = (await res.json()) as ProfileResponse;
      if (!res.ok || !json.profile) {
        throw new Error(json.error ?? "No se pudo guardar el perfil.");
      }
      setProfile(json.profile);
      setNameDraft(json.profile.user.name);
      setEmailDraft(json.profile.user.email);
      setBirthDateDraft(json.profile.user.birthDate ?? "");
      setSexDraft(json.profile.user.sex ?? "");
      setHeightCmDraft(
        json.profile.user.heightCm === null || json.profile.user.heightCm === undefined
          ? ""
          : String(json.profile.user.heightCm),
      );
      setPermissionDraft(json.profile.user.permission);
      toast.success("Perfil actualizado.");
    } catch (error) {
      console.error(error);
      toast.error("Error guardando el perfil.");
    } finally {
      setSavingUser(false);
    }
  }

  async function savePrivateNotes() {
    if (!profile) return;
    setSavingNotes(true);
    try {
      const res = await fetch(
        `/api/admin/athlete-profile/${profile.user.username}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ privateNotes: notesDraft }),
        },
      );
      const json = (await res.json()) as ProfileResponse;
      if (!res.ok || !json.profile) {
        throw new Error(json.error ?? "No se pudieron guardar las notas.");
      }
      setProfile(json.profile);
      setNotesDraft(json.profile.privateNotes.notes);
      toast.success("Notas privadas guardadas.");
    } catch (error) {
      console.error(error);
      toast.error("Error guardando notas privadas.");
    } finally {
      setSavingNotes(false);
    }
  }

  async function deleteNutritionPdf(pdf: NutritionPdf) {
    if (!profile || deletingNutritionPdfId) return;
    const confirmed = window.confirm(
      `Seguro que quieres eliminar el PDF "${pdf.name}"? Se borrara de Google Drive y dejara de aparecer en la plataforma.`,
    );
    if (!confirmed) return;

    setDeletingNutritionPdfId(pdf.id);
    try {
      const res = await fetch(
        `/api/admin/athlete-profile/${encodeURIComponent(
          profile.user.username,
        )}/nutrition-pdfs/${encodeURIComponent(pdf.id)}`,
        { method: "DELETE" },
      );
      const json = (await res.json()) as DeleteNutritionPdfResponse;
      if (!res.ok || !json.ok) {
        throw new Error(json.error ?? "No se pudo eliminar el PDF.");
      }

      setProfile((current) =>
        current
          ? {
              ...current,
              nutrition: {
                ...current.nutrition,
                pdfs:
                  json.pdfs ??
                  current.nutrition.pdfs.filter((item) => item.id !== pdf.id),
              },
            }
          : current,
      );
      toast.success("PDF eliminado de Drive.");
    } catch (error) {
      console.error(error);
      toast.error(error instanceof Error ? error.message : "Error eliminando el PDF.");
    } finally {
      setDeletingNutritionPdfId(null);
    }
  }

  function addRoadmapStep() {
    setRoadmapEditorOpen(true);
    setRoadmapDraft((current) => [
      ...current,
      createLocalRoadmapStep(current.length + 1),
    ]);
  }

  function updateRoadmapStep(
    id: string,
    updater: (step: AthleteRoadmapStep) => AthleteRoadmapStep,
  ) {
    setRoadmapDraft((current) =>
      current
        .map((step) => (step.id === id ? updater(step) : step))
        .map((step, index) => ({
          ...step,
          position: index + 1,
        })),
    );
  }

  function removeRoadmapStep(id: string) {
    setRoadmapDraft((current) =>
      current
        .filter((step) => step.id !== id)
        .map((step, index) => ({ ...step, position: index + 1 })),
    );
  }

  function moveRoadmapStep(id: string, direction: -1 | 1) {
    setRoadmapDraft((current) => {
      const index = current.findIndex((step) => step.id === id);
      const targetIndex = index + direction;
      if (index < 0 || targetIndex < 0 || targetIndex >= current.length)
        return current;
      const next = [...current];
      const currentStep = next[index];
      const targetStep = next[targetIndex];
      if (!currentStep || !targetStep) return current;
      next[index] = targetStep;
      next[targetIndex] = currentStep;
      return next.map((step, stepIndex) => ({
        ...step,
        position: stepIndex + 1,
      }));
    });
  }

  async function saveRoadmap() {
    if (!profile) return;
    setSavingRoadmap(true);
    try {
      const res = await fetch(
        `/api/admin/athlete-profile/${profile.user.username}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ roadmapSteps: roadmapDraft }),
        },
      );
      const json = (await res.json()) as ProfileResponse;
      if (!res.ok || !json.profile) {
        throw new Error(json.error ?? "No se pudo guardar la hoja de ruta.");
      }
      setProfile(json.profile);
      setRoadmapDraft(
        [...(json.profile.nutrition.roadmapSteps ?? [])].sort(
          (a, b) => a.position - b.position,
        ),
      );
      toast.success("Hoja de ruta guardada.");
    } catch (error) {
      console.error(error);
      toast.error("Error guardando hoja de ruta.");
    } finally {
      setSavingRoadmap(false);
    }
  }

  return (
    <MotionPage>
      <div className="app-page-container mx-auto w-full space-y-4 px-3 py-5 sm:px-4 sm:py-6 md:px-8">
        <header className="rounded-2xl border border-white/10 bg-brand-surface/70 p-3 backdrop-blur sm:p-4">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <BrandLogo />
            <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center sm:justify-end">
              <Link href="/tools">
                <BrandButton
                  variant="ghost"
                  className="w-full justify-center px-4 py-2 sm:w-auto"
                >
                  <ArrowLeft className="mr-2 h-4 w-4" />
                  Control de usuarios
                </BrandButton>
              </Link>
              <Link
                href={`/tools/nutrition-management?athlete=${encodeURIComponent(normalizeUsername(athleteUsername))}`}
              >
                <BrandButton
                  variant="ghost"
                  className="w-full justify-center px-4 py-2 sm:w-auto"
                >
                  <Utensils className="mr-2 h-4 w-4" />
                  Gestion nutricional
                </BrandButton>
              </Link>
              <Link href="/tools/finance">
                <BrandButton
                  variant="ghost"
                  className="w-full justify-center px-4 py-2 sm:w-auto"
                >
                  <WalletCards className="mr-2 h-4 w-4" />
                  Finanzas
                </BrandButton>
              </Link>
              <div className="px-2 text-left sm:text-right">
                <p className="text-xs uppercase tracking-[0.18em] text-brand-muted">
                  Administrador
                </p>
                <p className="text-sm font-semibold text-brand-text">
                  {user.name}
                </p>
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

        {loading ? (
          <section className="rounded-2xl border border-white/10 bg-brand-surface/70 p-5">
            <Skeleton className="h-7 w-56" />
            <Skeleton className="mt-4 h-28 w-full" />
            <div className="mt-4 grid gap-3 md:grid-cols-4">
              {Array.from({ length: 4 }).map((_, index) => (
                <Skeleton key={index} className="h-24 w-full" />
              ))}
            </div>
          </section>
        ) : !profile ? (
          <section className="rounded-2xl border border-white/10 bg-brand-surface/70 p-8 text-center text-sm text-brand-muted">
            No se pudo cargar este perfil.
          </section>
        ) : (
          <>
            <motion.section
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              className="rounded-2xl border border-brand-accent/25 bg-brand-surface p-4 shadow-glow sm:rounded-3xl sm:p-6"
            >
              <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                <div className="min-w-0">
                  <p className="text-xs uppercase tracking-[0.24em] text-brand-muted">
                    Ficha 360 del atleta
                  </p>
                  <h1 className="mt-2 break-words text-2xl font-bold text-brand-text sm:text-3xl">
                    {profile.user.name}
                  </h1>
                  <p className="mt-2 break-words text-sm text-brand-muted">
                    @{profile.user.username}
                  </p>
                </div>
                <div className="grid w-full gap-3 sm:grid-cols-2 lg:w-auto lg:min-w-[20rem]">
                  <MetricCard
                    label="Planes"
                    value={String(profile.nutrition.plans.length)}
                    detail="Modalidades definidas"
                  />
                  <MetricCard
                    label="Peso actual"
                    value={
                      latestPeakLog
                        ? `${formatNumber(latestPeakLog.pesoAyunasKg, " kg")}`
                        : getRevisionQuestionValue(latestRevision, ["peso"])
                    }
                    detail={
                      latestPeakLog
                        ? formatDateLabel(latestPeakLog.fecha)
                        : "Ultima revision"
                    }
                  />
                </div>
              </div>
            </motion.section>

            <section className="grid gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
              <div className="rounded-2xl border border-white/10 bg-brand-surface/70 p-3 sm:p-4">
                <div className="flex items-center justify-between gap-3">
                  <SectionTitle
                    eyebrow="Datos personales"
                    title="Perfil editable"
                  />
                  <Pencil className="h-5 w-5 text-brand-accent" />
                </div>
                <div className="mt-4 grid gap-3 md:grid-cols-2">
                  <label className="block text-sm text-brand-muted">
                    Nombre
                    <input
                      value={nameDraft}
                      onChange={(event) => setNameDraft(event.target.value)}
                      className="mt-2 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2.5 text-sm text-brand-text outline-none transition focus:border-brand-accent/60"
                    />
                  </label>
                  <label className="block text-sm text-brand-muted">
                    Email
                    <input
                      value={emailDraft}
                      onChange={(event) => setEmailDraft(event.target.value)}
                      type="email"
                      className="mt-2 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2.5 text-sm text-brand-text outline-none transition focus:border-brand-accent/60"
                    />
                  </label>
                  <label className="block text-sm text-brand-muted">
                    Fecha nacimiento
                    <input
                      type="date"
                      value={birthDateDraft}
                      onChange={(event) => setBirthDateDraft(event.target.value)}
                      className="mt-2 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2.5 text-sm text-brand-text outline-none transition focus:border-brand-accent/60"
                    />
                  </label>
                  <label className="block text-sm text-brand-muted">
                    Sexo
                    <select
                      value={sexDraft}
                      onChange={(event) =>
                        setSexDraft(event.target.value as AthleteSex)
                      }
                      className="mt-2 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2.5 text-sm text-brand-text outline-none transition focus:border-brand-accent/60"
                    >
                      <option value="">Sin definir</option>
                      <option value="male">Hombre</option>
                      <option value="female">Mujer</option>
                    </select>
                  </label>
                  <label className="block text-sm text-brand-muted">
                    Altura (cm)
                    <input
                      type="number"
                      min="50"
                      max="260"
                      step="0.1"
                      value={heightCmDraft}
                      onChange={(event) => setHeightCmDraft(event.target.value)}
                      className="mt-2 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2.5 text-sm text-brand-text outline-none transition focus:border-brand-accent/60"
                    />
                  </label>
                  <label className="block text-sm text-brand-muted">
                    Usuario
                    <input
                      value={profile.user.username}
                      disabled
                      className="mt-2 w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-sm text-brand-muted outline-none"
                    />
                  </label>
                  <label className="block text-sm text-brand-muted">
                    Permiso
                    <select
                      value={permissionDraft}
                      onChange={(event) =>
                        setPermissionDraft(
                          event.target.value as "user" | "admin",
                        )
                      }
                      className="mt-2 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2.5 text-sm text-brand-text outline-none transition focus:border-brand-accent/60"
                    >
                      <option value="user">user</option>
                      <option value="admin">admin</option>
                    </select>
                  </label>
                </div>
                <div className="mt-4">
                  <BrandButton
                    onClick={saveUserProfile}
                    disabled={savingUser}
                    className="w-full sm:w-auto"
                  >
                    <Save className="mr-2 h-4 w-4" />
                    {savingUser ? "Guardando..." : "Guardar perfil"}
                  </BrandButton>
                </div>
              </div>

              <div className="rounded-2xl border border-white/10 bg-brand-surface/70 p-4">
                <SectionTitle
                  eyebrow="Notas privadas"
                  title="Contexto del nutricionista"
                />
                <textarea
                  value={notesDraft}
                  onChange={(event) => setNotesDraft(event.target.value)}
                  className="mt-4 h-44 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-3 text-sm text-brand-text outline-none transition focus:border-brand-accent/60"
                  placeholder="Notas internas del seguimiento"
                />
                <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-xs text-brand-muted">
                    Actualizado:{" "}
                    {formatDateTimeLabel(profile.privateNotes.updatedAt)}
                  </p>
                  <BrandButton
                    onClick={savePrivateNotes}
                    disabled={savingNotes}
                    className="w-full sm:w-auto"
                  >
                    <Save className="mr-2 h-4 w-4" />
                    {savingNotes ? "Guardando..." : "Guardar notas"}
                  </BrandButton>
                </div>
              </div>
            </section>

            <section className="rounded-2xl border border-white/10 bg-brand-surface/70 p-3 sm:p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-center gap-3">
                  <MapIcon className="h-5 w-5 text-brand-accent" />
                  <SectionTitle eyebrow="Proceso" title="Hoja de ruta" />
                </div>
                <div className="grid w-full grid-cols-1 gap-2 sm:flex sm:w-auto sm:flex-wrap">
                  <button
                    type="button"
                    onClick={addRoadmapStep}
                    className="inline-flex items-center justify-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-xs text-brand-text transition hover:bg-white/10"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Añadir etapa
                  </button>
                  <BrandButton
                    onClick={saveRoadmap}
                    disabled={savingRoadmap}
                    className="px-3 py-2 text-xs whitespace-normal sm:px-5 sm:py-3 sm:text-sm"
                  >
                    <Save className="mr-2 h-4 w-4" />
                    {savingRoadmap ? "Guardando..." : "Guardar hoja de ruta"}
                  </BrandButton>
                </div>
              </div>

              <div className="mt-3">
                <RoadmapPreview steps={roadmapDraft} />
              </div>

              <details
                className="mt-3 rounded-lg border border-white/10 bg-black/10"
                open={roadmapEditorOpen}
                onToggle={(event) =>
                  setRoadmapEditorOpen(event.currentTarget.open)
                }
              >
                <summary className="cursor-pointer px-3 py-2 text-sm font-semibold text-brand-text">
                  Editar etapas
                </summary>
                <div className="space-y-2 border-t border-white/10 p-2.5 sm:p-3">
                {roadmapDraft.map((step, index) => (
                  <article
                    key={step.id}
                    className="rounded-lg border border-white/10 bg-black/20 p-2.5 sm:p-3"
                  >
                    <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-[minmax(0,1.2fr)_140px_130px_130px_auto] xl:items-end">
                      <label className="block text-xs text-brand-muted">
                        Etapa
                        <input
                          value={step.title}
                          onChange={(event) =>
                            updateRoadmapStep(step.id, (current) => ({
                              ...current,
                              title: event.target.value,
                            }))
                          }
                          className="mt-1.5 h-9 w-full rounded-lg border border-white/10 bg-black/20 px-2.5 text-sm text-brand-text outline-none transition focus:border-brand-accent/60"
                        />
                      </label>
                      <label className="block text-xs text-brand-muted">
                        Estado
                        <select
                          value={step.status}
                          onChange={(event) =>
                            updateRoadmapStep(step.id, (current) => ({
                              ...current,
                              status: event.target
                                .value as AthleteRoadmapStepStatus,
                            }))
                          }
                          className="mt-1.5 h-9 w-full rounded-lg border border-white/10 bg-black/20 px-2.5 text-sm text-brand-text outline-none transition focus:border-brand-accent/60"
                        >
                          <option value="completed">Completada</option>
                          <option value="current">Actual</option>
                          <option value="pending">Pendiente</option>
                        </select>
                      </label>
                      <label className="block text-xs text-brand-muted">
                        Inicio
                        <input
                          type="date"
                          value={step.startDate}
                          onChange={(event) =>
                            updateRoadmapStep(step.id, (current) => ({
                              ...current,
                              startDate: event.target.value,
                            }))
                          }
                          className="mt-1.5 h-9 w-full rounded-lg border border-white/10 bg-black/20 px-2.5 text-sm text-brand-text outline-none transition focus:border-brand-accent/60"
                        />
                      </label>
                      <label className="block text-xs text-brand-muted">
                        Fin
                        <input
                          type="date"
                          value={step.endDate}
                          onChange={(event) =>
                            updateRoadmapStep(step.id, (current) => ({
                              ...current,
                              endDate: event.target.value,
                            }))
                          }
                          className="mt-1.5 h-9 w-full rounded-lg border border-white/10 bg-black/20 px-2.5 text-sm text-brand-text outline-none transition focus:border-brand-accent/60"
                        />
                      </label>
                      <div className="grid grid-cols-3 gap-2 sm:col-span-2 xl:col-span-1 xl:flex">
                        <button
                          type="button"
                          onClick={() => moveRoadmapStep(step.id, -1)}
                          disabled={index === 0}
                          className="inline-flex h-9 items-center justify-center rounded-lg border border-white/15 text-brand-text transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40 xl:w-9"
                          aria-label="Subir etapa"
                          title="Subir"
                        >
                          <ArrowUp className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveRoadmapStep(step.id, 1)}
                          disabled={index === roadmapDraft.length - 1}
                          className="inline-flex h-9 items-center justify-center rounded-lg border border-white/15 text-brand-text transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40 xl:w-9"
                          aria-label="Bajar etapa"
                          title="Bajar"
                        >
                          <ArrowDown className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeRoadmapStep(step.id)}
                          className="inline-flex h-9 items-center justify-center rounded-lg border border-red-400/35 bg-red-500/10 text-red-100 transition hover:bg-red-500/20 xl:w-9"
                          aria-label="Eliminar etapa"
                          title="Eliminar"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                    <label className="mt-2 block text-xs text-brand-muted">
                      Descripcion
                      <textarea
                        value={step.description}
                        onChange={(event) =>
                          updateRoadmapStep(step.id, (current) => ({
                            ...current,
                            description: event.target.value,
                          }))
                        }
                        rows={1}
                        className="mt-1.5 min-h-9 w-full rounded-lg border border-white/10 bg-black/20 px-2.5 py-2 text-sm text-brand-text outline-none transition focus:border-brand-accent/60"
                      />
                    </label>
                  </article>
                ))}
                </div>
              </details>
            </section>

            <section className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
              <div className="rounded-2xl border border-white/10 bg-brand-surface/70 p-3 sm:p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
                  <SectionTitle
                    eyebrow="Nutricion"
                    title="Plan actual y restricciones"
                  />
                  <Link
                    href={`/tools/nutrition-management?athlete=${encodeURIComponent(profile.user.username)}`}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-xs text-brand-text transition hover:bg-white/10 sm:w-auto"
                  >
                    <Utensils className="h-3.5 w-3.5" />
                    Gestionar
                  </Link>
                </div>

                {nutritionPlans.length ? (
                  <div className="mt-3 space-y-2">
                    {nutritionPlans.map((nutritionPlan) => {
                      const totals = calculatePlanTotals(nutritionPlan);
                      return (
                        <article
                          key={nutritionPlan.id}
                          className="rounded-lg border border-white/10 bg-black/20 p-3"
                        >
                          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-brand-text">
                                {nutritionPlan.name}
                              </p>
                              <p className="mt-0.5 truncate text-[11px] text-brand-muted">
                                Estado: {nutritionPlan.status} | Version{" "}
                                {nutritionPlan.versionNumber} |{" "}
                                {nutritionPlan.meals.length} comidas
                              </p>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              <span className="rounded-lg border border-brand-accent/35 bg-brand-accent/10 px-2 py-1 text-[11px] font-semibold text-brand-text">
                                {formatNumber(totals.caloriesKcal)} kcal
                              </span>
                              <span className="rounded-lg border border-white/10 bg-black/25 px-2 py-1 text-[11px] text-brand-muted">
                                P {formatNumber(totals.proteinG, " g")}
                              </span>
                              <span className="rounded-lg border border-white/10 bg-black/25 px-2 py-1 text-[11px] text-brand-muted">
                                C {formatNumber(totals.carbsG, " g")}
                              </span>
                              <span className="rounded-lg border border-white/10 bg-black/25 px-2 py-1 text-[11px] text-brand-muted">
                                G {formatNumber(totals.fatG, " g")}
                              </span>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                ) : (
                  <p className="mt-3 rounded-lg border border-white/10 bg-black/20 p-3 text-sm text-brand-muted">
                    No hay planes nutricionales registrados.
                  </p>
                )}

                <div className="mt-3 rounded-lg border border-white/10 bg-black/10 p-3">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-sm font-semibold text-brand-text">
                      Intolerancias y rechazos
                    </p>
                    <span className="rounded-full border border-white/10 bg-black/20 px-2 py-0.5 text-[11px] text-brand-muted">
                      {profile.nutrition.restrictions.length}
                    </span>
                  </div>
                  {profile.nutrition.restrictions.length ? (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {profile.nutrition.restrictions.map((restriction) => (
                        <span
                          key={restriction.id}
                          className="inline-flex items-center gap-1.5 rounded-full border border-red-400/30 bg-red-500/10 px-2 py-1 text-[11px] text-red-100"
                        >
                          <ShieldAlert className="h-3.5 w-3.5" />
                          {restriction.label}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-2 text-xs text-brand-muted">
                      Sin restricciones registradas.
                    </p>
                  )}
                </div>
              </div>

              <div className="rounded-2xl border border-white/10 bg-brand-surface/70 p-4">
                <SectionTitle
                  eyebrow="Evolucion"
                  title="Peso, medidas y fotos"
                />
                <div className="mt-4 grid gap-3 sm:grid-cols-3">
                  <MetricCard
                    label="Cintura"
                    value={getRevisionQuestionValue(latestRevision, [
                      "cintura",
                    ])}
                    detail="Ultima revision"
                  />
                  <MetricCard
                    label="Cadera"
                    value={getRevisionQuestionValue(latestRevision, ["cadera"])}
                    detail="Ultima revision"
                  />
                  <MetricCard
                    label="Revisiones"
                    value={String(revisionGroups.length)}
                    detail={
                      revisionGroups[0]
                        ? formatDateLabel(revisionGroups[0][0])
                        : undefined
                    }
                  />
                </div>
                {latestPhotos.length ? (
                  <div className="mt-4 grid grid-cols-2 gap-2 md:grid-cols-4">
                    {latestPhotos.map((item, index) => (
                      <a
                        key={`${item.fecha}-${index}`}
                        href={item.imageUrl ?? "#"}
                        target="_blank"
                        rel="noreferrer"
                        className="overflow-hidden rounded-xl border border-white/10 bg-black/20"
                      >
                        <img
                          src={item.imageUrl ?? ""}
                          alt="Revision"
                          className="aspect-square w-full object-cover"
                        />
                      </a>
                    ))}
                  </div>
                ) : (
                  <div className="mt-4 flex items-center gap-2 rounded-xl border border-white/10 bg-black/20 p-4 text-sm text-brand-muted">
                    <Camera className="h-4 w-4 text-brand-accent" />
                    Sin fotos registradas.
                  </div>
                )}
              </div>
            </section>

            <section className="rounded-2xl border border-white/10 bg-brand-surface/70 p-3 sm:p-4">
              <SectionTitle eyebrow="Agenda" title="Competiciones" />
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <MetricCard
                  label="Proxima"
                  value={nextCompetition?.title ?? "-"}
                  detail={
                    nextCompetition
                      ? formatDateLabel(nextCompetition.date)
                      : "Sin fecha"
                  }
                />
                <MetricCard
                  label="Total"
                  value={String(profile.tools.competitions.length)}
                  detail="Eventos registrados"
                />
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {profile.tools.competitions
                  .slice()
                  .sort((a, b) => b.date.localeCompare(a.date))
                  .slice(0, 5)
                  .map((item) => (
                    <div
                      key={item.id}
                      className="rounded-lg border border-white/10 bg-black/20 px-3 py-2"
                    >
                      <p className="truncate text-sm font-semibold text-brand-text">
                        {item.title}
                      </p>
                      <p className="mt-1 truncate text-xs text-brand-muted">
                        {formatDateLabel(item.date)}{" "}
                        {item.location ? `| ${item.location}` : ""}
                      </p>
                    </div>
                  ))}
              </div>
            </section>

            <section className="grid gap-4 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
              <div className="min-w-0 rounded-2xl border border-white/10 bg-brand-surface/70 p-3 sm:p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
                  <SectionTitle eyebrow="Finanzas" title="Cash collector" />
                  <Link
                    href="/tools/finance"
                    className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-xs text-brand-text transition hover:bg-white/10 sm:w-auto"
                  >
                    <WalletCards className="h-3.5 w-3.5" />
                    Gestionar
                  </Link>
                </div>
                <div className="mt-4 grid gap-3 sm:grid-cols-3">
                  <MetricCard
                    label="Falta por pagar"
                    value={formatCents(profile.finance.summary.pendingCents)}
                    detail={`${profile.finance.summary.overdueCount} vencidos`}
                  />
                  <MetricCard
                    label="Total cobrado"
                    value={formatCents(profile.finance.summary.paidCents)}
                  />
                  <MetricCard
                    label="Proximo pago"
                    value={
                      profile.finance.summary.nextPayment
                        ? formatCents(
                            profile.finance.summary.nextPayment
                              .expectedAmountCents,
                          )
                        : "-"
                    }
                    detail={
                      profile.finance.summary.nextPayment
                        ? formatDateLabel(
                            profile.finance.summary.nextPayment.dueDate,
                          )
                        : undefined
                    }
                  />
                </div>
                <div className="mt-4 space-y-2">
                  {profile.finance.payments
                    .slice()
                    .sort((a, b) => b.dueDate.localeCompare(a.dueDate))
                    .slice(0, 5)
                    .map((payment) => {
                      const status = getComputedPaymentStatus(payment, today);
                      return (
                        <div
                          key={payment.id}
                          className="grid gap-2 rounded-lg border border-white/10 bg-black/20 px-3 py-2.5 text-sm sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center sm:gap-3"
                        >
                          <span className="flex min-w-0 items-center justify-between gap-3 sm:block">
                            <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-brand-muted sm:hidden">
                              Fecha
                            </span>
                            <span className="text-brand-muted">
                              {formatDateLabel(payment.dueDate)}
                            </span>
                          </span>
                          <span className="flex min-w-0 items-center justify-between gap-3 sm:block sm:text-right">
                            <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-brand-muted sm:hidden">
                              Importe
                            </span>
                            <span className="break-words font-semibold text-brand-text">
                              {formatCents(payment.expectedAmountCents)}
                            </span>
                          </span>
                          <span className="flex min-w-0 items-center justify-between gap-3 sm:block sm:text-right">
                            <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-brand-muted sm:hidden">
                              Estado
                            </span>
                            <span
                              className={
                                status === "paid"
                                  ? "text-emerald-200"
                                  : status === "overdue"
                                    ? "text-red-200"
                                    : "text-brand-muted"
                              }
                            >
                              {status}
                            </span>
                          </span>
                        </div>
                      );
                    })}
                </div>
              </div>

              <div className="min-w-0 rounded-2xl border border-white/10 bg-brand-surface/70 p-3 sm:p-4">
                <SectionTitle
                  eyebrow="Documentos"
                  title="PDFs y planes definidos"
                />
                <div className="mt-4 grid gap-3 lg:grid-cols-2">
                  <div className="space-y-2">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-brand-muted">
                      Planes
                    </p>
                    {profile.nutrition.plans.slice(0, 6).map((plan) => (
                      <div
                        key={plan.id}
                        className="rounded-xl border border-white/10 bg-black/20 p-3"
                      >
                        <div className="flex items-start gap-3">
                          <ClipboardList className="mt-0.5 h-4 w-4 shrink-0 text-brand-accent" />
                          <div className="min-w-0">
                            <p className="break-words text-sm font-semibold text-brand-text">
                              {plan.name}
                            </p>
                            <p className="mt-1 break-words text-xs text-brand-muted">
                              {plan.status} | {plan.meals.length} comidas
                            </p>
                          </div>
                        </div>
                      </div>
                    ))}
                    {!profile.nutrition.plans.length ? (
                      <p className="rounded-xl border border-white/10 bg-black/20 p-3 text-sm text-brand-muted">
                        Sin planes definidos.
                      </p>
                    ) : null}
                  </div>

                  <div className="space-y-2">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-brand-muted">
                      PDFs
                    </p>
                    {profile.nutrition.pdfs.slice(0, 6).map((pdf) => {
                      const isDeleting = deletingNutritionPdfId === pdf.id;

                      return (
                        <article
                          key={pdf.id}
                          className="group relative overflow-hidden rounded-xl border border-white/10 bg-black/20 p-3 transition hover:bg-white/10 focus-within:bg-white/10"
                        >
                          <div className="flex items-start gap-3 sm:pr-20">
                            <FileText className="mt-0.5 h-4 w-4 shrink-0 text-brand-accent" />
                            <div className="min-w-0">
                              <p className="break-words text-sm font-semibold text-brand-text">
                                {pdf.name}
                              </p>
                              <p className="mt-1 break-words text-xs text-brand-muted">
                                {formatDateLabel(
                                  pdf.modifiedTime ?? pdf.createdTime,
                                )}
                              </p>
                            </div>
                          </div>
                          <div className="mt-3 grid grid-cols-2 gap-2 sm:absolute sm:right-3 sm:top-3 sm:mt-0 sm:flex sm:opacity-0 sm:transition sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                            <a
                              href={`/api/nutrition-plans/${pdf.id}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex h-9 items-center justify-center rounded-lg border border-brand-accent/40 bg-brand-accent/10 px-3 text-brand-text transition hover:bg-brand-accent/20 sm:w-9 sm:px-0"
                              aria-label={`Visualizar PDF ${pdf.name}`}
                              title="Visualizar"
                            >
                              <Eye className="h-4 w-4" />
                              <span className="ml-2 text-xs font-semibold sm:sr-only sm:ml-0">
                                Ver
                              </span>
                            </a>
                            <button
                              type="button"
                              onClick={() => void deleteNutritionPdf(pdf)}
                              disabled={isDeleting || deletingNutritionPdfId !== null}
                              className="inline-flex h-9 items-center justify-center rounded-lg border border-red-400/35 bg-red-500/10 px-3 text-red-100 transition hover:bg-red-500/20 disabled:cursor-not-allowed disabled:opacity-50 sm:w-9 sm:px-0"
                              aria-label={`Eliminar PDF ${pdf.name}`}
                              title="Eliminar"
                            >
                              <Trash2 className="h-4 w-4" />
                              <span className="ml-2 text-xs font-semibold sm:sr-only sm:ml-0">
                                {isDeleting ? "Eliminando" : "Eliminar"}
                              </span>
                            </button>
                          </div>
                        </article>
                      );
                    })}
                    {!profile.nutrition.pdfs.length ? (
                      <p className="rounded-xl border border-white/10 bg-black/20 p-3 text-sm text-brand-muted">
                        Sin PDFs generados.
                      </p>
                    ) : null}
                  </div>
                </div>
              </div>
            </section>

            <MakingWeightPanel
              summaryOnly
              key={profile.user.username}
              username={profile.user.username}
              sex={profile.user.sex}
              competitions={profile.tools.competitions}
              logs={profile.tools.peakModeLogs}
              revisions={profile.dashboard.revisions}
              nutritionPlans={profile.nutrition.plans}
              restrictions={profile.nutrition.restrictions}
              onDataChange={(data) => setProfile(current => current ? ({
                ...current,
                tools: { ...current.tools, competitions: data.tools.competitions, peakModeLogs: data.tools.peakModeLogs },
                dashboard: data.dashboard,
              }) : current)}
            />
          </>
        )}
      </div>
    </MotionPage>
  );
}
