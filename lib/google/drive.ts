import { Readable } from "node:stream";
import { google } from "googleapis";
import { getEnv } from "@/lib/env";
import { getGoogleAuth } from "@/lib/google/auth";

type UploadPhotoInput = {
  username: string;
  originalFileName: string;
  mimeType: string;
  buffer: Buffer;
};

type UploadNutritionPlanInput = {
  username: string;
  originalFileName: string;
  mimeType: string;
  buffer: Buffer;
};

type UpsertNutritionPlanInput = UploadNutritionPlanInput & {
  existingFileId?: string | null;
};

type UploadFinanceExpenseInvoiceInput = {
  originalFileName: string;
  mimeType: string;
  buffer: Buffer;
};

export type NutritionPlanFile = {
  id: string;
  name: string;
  mimeType: string;
  createdTime: string | null;
  modifiedTime: string | null;
  sizeBytes: number | null;
};

export type FinanceExpenseInvoiceDriveFile = {
  id: string;
  name: string;
  mimeType: string;
  createdTime: string | null;
  modifiedTime: string | null;
  sizeBytes: number | null;
  webViewLink: string;
};

function escapeDriveQuery(value: string): string {
  return value.replace(/'/g, "\\'");
}

async function getDriveClient() {
  const auth = getGoogleAuth(["https://www.googleapis.com/auth/drive"]);
  return google.drive({ version: "v3", auth });
}

async function getDriveReadOnlyClient() {
  const auth = getGoogleAuth(["https://www.googleapis.com/auth/drive.readonly"]);
  return google.drive({ version: "v3", auth });
}

export async function ensureDriveFolder(
  drive: Awaited<ReturnType<typeof getDriveClient>>,
  parentId: string,
  folderName: string
): Promise<string> {
  const query = [
    `'${parentId}' in parents`,
    `name='${escapeDriveQuery(folderName)}'`,
    "mimeType='application/vnd.google-apps.folder'",
    "trashed=false"
  ].join(" and ");

  const list = await drive.files.list({
    q: query,
    fields: "files(id,name)",
    pageSize: 10,
    includeItemsFromAllDrives: true,
    supportsAllDrives: true
  });

  const existing = list.data.files?.[0];
  if (existing?.id) return existing.id;

  const create = await drive.files.create({
    requestBody: {
      name: folderName,
      mimeType: "application/vnd.google-apps.folder",
      parents: [parentId]
    },
    fields: "id",
    supportsAllDrives: true
  });

  if (!create.data.id) {
    throw new Error(`Failed to create folder "${folderName}".`);
  }

  return create.data.id;
}

export async function uploadPhotoToDrive(input: UploadPhotoInput): Promise<{
  publicUrl: string;
  webViewLink: string | null;
}> {
  const env = getEnv();
  const drive = await getDriveClient();
  const rootId = env.GOOGLE_DRIVE_ROOT_FOLDER_ID;

  const fotosFolderId = await ensureDriveFolder(drive, rootId, "Fotos");
  const normalizedUsername = normalizeUserFolderKey(input.username);
  if (!normalizedUsername) {
    throw new Error("Invalid username for photo upload.");
  }
  const userFolderId = await ensureDriveFolder(drive, fotosFolderId, normalizedUsername);

  const now = Date.now();
  const safeName = input.originalFileName.replace(/[^\w.-]/g, "_");
  const driveFileName = `${now}_${safeName}`;

  const created = await drive.files.create({
    requestBody: {
      name: driveFileName,
      parents: [userFolderId],
      appProperties: {
        matUsername: normalizedUsername,
        matFileType: "revision-photo"
      }
    },
    media: {
      mimeType: input.mimeType,
      body: Readable.from(input.buffer)
    },
    fields: "id,webViewLink",
    supportsAllDrives: true
  });

  const fileId = created.data.id;
  if (!fileId) {
    throw new Error("Drive upload failed: missing file id.");
  }

  const publicUrl = `https://drive.google.com/uc?id=${fileId}`;
  return {
    publicUrl,
    webViewLink: created.data.webViewLink ?? null
  };
}

function normalizeUserFolderKey(value: string): string {
  return value.trim().replace(/^@/, "").toLowerCase();
}

async function findUserFolderInRoot(
  drive: Awaited<ReturnType<typeof getDriveReadOnlyClient>>,
  rootFolderId: string,
  username: string
): Promise<string | null> {
  const list = await drive.files.list({
    q: [
      `'${rootFolderId}' in parents`,
      "mimeType='application/vnd.google-apps.folder'",
      "trashed=false"
    ].join(" and "),
    fields: "files(id,name)",
    pageSize: 300,
    includeItemsFromAllDrives: true,
    supportsAllDrives: true
  });

  const target = normalizeUserFolderKey(username);
  const folder = (list.data.files ?? []).find(
    (item) => item.id && item.name && normalizeUserFolderKey(item.name) === target
  );

  return folder?.id ?? null;
}

async function ensureUserFolderInRoot(
  drive: Awaited<ReturnType<typeof getDriveClient>>,
  rootFolderId: string,
  username: string
): Promise<string> {
  const normalized = normalizeUserFolderKey(username);
  if (!normalized) {
    throw new Error("Invalid username for nutrition plan upload.");
  }
  return ensureDriveFolder(drive, rootFolderId, normalized);
}

function sanitizeDriveFileName(value: string): string {
  return value.replace(/[^\w.\- ]+/g, "_").trim() || "plan.pdf";
}

function toNutritionPlanFile(
  file: {
    id?: string | null;
    name?: string | null;
    mimeType?: string | null;
    createdTime?: string | null;
    modifiedTime?: string | null;
    size?: string | number | null;
  },
  fallbackName: string
): NutritionPlanFile {
  return {
    id: String(file.id ?? ""),
    name: String(file.name ?? fallbackName),
    mimeType: String(file.mimeType ?? "application/pdf"),
    createdTime: file.createdTime ?? null,
    modifiedTime: file.modifiedTime ?? null,
    sizeBytes: file.size ? Number(file.size) : null
  };
}

async function listNutritionPlanPdfFilesByName(
  drive: Awaited<ReturnType<typeof getDriveClient>>,
  userFolderId: string,
  fileName: string
): Promise<NutritionPlanFile[]> {
  const list = await drive.files.list({
    q: [
      `'${userFolderId}' in parents`,
      `name='${escapeDriveQuery(fileName)}'`,
      "trashed=false"
    ].join(" and "),
    fields: "files(id,name,mimeType,createdTime,modifiedTime,size)",
    orderBy: "modifiedTime desc",
    pageSize: 20,
    includeItemsFromAllDrives: true,
    supportsAllDrives: true
  });

  return (list.data.files ?? [])
    .filter((file) => file.id)
    .map((file) => toNutritionPlanFile(file, fileName));
}

async function updateNutritionPlanPdfFile(
  drive: Awaited<ReturnType<typeof getDriveClient>>,
  fileId: string,
  driveFileName: string,
  input: UploadNutritionPlanInput
): Promise<NutritionPlanFile | null> {
  try {
    const updated = await drive.files.update({
      fileId,
      requestBody: {
        name: driveFileName
      },
      media: {
        mimeType: input.mimeType || "application/pdf",
        body: Readable.from(input.buffer)
      },
      fields: "id,name,mimeType,createdTime,modifiedTime,size",
      supportsAllDrives: true
    });

    if (!updated.data.id) return null;
    return toNutritionPlanFile(updated.data, driveFileName);
  } catch {
    return null;
  }
}

async function cleanupDuplicateNutritionPlanPdfsByName(
  drive: Awaited<ReturnType<typeof getDriveClient>>,
  userFolderId: string,
  fileName: string,
  keepFileId: string
): Promise<void> {
  const matches = await listNutritionPlanPdfFilesByName(drive, userFolderId, fileName);
  const duplicates = matches.filter((file) => file.id && file.id !== keepFileId);
  await Promise.allSettled(
    duplicates.map((file) =>
      drive.files.delete({
        fileId: file.id,
        supportsAllDrives: true
      })
    )
  );
}

export async function deleteDriveFileById(fileId: string): Promise<void> {
  const drive = await getDriveClient();
  await drive.files.delete({ fileId, supportsAllDrives: true });
}

export async function listNutritionPlanPdfsForUser(username: string): Promise<NutritionPlanFile[]> {
  const env = getEnv();
  const drive = await getDriveReadOnlyClient();
  const userFolderId = await findUserFolderInRoot(
    drive,
    env.GOOGLE_NUTRITION_PLANS_ROOT_FOLDER_ID,
    username
  );

  if (!userFolderId) return [];

  const list = await drive.files.list({
    q: [`'${userFolderId}' in parents`, "trashed=false"].join(" and "),
    fields: "files(id,name,mimeType,createdTime,modifiedTime,size,shortcutDetails)",
    orderBy: "modifiedTime desc",
    pageSize: 200,
    includeItemsFromAllDrives: true,
    supportsAllDrives: true
  });

  const seen = new Set<string>();
  const out: NutritionPlanFile[] = [];

  for (const item of list.data.files ?? []) {
    const mimeType = String(item.mimeType ?? "");
    const name = String(item.name ?? "");
    const shortcutTargetId = item.shortcutDetails?.targetId ?? null;
    const shortcutTargetMime = item.shortcutDetails?.targetMimeType ?? "";

    const isPdfFile =
      mimeType === "application/pdf" ||
      /\.pdf$/i.test(name) ||
      (mimeType === "application/vnd.google-apps.shortcut" &&
        shortcutTargetMime === "application/pdf");

    if (!isPdfFile) continue;

    const resolvedId = shortcutTargetId ?? item.id;
    if (!resolvedId || seen.has(resolvedId)) continue;
    seen.add(resolvedId);

    out.push({
      id: String(resolvedId),
      name,
      mimeType: mimeType || "application/pdf",
      createdTime: item.createdTime ?? null,
      modifiedTime: item.modifiedTime ?? null,
      sizeBytes: item.size ? Number(item.size) : null
    });
  }

  return out;
}

export async function uploadNutritionPlanPdfForUser(
  input: UploadNutritionPlanInput
): Promise<NutritionPlanFile> {
  const env = getEnv();
  const drive = await getDriveClient();
  const userFolderId = await ensureUserFolderInRoot(
    drive,
    env.GOOGLE_NUTRITION_PLANS_ROOT_FOLDER_ID,
    input.username
  );

  const safeOriginal = sanitizeDriveFileName(input.originalFileName);
  const hasPdfExtension = /\.pdf$/i.test(safeOriginal);
  const driveFileName = hasPdfExtension ? safeOriginal : `${safeOriginal}.pdf`;

  const created = await drive.files.create({
    requestBody: {
      name: driveFileName,
      parents: [userFolderId]
    },
    media: {
      mimeType: input.mimeType || "application/pdf",
      body: Readable.from(input.buffer)
    },
    fields: "id,name,mimeType,createdTime,modifiedTime,size",
    supportsAllDrives: true
  });

  if (!created.data.id) {
    throw new Error("Nutrition plan upload failed: missing file id.");
  }

  return {
    id: String(created.data.id),
    name: String(created.data.name ?? driveFileName),
    mimeType: String(created.data.mimeType ?? "application/pdf"),
    createdTime: created.data.createdTime ?? null,
    modifiedTime: created.data.modifiedTime ?? null,
    sizeBytes: created.data.size ? Number(created.data.size) : null
  };
}

export async function upsertNutritionPlanPdfForUser(
  input: UpsertNutritionPlanInput
): Promise<NutritionPlanFile> {
  const env = getEnv();
  const drive = await getDriveClient();
  const userFolderId = await ensureUserFolderInRoot(
    drive,
    env.GOOGLE_NUTRITION_PLANS_ROOT_FOLDER_ID,
    input.username
  );

  const safeOriginal = sanitizeDriveFileName(input.originalFileName);
  const hasPdfExtension = /\.pdf$/i.test(safeOriginal);
  const driveFileName = hasPdfExtension ? safeOriginal : `${safeOriginal}.pdf`;

  const sameDayFiles = await listNutritionPlanPdfFilesByName(drive, userFolderId, driveFileName);
  const orderedSameDayFiles = [
    ...sameDayFiles.filter((file) => input.existingFileId && file.id === input.existingFileId),
    ...sameDayFiles.filter((file) => !input.existingFileId || file.id !== input.existingFileId)
  ];

  for (const file of orderedSameDayFiles) {
    const updatedFile = await updateNutritionPlanPdfFile(drive, file.id, driveFileName, input);
    if (updatedFile?.id) {
      await cleanupDuplicateNutritionPlanPdfsByName(drive, userFolderId, driveFileName, updatedFile.id);
      return updatedFile;
    }
  }

  const created = await drive.files.create({
    requestBody: {
      name: driveFileName,
      parents: [userFolderId]
    },
    media: {
      mimeType: input.mimeType || "application/pdf",
      body: Readable.from(input.buffer)
    },
    fields: "id,name,mimeType,createdTime,modifiedTime,size",
    supportsAllDrives: true
  });

  if (!created.data.id) {
    throw new Error("Nutrition plan upload failed: missing file id.");
  }

  const file = toNutritionPlanFile(created.data, driveFileName);
  await cleanupDuplicateNutritionPlanPdfsByName(drive, userFolderId, driveFileName, file.id);
  return file;
}

export async function uploadFinanceExpenseInvoicePdf(
  input: UploadFinanceExpenseInvoiceInput
): Promise<FinanceExpenseInvoiceDriveFile> {
  const env = getEnv();
  const drive = await getDriveClient();
  const invoicesFolderId = await ensureDriveFolder(
    drive,
    env.GOOGLE_DRIVE_ROOT_FOLDER_ID,
    "Facturas"
  );
  const safeOriginal = input.originalFileName.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "_").trim() || "factura.pdf";
  const driveFileName = /\.pdf$/i.test(safeOriginal) ? safeOriginal : `${safeOriginal}.pdf`;

  const created = await drive.files.create({
    requestBody: {
      name: driveFileName,
      parents: [invoicesFolderId],
      appProperties: {
        matFileType: "finance-expense-invoice"
      }
    },
    media: {
      mimeType: input.mimeType || "application/pdf",
      body: Readable.from(input.buffer)
    },
    fields: "id,name,mimeType,createdTime,modifiedTime,size,webViewLink",
    supportsAllDrives: true
  });

  if (!created.data.id) {
    throw new Error("Finance expense invoice upload failed: missing file id.");
  }

  return {
    id: String(created.data.id),
    name: String(created.data.name ?? driveFileName),
    mimeType: String(created.data.mimeType ?? "application/pdf"),
    createdTime: created.data.createdTime ?? null,
    modifiedTime: created.data.modifiedTime ?? null,
    sizeBytes: created.data.size ? Number(created.data.size) : null,
    webViewLink: created.data.webViewLink ?? ""
  };
}

