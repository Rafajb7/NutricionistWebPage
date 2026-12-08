import PDFDocument from "pdfkit";
import { z } from "zod";
import { recipeSchema } from "@/lib/making-weight-plan";
import { COLORS, drawLogo, drawPageBackground } from "@/lib/nutrition/pdf";
import { MENU_PAGE, paintPdfLines, wrapPdfText } from "@/lib/nutrition/pdf-layout";

export const recipeBookSchema = z.object({
  competitionId: z.string().min(1).max(200),
  recipes: z.array(recipeSchema).min(1).max(16),
  scenarios: z.array(z.object({ id: z.string().min(1).max(100), name: z.string().trim().min(1).max(120) })).max(8),
}).refine((value) => value.recipes.every((r) => !r.scenarioId || value.scenarios.some((s) => s.id === r.scenarioId)), "Revisa el escenario de cada receta");

type RecipeBook = z.infer<typeof recipeBookSchema> & {
  athleteName: string;
  athleteUsername: string;
  competitionName: string;
  competitionDate: string;
  recipeImages?: Record<string, Buffer>;
};
const clean = (value: string) => value.trim().replace(/[\u2010-\u2015\u2212]/g, "-").replace(/\n{3,}/g, "\n\n");
const dateLabel = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) ? value.split("-").reverse().join("/") : value;

export function renderMakingWeightRecipeBook(input: RecipeBook): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ ...MENU_PAGE, autoFirstPage: false, bufferPages: true,
      info: { Title: `${input.athleteName} - Recetario Making Weight`, Author: "Manolo HMB Nutricion" } });
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("error", reject);
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    const text = (value: string, width: number, size: number, bold = false) => wrapPdfText(doc, clean(value), width, size, bold);
    const paint = (lines: string[], x: number, y: number, size: number, color = COLORS.white, bold = false, leading = size * 1.4) => paintPdfLines(doc, lines, x, y, size, color, bold, leading);
    function page() {
      doc.addPage(MENU_PAGE);
      drawPageBackground(doc);
      drawLogo(doc, 884, 20, 42);
      paint(["MANOLO HMB NUTRICION"], 34, 26, 8, COLORS.yellow, true);
      paint(["MAKING WEIGHT / RECETARIO"], 34, 44, 9, COLORS.muted);
    }
    page();
    doc.addNamedDestination("recipes-index", "Fit");
    paint(["RECETARIO"], 34, 77, 42, COLORS.white, true);
    const athleteLines = text(`${input.athleteName} · @${input.athleteUsername}`, 860, 15, true);
    paint(athleteLines, 36, 135, 15, COLORS.yellow, true, 19);
    const competitionLines = text(`${input.competitionName} · ${dateLabel(input.competitionDate)}`, 860, 11);
    const competitionY = 139 + athleteLines.length * 19;
    paint(competitionLines, 36, competitionY, 11, COLORS.muted, false, 15);
    const indexTop = Math.max(212, competitionY + competitionLines.length * 15 + 24);
    const indexCapacity = Math.max(1, Math.floor((470 - indexTop) / 37)) * 2;
    // Very long names move the recipe index to its own page instead of shrinking text.
    let indexY = indexTop;
    if (input.recipes.length > indexCapacity) {
      page();
      paint(["TUS RECETAS"], 34, 83, 28, COLORS.white, true);
      indexY = 138;
    }
    const indexPage = doc.bufferedPageRange().count - 1;
    doc.addNamedDestination("recipes-list", "Fit");
    input.recipes.forEach((recipe, i) => {
      const x = 34 + (i % 2) * 455, y = indexY + Math.floor(i / 2) * 37;
      doc.rect(x, y, 437, 31).fill(COLORS.panel);
      doc.rect(x, y, 2, 31).fill(COLORS.yellow);
      paint([String(i + 1).padStart(2, "0")], x + 12, y + 9, 10, COLORS.yellow, true);
      const title = text(recipe.name, 375, 10, true);
      paint([title.length > 1 ? `${title[0].slice(0, -3)}...` : title[0]], x + 42, y + 9, 10, COLORS.white, true);
      doc.goTo(x, y, 437, 31, `recipe-${i}`);
    });
    input.recipes.forEach((recipe, index) => {
      const title = text(recipe.name, 815, 26, true);
      const scenario = recipe.scenarioId ? input.scenarios.find((s) => s.id === recipe.scenarioId)!.name : "Todos los escenarios";
      const details = text(`${scenario} · ${recipe.shared ? "Compartida con el atleta" : "No compartida con el atleta"}`, 875, 9);
      const top = 88 + title.length * 31 + details.length * 13 + 19;
      const capacity = Math.max(1, Math.floor((470 - top - 48) / 17));
      const ingredients = text(recipe.ingredients || "Sin ingredientes indicados.", 322, 12);
      const preparation = text(recipe.preparation || "Sin preparación indicada.", 484, 12);
      const count = Math.max(Math.ceil(ingredients.length / capacity), Math.ceil(preparation.length / capacity));
      for (let part = 0; part < count; part++) {
        page();
        if (part === 0) {
          doc.addNamedDestination(`recipe-${index}`, "Fit");
          doc.outline.addItem(clean(recipe.name));
        }
        paint([`RECETA ${String(index + 1).padStart(2, "0")}${count > 1 ? ` / ${part + 1} DE ${count}` : ""}`], 34, 68, 8, COLORS.yellow, true);
        paint(title, 34, 87, 26, COLORS.white, true, 31);
        paint(details, 34, 91 + title.length * 31, 9, COLORS.muted, false, 13);
        const height = 470 - top;
        for (const [x, width, heading, lines] of [
          [34, 358, "INGREDIENTES", ingredients],
          [406, 520, "PREPARACIÓN", preparation],
        ] as const) {
          doc.rect(x, top, width, height).fill(COLORS.panel);
          doc.rect(x, top, 2, height).fill(COLORS.yellow);
          paint([heading], x + 18, top + 16, 11, COLORS.yellow, true);
          const visible = lines.slice(part * capacity, (part + 1) * capacity);
          paint(visible.length ? visible : ["Ver página anterior."], x + 18, top + 43, 12, visible.length ? COLORS.white : COLORS.muted, false, 17);
        }
      }
      const recipeImage = input.recipeImages?.[recipe.id];
      if (recipeImage) {
        page();
        paint(["FOTOGRAFÍA DEL PLATO"], 34, 68, 8, COLORS.yellow, true);
        paint(text(recipe.name, 850, 20, true), 34, 88, 20, COLORS.white, true, 25);
        doc.image(recipeImage, 150, 155, { fit: [660, 300], align: "center", valign: "center" });
      }
    });
    const pages = doc.bufferedPageRange();
    for (let i = 0; i < pages.count; i++) {
      doc.switchToPage(i);
      doc.moveTo(34, 488).lineTo(926, 488).lineWidth(0.7).strokeColor(COLORS.line).stroke();
      paint(["MANOLO HMB NUTRICION / RECETARIO"], 34, 502, 7, COLORS.dim, true);
      if (i !== indexPage) {
        paint(["VOLVER AL ÍNDICE"], 700, 502, 7, COLORS.yellow, true);
        doc.goTo(696, 498, 120, 17, "recipes-list");
      }
      paint([`${String(i + 1).padStart(2, "0")} / ${String(pages.count).padStart(2, "0")}`], 867, 500, 9, COLORS.yellow, true);
    }
    doc.end();
  });
}
