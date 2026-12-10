import 'server-only';
import { ATTENDEE_FIELDS, F, FIELD_SPECS } from './fields';
import type { Registration, SchemaStatus } from './types';

const API = 'https://api.airtable.com/v0';
export const DEFAULT_TABLE_NAME = 'WEP Official Launch';
// The WEP base and its "WEP Official Launch" table (the Consultative Meeting uses "BCG WEP" in the
// same base). These IDs are not secret, so they are built in; only the token has to be provided.
const DEFAULT_BASE_ID = 'appBTvrLNv8i0QLkX';
const DEFAULT_TABLE_ID = 'tbl5pLa2GQIMpxLZq';

/** Accepted names for the token, so a slightly different variable name in Vercel still works. */
export const TOKEN_ENV_NAMES = ['AIRTABLE_TOKEN', 'AIRTABLE_PAT', 'AIRTABLE_ACCESS_TOKEN', 'AIRTABLE_API_KEY'];

/** Reads the first non-empty variable, tolerating stray spaces or quotes pasted into Vercel. */
function readEnv(names: string[]) {
  for (const n of names) {
    const v = process.env[n]?.trim().replace(/^["']|["']$/g, '').trim();
    if (v) return { name: n, value: v };
  }
  return null;
}

export class AirtableError extends Error {
  constructor(
    public status: number,
    public type: string,
    message: string,
  ) {
    super(message);
  }
}

export class ConfigError extends Error {}

function config() {
  const token = readEnv(TOKEN_ENV_NAMES)?.value;
  const baseId = readEnv(['AIRTABLE_BASE_ID', 'AIRTABLE_BASE'])?.value ?? DEFAULT_BASE_ID;
  const table =
    readEnv(['AIRTABLE_TABLE_ID', 'AIRTABLE_TABLE_NAME', 'AIRTABLE_TABLE'])?.value ??
    (baseId === DEFAULT_BASE_ID ? DEFAULT_TABLE_ID : DEFAULT_TABLE_NAME);
  if (!token) throw new ConfigError('AIRTABLE_TOKEN is not set in this deployment.');
  return { token, baseId, table };
}

export interface ConnectionStatus {
  ok: boolean;
  tokenVariable: string | null;
  usingDefaultBase: boolean;
  problem?: string;
}

/** Checks the Airtable connection without exposing any secret values. */
export async function connectionStatus(): Promise<ConnectionStatus> {
  const tokenVar = readEnv(TOKEN_ENV_NAMES);
  const usingDefaultBase = !readEnv(['AIRTABLE_BASE_ID', 'AIRTABLE_BASE']);
  if (!tokenVar) {
    return {
      ok: false,
      tokenVariable: null,
      usingDefaultBase,
      problem: 'AIRTABLE_TOKEN is missing. Add it in Vercel → Settings → Environment Variables, then redeploy.',
    };
  }
  if (!tokenVar.value.startsWith('pat')) {
    return {
      ok: false,
      tokenVariable: tokenVar.name,
      usingDefaultBase,
      problem: `${tokenVar.name} does not look like an Airtable personal access token (it should start with "pat").`,
    };
  }
  try {
    const { baseId, table } = config();
    await request(`/${baseId}/${encodeURIComponent(table)}?pageSize=1`);
    return { ok: true, tokenVariable: tokenVar.name, usingDefaultBase };
  } catch (e) {
    const problem =
      e instanceof AirtableError
        ? e.status === 401
          ? 'Airtable rejected the token (it may be revoked or mistyped).'
          : e.status === 403 || e.status === 404
            ? 'The token cannot access the WEP base or table. Edit the token in Airtable and add the WEP base under "Access".'
            : `Airtable error ${e.status} ${e.type}.`
        : 'Could not reach Airtable.';
    return { ok: false, tokenVariable: tokenVar.name, usingDefaultBase, problem };
  }
}

/** The base everything lives in (the registrations and the feedback tables). */
export const airtableBaseId = () => config().baseId;

// Airtable allows 5 requests a second per base. When many people press Submit at once (the feedback
// form at the end of the launch), a request that is turned away waits and tries again.
const RETRY_AFTER_MS = [1000, 2500, 5000, 9000];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function request<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const { token } = config();
  let res: Response;
  for (let attempt = 0; ; attempt++) {
    res = await fetch(`${API}${path}`, {
      method: init.method ?? 'GET',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      cache: 'no-store',
    });
    if (res.status !== 429 || attempt >= RETRY_AFTER_MS.length) break;
    await sleep(RETRY_AFTER_MS[attempt] + Math.random() * 400);
  }
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const err = json.error as { type?: string; message?: string } | string | undefined;
    const type = typeof err === 'string' ? err : (err?.type ?? 'UNKNOWN');
    const message = typeof err === 'object' && err?.message ? err.message : `Airtable request failed (${res.status})`;
    throw new AirtableError(res.status, type, message);
  }
  return json as T;
}

