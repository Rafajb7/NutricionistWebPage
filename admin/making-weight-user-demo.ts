/** Scoped production demo for the existing @user account. Defaults to read-only audit. */
import { loadEnvConfig } from "@next/env";
import { google, type calendar_v3 } from "googleapis";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { getEnv } from "@/lib/env";
import { getGoogleAuth } from "@/lib/google/auth";
import { emptyMakingWeightPlan, makingWeightPlanSchema, nutrientTargetsSchema } from "@/lib/making-weight-plan";
import { calculatePlanTotals } from "@/lib/nutrition/calculations";
import type { NutritionPlanFull } from "@/lib/nutrition/types";
import { addDaysToDateString, getCompetitionMode } from "@/lib/competition-mode";

const USER = "user";
const DEMO = "mw-demo-user-20261207";
const ROOT = path.join(os.homedir(), ".codex", "backups", DEMO);
const normal = (value: unknown) => String(value ?? "").trim().replace(/^@/, "").toLowerCase();
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const quote = (title: string) => `'${title.replace(/'/g, "''")}'`;
type Table = { spreadsheetId: string; title: string; rows: string[][]; sheetId: number };
type Audit = {
  demo: string; username: string; displayName: string; calendarId: string; usersDigest: string;
  tables: Array<{ spreadsheetId: string; title: string; sheetId: number; header: string[]; rowCount: number; previousRows: Array<{ row: number; hash: string }>; ownRows: Array<{ row: number; values: string[] }> }>;
  events: calendar_v3.Schema$Event[];
};
type Cell = string | number;
type Manifest = {
  demo: string; username: string; createdAt: string; auditPath: string; calendarId: string;
  events: calendar_v3.Schema$Event[];
  writes: Array<{ spreadsheetId: string; title: string; sheetId: number; rows: Cell[][] }>;
  competitionId: string; existingNutritionPlanId: string;
};

