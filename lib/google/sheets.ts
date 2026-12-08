import { google } from "googleapis";
import {
  deleteMemoryCache,
  getOrSetMemoryCache,
  readStaleMemoryCache,
  writeMemoryCache
} from "@/lib/cache/memory-cache";
import { getEnv } from "@/lib/env";
import { getGoogleAuth } from "@/lib/google/auth";
import {
  isGoogleAlreadyExistsError,
  isGoogleRateLimitError,
  isGoogleTransientError,
  withGoogleApiRetry
} from "@/lib/google/retry";
import {
  normalizeAthleteSex,
  normalizeHeightCm,
  type AthleteSex
} from "@/lib/athlete-profile";
import type { RevisionRow } from "@/lib/google/types";
import { parseRevisionQuestionRows, type SheetRevisionQuestion } from "@/lib/revision-questions";
import { logError } from "@/lib/logger";
import { DEFAULT_EXERCISE_CATALOG } from "@/lib/routines/default-exercises";

type AppUser = {
  rowNumber: number;
  name: string;
  username: string;
  password: string;
  email: string;
  permission: "user" | "admin";
  birthDate: string;
  sex: AthleteSex;
  heightCm: number | null;
  passwordColumn: number;
};

type UsersSheetColumns = {
  usernameCol: number;
  passwordCol: number;
  nameCol: number;
  emailCol: number;
  permissionCol: number;
  birthDateCol: number;
  sexCol: number;
  heightCmCol: number;
};

export type RoutineExercise = {
  muscleGroup: string;
  exercise: string;
};

export type RoutineExerciseGroup = {
  muscleGroup: string;
  exercises: string[];
};

export type RoutineEffortLevel = "alto" | "medio" | "bajo";

export type RoutineLogRow = {
  timestamp: string;
  nombre: string;
  usuario: string;
  fechaSesion: string;
  dia: string;
  grupoMuscular: string;
  ejercicio: string;
  series: number;
  repeticiones: number;
  pesoKg: number | null;
  erp: number;
  nivelFatiga: RoutineEffortLevel;
  molestiasGastrointestinales: RoutineEffortLevel;
  intraentreno: boolean;
  notas: string;
};

export type RoutineSessionTarget = {
  timestamp: string;
  sessionDate: string;
  day: string;
};

export type PeakModeType = "titan" | "diablo";

export type PeakModeDailyLogRow = {
  missingFields?: string[];
  timestamp: string;
  fecha: string;
  nombre: string;
  usuario: string;
  modo: PeakModeType;
  pesoAyunasKg: number;
  pesoNocturnoKg: number;
  pasosDiarios: number;
  aguaLitros: number;
  frutaPiezas: number;
  verduraRaciones: number;
  cerealesIntegralesRaciones: number;
  hambreEscala: number;
  descansoEscala: number;
  horasSueno: number;
  estresEscala: number;
  molestiasDigestivasEscala: number;
  cumplimientoPlanEscala: number;
  tuvoEntreno: boolean;
  dobleSesion: boolean;
};

const spreadsheetIdCache = new Map<string, string>();
const worksheetTitleCache = new Map<string, string>();
const worksheetNamesCache = new Map<string, Set<string>>();
type RoutineSheetsInfo = {
  exercisesSpreadsheetId: string;
  logsSpreadsheetId: string;
  exercisesWorksheetName: string;
  logsWorksheetName: string;
};

const routineSheetInitCache = new Map<string, Promise<RoutineSheetsInfo>>();

type PeakModeSheetInfo = {
  spreadsheetId: string;
  worksheetName: string;
};

const peakModeSheetInitCache = new Map<string, Promise<PeakModeSheetInfo>>();
type RevisionErrorLogSheetInfo = {
  spreadsheetId: string;
  worksheetName: string;
};

let revisionErrorLogSheetPromise: Promise<RevisionErrorLogSheetInfo> | null = null;

type AppEventLogSheetInfo = {
  spreadsheetId: string;
  worksheetName: string;
};

let appEventLogSheetPromise: Promise<AppEventLogSheetInfo> | null = null;

const USERS_SHEET_CACHE_KEY = "google:users-sheet";
const USERS_SHEET_CACHE_TTL_MS = 5 * 60_000;

const ROUTINE_EXERCISE_HEADERS = ["Grupo muscular", "Ejercicio", "Activo"];
const ROUTINE_LOG_HEADERS = [
  "Timestamp",
  "Nombre",
  "Usuario",
  "Fecha sesion",
  "Dia",
  "Grupo muscular",
  "Ejercicio",
  "Series",
  "Repeticiones",
  "Peso kg",
  "RPE",
  "Nivel de fatiga",
  "Molestias gastrointestinales",
  "Intraentreno",
  "Notas"
];

const PEAK_MODE_LOG_HEADERS = [
  "Timestamp",
  "Fecha",
  "Nombre",
  "Usuario",
  "Modo",
  "Peso en ayunas (kg)",
  "Peso nocturno (kg)",
  "Pasos diarios",
  "Ingesta de agua (L)",
  "Piezas de fruta",
  "Raciones de verdura",
  "Raciones de cereales integrales",
  "Escala de hambre (1-5)",
  "Escala de descanso (1-5)",
  "Horas de sueno",
  "Escala de estres (0-5)",
  "Molestias digestivas (0-5)",
  "Cumplimiento del plan (1-5)",
  "Sesion de entreno",
  "Doble sesion"
];

const REVISION_ERROR_LOG_SPREADSHEET_NAME = "Log";
const REVISION_ERROR_LOG_HEADERS = ["Nombre de usuario", "Fecha y hora", "Mensaje de error"];
const APP_EVENT_LOG_WORKSHEET_NAME = "Eventos";
const APP_EVENT_LOG_HEADERS = [
  "Nivel",
  "Categoria",
  "Nombre de usuario",
  "Fecha y hora",
  "Ruta",
  "Mensaje",
  "Contexto"
];

function normalizeHeader(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();
}

function indexToA1Column(index: number): string {
  let result = "";
  let n = index + 1;
  while (n > 0) {
    const mod = (n - 1) % 26;
    result = String.fromCharCode(65 + mod) + result;
    n = Math.floor((n - mod) / 26);
  }
  return result;
}