export async function downloadDriveFile(fileId: string): Promise<{
  data: Buffer;
  name: string;
  mimeType: string;
}> {
  const drive = await getDriveReadOnlyClient();
  const [metadata, media] = await Promise.all([
    drive.files.get({ fileId, fields: "name,mimeType", supportsAllDrives: true }),
    drive.files.get(
      { fileId, alt: "media", supportsAllDrives: true },
      {
        responseType: "arraybuffer"
      }
    )
  ]);

  return {
    data: Buffer.from(media.data as ArrayBuffer),
    name: metadata.data.name ?? `${fileId}.bin`,
    mimeType: metadata.data.mimeType ?? "application/octet-stream"
  };
}

export async function uploadMakingWeightRecipeImage(input: { username: string; competitionId: string; buffer: Buffer }): Promise<string> {
  const drive = await getDriveClient();
  const root = await ensureDriveFolder(drive, getEnv().GOOGLE_DRIVE_ROOT_FOLDER_ID, "Making Weight - Recetas");
  const username = normalizeUserFolderKey(input.username);
  if (!username) throw new Error("Invalid athlete");
  const folder = await ensureDriveFolder(drive, root, username);
  const file = await drive.files.create({
    requestBody: { name: `receta-${Date.now()}.jpg`, parents: [folder], appProperties: { mwUsername: username, matCompetitionId: input.competitionId, matFileType: "making-weight-recipe" } },
    media: { mimeType: "image/jpeg", body: Readable.from(input.buffer) }, fields: "id", supportsAllDrives: true,
  });
  if (!file.data.id) throw new Error("Image upload failed");
  return file.data.id;
}

