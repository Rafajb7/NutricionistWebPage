"use client";
import Link from "next/link";
import { Beef, Droplets, Flame, Wheat } from "lucide-react";
import { mwCard, mwFormat } from "@/components/making-weight-fields";
import { latestMakingWeightRevision } from "@/lib/making-weight-initial-assessment";
import { calculatePlanTotals } from "@/lib/nutrition/calculations";
import type { NutritionPlanFull } from "@/lib/nutrition/types";

export function MakingWeightInitialAssessment({
  username,
  revision,
  nutritionPlan,
}: {
  username: string;
  revision: ReturnType<typeof latestMakingWeightRevision>;
  nutritionPlan: NutritionPlanFull | null;
}) {
  const totals = nutritionPlan ? calculatePlanTotals(nutritionPlan) : null;
  const nutritionUrl = `/tools/nutrition-management?athlete=${encodeURIComponent(username)}`;
  return (
    <div className="space-y-5">
      <section className={mwCard}>
        <h4 className="font-semibold">
          Último plan enviado por el nutricionista
        </h4>
        {nutritionPlan && totals ? (
          <>
            <Link
              className="text-brand-accent underline"
              href={`${nutritionUrl}&plan=${encodeURIComponent(nutritionPlan.id)}`}
            >
              {nutritionPlan.name} · Modificar plan
            </Link>
            <p className="text-sm text-brand-muted">
              Publicado: {nutritionPlan.publishedAt.slice(0, 10)} · Versión{" "}
              {nutritionPlan.versionNumber}
            </p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                {
                  label: "Kcal",
                  value: totals.caloriesKcal,
                  unit: " kcal",
                  icon: Flame,
                },
                {
                  label: "Proteínas",
                  value: totals.proteinG,
                  unit: " g",
                  icon: Beef,
                },
                {
                  label: "Carbohidratos",
                  value: totals.carbsG,
                  unit: " g",
                  icon: Wheat,
                },
                {
                  label: "Grasas",
                  value: totals.fatG,
                  unit: " g",
                  icon: Droplets,
                },
              ].map(({ label, value, unit, icon: Icon }) => (
                <div key={label} className="rounded-xl bg-white/5 p-3">
                  <p className="flex items-center gap-2 text-sm text-brand-muted">
                    <Icon
                      aria-hidden="true"
                      className="h-4 w-4 text-brand-accent"
                    />
                    {label}
                  </p>
                  <p className="mt-1 text-lg font-semibold">
                    {mwFormat(value, unit)}
                  </p>
                </div>
              ))}
            </div>
            <p className="text-xs text-brand-muted">
              Totales de la primera opción de cada comida incluida en el plan
              enviado.
            </p>
            {nutritionPlan.supplementation && (
              <p className="whitespace-pre-wrap text-sm">
                <strong>Suplementación: </strong>
                {nutritionPlan.supplementation}
              </p>
            )}
            {nutritionPlan.recommendations && (
              <p className="whitespace-pre-wrap text-sm">
                <strong>Indicaciones: </strong>
                {nutritionPlan.recommendations}
              </p>
            )}
          </>
        ) : (
          <p className="text-sm text-brand-muted">
            No hay un plan publicado para este atleta.
          </p>
        )}
      </section>
      <section className={mwCard}>
        <div>
          <h4 className="font-semibold">
            Última revisión{revision.date ? ` · ${revision.date}` : ""}
          </h4>
          <p className="text-sm text-brand-muted">
            Estado del atleta comunicado en su revisión, como referencia para
            iniciar el seguimiento.
          </p>
        </div>
        {revision.entries.length ? (
          <dl className="grid gap-3 sm:grid-cols-2">
            {revision.entries.map((entry, index) => (
              <div
                key={`${entry.pregunta}-${index}`}
                className="rounded-xl bg-white/5 p-3"
              >
                <dt className="text-sm text-brand-muted">{entry.pregunta}</dt>
                <dd className="mt-1 whitespace-pre-wrap break-words text-sm">
                  {entry.imageUrl ? (
                    <a
                      href={entry.imageUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-brand-accent underline"
                    >
                      Ver fotografía de la revisión
                    </a>
                  ) : (
                    entry.respuesta.trim() || "Sin respuesta"
                  )}
                </dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="text-sm text-brand-muted">
            Todavía no hay una revisión registrada. Podrás establecer el inicio
            cuando el atleta envíe su primera revisión.
          </p>
        )}
      </section>
    </div>
  );
}
