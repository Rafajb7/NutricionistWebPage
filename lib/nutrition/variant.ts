import type {
  NutritionPlanFull,
  NutritionFood,
  NutritionPlanFoodEntry,
} from "@/lib/nutrition/types";
import {
  getDefaultUnitWeightGForFood,
  getDefaultQuantityUnitForFood,
} from "@/lib/nutrition/quantity-units";

export function makeNutritionVariant(
  source: NutritionPlanFull,
  name: string,
  id: string = crypto.randomUUID(),
): NutritionPlanFull {
  const now = new Date().toISOString();
  return {
    ...structuredClone(source),
    id,
    name,
    status: "review",
    createdAt: now,
    updatedAt: now,
    publishedAt: "",
    publishedFileId: "",
    versionNumber: 0,
    versions: [],
    meals: source.meals.map((meal, mealIndex) => {
      const mealId = crypto.randomUUID();
      return {
        ...structuredClone(meal),
        id: mealId,
        position: mealIndex + 1,
        planId: id,
        createdAt: now,
        updatedAt: now,
        entries: meal.entries.map((entry, entryIndex) => {
          const entryId = crypto.randomUUID();
          return {
            ...structuredClone(entry),
            id: entryId,
            position: entryIndex + 1,
            mealId,
            planId: id,
            createdAt: now,
            updatedAt: now,
            alternatives: entry.alternatives.map((alternative) => ({
              ...structuredClone(alternative),
              id: crypto.randomUUID(),
              entryId,
              createdAt: now,
              updatedAt: now,
            })),
          };
        }),
      };
    }),
  };
}

export function variantFoodEntry(
  food: NutritionFood,
  planId: string,
  mealId: string,
  mealOption = 1,
): NutritionPlanFoodEntry {
  const unit = getDefaultQuantityUnitForFood(food);
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    planId,
    mealId,
    foodId: food.id,
    foodName: food.name,
    quantityG: unit === "g" || unit === "ml" ? 100 : 1,
    quantityUnit: unit,
    unitWeightG: getDefaultUnitWeightGForFood(food, unit),
    proteinPer100g: food.proteinPer100g,
    carbsPer100g: food.carbsPer100g,
    fatPer100g: food.fatPer100g,
    fiberPer100g: food.fiberPer100g,
    sodiumPer100g: food.sodiumPer100g,
    waterPer100g: food.waterPer100g,
    position: 0,
    mealOption,
    customText: "",
    alternatives: [],
    createdAt: now,
    updatedAt: now,
  };
}
