import sharp from "sharp";

export const MAX_RECIPE_IMAGE_BYTES = 5 * 1024 * 1024;
export async function prepareRecipeImage(buffer: Buffer): Promise<Buffer> {
  if (!buffer.length || buffer.length > MAX_RECIPE_IMAGE_BYTES) throw new Error("La imagen debe ocupar como máximo 5 MB.");
  const image = sharp(buffer, { limitInputPixels: 25_000_000, animated: false });
  const meta = await image.metadata();
  if (!["jpeg", "png", "webp"].includes(meta.format || "")) throw new Error("Utiliza una imagen JPG, PNG o WebP.");
  return image.rotate().resize({ width: 1400, height: 1000, fit: "inside", withoutEnlargement: true }).flatten({ background: "#ffffff" }).jpeg({ quality: 85 }).toBuffer();
}
