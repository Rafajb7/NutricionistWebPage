"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, LogOut, Scale } from "lucide-react";
import { toast } from "sonner";
import { BrandLogo } from "@/components/brand-logo";
import { BrandButton } from "@/components/ui/brand-button";
import { MotionPage } from "@/components/ui/motion-page";
import { MakingWeightPanel } from "@/components/admin/making-weight-panel";
import { Choice, mwCard, mwInput } from "@/components/making-weight-fields";
import type { AthleteProfile } from "@/components/admin/athlete-profile-shell";

export function AdminMakingWeightShell({ user, initialAthlete = "", initialCompetitionId = "" }: { user: { username: string; name: string }; initialAthlete?: string; initialCompetitionId?: string }) {
  const router = useRouter();
  const [athletes, setAthletes] = useState<Array<{ username: string; name: string; permission: string }>>([]);
  const [selected, setSelected] = useState(initialAthlete.trim().replace(/^@/, "").toLowerCase());
  const [filter, setFilter] = useState("");
  const [profile, setProfile] = useState<AthleteProfile | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [retry, setRetry] = useState(0);
  const pendingChanged = useCallback((next: boolean) => setPending(next), []);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/admin/users", { signal: controller.signal, cache: "no-store" }).then(async (r) => {
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || "No se pudo cargar la lista de atletas");
      setAthletes(data.users);
    }).catch((e) => { if (!controller.signal.aborted) setError(e.message); });
    return () => controller.abort();
  }, [retry]);
  useEffect(() => {
    setProfile(null);
    setError("");
    if (!selected) { setLoading(false); return; }
    const controller = new AbortController();
    setLoading(true);
    fetch(`/api/admin/athlete-profile/${encodeURIComponent(selected)}`, { signal: controller.signal, cache: "no-store" }).then(async (r) => {
      const data = await r.json();
      if (!r.ok || !data.profile) throw new Error(data.error || "No se pudo cargar el atleta");
      if (!controller.signal.aborted) setProfile(data.profile);
    }).catch((e) => { if (!controller.signal.aborted) setError(e.message); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [selected, retry]);
  const visible = athletes.filter((a) => a.username === selected || `${a.name} ${a.username}`.toLowerCase().includes(filter.toLowerCase()));
  async function handleLogout() {
    try {
      const response = await fetch("/api/logout", { method: "POST" });
      if (!response.ok) throw new Error("No se pudo cerrar la sesión.");
      window.location.href = "/login";
    } catch { toast.error("No se pudo cerrar la sesión."); }
  }
  return <MotionPage><div className="app-page-container mx-auto w-full space-y-6 px-4 py-8 text-brand-text md:px-8">
    <header className="rounded-2xl border border-white/10 bg-brand-surface/70 p-4 backdrop-blur">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <BrandLogo />
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <Link href="/tools"><BrandButton variant="ghost" className="w-full justify-center px-4 py-2 sm:w-auto"><ArrowLeft className="mr-2 h-4 w-4" />Herramientas admin</BrandButton></Link>
          <div className="text-left sm:text-right">
            <p className="text-xs uppercase tracking-[0.2em] text-brand-muted">Administrador</p>
            <p className="font-semibold text-brand-text">{user.name}</p>
          </div>
          <BrandButton variant="ghost" className="px-4 py-2" onClick={handleLogout}><LogOut className="mr-2 h-4 w-4" />Logout</BrandButton>
        </div>
      </div>
    </header>
    <section className="space-y-3 rounded-3xl border border-brand-accent/25 bg-brand-surface p-6 shadow-glow">
      <p className="text-xs uppercase tracking-[0.18em] text-brand-muted">Herramienta admin</p>
      <h1 className="flex items-center gap-3 text-3xl font-semibold"><Scale className="text-brand-accent" />Making Weight</h1>
      <p className="text-brand-muted">Preparación de competiciones, protocolos y seguimiento de tus atletas.</p>
      <nav className="flex flex-wrap gap-4 text-sm text-brand-accent">
        <Link href="/tools/nutrition-management">Gestión nutricional</Link>
        <Link href="/tools/finance">Finanzas</Link>
        {selected && <Link href={`/tools/athlete-profile/${encodeURIComponent(selected)}#making-weight`}>Perfil 360 del atleta</Link>}
      </nav>
    </section>
    <fieldset disabled={pending} className="grid items-start gap-3 rounded-2xl border border-white/10 bg-black/20 p-4 sm:grid-cols-2 sm:p-5">
      <label className="block min-w-0 text-sm text-brand-muted">Buscar atleta<input className={mwInput} value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Nombre o usuario" /></label>
      <Choice label="Atleta" value={selected} onChange={(username) => { setSelected(username); router.replace(`/tools/making-weight?athlete=${encodeURIComponent(username)}`, { scroll: false }); }}>
        <option value="">Selecciona un atleta</option>
        {selected && !athletes.some((a) => a.username === selected) && <option value={selected}>@{selected}</option>}
        {visible.map((a) => <option key={a.username} value={a.username}>{a.name} · @{a.username}</option>)}
      </Choice>
      {pending && <p className="text-sm text-amber-200">Guarda o descarta los cambios antes de cambiar de atleta.</p>}
    </fieldset>
    {error && <p role="alert" className={mwCard}>{error}<button className="ml-3 underline" onClick={() => setRetry((n) => n + 1)}>Reintentar</button></p>}
    {loading && <p role="status">Cargando preparación del atleta…</p>}
    {!selected && <p className={mwCard}>Elige un atleta para gestionar sus competiciones y su corte de peso.</p>}
    {profile && <MakingWeightPanel key={profile.user.username} username={profile.user.username} sex={profile.user.sex} initialCompetitionId={initialCompetitionId}
      competitions={profile.tools.competitions} logs={profile.tools.peakModeLogs} revisions={profile.dashboard.revisions} nutritionPlans={profile.nutrition.plans} restrictions={profile.nutrition.restrictions}
      onPendingChange={pendingChanged} onDataChange={(data) => setProfile((current) => current ? { ...current, tools: { ...current.tools, ...data.tools }, dashboard: data.dashboard } : current)} />}
  </div></MotionPage>;
}
