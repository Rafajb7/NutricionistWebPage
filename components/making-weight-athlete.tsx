"use client";
import Link from "next/link";
import Image from "next/image";
import { useEffect, useState } from "react";
import { Choice, mwCard } from "@/components/making-weight-fields";
import { type publicMakingWeightPlan } from "@/lib/making-weight-plan";
import type { CompetitionCalendarEvent } from "@/lib/google/calendar";
import { LogOut, Scale, Utensils } from "lucide-react";
import { toast } from "sonner";
import { BrandLogo } from "@/components/brand-logo";
import { BrandButton } from "@/components/ui/brand-button";
import { MotionPage } from "@/components/ui/motion-page";
import { MakingWeightTrackingCharts } from "@/components/admin/making-weight-tracking";
import type { publicMakingWeightTracking } from "@/lib/making-weight-tracking";

type SharedPlan = ReturnType<typeof publicMakingWeightPlan> & {
  competition: CompetitionCalendarEvent;
  tracking: ReturnType<typeof publicMakingWeightTracking>;
};
export function MakingWeightAthlete({ user }: { user: { username: string; name: string } }) {
  const [plans, setPlans] = useState<SharedPlan[]>([]);
  const [selected, setSelected] = useState("");
  const [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  const active = plans.find((p) => p.competitionId === selected);
  async function load() {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/tools/making-weight-plan", {
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setPlans(data.plans);
      setSelected((current) => data.plans.some((p: SharedPlan) => p.competitionId === current) ? current : data.plans[0]?.competitionId ?? "");
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo cargar");
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void load();
  }, []);
  async function handleLogout() {
    try {
      const response = await fetch("/api/logout", { method: "POST" });
      if (!response.ok) throw new Error("No se pudo cerrar la sesión.");
      window.location.href = "/login";
    } catch { toast.error("No se pudo cerrar la sesión."); }
  }
  const formatDate = (date: string) => date.split("-").reverse().join("/");
  return (
    <MotionPage><div className="app-page-container mx-auto w-full space-y-7 px-4 py-8 text-brand-text md:px-8">
      <header className="rounded-2xl border border-white/10 bg-brand-surface/70 p-4 backdrop-blur">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <BrandLogo />
          <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center sm:justify-end">
            <Link href="/dashboard"><BrandButton variant="ghost" className="w-full justify-center px-4 py-2 sm:w-auto">Dashboard</BrandButton></Link>
            <Link href="/tools"><BrandButton variant="ghost" className="w-full justify-center px-4 py-2 sm:w-auto">Herramientas</BrandButton></Link>
            <Link href="/nutrition-plans"><BrandButton variant="ghost" className="w-full justify-center px-4 py-2 sm:w-auto">Planes nutricionales</BrandButton></Link>
            <Link href="/nutrition"><BrandButton variant="ghost" className="w-full justify-center px-4 py-2 sm:w-auto"><Utensils className="mr-2 h-4 w-4" />Dieta interactiva</BrandButton></Link>
            <div className="px-2 text-left sm:text-right"><p className="text-xs uppercase tracking-[0.18em] text-brand-muted">Usuario</p><p className="text-sm font-semibold text-brand-text">{user.name}</p></div>
            <BrandButton variant="ghost" className="w-full justify-center px-4 py-2 sm:w-auto" onClick={handleLogout}><LogOut className="mr-2 h-4 w-4" />Logout</BrandButton>
          </div>
        </div>
      </header>
      <section className="space-y-3 rounded-3xl border border-brand-accent/25 bg-brand-surface p-6 shadow-glow">
        <p className="text-xs uppercase tracking-[0.25em] text-brand-muted">Preparación de competición</p>
        <h1 className="flex items-center gap-3 text-3xl font-semibold"><Scale className="shrink-0 text-brand-accent" />Making Weight</h1>
        <p className="text-brand-muted">
          Tu preparación para el pesaje y las indicaciones de tu nutricionista.
        </p>
        <div className="flex flex-wrap gap-4 text-sm">
          <Link className="text-brand-accent underline" href="/dashboard">
            Completar mi seguimiento diario
          </Link>
        </div>
      </section>
      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-300/30 p-4 text-red-100"
        >
          {error}
          <button className="ml-3 underline" onClick={() => void load()}>
            Recargar
          </button>
        </div>
      )}
      {loading ? (
        <p role="status">Cargando tu preparación…</p>
      ) : !plans.length ? (
        <p className={mwCard}>
          Tu nutricionista aún no ha preparado un protocolo de Making Weight
          para ti.
        </p>
      ) : (
        <>
          <fieldset>
            <Choice label="Competición" value={selected} onChange={setSelected}>
              {plans.map((p) => (
                <option key={p.competitionId} value={p.competitionId}>
                  {p.competition.title} · {p.competition.date}
                </option>
              ))}
            </Choice>
          </fieldset>
          {active && (
            <>
              <section className="space-y-4" aria-label="Evolución de tus registros">
                <div className="space-y-1">
                  <h2 className="text-xl font-semibold">Evolución de tus registros</h2>
                  <p className="text-sm text-brand-muted">Desde el inicio del corte: {formatDate(active.tracking.startDate)}{active.tracking.startDate <= active.tracking.throughDate && ` · Hasta ${formatDate(active.tracking.throughDate)}`}. Los días sin medición se muestran como huecos en la gráfica.</p>
                </div>
                {!active.tracking.rows.length && <p className={mwCard}>Aún no hay registros diarios para esta preparación. Completa tu seguimiento desde el Dashboard para ver tu evolución.</p>}
                <MakingWeightTrackingCharts rows={active.tracking.rows} />
              </section>
              <section className="space-y-4">
                <h2 className="text-xl font-semibold">Protocolos compartidos por tu nutricionista</h2>
                {active.scenarios.length ? active.scenarios.map((scenario) => <article key={scenario.id} className={mwCard}>
                  <h3 className="text-lg font-semibold">{scenario.name}</h3>
                  <p className={scenario.active ? "text-brand-accent" : "text-brand-muted"}>{scenario.active ? "Protocolo activo" : "Alternativa compartida · sigue las indicaciones de tu nutricionista antes de aplicarla"}</p>
                  {(scenario.startsOn || scenario.endsOn) && <p className="text-sm text-brand-muted">{scenario.startsOn || "Sin inicio indicado"} → {scenario.endsOn || "Sin fin indicado"}</p>}
                  <p className="whitespace-pre-wrap">{scenario.instructions || "Sin indicaciones adicionales."}</p>
                </article>) : <p className="text-brand-muted">Tu nutricionista aún no ha seleccionado protocolos para compartir.</p>}
              </section>
              <section className="space-y-4">
                <h2 className="text-xl font-semibold">
                  Recetario para tu preparación
                </h2>
                {active.recipes.length ? (
                  active.recipes.map((r) => (
                    <article key={r.id} className={mwCard}>
                      <h3 className="text-lg font-semibold">{r.name}</h3>
                      {r.scenarioId && <p className="text-sm text-brand-accent">{active.scenarios.find((s) => s.id === r.scenarioId)?.name}</p>}
                      {r.imageFileId && <Image unoptimized src={`/api/tools/making-weight-images/${r.imageFileId}`} alt={r.name} width={600} height={400} className="max-h-72 w-full rounded-xl object-contain" />}
                      <p className="whitespace-pre-wrap">{r.ingredients}</p>
                      <p className="whitespace-pre-wrap text-brand-muted">
                        {r.preparation}
                      </p>
                    </article>
                  ))
                ) : (
                  <p className="text-brand-muted">
                    No hay recetas compartidas para tu preparación.
                  </p>
                )}
              </section>
            </>
          )}
        </>
      )}
    </div></MotionPage>
  );
}