function escapeQueryValue(value: string): string {
  return value.replace(/'/g, "\\'");
}

function isValidSpreadsheetId(value: string | undefined): value is string {
  if (!value) return false;
  return /^[A-Za-z0-9-_]{20,}$/.test(value.trim());
}

function normalizeUsername(value: string): string {
  return value.trim().replace(/^@/, "");
}

function parseUserPermission(value: string | undefined): "user" | "admin" {
  const normalized = String(value ?? "").trim().toLowerCase();
  if (normalized === "admin") return "admin";
  return "user";
}

function findHeaderIndex(headers: string[], aliases: string[]): number {
  return headers.findIndex((header) => aliases.includes(header));
}

function getLastHeaderIndex(headers: string[]): number {
  for (let index = headers.length - 1; index >= 0; index -= 1) {
    if (String(headers[index] ?? "").trim()) return index;
  }
  return -1;
}

function parseUserHeightCm(value: string | undefined): number | null {
  const parsed = parseNumber(value);
  return normalizeHeightCm(parsed);
}

function getUsernameVariants(username: string): Set<string> {
  const clean = normalizeUsername(username);
  if (!clean) return new Set();
  return new Set([clean, `@${clean}`]);
}

function parseNumber(value: string | undefined): number | null {
  if (!value) return null;
  const normalized = value.replace(",", ".").trim();
  if (!normalized) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseBoolean(value: string | undefined): boolean {
  const normalized = String(value ?? "").trim().toLowerCase();
  return ["1", "true", "si", "sí", "yes", "y", "on"].includes(normalized);
}

function normalizeRoutineEffortLevel(
  value: string | undefined,
  fallback: RoutineEffortLevel
): RoutineEffortLevel {
  const normalized = String(value ?? "")
    .trim()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

  if (normalized === "alto") return "alto";
  if (normalized === "medio") return "medio";
  if (normalized === "bajo") return "bajo";
  return fallback;
}

function normalizeComparableValue(value: string | undefined): string {
  return String(value ?? "").trim();
}

function normalizeRevisionQuestionKey(value: string | undefined): string {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .trim()
    .toLowerCase();
}

function isFalseLike(value: string | undefined): boolean {
  if (!value) return false;
  const normalized = value.trim().toLowerCase();
  return ["0", "false", "no", "off", "inactivo"].includes(normalized);
}

function looksLikeExerciseHeader(row: string[]): boolean {
  const first = normalizeHeader(row[0] ?? "");
  const second = normalizeHeader(row[1] ?? "");
  return (
    ["grupo muscular", "grupo", "musculo", "musculo principal"].includes(first) &&
    ["ejercicio", "exercise", "nombre"].includes(second)
  );
}

function toGroupedExercises(items: RoutineExercise[]): RoutineExerciseGroup[] {
  const grouped = new Map<string, string[]>();
  for (const item of items) {
    const list = grouped.get(item.muscleGroup) ?? [];
    if (!list.includes(item.exercise)) list.push(item.exercise);
    grouped.set(item.muscleGroup, list);
  }

  return Array.from(grouped.entries()).map(([muscleGroup, exercises]) => ({
    muscleGroup,
    exercises: [...exercises].sort((a, b) => a.localeCompare(b, "es"))
  }));
}

function parseRoutineExerciseRows(values: string[][]): RoutineExercise[] {
  if (!values.length) return [];
  const dataRows = looksLikeExerciseHeader(values[0]) ? values.slice(1) : values;

  return dataRows
    .map((row) => ({
      muscleGroup: String(row[0] ?? "").trim(),
      exercise: String(row[1] ?? "").trim(),
      active: !isFalseLike(row[2])
    }))
    .filter((row) => row.active && row.muscleGroup && row.exercise)
    .map((row) => ({
      muscleGroup: row.muscleGroup,
      exercise: row.exercise
    }));
}

async function getDriveClient() {
  const auth = getGoogleAuth(["https://www.googleapis.com/auth/drive"]);
  return google.drive({ version: "v3", auth });
}

async function getSheetsClient() {
  const auth = getGoogleAuth(["https://www.googleapis.com/auth/spreadsheets"]);
  return google.sheets({ version: "v4", auth });
}

async function resolveSpreadsheetIdByName(
  name: string,
  options?: {
    createIfMissing?: boolean;
    initialWorksheetTitle?: string;
  }
): Promise<string> {
  const cached = spreadsheetIdCache.get(name);
  if (cached) return cached;

  const drive = await getDriveClient();
  const query = `name='${escapeQueryValue(name)}' and mimeType='application/vnd.google-apps.spreadsheet' and trashed=false`;
  const res = await withGoogleApiRetry(() =>
    drive.files.list({
      q: query,
      fields: "files(id,name,modifiedTime)",
      orderBy: "modifiedTime desc",
      pageSize: 10,
      includeItemsFromAllDrives: true,
      supportsAllDrives: true
    })
  );
  const match = res.data.files?.[0];
  if (match?.id) {
    spreadsheetIdCache.set(name, match.id);
    return match.id;
  }

  if (!options?.createIfMissing) {
    throw new Error(`Spreadsheet "${name}" not found in Google Drive.`);
  }

  const sheets = await getSheetsClient();
  const initialTitle = options.initialWorksheetTitle?.trim() || "Sheet1";
  const create = await withGoogleApiRetry(() =>
    sheets.spreadsheets.create({
      requestBody: {
        properties: { title: name },
        sheets: [{ properties: { title: initialTitle } }]
      },
      fields: "spreadsheetId,sheets.properties.title"
    })
  );
  const createdId = create.data.spreadsheetId;
  if (!createdId) {
    throw new Error(`Failed to create spreadsheet "${name}".`);
  }

  spreadsheetIdCache.set(name, createdId);
  worksheetTitleCache.set(createdId, initialTitle);
  worksheetNamesCache.set(createdId, new Set([initialTitle]));
  return createdId;
}

async function resolveSpreadsheetIdByNameInFolder(
  name: string,
  folderId: string
): Promise<string | null> {
  const drive = await getDriveClient();
  const query =
    `name='${escapeQueryValue(name)}' and ` +
    `mimeType='application/vnd.google-apps.spreadsheet' and ` +
    `'${escapeQueryValue(folderId)}' in parents and trashed=false`;
  const res = await withGoogleApiRetry(() =>
    drive.files.list({
      q: query,
      fields: "files(id,name,modifiedTime)",
      orderBy: "modifiedTime desc",
      pageSize: 10,
      includeItemsFromAllDrives: true,
      supportsAllDrives: true
    })
  );
  return res.data.files?.[0]?.id ?? null;
}

async function getFileParentFolderId(fileId: string): Promise<string | null> {
  const drive = await getDriveClient();
  const res = await withGoogleApiRetry(() =>
    drive.files.get({
      fileId,
      fields: "parents",
      supportsAllDrives: true
    })
  );
  return res.data.parents?.[0] ?? null;
}

async function createSpreadsheetInFolder(input: {
  name: string;
  folderId: string;
  initialWorksheetTitle?: string;
}): Promise<string> {
  const sheets = await getSheetsClient();
  const initialTitle = input.initialWorksheetTitle?.trim() || "Sheet1";
  const created = await withGoogleApiRetry(() =>
    sheets.spreadsheets.create({
      requestBody: {
        properties: { title: input.name },
        sheets: [{ properties: { title: initialTitle } }]
      },
      fields: "spreadsheetId,sheets.properties.title"
    })
  );

  const spreadsheetId = created.data.spreadsheetId;
  if (!spreadsheetId) {
    throw new Error(`Failed to create spreadsheet "${input.name}".`);
  }

  const drive = await getDriveClient();
  const currentMeta = await withGoogleApiRetry(() =>
    drive.files.get({
      fileId: spreadsheetId,
      fields: "parents",
      supportsAllDrives: true
    })
  );
  const currentParents = (currentMeta.data.parents ?? []).join(",");

  await withGoogleApiRetry(() =>
    drive.files.update({
      fileId: spreadsheetId,
      addParents: input.folderId,
      removeParents: currentParents || undefined,
      fields: "id,parents",
      supportsAllDrives: true
    })
  );

  spreadsheetIdCache.set(input.name, spreadsheetId);
  worksheetTitleCache.set(spreadsheetId, initialTitle);
  worksheetNamesCache.set(spreadsheetId, new Set([initialTitle]));

  return spreadsheetId;
}

async function getWorksheetTitles(spreadsheetId: string): Promise<Set<string>> {
  const cached = worksheetNamesCache.get(spreadsheetId);
  if (cached) return cached;

  const sheets = await getSheetsClient();
  const res = await withGoogleApiRetry(() =>
    sheets.spreadsheets.get({
      spreadsheetId,
      fields: "sheets.properties.title"
    })
  );
  const titles = new Set<string>();
  for (const sheet of res.data.sheets ?? []) {
    const title = sheet.properties?.title?.trim();
    if (title) titles.add(title);
  }

  if (!titles.size) {
    throw new Error(`Spreadsheet "${spreadsheetId}" has no worksheets.`);
  }

  worksheetNamesCache.set(spreadsheetId, titles);
  worksheetTitleCache.set(spreadsheetId, Array.from(titles)[0]);
  return titles;
}

async function getFirstWorksheetTitle(spreadsheetId: string): Promise<string> {
  const cached = worksheetTitleCache.get(spreadsheetId);
  if (cached) return cached;
  const titles = await getWorksheetTitles(spreadsheetId);
  const first = Array.from(titles)[0];
  worksheetTitleCache.set(spreadsheetId, first);
  return first;
}

async function ensureWorksheetExists(spreadsheetId: string, worksheetTitle: string): Promise<void> {
  const normalizedTitle = worksheetTitle.trim();
  if (!normalizedTitle) {
    throw new Error("Worksheet title cannot be empty.");
  }

  const titles = await getWorksheetTitles(spreadsheetId);
  if (titles.has(normalizedTitle)) return;

  const sheets = await getSheetsClient();
  try {
    await withGoogleApiRetry(() =>
      sheets.spreadsheets.batchUpdate({
        spreadsheetId,
        requestBody: {
          requests: [
            {
              addSheet: {
                properties: {
                  title: normalizedTitle
                }
              }
            }
          ]
        }
      })
    );
  } catch (error) {
    if (!isGoogleAlreadyExistsError(error)) throw error;
  }

  const refreshed = new Set(titles);
  refreshed.add(normalizedTitle);
  worksheetNamesCache.set(spreadsheetId, refreshed);
}

async function resolveWorksheetName(input: {
  spreadsheetId: string;
  preferredName?: string;
  createIfMissing?: boolean;
}): Promise<string> {
  const titles = await getWorksheetTitles(input.spreadsheetId);
  const preferred = input.preferredName?.trim();

  if (preferred && titles.has(preferred)) {
    return preferred;
  }

  if (preferred && input.createIfMissing) {
    await ensureWorksheetExists(input.spreadsheetId, preferred);
    return preferred;
  }

  const first = Array.from(titles)[0];
  if (!first) {
    throw new Error(`Spreadsheet "${input.spreadsheetId}" has no worksheets.`);
  }

  return first;
}

async function getWorksheetMetadataByTitle(input: {
  spreadsheetId: string;
  worksheetName: string;
}): Promise<{ sheetId: number; title: string }> {
  const sheets = await getSheetsClient();
  const response = await withGoogleApiRetry(() =>
    sheets.spreadsheets.get({
      spreadsheetId: input.spreadsheetId,
      fields: "sheets.properties.sheetId,sheets.properties.title"
    })
  );

  for (const sheet of response.data.sheets ?? []) {
    const title = sheet.properties?.title?.trim();
    const sheetId = sheet.properties?.sheetId;
    if (!title || sheetId === undefined || sheetId === null) continue;
    if (title === input.worksheetName.trim()) {
      return { sheetId, title };
    }
  }

  throw new Error(
    `Worksheet "${input.worksheetName}" not found in spreadsheet "${input.spreadsheetId}".`
  );
}

async function ensureHeaderRow(input: {
  spreadsheetId: string;
  worksheetName: string;
  headers: string[];
}): Promise<void> {
  const sheets = await getSheetsClient();
  const endCol = indexToA1Column(input.headers.length - 1);
  const range = `'${input.worksheetName}'!A1:${endCol}1`;

  const existing = await withGoogleApiRetry(() =>
    sheets.spreadsheets.values.get({
      spreadsheetId: input.spreadsheetId,
      range
    })
  );
  const firstRow = (existing.data.values?.[0] as string[] | undefined) ?? [];
  const hasData = firstRow.some((value) => String(value).trim().length > 0);
  if (hasData) return;

  await withGoogleApiRetry(() =>
    sheets.spreadsheets.values.update({
      spreadsheetId: input.spreadsheetId,
      range,
      valueInputOption: "RAW",
      requestBody: {
        values: [input.headers]
      }
    })
  );
}

async function ensureRevisionErrorLogSheetReady(): Promise<RevisionErrorLogSheetInfo> {
  if (revisionErrorLogSheetPromise) {
    return revisionErrorLogSheetPromise;
  }

  revisionErrorLogSheetPromise = (async () => {
    const spreadsheetId = await resolveOrCreateAppLogSpreadsheetId();
    const worksheetName = await resolveWorksheetName({
      spreadsheetId,
      preferredName: "Log",
      createIfMissing: true
    });

    await ensureHeaderRow({
      spreadsheetId,
      worksheetName,
      headers: REVISION_ERROR_LOG_HEADERS
    });

    return {
      spreadsheetId,
      worksheetName
    };
  })();

  try {
    return await revisionErrorLogSheetPromise;
  } catch (error) {
    revisionErrorLogSheetPromise = null;
    throw error;
  }
}

async function resolveOrCreateAppLogSpreadsheetId(): Promise<string> {
  const env = getEnv();
  const usersSpreadsheetId = await resolveSpreadsheetIdByName(env.GOOGLE_USERS_SHEET_NAME);
  const usersFolderId = await getFileParentFolderId(usersSpreadsheetId);

  if (usersFolderId) {
    const existingId = await resolveSpreadsheetIdByNameInFolder(
      REVISION_ERROR_LOG_SPREADSHEET_NAME,
      usersFolderId
    );
    if (existingId) return existingId;

    return createSpreadsheetInFolder({
      name: REVISION_ERROR_LOG_SPREADSHEET_NAME,
      folderId: usersFolderId,
      initialWorksheetTitle: "Log"
    });
  }

  return resolveSpreadsheetIdByName(REVISION_ERROR_LOG_SPREADSHEET_NAME, {
    createIfMissing: true,
    initialWorksheetTitle: "Log"
  });
}

async function ensureAppEventLogSheetReady(): Promise<AppEventLogSheetInfo> {
  if (appEventLogSheetPromise) {
    return appEventLogSheetPromise;
  }

  appEventLogSheetPromise = (async () => {
    const spreadsheetId = await resolveOrCreateAppLogSpreadsheetId();
    const worksheetName = await resolveWorksheetName({
      spreadsheetId,
      preferredName: APP_EVENT_LOG_WORKSHEET_NAME,
      createIfMissing: true
    });

    await ensureHeaderRow({
      spreadsheetId,
      worksheetName,
      headers: APP_EVENT_LOG_HEADERS
    });

    return {
      spreadsheetId,
      worksheetName
    };
  })();

  try {
    return await appEventLogSheetPromise;
  } catch (error) {
    appEventLogSheetPromise = null;
    throw error;
  }
}

function serializeAppEventContext(context: unknown): string {
  if (context === undefined) return "";
  try {
    const serialized = JSON.stringify(context);
    if (!serialized) return "";
    return serialized.length > 4000 ? `${serialized.slice(0, 3997)}...` : serialized;
  } catch {
    return "[unserializable]";
  }
}

async function ensureRoutineExerciseSheetSeeded(input: {
  spreadsheetId: string;
  worksheetName: string;
}): Promise<void> {
  const sheets = await getSheetsClient();
  const range = `'${input.worksheetName}'!A1:C`;
  const read = await sheets.spreadsheets.values.get({
    spreadsheetId: input.spreadsheetId,
    range
  });

  const values = (read.data.values as string[][] | undefined) ?? [];
  const hasAnyValue = values.some((row) => row.some((cell) => String(cell).trim()));
  if (hasAnyValue) return;

  await sheets.spreadsheets.values.update({
    spreadsheetId: input.spreadsheetId,
    range: `'${input.worksheetName}'!A1`,
    valueInputOption: "RAW",
    requestBody: {
      values: [
        ROUTINE_EXERCISE_HEADERS,
        ...DEFAULT_EXERCISE_CATALOG.map((item) => [item.muscleGroup, item.exercise, "TRUE"])
      ]
    }
  });
}

async function ensureRoutineSheetsReady(): Promise<RoutineSheetsInfo> {
  const env = getEnv();
  const exerciseIdFromEnv = env.GOOGLE_ROUTINE_EXERCISES_SPREADSHEET_ID?.trim();
  const logIdFromEnv = env.GOOGLE_ROUTINE_LOGS_SPREADSHEET_ID?.trim();

  const cacheKey = [
    exerciseIdFromEnv ?? "",
    logIdFromEnv ?? "",
    env.GOOGLE_ROUTINE_SHEET_NAME,
    env.GOOGLE_ROUTINE_EXERCISES_WORKSHEET_NAME,
    env.GOOGLE_ROUTINE_LOGS_WORKSHEET_NAME
  ].join("::");

  let pending = routineSheetInitCache.get(cacheKey);
  if (!pending) {
    pending = (async () => {
      const directExerciseId = isValidSpreadsheetId(exerciseIdFromEnv) ? exerciseIdFromEnv : null;
      const directLogId = isValidSpreadsheetId(logIdFromEnv) ? logIdFromEnv : null;
      const hasDirectExerciseId = directExerciseId !== null;
      const hasDirectLogId = directLogId !== null;

      const exercisesSpreadsheetId = hasDirectExerciseId
        ? directExerciseId
        : await resolveSpreadsheetIdByName(env.GOOGLE_ROUTINE_SHEET_NAME, {
            createIfMissing: true,
            initialWorksheetTitle: env.GOOGLE_ROUTINE_EXERCISES_WORKSHEET_NAME
          });

      const logsSpreadsheetId = hasDirectLogId ? directLogId : exercisesSpreadsheetId;

      const exercisesWorksheetName = await resolveWorksheetName({
        spreadsheetId: exercisesSpreadsheetId,
        preferredName: env.GOOGLE_ROUTINE_EXERCISES_WORKSHEET_NAME,
        createIfMissing: !hasDirectExerciseId
      });

      const logsWorksheetName = await resolveWorksheetName({
        spreadsheetId: logsSpreadsheetId,
        preferredName: env.GOOGLE_ROUTINE_LOGS_WORKSHEET_NAME,
        createIfMissing: !hasDirectLogId && logsSpreadsheetId === exercisesSpreadsheetId
      });

      await Promise.all([
        ensureRoutineExerciseSheetSeeded({
          spreadsheetId: exercisesSpreadsheetId,
          worksheetName: exercisesWorksheetName
        }),
        ensureHeaderRow({
          spreadsheetId: logsSpreadsheetId,
          worksheetName: logsWorksheetName,
          headers: ROUTINE_LOG_HEADERS
        })
      ]);

      return {
        exercisesSpreadsheetId,
        logsSpreadsheetId,
        exercisesWorksheetName,
        logsWorksheetName
      };
    })();
    routineSheetInitCache.set(cacheKey, pending);
  }

  try {
    return await pending;
  } catch (error) {
    routineSheetInitCache.delete(cacheKey);
    throw error;
  }
}

async function ensurePeakModeSheetReady(): Promise<PeakModeSheetInfo> {
  const env = getEnv();
  const directSheetId = env.GOOGLE_PEAK_MODE_SPREADSHEET_ID?.trim();
  const hasDirectId = isValidSpreadsheetId(directSheetId);

  const cacheKey = [
    hasDirectId ? directSheetId : "",
    env.GOOGLE_PEAK_MODE_SHEET_NAME,
    env.GOOGLE_PEAK_MODE_WORKSHEET_NAME
  ].join("::");

  let pending = peakModeSheetInitCache.get(cacheKey);
  if (!pending) {
    pending = (async () => {
      const spreadsheetId = hasDirectId
        ? (directSheetId as string)
        : await resolveSpreadsheetIdByName(env.GOOGLE_PEAK_MODE_SHEET_NAME, {
            createIfMissing: true,
            initialWorksheetTitle: env.GOOGLE_PEAK_MODE_WORKSHEET_NAME
          });

      const worksheetName = await resolveWorksheetName({
        spreadsheetId,
        preferredName: env.GOOGLE_PEAK_MODE_WORKSHEET_NAME,
        createIfMissing: !hasDirectId
      });

      await ensureHeaderRow({
        spreadsheetId,
        worksheetName,
        headers: PEAK_MODE_LOG_HEADERS
      });

      return { spreadsheetId, worksheetName };
    })();

    peakModeSheetInitCache.set(cacheKey, pending);
  }

  try {
    return await pending;
  } catch (error) {
    peakModeSheetInitCache.delete(cacheKey);
    throw error;
  }
}

async function getValuesBySheetName(
  spreadsheetName: string,
  rangeA1: string,
  worksheetName?: string,
  options?: {
    valueRenderOption?: "FORMATTED_VALUE" | "UNFORMATTED_VALUE" | "FORMULA";
    dateTimeRenderOption?: "SERIAL_NUMBER" | "FORMATTED_STRING";
  }
): Promise<string[][]> {
  const sheets = await getSheetsClient();
  const spreadsheetId = await resolveSpreadsheetIdByName(spreadsheetName);
  const tab = worksheetName ?? (await getFirstWorksheetTitle(spreadsheetId));
  const range = `'${tab}'!${rangeA1}`;
  const res = await withGoogleApiRetry(() =>
    sheets.spreadsheets.values.get({
      spreadsheetId,
      range,
      valueRenderOption: options?.valueRenderOption,
      dateTimeRenderOption: options?.dateTimeRenderOption
    })
  );
  return (res.data.values as string[][] | undefined) ?? [];
}

async function readUsersFromSheetUncached(): Promise<AppUser[]> {
  const env = getEnv();
  const values = await getValuesBySheetName(env.GOOGLE_USERS_SHEET_NAME, "A1:ZZ");
  if (!values.length) return [];

  const headers = values[0].map(normalizeHeader);
  const usernameCol = findHeaderIndex(headers, ["usuario", "username", "telegram", "user"]);
  const passwordCol = findHeaderIndex(headers, ["contrasenas", "contrasena", "password"]);
  const nameCol = findHeaderIndex(headers, ["nombre", "name"]);
  const emailCol = findHeaderIndex(headers, ["email", "correo", "mail"]);
  const permissionCol = findHeaderIndex(headers, [
    "permisos",
    "permiso",
    "permissions",
    "permission",
    "rol",
    "role"
  ]);
  const birthDateCol = findHeaderIndex(headers, [
    "fecha nacimiento",
    "fecha de nacimiento",
    "nacimiento",
    "birth date",
    "birthdate",
    "date of birth"
  ]);
  const sexCol = findHeaderIndex(headers, ["sexo", "sex", "genero", "gender"]);
  const heightCmCol = findHeaderIndex(headers, [
    "altura cm",
    "altura",
    "height cm",
    "height"
  ]);

  if (usernameCol === -1 || passwordCol === -1 || nameCol === -1) {
    throw new Error(
      'Users sheet must include "Nombre", "Usuario" and "contrasenas" columns.'
    );
  }

  return values
    .slice(1)
    .map((row, index) => ({
      rowNumber: index + 2,
      name: row[nameCol]?.trim() ?? "",
      username: row[usernameCol]?.trim() ?? "",
      password: row[passwordCol]?.trim() ?? "",
      email: emailCol >= 0 ? row[emailCol]?.trim() ?? "" : "",
      permission: parseUserPermission(permissionCol >= 0 ? row[permissionCol] : undefined),
      birthDate: birthDateCol >= 0 ? row[birthDateCol]?.trim() ?? "" : "",
      sex: normalizeAthleteSex(sexCol >= 0 ? row[sexCol] : undefined),
      heightCm: heightCmCol >= 0 ? parseUserHeightCm(row[heightCmCol]) : null,
      passwordColumn: passwordCol
    }))
    .filter((u) => u.username);
}

function cloneUsers(users: AppUser[]): AppUser[] {
  return users.map((user) => ({ ...user }));
}

export async function readUsersFromSheet(): Promise<AppUser[]> {
  return readUsersFromSheetUncached();
}

export async function readUsersFromSheetCached(options?: {
  ttlMs?: number;
  force?: boolean;
}): Promise<AppUser[]> {
  if (options?.force) invalidateUsersSheetCache();
  try {
    const users = await getOrSetMemoryCache(
      USERS_SHEET_CACHE_KEY,
      options?.ttlMs ?? USERS_SHEET_CACHE_TTL_MS,
      readUsersFromSheetUncached
    );
    return cloneUsers(users);
  } catch (error) {
    const stale = readStaleMemoryCache<AppUser[]>(USERS_SHEET_CACHE_KEY);
    if (!options?.force && stale && (isGoogleRateLimitError(error) || isGoogleTransientError(error))) {
      writeMemoryCache(USERS_SHEET_CACHE_KEY, stale, options?.ttlMs ?? USERS_SHEET_CACHE_TTL_MS);
      return cloneUsers(stale);
    }
    throw error;
  }
}

export function invalidateUsersSheetCache(): void {
  deleteMemoryCache(USERS_SHEET_CACHE_KEY);
}

async function getUsersSheetContext(): Promise<{
  spreadsheetId: string;
  worksheetName: string;
  columns: UsersSheetColumns;
}> {
  const env = getEnv();
  const spreadsheetId = await resolveSpreadsheetIdByName(env.GOOGLE_USERS_SHEET_NAME);
  const worksheetName = await getFirstWorksheetTitle(spreadsheetId);
  const values = await getValuesBySheetName(env.GOOGLE_USERS_SHEET_NAME, "A1:ZZ1", worksheetName);
  const rawHeaders = (values[0] ?? []).map((value) => String(value ?? ""));
  const headers = rawHeaders.map(normalizeHeader);

  const usernameCol = findHeaderIndex(headers, ["usuario", "username", "telegram", "user"]);
  const passwordCol = findHeaderIndex(headers, ["contrasenas", "contrasena", "password"]);
  const nameCol = findHeaderIndex(headers, ["nombre", "name"]);
  const emailCol = findHeaderIndex(headers, ["email", "correo", "mail"]);
  const permissionCol = findHeaderIndex(headers, [
    "permisos",
    "permiso",
    "permissions",
    "permission",
    "rol",
    "role"
  ]);

  if (usernameCol === -1 || passwordCol === -1 || nameCol === -1) {
    throw new Error(
      'Users sheet must include "Nombre", "Usuario" and "contrasenas" columns.'
    );
  }

  const nextHeaders = [...rawHeaders];
  let nextColumnIndex = Math.max(rawHeaders.length, getLastHeaderIndex(rawHeaders) + 1);
  let headerUpdated = false;
  const ensureOptionalColumn = (header: string, aliases: string[]) => {
    const existingIndex = findHeaderIndex(nextHeaders.map(normalizeHeader), aliases);
    if (existingIndex >= 0) return existingIndex;
    const index = nextColumnIndex;
    nextColumnIndex += 1;
    nextHeaders[index] = header;
    headerUpdated = true;
    return index;
  };

  const birthDateCol = ensureOptionalColumn("Fecha nacimiento", [
    "fecha nacimiento",
    "fecha de nacimiento",
    "nacimiento",
    "birth date",
    "birthdate",
    "date of birth"
  ]);
  const sexCol = ensureOptionalColumn("Sexo", ["sexo", "sex", "genero", "gender"]);
  const heightCmCol = ensureOptionalColumn("Altura cm", [
    "altura cm",
    "altura",
    "height cm",
    "height"
  ]);

  if (headerUpdated) {
    const sheets = await getSheetsClient();
    const endCol = indexToA1Column(nextHeaders.length - 1);
    await withGoogleApiRetry(() =>
      sheets.spreadsheets.values.update({
        spreadsheetId,
        range: `'${worksheetName}'!A1:${endCol}1`,
        valueInputOption: "RAW",
        requestBody: { values: [nextHeaders] }
      })
    );
  }

  return {
    spreadsheetId,
    worksheetName,
    columns: {
      usernameCol,
      passwordCol,
      nameCol,
      emailCol,
      permissionCol,
      birthDateCol,
      sexCol,
      heightCmCol
    }
  };
}

export async function createUserInSheet(input: {
  name: string;
  username: string;
  passwordHash: string;
  email?: string;
  permission: "user" | "admin";
  birthDate?: string;
  sex?: AthleteSex;
  heightCm?: number | null;
}): Promise<void> {
  const context = await getUsersSheetContext();
  const sheets = await getSheetsClient();
  const maxCol = Math.max(
    context.columns.usernameCol,
    context.columns.passwordCol,
    context.columns.nameCol,
    context.columns.emailCol,
    context.columns.permissionCol,
    context.columns.birthDateCol,
    context.columns.sexCol,
    context.columns.heightCmCol
  );
  const row = Array.from({ length: maxCol + 1 }, () => "");
  row[context.columns.nameCol] = input.name.trim();
  row[context.columns.usernameCol] = normalizeUsername(input.username);
  row[context.columns.passwordCol] = input.passwordHash.trim();
  if (context.columns.emailCol >= 0) {
    row[context.columns.emailCol] = (input.email ?? "").trim();
  }
  if (context.columns.permissionCol >= 0) {
    row[context.columns.permissionCol] = input.permission;
  }
  row[context.columns.birthDateCol] = (input.birthDate ?? "").trim();
  row[context.columns.sexCol] = normalizeAthleteSex(input.sex);
  row[context.columns.heightCmCol] =
    input.heightCm !== undefined && input.heightCm !== null ? String(input.heightCm) : "";

  const endCol = indexToA1Column(maxCol);
  await sheets.spreadsheets.values.append({
    spreadsheetId: context.spreadsheetId,
    range: `'${context.worksheetName}'!A:${endCol}`,
    valueInputOption: "RAW",
    insertDataOption: "INSERT_ROWS",
    requestBody: {
      values: [row]
    }
  });
  invalidateUsersSheetCache();
}

export async function deleteUserFromSheetByUsername(username: string): Promise<boolean> {
  const cleanUsername = normalizeUsername(username).toLowerCase();
  if (!cleanUsername) return false;

  const users = await readUsersFromSheet();
  const targetUser = users.find(
    (user) => normalizeUsername(user.username).toLowerCase() === cleanUsername
  );
  if (!targetUser) return false;

  const context = await getUsersSheetContext();
  const worksheetMeta = await getWorksheetMetadataByTitle({
    spreadsheetId: context.spreadsheetId,
    worksheetName: context.worksheetName
  });
  const sheets = await getSheetsClient();
  await sheets.spreadsheets.batchUpdate({
    spreadsheetId: context.spreadsheetId,
    requestBody: {
      requests: [
        {
          deleteDimension: {
            range: {
              sheetId: worksheetMeta.sheetId,
              dimension: "ROWS",
              startIndex: targetUser.rowNumber - 1,
              endIndex: targetUser.rowNumber
            }
          }
        }
      ]
    }
  });

  invalidateUsersSheetCache();
  return true;
}

async function updateUserSheetCell(input: {
  spreadsheetId: string;
  worksheetName: string;
  rowNumber: number;
  columnIndex: number;
  value: string;
}): Promise<void> {
  if (input.columnIndex < 0) return;
  const sheets = await getSheetsClient();
  const col = indexToA1Column(input.columnIndex);
  await sheets.spreadsheets.values.update({
    spreadsheetId: input.spreadsheetId,
    range: `'${input.worksheetName}'!${col}${input.rowNumber}`,
    valueInputOption: "RAW",
    requestBody: {
      values: [[input.value]]
    }
  });
}

export async function updateUserInSheet(input: {
  username: string;
  name?: string;
  email?: string;
  permission?: "user" | "admin";
  birthDate?: string;
  sex?: AthleteSex;
  heightCm?: number | null;
}): Promise<AppUser | null> {
  const cleanUsername = normalizeUsername(input.username).toLowerCase();
  if (!cleanUsername) return null;

  const users = await readUsersFromSheet();
  const targetUser = users.find(
    (user) => normalizeUsername(user.username).toLowerCase() === cleanUsername
  );
  if (!targetUser) return null;

  const context = await getUsersSheetContext();
  const updates: Promise<void>[] = [];
  const nextName = input.name?.trim();
  const nextEmail = input.email?.trim();
  const nextBirthDate = input.birthDate?.trim();
  const nextSex = input.sex === undefined ? undefined : normalizeAthleteSex(input.sex);
  const nextHeightCm = input.heightCm;

  if (nextName !== undefined) {
    updates.push(
      updateUserSheetCell({
        spreadsheetId: context.spreadsheetId,
        worksheetName: context.worksheetName,
        rowNumber: targetUser.rowNumber,
        columnIndex: context.columns.nameCol,
        value: nextName
      })
    );
  }
  if (nextEmail !== undefined && context.columns.emailCol >= 0) {
    updates.push(
      updateUserSheetCell({
        spreadsheetId: context.spreadsheetId,
        worksheetName: context.worksheetName,
        rowNumber: targetUser.rowNumber,
        columnIndex: context.columns.emailCol,
        value: nextEmail
      })
    );
  }
  if (input.permission !== undefined && context.columns.permissionCol >= 0) {
    updates.push(
      updateUserSheetCell({
        spreadsheetId: context.spreadsheetId,
        worksheetName: context.worksheetName,
        rowNumber: targetUser.rowNumber,
        columnIndex: context.columns.permissionCol,
        value: input.permission
      })
    );
  }
  if (nextBirthDate !== undefined) {
    updates.push(
      updateUserSheetCell({
        spreadsheetId: context.spreadsheetId,
        worksheetName: context.worksheetName,
        rowNumber: targetUser.rowNumber,
        columnIndex: context.columns.birthDateCol,
        value: nextBirthDate
      })
    );
  }
  if (nextSex !== undefined) {
    updates.push(
      updateUserSheetCell({
        spreadsheetId: context.spreadsheetId,
        worksheetName: context.worksheetName,
        rowNumber: targetUser.rowNumber,
        columnIndex: context.columns.sexCol,
        value: nextSex
      })
    );
  }
  if (nextHeightCm !== undefined) {
    updates.push(
      updateUserSheetCell({
        spreadsheetId: context.spreadsheetId,
        worksheetName: context.worksheetName,
        rowNumber: targetUser.rowNumber,
        columnIndex: context.columns.heightCmCol,
        value: nextHeightCm === null ? "" : String(nextHeightCm)
      })
    );
  }

  await Promise.all(updates);
  invalidateUsersSheetCache();

  return {
    ...targetUser,
    name: nextName ?? targetUser.name,
    email: nextEmail ?? targetUser.email,
    permission: input.permission ?? targetUser.permission,
    birthDate: nextBirthDate ?? targetUser.birthDate,
    sex: nextSex ?? targetUser.sex,
    heightCm: nextHeightCm !== undefined ? nextHeightCm : targetUser.heightCm
  };
}

export async function readQuestionsFromSheet(): Promise<SheetRevisionQuestion[]> {
  const env = getEnv();
  const values = await getValuesBySheetName(env.GOOGLE_QUESTIONS_SHEET_NAME, "A1:C");
  return parseRevisionQuestionRows(values);
}

export async function appendRevisionRows(rows: RevisionRow[]): Promise<void> {
  if (!rows.length) return;
  const env = getEnv();
  const sheets = await getSheetsClient();
  const spreadsheetId = await resolveSpreadsheetIdByName(env.GOOGLE_REVISION_SHEET_NAME);

  await appendRevisionRowsWithClient({
    sheetsClient: sheets,
    spreadsheetId,
    worksheetName: env.GOOGLE_REVISION_WORKSHEET_NAME,
    rows
  });
}

export async function upsertRevisionRows(rows: RevisionRow[]): Promise<void> {
  if (!rows.length) return;

  const env = getEnv();
  const sheets = await getSheetsClient();
  const spreadsheetId = await resolveSpreadsheetIdByName(env.GOOGLE_REVISION_SHEET_NAME);
  const groups = new Map<
    string,
    {
      username: string;
      date: string;
      questionKeys: Set<string>;
    }
  >();

  for (const row of rows) {
    const username = row.usuario;
    const date = normalizeComparableValue(row.fecha);
    const groupKey = `${normalizeUsername(username).toLowerCase()}::${date}`;
    const current = groups.get(groupKey) ?? {
      username,
      date,
      questionKeys: new Set<string>()
    };
    current.questionKeys.add(normalizeRevisionQuestionKey(row.pregunta));
    groups.set(groupKey, current);
  }

  const rowsToDelete: RevisionSheetRow[] = [];
  for (const group of groups.values()) {
    const existingRows = await listRevisionSheetRowsForUser(group.username);
    rowsToDelete.push(
      ...existingRows.filter(
        (row) =>
          normalizeComparableValue(row.fecha) === group.date &&
          group.questionKeys.has(normalizeRevisionQuestionKey(row.pregunta))
      )
    );
  }

  if (rowsToDelete.length) {
    await deleteRevisionSheetRows({
      spreadsheetId,
      worksheetName: env.GOOGLE_REVISION_WORKSHEET_NAME,
      rows: rowsToDelete
    });
  }

  await appendRevisionRowsWithClient({
    sheetsClient: sheets,
    spreadsheetId,
    worksheetName: env.GOOGLE_REVISION_WORKSHEET_NAME,
    rows
  });
}

export async function listRevisionRowsForUser(username: string): Promise<RevisionRow[]> {
  const env = getEnv();
  const values = await getValuesBySheetName(
    env.GOOGLE_REVISION_SHEET_NAME,
    "A2:E",
    env.GOOGLE_REVISION_WORKSHEET_NAME,
    {
      valueRenderOption: "FORMULA",
      dateTimeRenderOption: "FORMATTED_STRING"
    }
  );

  const usernameVariants = getUsernameVariants(username);

  return values
    .map((row) => ({
      nombre: String(row[0] ?? ""),
      fecha: String(row[1] ?? ""),
      usuario: String(row[2] ?? ""),
      pregunta: String(row[3] ?? ""),
      respuesta: String(row[4] ?? "")
    }))
    .filter((row) => usernameVariants.has(row.usuario.trim()));
}

export async function listAllRevisionRows(): Promise<RevisionRow[]> {
  const env = getEnv();
  const values = await getValuesBySheetName(
    env.GOOGLE_REVISION_SHEET_NAME,
    "A2:E",
    env.GOOGLE_REVISION_WORKSHEET_NAME,
    {
      valueRenderOption: "FORMULA",
      dateTimeRenderOption: "FORMATTED_STRING"
    }
  );

  return values.map((row) => ({
    nombre: String(row[0] ?? ""),
    fecha: String(row[1] ?? ""),
    usuario: String(row[2] ?? ""),
    pregunta: String(row[3] ?? ""),
    respuesta: String(row[4] ?? "")
  }));
}

type RevisionSheetRow = RevisionRow & {
  rowNumber: number;
};

async function listRevisionSheetRowsForUser(username: string): Promise<RevisionSheetRow[]> {
  const env = getEnv();
  const sheets = await getSheetsClient();
  const spreadsheetId = await resolveSpreadsheetIdByName(env.GOOGLE_REVISION_SHEET_NAME);
  const usernameVariants = getUsernameVariants(username);

  const values = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: `'${env.GOOGLE_REVISION_WORKSHEET_NAME}'!A2:E`,
    valueRenderOption: "FORMULA",
    dateTimeRenderOption: "FORMATTED_STRING"
  });
  const rows = (values.data.values as string[][] | undefined) ?? [];

  return rows
    .map((row, index) => ({
      rowNumber: index + 2,
      nombre: String(row[0] ?? ""),
      fecha: String(row[1] ?? ""),
      usuario: String(row[2] ?? ""),
      pregunta: String(row[3] ?? ""),
      respuesta: String(row[4] ?? "")
    }))
    .filter((row) => usernameVariants.has(row.usuario.trim()));
}

