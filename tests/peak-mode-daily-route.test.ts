import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), competitions: vi.fn(), save: vi.fn() }));
vi.mock("@/lib/auth/require-session", () => ({ requireSession: mocks.auth }));
vi.mock("@/lib/google/calendar", () => ({ listCompetitionEventsForUser: mocks.competitions }));
vi.mock("@/lib/google/sheets", () => ({ listPeakModeDailyLogsForUser: vi.fn(), upsertPeakModeDailyLogForUser: mocks.save }));
vi.mock("@/lib/logger", () => ({ logError: vi.fn(), logInfo: vi.fn() }));
import { POST } from "@/app/api/tools/peak-mode-daily/route";

const payload = {
  date: "2026-12-07", pesoAyunasKg: 75, pesoNocturnoKg: 76, pasosDiarios: 5000, aguaLitros: 3,
  frutaPiezas: 2, verduraRaciones: 2, cerealesIntegralesRaciones: 1, hambreEscala: 3, descansoEscala: 4,
  horasSueno: 8, estresEscala: 0, molestiasDigestivasEscala: 0, cumplimientoPlanEscala: 4,
  tuvoEntreno: true, dobleSesion: false,
};
const request = (data: unknown) => new NextRequest("http://localhost/api/tools/peak-mode-daily", { method: "POST", body: JSON.stringify(data) });
beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-07T12:00:00Z"));
  mocks.auth.mockResolvedValue({ session: { username: "athlete", name: "Atleta" } });
  mocks.competitions.mockResolvedValue([{ id: "c", title: "Campeonato", date: "2026-12-15", weighInDate: "2026-12-15" }]);
  mocks.save.mockResolvedValue(undefined);
});
afterEach(() => vi.useRealTimers());
describe("Optional daily weights", () => {
  it.each([null, "", undefined])("saves missing weights without recording zero measurements: %s", async (missing) => {
    const response = await POST(request({ ...payload, pesoAyunasKg: missing, pesoNocturnoKg: missing }));
    expect(response.status).toBe(200);
    expect(mocks.save).toHaveBeenCalledWith(expect.objectContaining({ row: expect.objectContaining({
      missingFields: ["pesoAyunasKg", "pesoNocturnoKg"], pasosDiarios: 5000,
    }) }));
  });
  it("keeps the measured weight when the other is missing", async () => {
    expect((await POST(request({ ...payload, pesoNocturnoKg: null }))).status).toBe(200);
    expect(mocks.save.mock.calls[0][0].row).toMatchObject({ pesoAyunasKg: 75, missingFields: ["pesoNocturnoKg"] });
  });
  it.each([{ pesoAyunasKg: 0 }, { pesoNocturnoKg: "abc" }, { pesoNocturnoKg: 301 }, { pasosDiarios: null }])("rejects invalid supplied values: %s", async (changes) => {
    expect((await POST(request({ ...payload, ...changes }))).status).toBe(400);
    expect(mocks.save).not.toHaveBeenCalled();
  });
});