// ---------------------------------------------------------------- schema

export interface MetaField {
  id: string;
  name: string;
  type: string;
}
export interface MetaTable {
  id: string;
  name: string;
  primaryFieldId: string;
  fields: MetaField[];
}

async function findTable() {
  const { baseId, table } = config();
  const { tables } = await request<{ tables: MetaTable[] }>(`/meta/bases/${baseId}/tables`);
  return tables.find((t) => t.id === table || t.name === table);
}

export async function getSchemaStatus(): Promise<SchemaStatus> {
  try {
    const t = await findTable();
    if (!t) return { ok: false, missing: FIELD_SPECS.map((f) => f.name) };
    const names = new Set(t.fields.map((f) => f.name));
    const missing = FIELD_SPECS.filter((f) => !names.has(f.name)).map((f) => f.name);
    return { ok: missing.length === 0, tableName: t.name, missing };
  } catch (e) {
    return { ok: true, missing: [], error: e instanceof Error ? e.message : String(e) };
  }
}

export interface SetupReport {
  tableId: string;
  tableName: string;
  createdTable: boolean;
  renamedPrimary?: string;
  createdFields: string[];
  typeMismatches: string[];
}

/**
 * Creates the registrations table (or any missing columns) in Airtable.
 * Safe to run repeatedly: existing columns and records are never changed,
 * except that Airtable's default primary column "Name" is renamed to "Reference No.".
 */
export async function ensureSchema(): Promise<SetupReport> {
  const { baseId, table } = config();
  const existing = await findTable();

  if (!existing) {
    const name = table.startsWith('tbl') ? DEFAULT_TABLE_NAME : table;
    const created = await request<MetaTable>(`/meta/bases/${baseId}/tables`, {
      method: 'POST',
      body: {
        name,
        description: 'Registrations from the Water Efficiency Program Official Launch form (MWSS RO).',
        fields: FIELD_SPECS,
      },
    });
    return {
      tableId: created.id,
      tableName: created.name,
      createdTable: true,
      createdFields: FIELD_SPECS.map((f) => f.name),
      typeMismatches: [],
    };
  }

  const byName = new Map(existing.fields.map((f) => [f.name, f]));
  const report: SetupReport = {
    tableId: existing.id,
    tableName: existing.name,
    createdTable: false,
    createdFields: [],
    typeMismatches: [],
  };

  const primary = existing.fields.find((f) => f.id === existing.primaryFieldId);
  if (!byName.has(F.ref) && primary?.name === 'Name' && primary.type === 'singleLineText') {
    await request(`/meta/bases/${baseId}/tables/${existing.id}/fields/${primary.id}`, {
      method: 'PATCH',
      body: { name: F.ref, description: FIELD_SPECS[0].description },
    });
    byName.set(F.ref, { ...primary, name: F.ref });
    report.renamedPrimary = `Name → ${F.ref}`;
  }

  for (const spec of FIELD_SPECS) {
    const found = byName.get(spec.name);
    if (found) {
      if (found.type !== spec.type) report.typeMismatches.push(`${spec.name} (is ${found.type}, expected ${spec.type})`);
      continue;
    }
    await request(`/meta/bases/${baseId}/tables/${existing.id}/fields`, { method: 'POST', body: spec });
    report.createdFields.push(spec.name);
  }
  return report;
}