export async function deleteRevisionRowsByDateForUser(input: {
  username: string;
  date: string;
}): Promise<number> {
  const env = getEnv();
  const spreadsheetId = await resolveSpreadsheetIdByName(env.GOOGLE_REVISION_SHEET_NAME);
  const allRows = await listRevisionSheetRowsForUser(input.username);
  const rowsToDelete = allRows.filter(
    (row) => normalizeComparableValue(row.fecha) === normalizeComparableValue(input.date)
  );
  if (!rowsToDelete.length) return 0;

  await deleteRevisionSheetRows({
    spreadsheetId,
    worksheetName: env.GOOGLE_REVISION_WORKSHEET_NAME,
    rows: rowsToDelete
  });

  return rowsToDelete.length;
}

async function deleteRevisionSheetRows(input: {
  spreadsheetId: string;
  worksheetName: string;
  rows: Array<{ rowNumber: number }>;
}): Promise<void> {
  if (!input.rows.length) return;

  const worksheetMeta = await getWorksheetMetadataByTitle({
    spreadsheetId: input.spreadsheetId,
    worksheetName: input.worksheetName
  });

  const sheets = await getSheetsClient();
  const sortedRows = [...input.rows].sort((a, b) => b.rowNumber - a.rowNumber);
  await sheets.spreadsheets.batchUpdate({
    spreadsheetId: input.spreadsheetId,
    requestBody: {
      requests: sortedRows.map((row) => ({
        deleteDimension: {
          range: {
            sheetId: worksheetMeta.sheetId,
            dimension: "ROWS",
            startIndex: row.rowNumber - 1,
            endIndex: row.rowNumber
          }
        }
      }))
    }
  });
}

