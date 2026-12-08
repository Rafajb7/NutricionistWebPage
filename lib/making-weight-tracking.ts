import type { PeakModeDailyLogRow } from "@/lib/google/sheets";
import { makingWeightMetrics } from "@/lib/making-weight-plan";

export type MakingWeightChartRow = {
  fecha: string;
  pesoAyunasKg: number | null;
  pesoNocturnoKg: number | null;
  pasosDiarios: number | null;
  aguaLitros: number | null;
  descansoEscala: number | null;
  estresEscala: number | null;
  hambreEscala: number | null;
  missingFields?: string[];
};

export function publicMakingWeightTracking(logs: PeakModeDailyLogRow[], startDate: string, throughDate: string) {
  const rows: MakingWeightChartRow[] = makingWeightMetrics(logs, throughDate, startDate).rows.map((row) => {
    const value = (key: Exclude<keyof MakingWeightChartRow, "fecha" | "missingFields">) =>
      !row.missingFields?.includes(key) && Number.isFinite(row[key]) &&
      (!(key === "pesoAyunasKg" || key === "pesoNocturnoKg") || row[key] > 0) ? row[key] : null;
    return {
      fecha: row.fecha,
      pesoAyunasKg: value("pesoAyunasKg"),
      pesoNocturnoKg: value("pesoNocturnoKg"),
      pasosDiarios: value("pasosDiarios"),
      aguaLitros: value("aguaLitros"),
      descansoEscala: value("descansoEscala"),
      estresEscala: value("estresEscala"),
      hambreEscala: value("hambreEscala"),
    };
  });
  return { startDate, throughDate, rows };
}