export async function getMakingWeightRecipeImageOwner(fileId: string) {
  const drive = await getDriveReadOnlyClient();
  const file = await drive.files.get({ fileId, fields: "appProperties,mimeType,trashed,size", supportsAllDrives: true });
  const properties = file.data.appProperties;
  if (file.data.trashed || properties?.matFileType !== "making-weight-recipe" || file.data.mimeType !== "image/jpeg" || Number(file.data.size) > 5 * 1024 * 1024) return null;
  return { username: properties.mwUsername, competitionId: properties.matCompetitionId };
}

export async function getDriveFileThumbnail(fileId: string): Promise<{
  data: Buffer;
  mimeType: string;
} | null> {
  const auth = getGoogleAuth(["https://www.googleapis.com/auth/drive.readonly"]);

  const metadata = await auth.request<{ thumbnailLink?: string }>({
    url: `https://www.googleapis.com/drive/v3/files/${fileId}?fields=thumbnailLink`,
    method: "GET"
  });

  const thumbnailLink = metadata.data?.thumbnailLink;
  if (!thumbnailLink) return null;

  const thumbResponse = await auth.request<ArrayBuffer>({
    url: thumbnailLink,
    method: "GET",
    responseType: "arraybuffer"
  });

  const mimeType = String(thumbResponse.headers["content-type"] ?? "image/jpeg");
  return {
    data: Buffer.from(thumbResponse.data as ArrayBuffer),
    mimeType
  };
}