export async function readRoutineExerciseCatalog(): Promise<RoutineExerciseGroup[]> {
  const routineSheets = await ensureRoutineSheetsReady();
  const sheets = await getSheetsClient();

  const values = await sheets.spreadsheets.values.get({
    spreadsheetId: routineSheets.exercisesSpreadsheetId,
    range: `'${routineSheets.exercisesWorksheetName}'!A1:C`,
    valueRenderOption: "FORMATTED_VALUE"
  });
  const rows = (values.data.values as string[][] | undefined) ?? [];

  const parsed = parseRoutineExerciseRows(rows);
  if (parsed.length) return toGroupedExercises(parsed);
  return toGroupedExercises(DEFAULT_EXERCISE_CATALOG);
}

export async function appendRoutineLogs(rows: RoutineLogRow[]): Promise<void> {
  if (!rows.length) return;
  const routineSheets = await ensureRoutineSheetsReady();
  const sheets = await getSheetsClient();

  await sheets.spreadsheets.values.append({
    spreadsheetId: routineSheets.logsSpreadsheetId,
    range: `'${routineSheets.logsWorksheetName}'!A:O`,
    valueInputOption: "USER_ENTERED",
    insertDataOption: "INSERT_ROWS",
    requestBody: {
      values: rows.map((row) => [
        row.timestamp,
        row.nombre,
        row.usuario,
        row.fechaSesion,
        row.dia,
        row.grupoMuscular,
        row.ejercicio,
        row.series,
        row.repeticiones,
        row.pesoKg === null ? "" : row.pesoKg,
        row.erp,
        row.nivelFatiga,
        row.molestiasGastrointestinales,
        row.intraentreno ? "SI" : "NO",
        row.notas
      ])
    }
  });
}