async function prepare() {
  const audits = (await fs.readdir(ROOT)).filter((name) => /^audit-\d+\.json$/.test(name)).sort();
  const auditPath = path.join(ROOT, audits.at(-1)!);
  const a: Audit = JSON.parse(await fs.readFile(auditPath, "utf8"));
  if (a.username !== USER || a.demo !== DEMO) throw new Error("Wrong backup identity");
  const createdAt = new Date().toISOString();
  const start = "2026-11-20", today = "2026-12-07", weighIn = "2026-12-11";
  const competitionId = hash(`${DEMO}:competition`).slice(0, 40);
  const name = "[DEMO @user] Copa de invierno · Making Weight";
  const baseProps = { matUsername: USER, matDisplayName: a.displayName, matWeighInDate: weighIn, matWeighInTime: "09:00", matTargetWeightKg: "74", matCompetitionDate: weighIn, matCompetitionName: name, matDemoId: DEMO };
  const event = (kind: string, title: string, from: string, until: string): calendar_v3.Schema$Event => ({
    id: kind === "competition" ? competitionId : hash(`${DEMO}:${kind}`).slice(0, 40), summary: title,
    start: { date: from }, end: { date: until }, location: "Madrid · recinto ficticio de demostración",
    description: `SIMULACIÓN FICTICIA ${DEMO}. Solo @user. No corresponde a una competición real.\nUsuario: ${a.displayName} (@user)\nFecha del pesaje: ${weighIn}\nHora del pesaje: 09:00\nPeso objetivo: 74 kg`,
    extendedProperties: { private: { ...baseProps, matEventKind: kind, matCompetitionEventId: competitionId, ...(kind === "competition" ? { matTrackingStartDate: start, matTrackingDisabled: "false" } : {}) } },
    reminders: { useDefault: false }, transparency: "transparent",
  });
  const events = [event("competition", name, weighIn, "2026-12-12"), event("precompetition_weeks", "[DEMO @user] Titán · Copa de invierno", start, "2026-12-04"), event("competition_week", "[DEMO @user] Diablo · Copa de invierno", "2026-12-04", "2026-12-12")];
  const morning: Array<number | null> = [76, 75.9, 75.8, null, 75.95, 75.7, 75.6, 75.5, 75.65, 75.45, null, 75.2, 75.1, 74.95, 75.05, 74.85, null, 74.65];
  const night: Array<number | null> = [76.65, 76.5, null, 76.6, 76.45, 76.35, 76.25, 76.1, null, 76, 75.9, 75.8, 75.65, 75.6, 75.5, 75.4, 75.3, 75.25];
  const steps = [8200, 9400, 6100, 10200, 7900, 11200, 8800, 6500, 9700, 10500, 7600, 9100, 8300, 6800, 9900, 8500, 7200, 9000];
  const peakRows: Cell[][] = morning.map((weight, i) => {
    const date = addDaysToDateString(start, i);
    if (date > today) throw new Error("Future daily data rejected");
    const mode = getCompetitionMode([{ date: weighIn, trackingStartDate: start }], new Date(`${date}T12:00:00`));
    const train = ![2, 6, 9, 13, 16].includes(i);
    return [createdAt, date, `[DEMO] ${a.displayName}`, USER, mode, weight ?? "", night[i] ?? "", steps[i], [3, 3.2, 2.8, 3.1, 3.4][i % 5], 2 + i % 2, 2 + (i % 3 === 0 ? 1 : 0), i % 3 === 0 ? 1 : 2, [2, 2, 3, 3, 2, 4][i % 6], [4, 4, 3, 5, 4, 3][i % 6], [7.5, 8, 7, 8.2, 7.6, 6.8][i % 6], [1, 2, 0, 2, 3, 1][i % 6], [0, 0, 1, 0, 2, 0][i % 6], i % 5 === 3 ? 4 : 5, train ? "SI" : "NO", train && [5, 11].includes(i) ? "SI" : "NO"];
  });
  const reviewAnswers = [
    ["PESO MEDIO SEMANAL (KG)", "76"], ["NUMERO DE PASOS", "8500"], ["CINTURA(cm)", "82"],
    ["¿Cómo ha sido el nivel de cumplimiento de las pautas esta semana? Siendo un 100% haber cumplido con todas las comidas del plan.", "DEMO: 90 %."],
    ["¿Qué dificultades te has encontrado a la hora de cumplir las pautas? Indícalas en caso de haber tenido alguna.", "DEMO: un desplazamiento de trabajo; el resto de comidas se ha organizado con antelación."],
    ["Describe cómo ha sido tu rendimiento desde la última actualización.", "DEMO: rendimiento estable en sentadilla, banca y peso muerto. Cuatro entrenamientos semanales."],
    ["¿Cómo ha sido la calidad de tu descanso esta semana? Indica el número promedio de horas de sueño.", "DEMO: 7,5 horas de media; calidad 4 de 5."],
    ["¿Cómo ha sido el nivel de estrés y la gestión del mismo durante esta semana?", "DEMO: estrés 2 de 5, algo mayor los días de trabajo."],
    ["¿Has tenido algún problema a destacar en relación con la nutrición? En caso afirmativo indica cuál, por ejemplo, estreñimiento, problemas gastrointestinales, etc.", "DEMO: molestias leves puntuales después de una comida fuera de casa."],
    ["¿Hay algo importante a destacar en las próximas semanas? Como por ejemplo un viaje, una competición, un entreno importante o alguna situación excepcional. Indica el hecho y el transcurso de tiempo donde va a ocurrir.", "DEMO: competición ficticia el 11/12/2026, viaje el día anterior y alojamiento con cocina."],
    ["Origen de los datos", `SIMULACIÓN FICTICIA ${DEMO}, creada para comprobar la interfaz. No es una revisión real.`],
  ];
  const revisionRows = reviewAnswers.map(([question, answer]) => [`[DEMO] ${a.displayName}`, start, USER, question, answer]);
  const version = a.tables.find((t) => t.title === "PlanVersions")!.ownRows.map((r) => r.values).filter((r) => r[7]?.startsWith("{")).sort((x, y) => y[4].localeCompare(x[4]))[0];
  if (!version) throw new Error("An existing published nutrition snapshot is required");
  const base: NutritionPlanFull = JSON.parse(version[7]);
  if (normal(base.athleteUsername) !== USER) throw new Error("Nutrition plan ownership mismatch");
  const totals = calculatePlanTotals(base);
  const nutrients = nutrientTargetsSchema.parse({ ...totals, waterLiters: 3 });
  const plan = makingWeightPlanSchema.parse({
    ...emptyMakingWeightPlan(competitionId), sport: "Powerlifting", federation: "DEMO · reglamento de ejemplo", category: "Open · hasta 74 kg", recoveryHours: 2,
    travelDate: "2026-12-10", accommodation: "apartment", kitchen: true, sauna: false, supermarket: true, bathtub: true,
    logistics: "SIMULACIÓN: llegada la tarde anterior, apartamento con cocina y supermercado cercano. Las disponibilidades no activan ninguna pauta.",
    startDate: start, startWeightKg: 76, weekBeforeWeightKg: 75.1, plannedWeeklyLossPercent: 0.6,
    nutritionPlanId: base.id, nutritionSnapshot: { planId: base.id, name: base.name, version: Number(version[3]), capturedAt: createdAt, nutrients },
    activeScenarioId: `${DEMO}-normal`,
    scenarios: [
      { id: `${DEMO}-normal`, name: "DEMO · Evolución prevista", startsOn: start, endsOn: weighIn, trigger: "Ejemplo: tendencia descendente con pequeñas oscilaciones y buena tolerancia.", action: "Ejemplo de revisión manual del seguimiento y del plan existente.", recovery: "Ejemplo: revisar la planificación posterior al pesaje con el nutricionista.", athleteInstructions: "SIMULACIÓN: este escenario está activo para probar la vista del atleta. Consulta tu plan nutricional, registra los datos diarios y deja vacío el peso que no hayas podido medir. Estos datos no representan una pauta nueva.", nutritionPlanId: base.id, nutrients },
      { id: `${DEMO}-review`, name: "DEMO · Revisar un estancamiento", trigger: "Ejemplo: varios registros sin descenso o dudas sobre las condiciones de medición.", action: "Revisar la tendencia, el cumplimiento y las mediciones antes de decidir cambios. Activación manual.", athleteInstructions: "SIMULACIÓN: contactar con el nutricionista para revisar la evolución.", nutrients },
      { id: `${DEMO}-travel`, name: "DEMO · Cambio de alojamiento", trigger: "Ejemplo: el alojamiento finalmente no dispone de cocina.", action: "Preparar una alternativa del plan con alimentos disponibles en destino.", athleteInstructions: "SIMULACIÓN: confirmar el equipamiento disponible con el nutricionista.", nutrients },
    ],
    recipes: [
      { id: `${DEMO}-recipe-1`, name: "DEMO · Bol de yogur, avena y fruta", scenarioId: "", ingredients: "Ejemplo visual: yogur 200 g, avena 50 g y plátano 100 g.", preparation: "Mezclar el yogur con la avena y añadir la fruta troceada. Receta ficticia para probar la tarjeta.", shared: true },
      { id: `${DEMO}-recipe-2`, name: "DEMO · Arroz con pollo", scenarioId: `${DEMO}-normal`, ingredients: "Ejemplo visual: arroz cocido 200 g, pollo 150 g y verduras 150 g.", preparation: "Cocinar los ingredientes y servir juntos. Ejemplo de receta visible solo con este escenario activo.", shared: true },
    ],
    privateNotes: `DATOS FICTICIOS ${DEMO}. Solo pruebas de interfaz en @user. Ninguna intervención de pérdida de agua ni cambio de dieta real. El plan nutricional existente se conserva íntegro.`,
  });
  const writes = [
    { ...a.tables[0], rows: peakRows },
    { ...a.tables[1], rows: revisionRows },
    { ...a.tables.find((t) => t.title === "MakingWeight")!, rows: [[JSON.stringify([USER, competitionId]), USER, competitionId, JSON.stringify(plan), createdAt, DEMO]] },
  ].map(({ spreadsheetId, title, sheetId, rows }) => ({ spreadsheetId, title, sheetId, rows }));
  const manifest: Manifest = { demo: DEMO, username: USER, createdAt, auditPath, calendarId: a.calendarId, events, writes, competitionId, existingNutritionPlanId: base.id };
  await fs.writeFile(path.join(ROOT, "manifest.json"), JSON.stringify(manifest, null, 2), { flag: "wx" });
  console.log(JSON.stringify({ prepared: true, competition: name, date: weighIn, days: peakRows.length, titan: peakRows.filter((r) => r[4] === "titan").length, diablo: peakRows.filter((r) => r[4] === "diablo").length, revisionAnswers: revisionRows.length, existingNutritionPlan: base.name, nutrients, manifest: path.join(ROOT, "manifest.json"), productionWrites: 0 }, null, 2));
}

