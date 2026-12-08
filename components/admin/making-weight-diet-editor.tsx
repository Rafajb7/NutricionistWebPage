"use client";
import { useEffect, useState } from "react";
import { BrandButton } from "@/components/ui/brand-button";
import {
  Check,
  Choice,
  Field,
  mwCard,
  mwFormat,
} from "@/components/making-weight-fields";
import { calculatePlanTotals } from "@/lib/nutrition/calculations";
import { getRestrictionConflict } from "@/lib/nutrition/restrictions";
import { variantFoodEntry } from "@/lib/nutrition/variant";
import type {
  NutritionAthleteRestriction,
  NutritionFood,
  NutritionPlanFull,
  NutritionPlanFoodEntry,
} from "@/lib/nutrition/types";

export function MakingWeightDietEditor({
  draft,
  base,
  restrictions,
  onChange,
  onSave,
  onCancel,
  saving,
  editing,
}: {
  draft: NutritionPlanFull;
  base: NutritionPlanFull;
  restrictions: NutritionAthleteRestriction[];
  onChange: (plan: NutritionPlanFull) => void;
  onSave: () => void;
  onCancel: () => void;
  saving: boolean;
  editing: boolean;
}) {
  const [foods, setFoods] = useState<NutritionFood[]>([]);
  const [foodError, setFoodError] = useState("");
  const [loadingFoods, setLoadingFoods] = useState(true);
  const [query, setQuery] = useState("");
  const [selections, setSelections] = useState<Record<string, string>>({});
  const totals = calculatePlanTotals(draft),
    baseTotals = calculatePlanTotals(base);
  async function loadFoods() {
    setLoadingFoods(true);
    setFoodError("");
    try {
      const response = await fetch("/api/admin/nutrition-management/foods", {
        cache: "no-store",
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.error || "No se pudo cargar el catálogo.");
      setFoods(data.foods.filter((food: NutritionFood) => food.active));
    } catch (error) {
      setFoodError(
        error instanceof Error
          ? error.message
          : "No se pudo cargar el catálogo.",
      );
    } finally {
      setLoadingFoods(false);
    }
  }
  useEffect(() => {
    void loadFoods();
  }, []);
  const patchMeal = (
    id: string,
    value: Partial<NutritionPlanFull["meals"][number]>,
  ) =>
    onChange({
      ...draft,
      meals: draft.meals.map((meal) =>
        meal.id === id ? { ...meal, ...value } : meal,
      ),
    });
  const patchEntry = (
    mealId: string,
    entryId: string,
    value: Partial<NutritionPlanFoodEntry>,
  ) => {
    const meal = draft.meals.find((meal) => meal.id === mealId)!;
    patchMeal(mealId, {
      entries: meal.entries.map((entry) =>
        entry.id === entryId ? { ...entry, ...value } : entry,
      ),
    });
  };
  const filteredFoods = foods.filter((food) =>
    food.name.toLocaleLowerCase("es").includes(query.toLocaleLowerCase("es")),
  );
  return (
    <section
      className={`${mwCard} border-brand-accent/40`}
      aria-label="Editor de dieta del escenario"
    >
      <h3 className="font-semibold">
        {editing ? "Editar plan del escenario" : "Preparar plan independiente"}
      </h3>
      <p className="text-sm text-brand-muted">
        Dieta de referencia: {base.name}. Guarda la alternativa en revisión para
        decidir cuándo publicarla.
      </p>
      <fieldset disabled={saving} className="space-y-4">
        <Field
          label="Nombre del plan independiente"
          value={draft.name}
          onChange={(name) => onChange({ ...draft, name })}
        />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {(
            [
              ["caloriesKcal", "Kcal", " kcal"],
              ["proteinG", "Proteínas", " g"],
              ["carbsG", "Carbohidratos", " g"],
              ["fatG", "Grasas", " g"],
            ] as const
          ).map(([key, label, unit]) => (
            <div key={key} className="rounded-xl bg-white/5 p-3">
              <p className="text-sm text-brand-muted">{label}</p>
              <p className="text-lg font-semibold">
                {mwFormat(totals[key], unit)}
              </p>
              <p className="text-xs text-brand-muted">
                Base: {mwFormat(baseTotals[key], unit)} · Δ{" "}
                {mwFormat(totals[key] - baseTotals[key], unit)}
              </p>
            </div>
          ))}
        </div>
        <p className="text-xs text-brand-muted">
          Totales de la opción 1 de cada comida incluida. Las demás opciones y
          alternativas se conservan en el plan.
        </p>
        <Field
          label="Buscar alimento en el catálogo"
          value={query}
          onChange={setQuery}
        />
        {loadingFoods && (
          <p role="status" className="text-sm text-brand-muted">
            Cargando alimentos…
          </p>
        )}
        {foodError && (
          <p role="alert" className="text-sm text-red-200">
            {foodError}{" "}
            <button
              type="button"
              className="underline"
              onClick={() => void loadFoods()}
            >
              Reintentar
            </button>
          </p>
        )}
        {draft.meals.map((meal) => (
          <div
            key={meal.id}
            className="space-y-3 rounded-xl border border-white/10 p-3"
          >
            <div className="grid gap-3 sm:grid-cols-[1fr_auto_auto] sm:items-end">
              <Field
                label="Nombre de la comida"
                value={meal.name}
                onChange={(name) => patchMeal(meal.id, { name })}
              />
              <Check
                label="Incluir comida"
                checked={meal.included}
                onChange={(included) => patchMeal(meal.id, { included })}
              />
              <button
                type="button"
                disabled={draft.meals.length <= 1}
                className="text-sm text-red-200 disabled:opacity-40"
                onClick={() =>
                  onChange({
                    ...draft,
                    meals: draft.meals.filter((item) => item.id !== meal.id),
                  })
                }
              >
                Eliminar comida
              </button>
            </div>
            {meal.entries.map((entry) => {
              const food = foods.find((food) => food.id === entry.foodId);
              const conflict = food
                ? getRestrictionConflict(food, restrictions)
                : null;
              const unit = {
                g: "g",
                ml: "ml",
                piece: "unidades",
                serving: "raciones",
              }[entry.quantityUnit];
              return (
                <div
                  key={entry.id}
                  className="rounded-lg bg-white/[0.03] p-3 space-y-2"
                >
                  <div className="grid gap-3 sm:grid-cols-[1fr_130px_100px_auto] sm:items-end">
                    <p className="text-sm font-medium">{entry.foodName}</p>
                    <Field
                      label={`Cantidad (${unit}) · ${entry.foodName}`}
                      type="number"
                      min={
                        entry.quantityUnit === "g" ||
                        entry.quantityUnit === "ml"
                          ? 1
                          : 0.01
                      }
                      max={10000}
                      value={entry.quantityG}
                      onChange={(value) =>
                        patchEntry(meal.id, entry.id, {
                          quantityG: value.trim() ? Number(value) : Number.NaN,
                        })
                      }
                    />
                    <Field
                      label="Opción"
                      type="number"
                      min={1}
                      max={20}
                      value={entry.mealOption || 1}
                      onChange={(value) =>
                        patchEntry(meal.id, entry.id, {
                          mealOption: Number(value),
                        })
                      }
                    />
                    <button
                      type="button"
                      className="text-sm text-red-200"
                      aria-label={`Eliminar ${entry.foodName}`}
                      onClick={() =>
                        patchMeal(meal.id, {
                          entries: meal.entries.filter(
                            (item) => item.id !== entry.id,
                          ),
                        })
                      }
                    >
                      Eliminar alimento
                    </button>
                  </div>
                  {conflict && (
                    <p className="text-xs text-amber-200">
                      Restricción del atleta: {conflict.label}
                    </p>
                  )}
                  <Field
                    label={`Indicaciones · ${entry.foodName}`}
                    value={entry.customText}
                    onChange={(customText) =>
                      patchEntry(meal.id, entry.id, { customText })
                    }
                  />
                  {!!entry.alternatives.length && (
                    <details className="text-sm text-brand-muted">
                      <summary>
                        Alternativas existentes ({entry.alternatives.length})
                      </summary>
                      {entry.alternatives.map((alternative) => (
                        <div
                          key={alternative.id}
                          className="mt-2 flex flex-wrap items-center justify-between gap-2"
                        >
                          <span>
                            {alternative.foodName} · {alternative.quantityG}{" "}
                            {alternative.quantityUnit}
                            {alternative.additionalComponents
                              ?.map(
                                (component) =>
                                  ` + ${component.foodName} (${component.quantityG} ${component.quantityUnit})`,
                              )
                              .join("")}
                          </span>
                          <button
                            type="button"
                            className="text-red-200"
                            onClick={() =>
                              patchEntry(meal.id, entry.id, {
                                alternatives: entry.alternatives.filter(
                                  (item) => item.id !== alternative.id,
                                ),
                              })
                            }
                          >
                            Quitar alternativa
                          </button>
                        </div>
                      ))}
                    </details>
                  )}
                </div>
              );
            })}
            <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
              <Choice
                label={`Añadir alimento a ${meal.name}`}
                value={selections[meal.id] ?? ""}
                onChange={(id) =>
                  setSelections({ ...selections, [meal.id]: id })
                }
              >
                <option value="">Selecciona un alimento</option>
                {filteredFoods.map((food) => {
                  const conflict = getRestrictionConflict(food, restrictions);
                  return (
                    <option key={food.id} value={food.id} disabled={!!conflict}>
                      {food.name}
                      {conflict ? ` · ${conflict.label}` : ""}
                    </option>
                  );
                })}
              </Choice>
              <BrandButton
                variant="ghost"
                disabled={!selections[meal.id] || meal.entries.length >= 120}
                onClick={() => {
                  const food = foods.find(
                    (food) => food.id === selections[meal.id],
                  );
                  if (food && !getRestrictionConflict(food, restrictions))
                    patchMeal(meal.id, {
                      entries: [
                        ...meal.entries,
                        variantFoodEntry(food, draft.id, meal.id),
                      ],
                    });
                }}
              >
                Añadir alimento
              </BrandButton>
            </div>
          </div>
        ))}
        <BrandButton
          variant="ghost"
          disabled={draft.meals.length >= 40}
          onClick={() =>
            onChange({
              ...draft,
              meals: [
                ...draft.meals,
                {
                  id: crypto.randomUUID(),
                  planId: draft.id,
                  name: `Comida ${draft.meals.length + 1}`,
                  position: draft.meals.length + 1,
                  notes: "",
                  included: true,
                  createdAt: "",
                  updatedAt: "",
                  entries: [],
                },
              ],
            })
          }
        >
          Añadir comida
        </BrandButton>
        <Field
          label="Suplementación del plan"
          multiline
          value={draft.supplementation}
          onChange={(supplementation) =>
            onChange({ ...draft, supplementation })
          }
        />
        <Field
          label="Indicaciones del plan"
          multiline
          value={draft.recommendations}
          onChange={(recommendations) =>
            onChange({ ...draft, recommendations })
          }
        />
        <div className="flex flex-wrap gap-3">
          <BrandButton onClick={onSave}>
            {saving
              ? "Guardando…"
              : editing
                ? "Guardar cambios del plan"
                : "Guardar como plan independiente"}
          </BrandButton>
          <BrandButton variant="ghost" onClick={onCancel}>
            Descartar edición de dieta
          </BrandButton>
        </div>
      </fieldset>
    </section>
  );
}
