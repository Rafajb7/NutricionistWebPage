import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth/require-session";
import { downloadDriveFile, getMakingWeightRecipeImageOwner } from "@/lib/google/drive";
import { listMakingWeightPlans } from "@/lib/google/nutrition-management";
import { listCompetitionEventsForUser } from "@/lib/google/calendar";
import { publicMakingWeightPlan } from "@/lib/making-weight-plan";
import { todayIsoDate } from "@/lib/finance/calculations";

export async function GET(_req: Request, context: { params: Promise<{ fileId: string }> }) {
  const auth = await requireSession();
  if (!auth.session) return auth.response;
  const { fileId } = await context.params;
  if (!/^[A-Za-z0-9_-]{10,200}$/.test(fileId)) return NextResponse.json({ error: "Imagen no válida" }, { status: 400 });
  try {
    const owner = await getMakingWeightRecipeImageOwner(fileId);
    if (!owner) return NextResponse.json({ error: "Imagen no encontrada" }, { status: 404 });
    if (auth.session.permission !== "admin") {
      const username = auth.session.username.trim().replace(/^@/, "").toLowerCase();
      if (owner.username !== username) return NextResponse.json({ error: "Imagen no disponible" }, { status: 404 });
      const [plans, competitions] = await Promise.all([listMakingWeightPlans(username), listCompetitionEventsForUser(username, { includePast: true })]);
      if (!competitions.some((c) => c.id === owner.competitionId) || !plans.some((p) => p.plan.competitionId === owner.competitionId && publicMakingWeightPlan(p, todayIsoDate()).recipes.some((r) => r.imageFileId === fileId))) return NextResponse.json({ error: "Imagen no disponible" }, { status: 404 });
    }
    const file = await downloadDriveFile(fileId);
    return new NextResponse(new Uint8Array(file.data), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
  } catch { return NextResponse.json({ error: "No se pudo cargar la imagen" }, { status: 500 }); }
}