async function main() {
  if (process.argv.includes("--prepare")) return prepare();
  loadEnvConfig(process.cwd());
  const env = getEnv();
  const auth = getGoogleAuth(["https://www.googleapis.com/auth/spreadsheets", "https://www.googleapis.com/auth/drive.readonly", "https://www.googleapis.com/auth/calendar"]);
  const sheets = google.sheets({ version: "v4", auth });
  const drive = google.drive({ version: "v3", auth });
  const calendar = google.calendar({ version: "v3", auth });
  const calendarId = env.GOOGLE_COMPETITIONS_CALENDAR_ID;
  if (!calendarId) throw new Error("Explicit competition calendar required");
  async function resolve(name: string) {
    const result = await drive.files.list({ q: `name='${name.replace(/'/g, "\\'")}' and mimeType='application/vnd.google-apps.spreadsheet' and trashed=false`, fields: "files(id)", pageSize: 100, supportsAllDrives: true, includeItemsFromAllDrives: true });
    if (result.data.files?.length !== 1 || !result.data.files[0].id) throw new Error(`Ambiguous or missing spreadsheet: ${name}`);
    return result.data.files[0].id;
  }
  async function table(spreadsheetId: string, preferred?: string, width = "ZZ"): Promise<Table> {
    const meta = await sheets.spreadsheets.get({ spreadsheetId, fields: "sheets.properties" });
    const tabs = meta.data.sheets ?? [];
    const tab = preferred ? tabs.find((t) => t.properties?.title === preferred) : tabs[0];
    if (!tab?.properties?.title || tab.properties.sheetId == null) throw new Error(`Missing worksheet: ${preferred}`);
    const title = tab.properties.title;
    const response = await sheets.spreadsheets.values.get({ spreadsheetId, range: `${quote(title)}!A1:${width}`, valueRenderOption: "FORMULA" });
    return { spreadsheetId, title, sheetId: tab.properties.sheetId, rows: (response.data.values ?? []) as string[][] };
  }
  if (process.argv.includes("--inspect-peak")) {
    const id = env.GOOGLE_PEAK_MODE_SPREADSHEET_ID || await resolve(env.GOOGLE_PEAK_MODE_SHEET_NAME);
    const meta = await sheets.spreadsheets.get({ spreadsheetId: id, fields: "sheets.properties" });
    console.log(JSON.stringify({ configuredTab: env.GOOGLE_PEAK_MODE_WORKSHEET_NAME, tabs: meta.data.sheets?.map((t) => t.properties) }));
    const t = await table(id, env.GOOGLE_PEAK_MODE_WORKSHEET_NAME, "T");
    console.log(JSON.stringify({ rows: t.rows.length, widths: t.rows.map((r) => r.length), firstColumn: t.rows.slice(0, 15).map((r) => String(r[0] ?? "").slice(0, 120)) }));
    return;
  }
  if (process.argv.includes("--apply") || process.argv.includes("--verify")) {
    const manifest: Manifest = JSON.parse(await fs.readFile(path.join(ROOT, "manifest.json"), "utf8"));
    const baseline: Audit = JSON.parse(await fs.readFile(manifest.auditPath, "utf8"));
    if (manifest.username !== USER || manifest.demo !== DEMO || baseline.username !== USER || manifest.calendarId !== calendarId) throw new Error("Identity or calendar guard failed");
    const userTable = await table(await resolve(env.GOOGLE_USERS_SHEET_NAME));
    if (hash(userTable.rows) !== baseline.usersDigest) throw new Error("Users changed since backup; re-audit required");
    const dateOnly = (value: unknown) => typeof value === "number" ? new Date(Date.UTC(1899, 11, 30) + value * 86400000).toISOString().slice(0, 10) : String(value ?? "");
    const key = (index: number, row: Cell[]) => index === 0 ? `${normal(row[3])}|${dateOnly(row[1])}` : index === 1 ? `${normal(row[2])}|${dateOnly(row[1])}|${row[3]}` : `${normal(row[1])}|${row[2]}`;
    const owner = (index: number, row: Cell[]) => normal(row[index === 0 ? 3 : index === 1 ? 2 : 1]);
    async function readAndCheck() {
      const current = await Promise.all(baseline.tables.map(async (t, index) => {
        const width = index === 0 ? "T" : index === 1 ? "E" : "ZZ";
        const result = await sheets.spreadsheets.values.get({ spreadsheetId: t.spreadsheetId, range: `${quote(t.title)}!A1:${width}`, valueRenderOption: "FORMULA" });
        const rows: Cell[][] = result.data.values ?? [];
        for (const before of t.previousRows) if (hash(rows[before.row - 1]) !== before.hash) throw new Error(`Existing row changed in ${t.title}; stopped without restoring or overwriting it`);
        return rows;
      }));
      return current;
    }
    let current = await readAndCheck();
    const pending = manifest.writes.map((write, index) => {
      const before = baseline.tables.find((t) => t.title === write.title && t.spreadsheetId === write.spreadsheetId);
      if (!before || before.sheetId !== write.sheetId) throw new Error("Write destination not backed up");
      const rows = current[baseline.tables.indexOf(before)];
      return { write, rows: write.rows.filter((row) => {
        if (owner(index, row) !== USER) throw new Error("Refusing a row for another athlete");
        const existing = rows.slice(1).filter((r) => key(index, r) === key(index, row));
        if (existing.length > 1 || (existing.length === 1 && hash(existing[0]) !== hash(row))) throw new Error("Existing athlete record conflicts with demo; nothing will be overwritten");
        return existing.length === 0;
      }) };
    });
    const journal = async (item: unknown) => fs.appendFile(path.join(ROOT, "journal.jsonl"), `${JSON.stringify({ at: new Date().toISOString(), item })}\n`);
    const matchesEvent = (actual: calendar_v3.Schema$Event, expected: calendar_v3.Schema$Event) => actual.id === expected.id && actual.summary === expected.summary && actual.start?.date === expected.start?.date && actual.end?.date === expected.end?.date && actual.description === expected.description && actual.location === expected.location && actual.extendedProperties?.private?.matUsername === USER && Object.entries(expected.extendedProperties!.private!).every(([k, v]) => actual.extendedProperties?.private?.[k] === v);
    const foundEvents: Array<calendar_v3.Schema$Event | null> = [];
    for (const expected of manifest.events) {
      try {
        const response = await calendar.events.get({ calendarId, eventId: expected.id! });
        if (!matchesEvent(response.data, expected)) throw new Error("Demo event ID conflict; refusing overwrite");
        foundEvents.push(response.data);
      } catch (error) {
        if ((error as { code?: number }).code !== 404) throw error;
        foundEvents.push(null);
      }
    }
    if (process.argv.includes("--apply")) {
      for (let i = 0; i < manifest.events.length; i++) {
        if (foundEvents[i]) continue;
        const event = manifest.events[i];
        await calendar.events.insert({ calendarId, sendUpdates: "none", requestBody: event });
        await journal({ kind: "calendar-created", id: event.id, username: USER });
        console.log(`Created scoped demo calendar event ${i + 1}/3`);
      }
      for (const { write, rows } of pending) {
        if (!rows.length) continue;
        // Recheck all protected rows immediately before each append. No updates, clears or deletes.
        const fresh = await readAndCheck();
        const writeIndex = manifest.writes.indexOf(write);
        const tableIndex = baseline.tables.findIndex((t) => t.title === write.title && t.spreadsheetId === write.spreadsheetId);
        if (fresh[tableIndex].slice(1).some((r) => rows.some((row) => key(writeIndex, r) === key(writeIndex, row)))) throw new Error("A demo date was inserted concurrently; rerun verification before retrying");
        await sheets.spreadsheets.batchUpdate({ spreadsheetId: write.spreadsheetId, requestBody: { requests: [{ appendCells: {
          sheetId: write.sheetId, fields: "userEnteredValue", rows: rows.map((row) => ({ values: row.map((value) => ({ userEnteredValue: typeof value === "number" ? { numberValue: value } : { stringValue: value } })) })),
        } }] } });
        await journal({ kind: "rows-appended", title: write.title, count: rows.length, username: USER });
        console.log(`Appended ${rows.length} @user rows to ${write.title}`);
      }
      current = await readAndCheck();
    }
    for (let index = 0; index < manifest.writes.length; index++) {
      const write = manifest.writes[index];
      const tableIndex = baseline.tables.findIndex((t) => t.title === write.title && t.spreadsheetId === write.spreadsheetId);
      for (const row of write.rows) {
        const existing = current[tableIndex].filter((r) => key(index, r) === key(index, row));
        if (existing.length !== 1 || hash(existing[0]) !== hash(row)) throw new Error(`Demo not complete or changed in ${write.title}`);
      }
      const extra = current[tableIndex].slice(baseline.tables[tableIndex].rowCount);
      if (extra.some((r) => r.some((v) => String(v).trim()) && !write.rows.some((expected) => hash(expected) === hash(r)))) throw new Error(`Unexpected appended rows in ${write.title}; manual review required`);
    }
    for (const expected of manifest.events) {
      const actual = await calendar.events.get({ calendarId, eventId: expected.id! });
      if (!matchesEvent(actual.data, expected)) throw new Error("Event verification failed");
    }
    // Verify that the athlete's pre-existing calendar events were never edited.
    const unchangedFields = (event: calendar_v3.Schema$Event) => ({ summary: event.summary, start: event.start, end: event.end, description: event.description, location: event.location, private: event.extendedProperties?.private });
    for (const before of baseline.events) {
      const now = await calendar.events.get({ calendarId, eventId: before.id! });
      if (hash(unchangedFields(now.data)) !== hash(unchangedFields(before))) throw new Error("An existing calendar event changed; review required");
    }
    const verifiedUsers = await table(userTable.spreadsheetId, userTable.title);
    if (hash(verifiedUsers.rows) !== baseline.usersDigest) throw new Error("User accounts changed during seed; review required");
    const verification = { verifiedAt: new Date().toISOString(), username: USER, competitionId: manifest.competitionId, competitionDate: "2026-12-11", dailyRecords: manifest.writes[0].rows.length, titan: 14, diablo: 4, missingMorning: 3, missingNight: 2, reviewAnswers: manifest.writes[1].rows.length, protocols: 1, scenarios: 3, sharedRecipes: 2, priorRowsUnchanged: baseline.tables.reduce((sum, t) => sum + t.rowCount, 0), userAccountsUnchanged: true, existingCalendarEventsUnchanged: baseline.events.length, existingNutritionPlanId: manifest.existingNutritionPlanId };
    await fs.writeFile(path.join(ROOT, "verification.json"), JSON.stringify(verification, null, 2));
    console.log(JSON.stringify(verification, null, 2));
    return;
  }
  const userTable = await table(await resolve(env.GOOGLE_USERS_SHEET_NAME));
  const headers = userTable.rows[0].map((h) => normal(h));
  const userColumn = headers.findIndex((h) => ["usuario", "username", "telegram", "user"].includes(h));
  const nameColumn = headers.findIndex((h) => ["nombre", "name"].includes(h));
  if (userColumn < 0 || nameColumn < 0) throw new Error("Unknown user schema");
  const users = userTable.rows.slice(1).filter((r) => normal(r[userColumn]) === USER);
  if (users.length !== 1) throw new Error("Expected exactly one existing @user");
  const displayName = users[0][nameColumn];
  const peak = await table(env.GOOGLE_PEAK_MODE_SPREADSHEET_ID || await resolve(env.GOOGLE_PEAK_MODE_SHEET_NAME), env.GOOGLE_PEAK_MODE_WORKSHEET_NAME, "T");
  const revision = await table(await resolve(env.GOOGLE_REVISION_SHEET_NAME), env.GOOGLE_REVISION_WORKSHEET_NAME, "E");
  const nutritionId = env.GOOGLE_NUTRITION_MANAGEMENT_SPREADSHEET_ID;
  const nutrition = await Promise.all(["MakingWeight", "Plans", "Meals", "PlanFoods", "PlanVersions"].map((title) => table(nutritionId, title)));
  const events: calendar_v3.Schema$Event[] = [];
  let pageToken: string | undefined;
  do {
    const result = await calendar.events.list({ calendarId, privateExtendedProperty: [`matUsername=${USER}`], showDeleted: false, maxResults: 2500, pageToken });
    events.push(...(result.data.items ?? []));
    pageToken = result.data.nextPageToken ?? undefined;
  } while (pageToken);
  const ownPeak = peak.rows.slice(1).filter((r) => normal(r[3]) === USER);
  const ownRevision = revision.rows.slice(1).filter((r) => normal(r[2]) === USER);
  const ownPlans = nutrition[1].rows.slice(1).filter((r) => normal(r[1]) === USER);
  const planIds = new Set(ownPlans.map((r) => r[0]));
  const owned = (t: Table, r: string[]) => t.title === "MakingWeight" || t.title === "Plans" ? normal(r[1]) === USER : t.title === "PlanVersions" ? normal(r[2]) === USER : planIds.has(r[1]);
  await fs.mkdir(ROOT, { recursive: true });
  const audit = {
    demo: DEMO, username: USER, displayName, capturedAt: new Date().toISOString(), calendarId,
    usersDigest: hash(userTable.rows),
    tables: [peak, revision, ...nutrition].map((t) => ({
      spreadsheetId: t.spreadsheetId, title: t.title, sheetId: t.sheetId, header: t.rows[0], rowCount: t.rows.length,
      previousRows: t.rows.map((r, i) => ({ row: i + 1, hash: hash(r) })),
      ownRows: t.rows.map((r, i) => ({ row: i + 1, values: r })).filter(({ values: r, row }) => row > 1 && (t === peak ? normal(r[3]) === USER : t === revision ? normal(r[2]) === USER : owned(t, r))),
    })),
    events,
  };
  const auditPath = path.join(ROOT, `audit-${Date.now()}.json`);
  await fs.writeFile(auditPath, JSON.stringify(audit, null, 2), { flag: "wx" });
  console.log(JSON.stringify({ username: USER, displayName, backup: auditPath, peakHeader: peak.rows[0], peakRecords: ownPeak.map((r) => ({ date: r[1], mode: r[4], morning: r[5], night: r[6] })), revisionDates: [...new Set(ownRevision.map((r) => r[1]))], revisionQuestions: [...new Set(ownRevision.map((r) => r[3]))], plans: ownPlans.map((r) => ({ id: r[0], name: r[3], status: r[4], updatedAt: r[10] })), protocols: audit.tables[2].ownRows.map((r) => ({ competitionId: r.values[2] })), competitions: events.filter((e) => e.extendedProperties?.private?.matEventKind === "competition").map((e) => ({ id: e.id, name: e.summary, date: e.start?.date, weighIn: e.extendedProperties?.private?.matWeighInDate })), nutritionHeaders: nutrition.map((t) => ({ title: t.title, header: t.rows[0] })) }, null, 2));
}
main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Demo operation failed");
  process.exitCode = 1;
});
