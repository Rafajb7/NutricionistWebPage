import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ auth: vi.fn(), access: vi.fn(), owner: vi.fn(), download: vi.fn(), revisions: vi.fn() }));
vi.mock("@/lib/auth/require-session", () => ({ requireSession: mocks.auth }));
vi.mock("@/lib/google/drive", () => ({ canUserAccessPhotoFile: mocks.access, getMakingWeightRecipeImageOwner: mocks.owner, downloadDriveFile: mocks.download }));
vi.mock("@/lib/google/sheets", () => ({ listRevisionRowsForUser: mocks.revisions }));
vi.mock("@/lib/logger", () => ({ logError: vi.fn() }));
import { GET } from "@/app/api/photos/view/[fileId]/route";
const fileId = "private-image-123";
const get = () => GET(new Request("http://localhost"), { params: Promise.resolve({ fileId }) });
beforeEach(() => {
  vi.resetAllMocks();
  mocks.auth.mockResolvedValue({ session: { username: "athlete", name: "Athlete", permission: "user" } });
  mocks.access.mockResolvedValue(false);
  mocks.revisions.mockResolvedValue([{ respuesta: `/api/photos/view/${fileId}` }]);
  mocks.download.mockResolvedValue({ data: Buffer.from("jpeg"), name: "photo.jpg", mimeType: "image/jpeg" });
});
describe("Recipe visibility across the legacy photo viewer", () => {
  it("rejects recipe images even when the athlete writes their URL in a revision", async () => {
    mocks.owner.mockResolvedValue({ username: "athlete", competitionId: "c" });
    expect((await get()).status).toBe(403);
    expect(mocks.download).not.toHaveBeenCalled();
  });
  it("preserves access to historical revision photos", async () => {
    mocks.owner.mockResolvedValue(null);
    expect((await get()).status).toBe(200);
    expect(mocks.download).toHaveBeenCalledWith(fileId);
  });
  it("preserves normal owned photo access without additional metadata requests", async () => {
    mocks.access.mockResolvedValue(true);
    expect((await get()).status).toBe(200);
    expect(mocks.owner).not.toHaveBeenCalled();
  });
});
