import { redirect } from "next/navigation";
import { getSessionFromCookies } from "@/lib/auth/session";
import { MakingWeightAthlete } from "@/components/making-weight-athlete";
import { AdminMakingWeightShell } from "@/components/admin/admin-making-weight-shell";
export default async function MakingWeightPage({ searchParams }: { searchParams: Promise<{ athlete?: string; competition?: string }> }) {
  const session = await getSessionFromCookies();
  if (!session) redirect("/login");
  const params = await searchParams;
  return (
    <main className="min-h-screen bg-brand-gradient">
      {session.permission === "admin" ? <AdminMakingWeightShell user={{ username: session.username, name: session.name }} initialAthlete={params.athlete} initialCompetitionId={params.competition} /> : <MakingWeightAthlete user={{ username: session.username, name: session.name }} />}
    </main>
  );
}