type RoutineLogSheetRow = RoutineLogRow & {
  rowNumber: number;
};

async function listRoutineLogSheetRowsForUser(username: string): Promise<RoutineLogSheetRow[]> {
  const routineSheets = await ensureRoutineSheetsReady();
  const sheets = await getSheetsClient();
  const usernameVariants = getUsernameVariants(username);

  const values = await sheets.spreadsheets.values.get({
    spreadsheetId: routineSheets.logsSpreadsheetId,
    range: `'${routineSheets.logsWorksheetName}'!A2:O`,
    valueRenderOption: "FORMATTED_VALUE",
    dateTimeRenderOption: "FORMATTED_STRING"
  });
  const rows = (values.data.values as string[][] | undefined) ?? [];

  const parsed: RoutineLogSheetRow[] = [];
  rows.forEach((row, index) => {
    const usuario = String(row[2] ?? "").trim();
    if (!usernameVariants.has(usuario)) return;

    const isExtendedLayout = row.length >= 14;
    const seriesIndex = isExtendedLayout ? 7 : -1;
    const repsIndex = isExtendedLayout ? 8 : 7;
    const weightIndex = isExtendedLayout ? 9 : 8;
    const erpIndex = isExtendedLayout ? 10 : -1;
    const nivelFatigaIndex = isExtendedLayout ? 11 : -1;
    const molestiasIndex = isExtendedLayout ? 12 : -1;
    const intraentrenoIndex = isExtendedLayout ? 13 : -1;
    const notesIndex = isExtendedLayout ? 14 : 9;

    const series = seriesIndex >= 0 ? parseNumber(row[seriesIndex]) : 1;
    const repeticiones = parseNumber(row[repsIndex]);
    if (repeticiones === null) return;

    const parsedSeries = series === null || series <= 0 ? 1 : Math.trunc(series);
    const parsedErp = erpIndex >= 0 ? parseNumber(row[erpIndex]) : 7;
    const erp = parsedErp === null ? 7 : Math.max(1, Math.min(10, Math.trunc(parsedErp)));

    parsed.push({
      rowNumber: index + 2,
      timestamp: String(row[0] ?? ""),
      nombre: String(row[1] ?? ""),
      usuario,
      fechaSesion: String(row[3] ?? ""),
      dia: String(row[4] ?? ""),
      grupoMuscular: String(row[5] ?? ""),
      ejercicio: String(row[6] ?? ""),
      series: parsedSeries,
      repeticiones,
      pesoKg: parseNumber(row[weightIndex]),
      erp,
      nivelFatiga: normalizeRoutineEffortLevel(
        nivelFatigaIndex >= 0 ? row[nivelFatigaIndex] : undefined,
        "medio"
      ),
      molestiasGastrointestinales: normalizeRoutineEffortLevel(
        molestiasIndex >= 0 ? row[molestiasIndex] : undefined,
        "bajo"
      ),
      intraentreno: intraentrenoIndex >= 0 ? parseBoolean(row[intraentrenoIndex]) : false,
      notas: String(row[notesIndex] ?? "")
    });
  });

  return parsed.sort((a, b) => {
    const byDate = b.fechaSesion.localeCompare(a.fechaSesion);
    if (byDate !== 0) return byDate;
    return b.timestamp.localeCompare(a.timestamp);
  });
}