// ---------------------------------------------------------------- records

type Fields = Record<string, unknown>;
interface AirtableRecord {
  id: string;
  createdTime: string;
  fields: Fields;
}

export const SELF_HEAL_ERRORS = new Set(['UNKNOWN_FIELD_NAME', 'TABLE_NOT_FOUND', 'NOT_FOUND', 'INVALID_PERMISSIONS_OR_MODEL_NOT_FOUND']);

/** Saves one registration. If the table or columns are missing, creates them once and retries. */
export async function createRegistration(fields: Fields): Promise<string> {
  const { baseId, table } = config();
  const insert = (tableKey: string) =>
    request<{ records: AirtableRecord[] }>(`/${baseId}/${encodeURIComponent(tableKey)}`, {
      method: 'POST',
      body: { records: [{ fields }], typecast: true },
    });
  try {
    return (await insert(table)).records[0].id;
  } catch (e) {
    if (!(e instanceof AirtableError) || !SELF_HEAL_ERRORS.has(e.type)) throw e;
    const report = await ensureSchema();
    return (await insert(report.tableId)).records[0].id;
  }
}

const str = (v: unknown) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');

function toRegistration(r: AirtableRecord): Registration {
  const f = r.fields;
  const attendees = ATTENDEE_FIELDS.map((a, i) => ({
    slot: (i + 1) as 1 | 2,
    name: str(f[a.name]),
    contact: str(f[a.contact]),
    gender: str(f[a.gender]),
    pwd: str(f[a.pwd]),
    attended: f[a.attended] === true,
    checkedInAt: str(f[a.checkedInAt]),
  })).filter((a) => a.name);
  return {
    id: r.id,
    ref: str(f[F.ref]),
    submittedAt: str(f[F.submittedAt]) || r.createdTime,
    consent: str(f[F.consent]),
    province: str(f[F.province]),
    city: str(f[F.city]),
    barangay: str(f[F.barangay]),
    hallAddress: str(f[F.hallAddress]),
    brgyContact: str(f[F.brgyContact]),
    brgyEmail: str(f[F.brgyEmail]),
    chairperson: str(f[F.chairperson]),
    focalPerson: str(f[F.focalPerson]),
    focalContact: str(f[F.focalContact]),
    focalEmail: str(f[F.focalEmail]),
    willAttend: str(f[F.willAttend]),
    // Registrations from before the Online option existed were all onsite (they have QR tickets).
    mode: str(f[F.willAttend]) === 'Yes' ? (str(f[F.mode]) === 'Online' ? 'Online' : 'Onsite') : '',
    onlineLinkSentAt: str(f[F.onlineLinkSentAt]),
    attendeeCount: typeof f[F.attendeeCount] === 'number' ? (f[F.attendeeCount] as number) : attendees.length,
    attendees,
  };
}

// ---------------------------------------------------------------- check-in desk

const RECORD_ID = /^rec[A-Za-z0-9]{14}$/;
// Reference numbers only ever contain A–Z, 0–9 and dashes; anything else never reaches the formula.
const SAFE_REF = /^[A-Z0-9-]{1,32}$/;

/** The registration with this exact reference number, or null if there is none. */
export async function findByRef(ref: string): Promise<Registration | null> {
  if (!SAFE_REF.test(ref)) return null;
  const { baseId, table } = config();
  const q = new URLSearchParams({ filterByFormula: `UPPER(TRIM({${F.ref}}))='${ref}'`, maxRecords: '1' });
  const page = await request<{ records: AirtableRecord[] }>(`/${baseId}/${encodeURIComponent(table)}?${q}`);
  return page.records[0] ? toRegistration(page.records[0]) : null;
}

/** One registration by its Airtable record ID (used when the desk finds a barangay by name). */
export async function findById(id: string): Promise<Registration | null> {
  if (!RECORD_ID.test(id)) return null;
  const { baseId, table } = config();
  try {
    return toRegistration(await request<AirtableRecord>(`/${baseId}/${encodeURIComponent(table)}/${id}`));
  } catch (e) {
    if (e instanceof AirtableError && e.status === 404) return null;
    throw e;
  }
}

