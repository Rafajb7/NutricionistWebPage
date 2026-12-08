import type { RevisionEntry } from "@/lib/google/types";
import { getLatestRevisionWeight, daysUntilDate } from "@/lib/making-weight";
import { emptyMakingWeightPlan } from "@/lib/making-weight-plan";

export function latestMakingWeightRevision(
  revisions: RevisionEntry[],
  referenceDate: string,
) {
  const available = revisions.filter(
    (row) =>
      row.fecha <= referenceDate &&
      daysUntilDate(row.fecha, referenceDate) !== null,
  );
  const date = available
    .map((row) => row.fecha)
    .sort()
    .at(-1);
  const entries = date ? available.filter((row) => row.fecha === date) : [];
  return {
    date: date ?? "",
    entries,
    weight: getLatestRevisionWeight(entries),
  };
}

export function initialMakingWeightPlan(
  competitionId: string,
  revisions: RevisionEntry[],
  referenceDate: string,
) {
  const revision = latestMakingWeightRevision(revisions, referenceDate);
  return {
    ...emptyMakingWeightPlan(competitionId),
    startDate: revision.date,
    startWeightKg: revision.weight?.weightKg ?? null,
  };
}
