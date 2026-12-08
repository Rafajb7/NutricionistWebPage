import { describe, expect, it } from "vitest";
import {
  initialMakingWeightPlan,
  latestMakingWeightRevision,
} from "@/lib/making-weight-initial-assessment";
import type { RevisionEntry } from "@/lib/google/types";
const row = (
  fecha: string,
  pregunta: string,
  respuesta: string,
): RevisionEntry => ({
  fecha,
  pregunta,
  respuesta,
  nombre: "Atleta",
  usuario: "athlete",
  imageUrl: null,
});
describe("Making Weight revision baseline", () => {
  it("initializes the starting weight/date from the latest complete revision rather than mixing dates", () => {
    const rows = [
      row("2026-12-01", "Peso actual", "80"),
      row("2026-12-02", "Peso actual", "79,5"),
      row("2026-12-02", "Sueño", "Bien"),
      row("2026-12-04", "Peso actual", "78"),
    ];
    expect(latestMakingWeightRevision(rows, "2026-12-03").entries).toHaveLength(
      2,
    );
    expect(initialMakingWeightPlan("c", rows, "2026-12-03")).toMatchObject({
      startDate: "2026-12-02",
      startWeightKg: 79.5,
    });
    expect(initialMakingWeightPlan("c", rows, "2026-12-01")).toMatchObject({
      startDate: "2026-12-01",
      startWeightKg: 80,
    });
  });
  it("does not borrow an older weight when the latest revision has no measurement", () => {
    const rows = [
      row("2026-12-01", "Peso actual", "80"),
      row("2026-12-02", "Peso objetivo", "74"),
      row("2026-12-02", "Sueño", "Bien"),
    ];
    expect(initialMakingWeightPlan("c", rows, "2026-12-03")).toMatchObject({
      startDate: "2026-12-02",
      startWeightKg: null,
    });
    expect(initialMakingWeightPlan("c", [], "2026-12-03")).toMatchObject({
      startDate: "",
      startWeightKg: null,
    });
  });
});
