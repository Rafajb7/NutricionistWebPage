import { NextResponse } from "next/server";
import { requireAdminSession } from "@/lib/auth/require-session";
import { readUsersFromSheetCached } from "@/lib/google/sheets";
import { listCompetitionEventsForUser } from "@/lib/google/calendar";
import { uploadMakingWeightRecipeImage } from "@/lib/google/drive";
import { MAX_RECIPE_IMAGE_BYTES, prepareRecipeImage } from "@/lib/making-weight-images";
import { logError } from "@/lib/logger";

export const runtime = "nodejs";
export async function POST(req: Request, context: { params: Promise<{ username: string }> }) {
  const auth = await requireAdminSession();
  if (!auth.session) return auth.response;
  try {
    const { username } = await context.params;
    const normalize = (s: string) => s.trim().replace(/^@/, "").toLowerCase();
    const user = (await readUsersFromSheetCached()).find((u) => normalize(u.username) === normalize(username));
    if (!user) return NextResponse.json({ error: "Atleta no encontrado." }, { status: 404 });
    const data = await req.formData();
    const competitionId = data.get("competitionId");
    const file = data.get("image");
    if (!(file instanceof File) || !file.size || file.size > MAX_RECIPE_IMAGE_BYTES || typeof competitionId !== "string") return NextResponse.json({ error: "Adjunta una imagen de hasta 5 MB." }, { status: 400 });
    const competitions = await listCompetitionEventsForUser(user.username, { includePast: true });
    if (!competitions.some((c) => c.id === competitionId)) return NextResponse.json({ error: "Competición no encontrada para este atleta." }, { status: 404 });
    let buffer: Buffer;
    try { buffer = await prepareRecipeImage(Buffer.from(await file.arrayBuffer())); }
    catch { return NextResponse.json({ error: "No se pudo leer la imagen. Utiliza JPG, PNG o WebP de hasta 5 MB y 25 megapíxeles." }, { status: 400 }); }
    const imageFileId = await uploadMakingWeightRecipeImage({ username: user.username, competitionId, buffer });
    return NextResponse.json({ imageFileId });
  } catch (error) {
    logError("Failed to upload recipe image", { error });
    return NextResponse.json({ error: "No se pudo adjuntar la imagen." }, { status: 500 });
  }
}
