import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";
import { emptyMakingWeightPlan } from "@/lib/making-weight-plan";
const mocks = vi.hoisted(() => ({ auth: vi.fn(), owner: vi.fn(), download: vi.fn(), plans: vi.fn(), competitions: vi.fn(), users: vi.fn(), upload: vi.fn(), prepare: vi.fn() }));
vi.mock("@/lib/auth/require-session", () => ({ requireSession: mocks.auth, requireAdminSession: mocks.auth }));
vi.mock("@/lib/google/drive", () => ({ getMakingWeightRecipeImageOwner: mocks.owner, downloadDriveFile: mocks.download, uploadMakingWeightRecipeImage: mocks.upload }));
vi.mock("@/lib/google/nutrition-management", () => ({ listMakingWeightPlans: mocks.plans }));
vi.mock("@/lib/google/calendar", () => ({ listCompetitionEventsForUser: mocks.competitions }));
vi.mock("@/lib/google/sheets", () => ({ readUsersFromSheetCached: mocks.users }));
vi.mock("@/lib/making-weight-images", () => ({ MAX_RECIPE_IMAGE_BYTES: 5 * 1024 * 1024, prepareRecipeImage: mocks.prepare }));
vi.mock("@/lib/logger", () => ({ logError: vi.fn() }));
import { GET } from "@/app/api/tools/making-weight-images/[fileId]/route";
import { POST } from "@/app/api/admin/athlete-profile/[username]/making-weight/recipe-images/route";
const fileId = "private-image-123";
const get = () => GET(new Request("http://localhost"), { params: Promise.resolve({ fileId }) });
const plan = emptyMakingWeightPlan("c");
plan.scenarios = [{ id: "s", name: "Alternative", shared: true, trigger: "secret", action: "secret", recovery: "", athleteInstructions: "Visible", startsOn: "", endsOn: "", nutrients: plan.baseline.nutrients }];
plan.recipes = [{ id: "r", name: "Dish", ingredients: "Rice", preparation: "Cook", shared: true, scenarioId: "s", mealId: "", imageFileId: fileId }];
const upload = (competitionId = "c") => {
  const form = new FormData();
  form.set("competitionId", competitionId);
  form.set("image", new File(["image"], "dish.png", { type: "image/png" }));
  return POST(new Request("http://localhost", { method: "POST", body: form }), { params: Promise.resolve({ username: "athlete" }) });
};
beforeEach(() => {
  vi.resetAllMocks();
  mocks.auth.mockResolvedValue({ session: { username: "athlete", permission: "user" } });
  mocks.owner.mockResolvedValue({ username: "athlete", competitionId: "c" });
  mocks.download.mockResolvedValue({ data: Buffer.from("jpeg") });
  mocks.plans.mockResolvedValue([{ plan: structuredClone(plan), updatedAt: "", updatedBy: "coach" }]);
  mocks.competitions.mockResolvedValue([{ id: "c" }]);
  mocks.users.mockResolvedValue([{ username: "athlete" }]);
  mocks.prepare.mockResolvedValue(Buffer.from("normalized"));
  mocks.upload.mockResolvedValue(fileId);
});
describe("Private recipe images", () => {
  it("delivers an explicitly shared alternative with no-store caching", async () => {
    const response = await get();
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(response.headers.get("Content-Type")).toBe("image/jpeg");
  });
  it.each(["scenario", "recipe", "unattached", "foreign", "competition"])("blocks %s access before downloading bytes", async (kind) => {
    const hidden = structuredClone(plan);
    if (kind === "scenario") hidden.scenarios[0].shared = false;
    if (kind === "recipe") hidden.recipes[0].shared = false;
    if (kind === "unattached") hidden.recipes = [];
    if (kind === "foreign") mocks.owner.mockResolvedValue({ username: "other", competitionId: "c" });
    if (kind === "competition") mocks.competitions.mockResolvedValue([]);
    mocks.plans.mockResolvedValue([{ plan: hidden, updatedAt: "", updatedBy: "coach" }]);
    expect((await get()).status).toBe(404);
    expect(mocks.download).not.toHaveBeenCalled();
  });
  it("allows an administrator to preview an uploaded, unsaved image", async () => {
    mocks.auth.mockResolvedValue({ session: { username: "coach", permission: "admin" } });
    mocks.plans.mockResolvedValue([]);
    expect((await get()).status).toBe(200);
  });
  it("requires authentication for image reads and admin authorization for uploads", async () => {
    mocks.auth.mockResolvedValue({ session: null, response: NextResponse.json({}, { status: 403 }) });
    expect((await get()).status).toBe(403);
    expect((await upload()).status).toBe(403);
    expect(mocks.download).not.toHaveBeenCalled();
    expect(mocks.upload).not.toHaveBeenCalled();
  });
  it("uploads normalized content only to the verified athlete's competition", async () => {
    expect((await upload()).status).toBe(200);
    expect(mocks.upload).toHaveBeenCalledWith({ username: "athlete", competitionId: "c", buffer: Buffer.from("normalized") });
    mocks.upload.mockClear();
    expect((await upload("foreign")).status).toBe(404);
    expect(mocks.upload).not.toHaveBeenCalled();
  });
  it("rejects content the image decoder cannot read", async () => {
    mocks.prepare.mockRejectedValue(new Error("invalid"));
    expect((await upload()).status).toBe(400);
    expect(mocks.upload).not.toHaveBeenCalled();
  });
});