function matchesRoutineTarget(row: RoutineLogSheetRow, target: RoutineSessionTarget): boolean {
  return (
    normalizeComparableValue(row.timestamp) === normalizeComparableValue(target.timestamp) &&
    normalizeComparableValue(row.fechaSesion) === normalizeComparableValue(target.sessionDate) &&
    normalizeComparableValue(row.dia) === normalizeComparableValue(target.day)
  );
}

export async function listRoutineLogsForUser(username: string): Promise<RoutineLogRow[]> {
  const parsed = await listRoutineLogSheetRowsForUser(username);

  return parsed.map((row) => ({
    timestamp: row.timestamp,
    nombre: row.nombre,
    usuario: row.usuario,
    fechaSesion: row.fechaSesion,
    dia: row.dia,
    grupoMuscular: row.grupoMuscular,
    ejercicio: row.ejercicio,
    series: row.series,
    repeticiones: row.repeticiones,
    pesoKg: row.pesoKg,
    erp: row.erp,
    nivelFatiga: row.nivelFatiga,
    molestiasGastrointestinales: row.molestiasGastrointestinales,
    intraentreno: row.intraentreno,
    notas: row.notas
  }));
}

export async function deleteRoutineSessionForUser(input: {
  username: string;
  target: RoutineSessionTarget;
}): Promise<number> {
  const routineSheets = await ensureRoutineSheetsReady();
  const allRows = await listRoutineLogSheetRowsForUser(input.username);
  const rowsToDelete = allRows.filter((row) => matchesRoutineTarget(row, input.target));
  if (!rowsToDelete.length) return 0;

  const worksheetMeta = await getWorksheetMetadataByTitle({
    spreadsheetId: routineSheets.logsSpreadsheetId,
    worksheetName: routineSheets.logsWorksheetName
  });

  const sheets = await getSheetsClient();
  const sortedRows = [...rowsToDelete].sort((a, b) => b.rowNumber - a.rowNumber);
  await sheets.spreadsheets.batchUpdate({
    spreadsheetId: routineSheets.logsSpreadsheetId,
    requestBody: {
      requests: sortedRows.map((row) => ({
        deleteDimension: {
          range: {
            sheetId: worksheetMeta.sheetId,
            dimension: "ROWS",
            startIndex: row.rowNumber - 1,
            endIndex: row.rowNumber
          }
        }
      }))
    }
  });

  return rowsToDelete.length;
}

