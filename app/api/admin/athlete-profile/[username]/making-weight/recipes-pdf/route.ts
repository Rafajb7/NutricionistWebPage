import { NextResponse } from "next/server";
import { requireAdminSession } from "@/lib/auth/require-session";
import { readUsersFromSheetCached } from "@/lib/google/sheets";
import { listCompetitionEventsForUser } from "@/lib/google/calendar";
import { recipeBookSchema, renderMakingWeightRecipeBook } from "@/lib/making-weight-recipes-pdf";
import { logError } from "@/lib/logger";
import { downloadDriveFile, getMakingWeightRecipeImageOwner } from "@/lib/google/drive";

export const runtime = "nodejs";
export const maxDuration = 60;
const normalize = (value: string) => value.trim().replace(/^@/, "").toLowerCase();

export async function POST(req: Request, context: { params: Promise<{ username: string }> }) {
  const auth = await requireAdminSession();
  if (!auth.session) return auth.response;
  try {
    const parsed = recipeBookSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Revisa las recetas antes de exportar el PDF." }, { status: 400 });
    const { username } = await context.params;
    const user = (await readUsersFromSheetCached()).find((u) => normalize(u.username) === normalize(username));
    if (!user) return NextResponse.json({ error: "Atleta no encontrado." }, { status: 404 });
    const competitions = await listCompetitionEventsForUser(user.username, { includePast: true });
    const competition = competitions.find((c) => c.id === parsed.data.competitionId);
    if (!competition) return NextResponse.json({ error: "Competición no encontrada para este atleta." }, { status: 404 });
    const recipeImages: Record<string, Buffer> = {};
    for (const recipe of parsed.data.recipes) {
      if (!recipe.imageFileId) continue;
      const owner = await getMakingWeightRecipeImageOwner(recipe.imageFileId);
      if (!owner || owner.username !== normalize(user.username) || owner.competitionId !== competition.id) return NextResponse.json({ error: "La imagen no pertenece a esta preparación." }, { status: 400 });
      recipeImages[recipe.id] = (await downloadDriveFile(recipe.imageFileId)).data;
    }
    const pdf = await renderMakingWeightRecipeBook({ ...parsed.data, recipeImages, athleteName: user.name, athleteUsername: normalize(user.username), competitionName: competition.title, competitionDate: competition.date });
    const safeUsername = normalize(user.username).replace(/[^a-z0-9_-]/g, "-").slice(0, 80) || "atleta";
    return new NextResponse(new Uint8Array(pdf), { headers: {
      "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="recetario-making-weight-${safeUsername}.pdf"`, "Cache-Control": "no-store",
    } });
  } catch (error) {
    logError("Failed to export Making Weight recipes", { error });
    return NextResponse.json({ error: "No se pudo generar el recetario. Inténtalo de nuevo." }, { status: 500 });
  }
}