export async function canUserAccessNutritionPlanFile(input: {
  username: string;
  permission: "user" | "admin";
  fileId: string;
}): Promise<boolean> {
  if (input.permission === "admin") return true;
  const plans = await listNutritionPlanPdfsForUser(input.username);
  return plans.some((plan) => plan.id === input.fileId);
}

export async function canUserAccessPhotoFile(input: {
  username: string;
  name: string;
  permission: "user" | "admin";
  fileId: string;
}): Promise<boolean> {
  if (input.permission === "admin") return true;

  const drive = await getDriveReadOnlyClient();
  const normalizedUsername = normalizeUserFolderKey(input.username);
  const normalizedName = normalizeUserFolderKey(input.name);

  try {
    const file = await drive.files.get({
      fileId: input.fileId,
      fields: "parents,appProperties,trashed",
      supportsAllDrives: true
    });
    if (file.data.trashed) return false;

    const ownerInProperties = normalizeUserFolderKey(file.data.appProperties?.matUsername ?? "");
    if (ownerInProperties && ownerInProperties === normalizedUsername) {
      return true;
    }

    const userFolderId = file.data.parents?.[0];
    if (!userFolderId) return false;

    const userFolder = await drive.files.get({
      fileId: userFolderId,
      fields: "name,mimeType,parents,trashed",
      supportsAllDrives: true
    });
    if (userFolder.data.trashed) return false;
    if (userFolder.data.mimeType !== "application/vnd.google-apps.folder") return false;

    const folderOwner = normalizeUserFolderKey(userFolder.data.name ?? "");
    if (!folderOwner) return false;
    if (folderOwner !== normalizedUsername && folderOwner !== normalizedName) return false;

    const fotosFolderId = userFolder.data.parents?.[0];
    if (!fotosFolderId) return false;

    const fotosFolder = await drive.files.get({
      fileId: fotosFolderId,
      fields: "name,trashed",
      supportsAllDrives: true
    });
    if (fotosFolder.data.trashed) return false;

    return normalizeUserFolderKey(fotosFolder.data.name ?? "") === "fotos";
  } catch {
    return false;
  }
}