/**
 * Ticks (or clears) "Attendee N Attended" and stamps "Attendee N Checked In At". If those columns
 * don't exist yet, creates them once and retries, the same way the form repairs the schema.
 */
export async function setAttendance(id: string, slot: 1 | 2, attended: boolean): Promise<Registration> {
  if (!RECORD_ID.test(id)) throw new AirtableError(404, 'NOT_FOUND', 'Unknown record.');
  const { baseId, table } = config();
  const cols = ATTENDEE_FIELDS[slot - 1];
  const patch = (tableKey: string) =>
    request<AirtableRecord>(`/${baseId}/${encodeURIComponent(tableKey)}/${id}`, {
      method: 'PATCH',
      body: { fields: { [cols.attended]: attended, [cols.checkedInAt]: attended ? new Date().toISOString() : null } },
    });
  try {
    return toRegistration(await patch(table));
  } catch (e) {
    if (!(e instanceof AirtableError) || !SELF_HEAL_ERRORS.has(e.type)) throw e;
    const report = await ensureSchema();
    return toRegistration(await patch(report.tableId));
  }
}

/** Every registration in the table, newest first. Blank rows (e.g. Airtable's starter rows) are skipped. */
export async function listRegistrations(): Promise<Registration[]> {
  const { baseId, table } = config();
  const out: Registration[] = [];
  let offset: string | undefined;
  do {
    const q = new URLSearchParams({ pageSize: '100' });
    if (offset) q.set('offset', offset);
    const page = await request<{ records: AirtableRecord[]; offset?: string }>(
      `/${baseId}/${encodeURIComponent(table)}?${q}`,
    );
    for (const rec of page.records) {
      const reg = toRegistration(rec);
      if (reg.ref || reg.barangay) out.push(reg);
    }
    offset = page.offset;
  } while (offset);
  return out.sort((a, b) => (a.submittedAt < b.submittedAt ? 1 : -1));
}

// ---------------------------------------------------------------- onsite seats and the online link

/**
 * How many people are registered to attend onsite: attendees of every barangay that said Yes and did
 * not choose Online (registrations from before the Online option count as onsite). Reads only the
 * columns it needs.
 */
export async function countOnsitePeople(): Promise<number> {
  const { baseId, table } = config();
  const count = async (formula: string) => {
    let total = 0;
    let offset: string | undefined;
    do {
      const q = new URLSearchParams({ pageSize: '100', filterByFormula: formula });
      q.append('fields[]', F.attendeeCount);
      q.append('fields[]', F.a1Name);
      q.append('fields[]', F.a2Name);
      if (offset) q.set('offset', offset);
      const page = await request<{ records: AirtableRecord[]; offset?: string }>(`/${baseId}/${encodeURIComponent(table)}?${q}`);
      for (const r of page.records) {
        const n = r.fields[F.attendeeCount];
        total += typeof n === 'number' ? n : [r.fields[F.a1Name], r.fields[F.a2Name]].filter(Boolean).length;
      }
      offset = page.offset;
    } while (offset);
    return total;
  };
  try {
    return await count(`AND({${F.willAttend}}='Yes', {${F.mode}}!='Online')`);
  } catch (e) {
    // Before the first registration with the new column, the formula can't name it: everyone is onsite.
    if (e instanceof AirtableError && (e.status === 422 || SELF_HEAL_ERRORS.has(e.type))) return count(`{${F.willAttend}}='Yes'`);
    throw e;
  }
}

/** Notes that the online link was emailed to this barangay. */
export async function markOnlineLinkSent(id: string, at = new Date().toISOString()) {
  if (!RECORD_ID.test(id)) return;
  const { baseId, table } = config();
  const patch = (tableKey: string) =>
    request(`/${baseId}/${encodeURIComponent(tableKey)}/${id}`, { method: 'PATCH', body: { fields: { [F.onlineLinkSentAt]: at } } });
  try {
    await patch(table);
  } catch (e) {
    if (!(e instanceof AirtableError) || !SELF_HEAL_ERRORS.has(e.type)) throw e;
    const report = await ensureSchema();
    await patch(report.tableId);
  }
}