export async function replaceRoutineSessionForUser(input: {
  username: string;
  name: string;
  target: RoutineSessionTarget;
  nextSessionDate: string;
  nextDayLabel: string;
  entries: Array<{
    muscleGroup: string;
    exercise: string;
    series: number;
    reps: number;
    weightKg: number | null;
    erp: number;
    fatigueLevel: RoutineEffortLevel;
    digestiveDiscomfortLevel: RoutineEffortLevel;
    usedIntraWorkout: boolean;
    notes?: string;
  }>;
}): Promise<number> {
  const deletedCount = await deleteRoutineSessionForUser({
    username: input.username,
    target: input.target
  });
  if (!deletedCount) return 0;

  const timestamp = normalizeComparableValue(input.target.timestamp) || new Date().toISOString();
  const rows: RoutineLogRow[] = input.entries.map((entry) => ({
    timestamp,
    nombre: input.name,
    usuario: input.username,
    fechaSesion: input.nextSessionDate,
    dia: input.nextDayLabel,
    grupoMuscular: entry.muscleGroup,
    ejercicio: entry.exercise,
    series: entry.series,
    repeticiones: entry.reps,
    pesoKg: entry.weightKg ?? null,
    erp: entry.erp,
    nivelFatiga: entry.fatigueLevel,
    molestiasGastrointestinales: entry.digestiveDiscomfortLevel,
    intraentreno: entry.usedIntraWorkout,
    notas: entry.notes?.trim() ?? ""
  }));

  await appendRoutineLogs(rows);
  return rows.length;
}

type PeakModeDailySheetRow = PeakModeDailyLogRow & {
  rowNumber: number;
};

const PEAK_MODE_ROWS_CACHE_TTL_MS = 60_000;
const peakModeRowsCache = new Map<string, { expiresAt: number; rows: string[][] }>();

function getPeakModeRowsCacheKey(input: PeakModeSheetInfo): string {
  return `${input.spreadsheetId}::${input.worksheetName}`;
}

async function readPeakModeDailyRows(input: PeakModeSheetInfo, options?: { force?: boolean }) {
  const cacheKey = getPeakModeRowsCacheKey(input);
  const cached = peakModeRowsCache.get(cacheKey);
  if (!options?.force && cached && cached.expiresAt > Date.now()) {
    return cached.rows;
  }

  const sheets = await getSheetsClient();
  const values = await withGoogleApiRetry(() =>
    sheets.spreadsheets.values.get({
      spreadsheetId: input.spreadsheetId,
      range: `'${input.worksheetName}'!A2:T`,
      valueRenderOption: "FORMATTED_VALUE",
      dateTimeRenderOption: "FORMATTED_STRING"
    })
  );
  const rows = (values.data.values as string[][] | undefined) ?? [];
  peakModeRowsCache.set(cacheKey, {
    expiresAt: Date.now() + PEAK_MODE_ROWS_CACHE_TTL_MS,
    rows
  });
  return rows;
}

function invalidatePeakModeDailyRows(input: PeakModeSheetInfo) {
  peakModeRowsCache.delete(getPeakModeRowsCacheKey(input));
}

function toPeakModeLogValues(row: PeakModeDailyLogRow): Array<string | number> {
  return [
    row.timestamp,
    row.fecha,
    row.nombre,
    row.usuario,
    row.modo,
    row.missingFields?.includes("pesoAyunasKg") ? "" : row.pesoAyunasKg,
    row.missingFields?.includes("pesoNocturnoKg") ? "" : row.pesoNocturnoKg,
    row.missingFields?.includes("pasosDiarios") ? "" : row.pasosDiarios,
    row.missingFields?.includes("aguaLitros") ? "" : row.aguaLitros,
    row.missingFields?.includes("frutaPiezas") ? "" : row.frutaPiezas,
    row.missingFields?.includes("verduraRaciones") ? "" : row.verduraRaciones,
    row.missingFields?.includes("cerealesIntegralesRaciones") ? "" : row.cerealesIntegralesRaciones,
    row.missingFields?.includes("hambreEscala") ? "" : row.hambreEscala,
    row.missingFields?.includes("descansoEscala") ? "" : row.descansoEscala,
    row.missingFields?.includes("horasSueno") ? "" : row.horasSueno,
    row.missingFields?.includes("estresEscala") ? "" : row.estresEscala,
    row.missingFields?.includes("molestiasDigestivasEscala") ? "" : row.molestiasDigestivasEscala,
    row.missingFields?.includes("cumplimientoPlanEscala") ? "" : row.cumplimientoPlanEscala,
    row.tuvoEntreno ? "SI" : "NO",
    row.dobleSesion ? "SI" : "NO"
  ];
}

async function listPeakModeDailySheetRowsForUser(username: string): Promise<PeakModeDailySheetRow[]> {
  const peakSheet = await ensurePeakModeSheetReady();
  const usernameVariants = getUsernameVariants(username);
  const rows = await readPeakModeDailyRows(peakSheet);

  const parsed: PeakModeDailySheetRow[] = [];
  rows.forEach((row, index) => {
    const usuario = String(row[3] ?? "").trim();
    if (!usernameVariants.has(usuario)) return;

    const modo = String(row[4] ?? "").trim().toLowerCase();
    if (modo !== "titan" && modo !== "diablo") return;

    const fecha = String(row[1] ?? "").trim();
    if (!fecha) return;

    const pesoAyunasKg = parseNumber(row[5]);
    const pesoNocturnoKg = parseNumber(row[6]);
    const pasosDiarios = parseNumber(row[7]);
    const aguaLitros = parseNumber(row[8]);
    const frutaPiezas = parseNumber(row[9]);
    const verduraRaciones = parseNumber(row[10]);
    const cerealesIntegralesRaciones = parseNumber(row[11]);
    const hambreEscala = parseNumber(row[12]);
    const descansoEscala = parseNumber(row[13]);
    const horasSueno = parseNumber(row[14]);
    const estresEscala = parseNumber(row[15]);
    const molestiasDigestivasEscala = parseNumber(row[16]);
    const cumplimientoPlanEscala = parseNumber(row[17]);

    parsed.push({
      rowNumber: index + 2,
      timestamp: String(row[0] ?? "").trim(),
      fecha,
      nombre: String(row[2] ?? "").trim(),
      usuario,
      modo,
      missingFields: Object.entries({pesoAyunasKg,pesoNocturnoKg,pasosDiarios,aguaLitros,frutaPiezas,verduraRaciones,cerealesIntegralesRaciones,hambreEscala,descansoEscala,horasSueno,estresEscala,molestiasDigestivasEscala,cumplimientoPlanEscala}).filter(([,v]) => v === null).map(([k]) => k),
      pesoAyunasKg: pesoAyunasKg ?? 0,
      pesoNocturnoKg: pesoNocturnoKg ?? 0,
      pasosDiarios: pasosDiarios ?? 0,
      aguaLitros: aguaLitros ?? 0,
      frutaPiezas: frutaPiezas ?? 0,
      verduraRaciones: verduraRaciones ?? 0,
      cerealesIntegralesRaciones: cerealesIntegralesRaciones ?? 0,
      hambreEscala: hambreEscala ?? 0,
      descansoEscala: descansoEscala ?? 0,
      horasSueno: horasSueno ?? 0,
      estresEscala: estresEscala ?? 0,
      molestiasDigestivasEscala: molestiasDigestivasEscala ?? 0,
      cumplimientoPlanEscala: cumplimientoPlanEscala ?? 0,
      tuvoEntreno: parseBoolean(row[18]),
      dobleSesion: parseBoolean(row[19])
    });
  });

  return parsed.sort((a, b) => {
    const byDate = a.fecha.localeCompare(b.fecha);
    if (byDate !== 0) return byDate;
    return a.timestamp.localeCompare(b.timestamp);
  });
}

