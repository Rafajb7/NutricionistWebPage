import { NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ auth: vi.fn(), users: vi.fn(), competitions: vi.fn(), render: vi.fn(), imageOwner: vi.fn(), download: vi.fn() }));
vi.mock("@/lib/google/drive", () => ({ getMakingWeightRecipeImageOwner: mocks.imageOwner, downloadDriveFile: mocks.download }));
vi.mock("@/lib/auth/require-session", () => ({ requireAdminSession: mocks.auth }));
vi.mock("@/lib/google/sheets", () => ({ readUsersFromSheetCached: mocks.users }));
vi.mock("@/lib/google/calendar", () => ({ listCompetitionEventsForUser: mocks.competitions }));
vi.mock("@/lib/logger", () => ({ logError: vi.fn() }));
vi.mock("@/lib/making-weight-recipes-pdf", async (original) => ({ ...await original<object>(), renderMakingWeightRecipeBook: mocks.render }));
import { POST } from "@/app/api/admin/athlete-profile/[username]/making-weight/recipes-pdf/route";
const body = { competitionId: "c", recipes: [{ id: "r", name: "Receta", ingredients: "Arroz", preparation: "Cocer" }], scenarios: [] };
const call = (data: unknown = body) => POST(new Request("http://localhost", { method: "POST", body: JSON.stringify(data) }), { params: Promise.resolve({ username: "@user" }) });
beforeEach(() => {
  vi.resetAllMocks();
  mocks.auth.mockResolvedValue({ session: { username: "coach" } });
  mocks.users.mockResolvedValue([{ username: "user", name: "Atleta" }]);
  mocks.competitions.mockResolvedValue([{ id: "c", title: "Campeonato", date: "2026-12-11" }]);
  mocks.render.mockResolvedValue(Buffer.from("%PDF-test"));
});
describe("Recipe export permissions and validation", () => {
  it("includes verified recipe images and rejects foreign images before downloading", async () => {
    const input = { ...body, recipes: [{ ...body.recipes[0], imageFileId: "private-image-123" }] };
    mocks.imageOwner.mockResolvedValue({ username: "other", competitionId: "c" });
    expect((await call(input)).status).toBe(400);
    expect(mocks.download).not.toHaveBeenCalled();
    mocks.imageOwner.mockResolvedValue({ username: "user", competitionId: "c" });
    mocks.download.mockResolvedValue({ data: Buffer.from("jpeg") });
    expect((await call(input)).status).toBe(200);
    expect(mocks.render.mock.calls[0][0].recipeImages).toEqual({ r: Buffer.from("jpeg") });
  });
  it("exports the current editor contents using the verified athlete identity", async () => {
    const response = await call({ ...body, athleteName: "Forged name", privateNotes: "PRIVATE" });
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("application/pdf");
    expect(response.headers.get("Content-Disposition")).toContain("attachment;");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(mocks.render.mock.calls[0][0]).toMatchObject({ athleteName: "Atleta", athleteUsername: "user", recipes: [{ name: "Receta" }] });
    expect(mocks.render.mock.calls[0][0]).not.toHaveProperty("privateNotes");
  });
  it("rejects non-admin access", async () => {
    mocks.auth.mockResolvedValue({ session: null, response: NextResponse.json({}, { status: 403 }) });
    expect((await call()).status).toBe(403);
    expect(mocks.users).not.toHaveBeenCalled();
  });
  it("rejects another athlete's competition", async () => {
    mocks.competitions.mockResolvedValue([]);
    expect((await call()).status).toBe(404);
    expect(mocks.render).not.toHaveBeenCalled();
  });
  it.each([{ ...body, recipes: [] }, { ...body, recipes: Array(17).fill(body.recipes[0]) }, { ...body, recipes: [{ ...body.recipes[0], scenarioId: "unknown" }] }, { ...body, recipes: [{ ...body.recipes[0], preparation: "x".repeat(2001) }] }])("rejects incomplete or oversized exports", async (data) => {
    expect((await call(data)).status).toBe(400);
    expect(mocks.render).not.toHaveBeenCalled();
  });
});
