import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { prepareRecipeImage, MAX_RECIPE_IMAGE_BYTES } from "@/lib/making-weight-images";
describe("Recipe image processing", () => {
  it("normalizes real images, limits dimensions and strips metadata", async () => {
    const png = await sharp({ create: { width: 2000, height: 1500, channels: 4, background: "#ffaa00" } }).png().withMetadata().toBuffer();
    const jpeg = await prepareRecipeImage(png);
    const meta = await sharp(jpeg).metadata();
    expect(meta.format).toBe("jpeg");
    expect(meta.width).toBeLessThanOrEqual(1400);
    expect(meta.height).toBeLessThanOrEqual(1000);
    expect(meta.exif).toBeUndefined();
    expect(meta.hasAlpha).toBe(false);
  });
  it("rejects malformed, oversized and unsupported content", async () => {
    await expect(prepareRecipeImage(Buffer.from("not an image"))).rejects.toThrow();
    await expect(prepareRecipeImage(Buffer.alloc(MAX_RECIPE_IMAGE_BYTES + 1))).rejects.toThrow();
    await expect(prepareRecipeImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>'))).rejects.toThrow();
  });
});