export async function listPeakModeDailyLogsForUser(username: string): Promise<PeakModeDailyLogRow[]> {
  const rows = await listPeakModeDailySheetRowsForUser(username);
  return rows.map(({ rowNumber: _rowNumber, ...row }) => row);
}

export async function listAllPeakModeDailyLogs(): Promise<PeakModeDailyLogRow[]> {
  const peakSheet = await ensurePeakModeSheetReady();
  const rows = await readPeakModeDailyRows(peakSheet);
  const parsed: PeakModeDailyLogRow[] = [];

  rows.forEach((row) => {
    const usuario = String(row[3] ?? "").trim();
    if (!usuario) return;

    const modo = String(row[4] ?? "").trim().toLowerCase();
    if (modo !== "titan" && modo !== "diablo") return;

    const fecha = String(row[1] ?? "").trim();
    if (!fecha) return;

    const pesoAyunasKg = parseNumber(row[5]);
    const pesoNocturnoKg = parseNumber(row[6]);
    const pasosDiarios = parseNumber(row[7]);
    const aguaLitros = parseNumber(row[8]);
    const frutaPiezas = parseNumber(row[9]);
    const verduraRaciones = parseNumber(row[10]);
    const cerealesIntegralesRaciones = parseNumber(row[11]);
    const hambreEscala = parseNumber(row[12]);
    const descansoEscala = parseNumber(row[13]);
    const horasSueno = parseNumber(row[14]);
    const estresEscala = parseNumber(row[15]);
    const molestiasDigestivasEscala = parseNumber(row[16]);
    const cumplimientoPlanEscala = parseNumber(row[17]);

    parsed.push({
      timestamp: String(row[0] ?? "").trim(),
      fecha,
      nombre: String(row[2] ?? "").trim(),
      usuario,
      modo,
      missingFields: Object.entries({pesoAyunasKg,pesoNocturnoKg,pasosDiarios,aguaLitros,frutaPiezas,verduraRaciones,cerealesIntegralesRaciones,hambreEscala,descansoEscala,horasSueno,estresEscala,molestiasDigestivasEscala,cumplimientoPlanEscala}).filter(([,v]) => v === null).map(([k]) => k),
      pesoAyunasKg: pesoAyunasKg ?? 0,
      pesoNocturnoKg: pesoNocturnoKg ?? 0,
      pasosDiarios: pasosDiarios ?? 0,
      aguaLitros: aguaLitros ?? 0,
      frutaPiezas: frutaPiezas ?? 0,
      verduraRaciones: verduraRaciones ?? 0,
      cerealesIntegralesRaciones: cerealesIntegralesRaciones ?? 0,
      hambreEscala: hambreEscala ?? 0,
      descansoEscala: descansoEscala ?? 0,
      horasSueno: horasSueno ?? 0,
      estresEscala: estresEscala ?? 0,
      molestiasDigestivasEscala: molestiasDigestivasEscala ?? 0,
      cumplimientoPlanEscala: cumplimientoPlanEscala ?? 0,
      tuvoEntreno: parseBoolean(row[18]),
      dobleSesion: parseBoolean(row[19])
    });
  });

  return parsed.sort((a, b) => {
    const byUser = normalizeUsername(a.usuario).localeCompare(normalizeUsername(b.usuario), "es");
    if (byUser !== 0) return byUser;
    const byDate = a.fecha.localeCompare(b.fecha);
    if (byDate !== 0) return byDate;
    return a.timestamp.localeCompare(b.timestamp);
  });
}

export async function upsertPeakModeDailyLogForUser(input: {
  username: string;
  row: PeakModeDailyLogRow;
}): Promise<void> {
  const peakSheet = await ensurePeakModeSheetReady();
  const sheets = await getSheetsClient();

  await readPeakModeDailyRows(peakSheet, { force: true });
  const existingRows = await listPeakModeDailySheetRowsForUser(input.username);
  const normalizedDate = normalizeComparableValue(input.row.fecha);
  const target = existingRows
    .filter((row) => normalizeComparableValue(row.fecha) === normalizedDate)
    .sort((a, b) => b.rowNumber - a.rowNumber)[0];

  if (target) {
    await withGoogleApiRetry(() =>
      sheets.spreadsheets.values.update({
        spreadsheetId: peakSheet.spreadsheetId,
        range: `'${peakSheet.worksheetName}'!A${target.rowNumber}:T${target.rowNumber}`,
        valueInputOption: "USER_ENTERED",
        requestBody: {
          values: [toPeakModeLogValues(input.row)]
        }
      })
    );
    invalidatePeakModeDailyRows(peakSheet);
    return;
  }

  await withGoogleApiRetry(() =>
    sheets.spreadsheets.values.append({
      spreadsheetId: peakSheet.spreadsheetId,
      range: `'${peakSheet.worksheetName}'!A:T`,
      valueInputOption: "USER_ENTERED",
      insertDataOption: "INSERT_ROWS",
      requestBody: {
        values: [toPeakModeLogValues(input.row)]
      }
    })
  );
  invalidatePeakModeDailyRows(peakSheet);
}

export async function updateUserPasswordCell(
  rowNumber: number,
  passwordColumn: number,
  newPasswordHash: string
): Promise<void> {
  const env = getEnv();
  const sheets = await getSheetsClient();
  const spreadsheetId = await resolveSpreadsheetIdByName(env.GOOGLE_USERS_SHEET_NAME);
  const tab = await getFirstWorksheetTitle(spreadsheetId);
  const col = indexToA1Column(passwordColumn);
  const range = `'${tab}'!${col}${rowNumber}`;
  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range,
    valueInputOption: "RAW",
    requestBody: {
      values: [[newPasswordHash]]
    }
  });
  invalidateUsersSheetCache();
}

export async function appendRevisionRowsWithClient(input: {
  sheetsClient: Awaited<ReturnType<typeof getSheetsClient>>;
  spreadsheetId: string;
  worksheetName: string;
  rows: RevisionRow[];
}) {
  const range = `'${input.worksheetName}'!A:E`;
  await input.sheetsClient.spreadsheets.values.append({
    spreadsheetId: input.spreadsheetId,
    range,
    valueInputOption: "USER_ENTERED",
    insertDataOption: "INSERT_ROWS",
    requestBody: {
      values: input.rows.map((row) => [
        row.nombre,
        row.fecha,
        row.usuario,
        row.pregunta,
        row.respuesta
      ])
    }
  });
}

export async function recordRevisionIssueLog(input: {
  username: string;
  message: string;
}): Promise<void> {
  try {
    const sheet = await ensureRevisionErrorLogSheetReady();
    const sheets = await getSheetsClient();
    const timestamp = new Date().toISOString();

    await sheets.spreadsheets.values.append({
      spreadsheetId: sheet.spreadsheetId,
      range: `'${sheet.worksheetName}'!A:C`,
      valueInputOption: "USER_ENTERED",
      insertDataOption: "INSERT_ROWS",
      requestBody: {
        values: [[normalizeUsername(input.username), timestamp, input.message]]
      }
    });
  } catch (error) {
    logError("Failed to append revision issue log", {
      username: input.username,
      message: input.message,
      error
    });
  }
}

export async function recordAppEventLog(input: {
  category: string;
  message: string;
  level?: "info" | "warn" | "error";
  path?: string;
  username?: string;
  context?: unknown;
}): Promise<void> {
  try {
    const sheet = await ensureAppEventLogSheetReady();
    const sheets = await getSheetsClient();
    const timestamp = new Date().toISOString();

    await sheets.spreadsheets.values.append({
      spreadsheetId: sheet.spreadsheetId,
      range: `'${sheet.worksheetName}'!A:G`,
      valueInputOption: "USER_ENTERED",
      insertDataOption: "INSERT_ROWS",
      requestBody: {
        values: [[
          input.level ?? "error",
          input.category.trim(),
          normalizeUsername(input.username ?? ""),
          timestamp,
          input.path?.trim() ?? "",
          input.message.trim(),
          serializeAppEventContext(input.context)
        ]]
      }
    });
  } catch (error) {
    logError("Failed to append app event log", {
      category: input.category,
      message: input.message,
      path: input.path,
      username: input.username,
      error
    });
  }
}

export type { AppUser };

// Correct a single existing answer without deleting or reordering unrelated revision rows.
export async function updateRevisionAnswerForUser(input: {
  username: string; date: string; question: string; answer: string; expectedAnswer: string;
}): Promise<void> {
  const rows = await listRevisionSheetRowsForUser(input.username);
  const target = rows.find(r => r.fecha === input.date && r.pregunta === input.question);
  if (!target || target.respuesta !== input.expectedAnswer) throw new Error("MAKING_WEIGHT_CONFLICT");
  const env = getEnv();
  const spreadsheetId = await resolveSpreadsheetIdByName(env.GOOGLE_REVISION_SHEET_NAME);
  const sheets = await getSheetsClient();
  await sheets.spreadsheets.values.update({
    spreadsheetId, range: `'${env.GOOGLE_REVISION_WORKSHEET_NAME}'!E${target.rowNumber}`,
    valueInputOption: "RAW", requestBody: { values: [[input.answer]] },
  });
}
