import React, { useState } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MakingWeightDietEditor } from "@/components/admin/making-weight-diet-editor";
import { Field, Choice } from "@/components/making-weight-fields";
import { nutritionPlanSaveSchema } from "@/lib/nutrition/validation";
import { makeNutritionVariant } from "@/lib/nutrition/variant";
import { calculatePlanTotals } from "@/lib/nutrition/calculations";
import type { NutritionPlanFull } from "@/lib/nutrition/types";

vi.mock("@/components/ui/brand-button", () => ({ BrandButton: (props: React.ComponentProps<"button">) => <button {...props} /> }));
const source = nutritionPlanSaveSchema.parse({
  id: "source-plan", athleteUsername: "athlete", athleteName: "Atleta", name: "Dieta base", status: "published",
  targetProteinG: 100, targetCarbsG: 150, targetFatG: 60, publishedFileId: "pdf", versionNumber: 3,
  meals: [{ id: "meal-base", name: "Comida", entries: [{ id: "entry-base", foodId: "rice", foodName: "Arroz", quantityG: 100, quantityUnit: "g", proteinPer100g: 5, carbsPer100g: 80, fatPer100g: 1, sodiumPer100g: 0, waterPer100g: 0, alternatives: [{ id: "alt-base", foodName: "Pasta", quantityG: 100, proteinPer100g: 5, carbsPer100g: 80, fatPer100g: 1, sodiumPer100g: 0, waterPer100g: 0 }] }] }],
});
let renderer: ReactTestRenderer;
let saved: NutritionPlanFull | undefined;
beforeEach(() => {
  vi.stubGlobal("React", React); saved = undefined;
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ foods: [{ id: "chicken", name: "Pollo", category: "Carne", active: true, referenceUnit: "100g", unitWeightG: 100, proteinPer100g: 20, carbsPer100g: 0, fatPer100g: 2, fiberPer100g: 0, sodiumPer100g: 0, waterPer100g: 0, restrictionTags: [] }] }) }));
});
afterEach(() => { if (renderer) act(() => renderer.unmount()); vi.unstubAllGlobals(); });
function Editor() {
  const [draft, setDraft] = useState(() => makeNutritionVariant(source, "Viaje"));
  return <MakingWeightDietEditor draft={draft} base={source} restrictions={[]} onChange={setDraft} onSave={() => { saved = draft; }} onCancel={() => {}} saving={false} editing={false} />;
}
describe("independent scenario diet", () => {
  it("creates isolated identifiers and preserves meal alternatives without inheriting publication", () => {
    const variant = makeNutritionVariant(source, "Viaje");
    expect(variant).toMatchObject({ status: "review", publishedFileId: "", versionNumber: 0, versions: [] });
    expect(variant.id).not.toBe(source.id);
    expect(variant.meals[0].id).not.toBe(source.meals[0].id);
    expect(variant.meals[0].entries[0].alternatives[0].id).not.toBe("alt-base");
    variant.meals[0].entries[0].quantityG = 50;
    expect(source.meals[0].entries[0].quantityG).toBe(100);
    expect(calculatePlanTotals(variant).carbsG).toBe(40);
  });
  it("edits quantities, removes foods and adds catalog foods inside the scenario editor", async () => {
    await act(async () => { renderer = create(<Editor />); });
    const field = renderer.root.findAllByType(Field).find((field) => field.props.label === "Cantidad (g) · Arroz")!;
    act(() => field.props.onChange("50"));
    expect(JSON.stringify(renderer.toJSON())).toContain("40 g");
    act(() => renderer.root.findByProps({ "aria-label": "Eliminar Arroz" }).props.onClick());
    act(() => renderer.root.findByType(Choice).props.onChange("chicken"));
    act(() => renderer.root.findAllByType("button").find((button) => button.children.includes("Añadir alimento"))!.props.onClick());
    act(() => renderer.root.findAllByType("button").find((button) => button.children.includes("Guardar como plan independiente"))!.props.onClick());
    expect(saved?.meals[0].entries).toHaveLength(1);
    expect(saved?.meals[0].entries[0]).toMatchObject({ foodName: "Pollo", quantityG: 100 });
    expect(source.meals[0].entries[0].foodName).toBe("Arroz");
    expect(calculatePlanTotals(saved!).proteinG).toBe(20);
  });
});
