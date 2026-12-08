import { daysUntilDate } from "@/lib/making-weight";

export function calculateMakingWeightRate(currentKg: number | null, targetKg: number | null, weighInDate: string, today: string): number | null {
  const days = daysUntilDate(weighInDate, today);
  if (!currentKg || !targetKg || !Number.isFinite(currentKg) || !Number.isFinite(targetKg) || currentKg <= 0 || targetKg <= 0 || days === null || days <= 0) return null;
  return Math.round((Math.max(0, currentKg - targetKg) / currentKg * 100) / (days / 7) * 100) / 100;
}
