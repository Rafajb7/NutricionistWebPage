import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { recipeBookSchema, renderMakingWeightRecipeBook } from "@/lib/making-weight-recipes-pdf";

const base = {
  athleteName: "Atleta de ejemplo", athleteUsername: "user", competitionName: "Copa de invierno", competitionDate: "2026-12-11",
  ...recipeBookSchema.parse({ competitionId: "competition", scenarios: [{ id: "normal", name: "Evolución prevista" }], recipes: [
    { id: "breakfast", name: "Bol de yogur, avena y fruta", ingredients: "200 g de yogur\n50 g de avena\n100 g de plátano", preparation: "Mezclar el yogur con la avena.\nAñadir la fruta troceada y servir.", shared: true },
    { id: "lunch", name: "Arroz con pollo", scenarioId: "normal", ingredients: "200 g de arroz cocido\n150 g de pollo\n150 g de verduras", preparation: "Cocinar los ingredientes y servir juntos.", shared: false },
  ] }),
};
export const recipeBookFixture = base;

describe("Making Weight recipe PDF", () => {
  it("embeds a recipe photograph and keeps the index destinations correct", async () => {
    const jpeg = await sharp({ create: { width: 1200, height: 800, channels: 3, background: "#ffc900" } }).jpeg().toBuffer();
    const data = await renderMakingWeightRecipeBook({ ...base, recipeImages: { breakfast: jpeg } });
    const pdf = await getDocument({ data: new Uint8Array(data), useSystemFonts: true }).promise;
    try {
      expect(pdf.numPages).toBe(4);
      const photo = await pdf.getPage(3);
      const text = await photo.getTextContent();
      expect(text.items.filter((item) => "str" in item).map((item) => item.str).join(" ")).toContain("FOTOGRAFÍA DEL PLATO");
      const destinations = await pdf.getDestinations();
      expect(await pdf.getPageIndex(destinations["recipe-1"][0])).toBe(3);
      expect(data.toString("latin1")).toContain("/Subtype /Image");
    } finally { await pdf.destroy(); }
  });
  it("exports every recipe with ingredients, preparation, scenario and working index links", async () => {
    const data = await renderMakingWeightRecipeBook(base);
    const pdf = await getDocument({ data: new Uint8Array(data), useSystemFonts: true }).promise;
    try {
      expect(pdf.numPages).toBe(3);
      const contents: string[] = [];
      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        expect(page.view).toEqual([0, 0, 960, 540]);
        const text = await page.getTextContent();
        contents.push(text.items.filter((item) => "str" in item).map((item) => item.str).join(" "));
      }
      expect(contents[1]).toContain("200 g de yogur");
      expect(contents[1]).toContain("Añadir la fruta troceada y servir.");
      expect(contents[2]).toContain("Evolución prevista");
      expect(contents[2]).toContain("No compartida con el atleta");
      expect(contents.join(" ")).toContain("11/12/2026");
      const destinations = await pdf.getDestinations();
      expect(await pdf.getPageIndex(destinations["recipe-0"][0])).toBe(1);
      expect(await pdf.getPageIndex(destinations["recipe-1"][0])).toBe(2);
      expect((await (await pdf.getPage(1)).getAnnotations()).filter((a) => a.subtype === "Link")).toHaveLength(2);
    } finally { await pdf.destroy(); }
  });

  it("paginates long text and all sixteen recipes without losing the last lines or overflowing", async () => {
    const long = { ...base.recipes[0], name: "Receta con nombre muy largo para revisar su distribución en varias líneas y mantener legible todo el título sin recortarlo", ingredients: `${"Ingrediente de ejemplo con su cantidad.\n".repeat(45)}ULTIMO INGREDIENTE`, preparation: `${"Paso de preparación detallado que debe continuar en la página siguiente.\n".repeat(25)}ULTIMO PASO` };
    const input = { ...base, recipes: Array.from({ length: 16 }, (_, i) => ({ ...(i === 0 ? long : base.recipes[1]), id: `recipe-${i}`, name: i === 0 ? long.name : `Receta ${i + 1}` })) };
    const data = await renderMakingWeightRecipeBook(input);
    const pdf = await getDocument({ data: new Uint8Array(data), useSystemFonts: true }).promise;
    try {
      expect(pdf.numPages).toBeGreaterThan(18);
      const all: string[] = [];
      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const text = await page.getTextContent();
        for (const item of text.items) {
          if (!("str" in item) || !item.str.trim()) continue;
          all.push(item.str);
          expect(item.transform[4]).toBeGreaterThanOrEqual(30);
          expect(item.transform[4] + item.width).toBeLessThanOrEqual(941);
          expect(item.transform[5]).toBeGreaterThanOrEqual(20);
          expect(item.transform[5]).toBeLessThanOrEqual(520);
        }
      }
      expect(all.join(" ")).toContain("ULTIMO INGREDIENTE");
      expect(all.join(" ")).toContain("ULTIMO PASO");
      const destinations = await pdf.getDestinations();
      expect(await pdf.getPageIndex(destinations["recipes-list"][0])).toBe(1);
      expect(await pdf.getPageIndex(destinations["recipe-15"][0])).toBe(pdf.numPages - 1);
    } finally { await pdf.destroy(); }
  }, 30_000);
});
