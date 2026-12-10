import 'server-only';
import { airtableBaseId, AirtableError, countOnsitePeople, request, SELF_HEAL_ERRORS, type MetaTable } from './airtable';
import type { FieldSpec } from './fields';

// Settings organizers change from the dashboard, without a redeploy: the onsite limit and the online
// link. They live in a small "WEP Official Launch Settings" table in the same Airtable base (one row
// per setting), created the first time something is saved.

export const SETTINGS_TABLE = 'WEP Official Launch Settings';
const KEY = { onsiteLimit: 'Onsite Limit', onlineLink: 'Online Link' } as const;
const COL = { key: 'Setting', value: 'Value', updatedAt: 'Updated At' } as const;

const FIELDS: FieldSpec[] = [
  { name: COL.key, type: 'singleLineText', description: 'Which setting (managed from the dashboard).' },
  { name: COL.value, type: 'multilineText' },
  {
    name: COL.updatedAt,
    type: 'dateTime',
    options: { dateFormat: { name: 'local' }, timeFormat: { name: '12hour' }, timeZone: 'Asia/Manila' },
  },
];

export interface Settings {
  /** Most people who can register to attend onsite; null = no limit. */
  onsiteLimit: number | null;
  /** The meeting link for online attendees; empty until it is set. */
  onlineLink: string;
}

const DEFAULTS: Settings = { onsiteLimit: null, onlineLink: '' };

const tableKey = () => process.env.AIRTABLE_SETTINGS_TABLE?.trim() || SETTINGS_TABLE;

const parseLimit = (v: unknown) => {
  const n = typeof v === 'number' ? v : Number(String(v ?? '').trim());
  return String(v ?? '').trim() !== '' && Number.isInteger(n) && n >= 0 ? n : null;
};

// A short cache: the registration form asks on every visit, and Airtable allows 5 requests a second.
let cache: { at: number; value: Settings } | null = null;
const CACHE_MS = 15_000;

/** The current settings (defaults when none were saved yet). fresh skips the cache. */
export async function getSettings(fresh = false): Promise<Settings> {
  if (!fresh && cache && Date.now() - cache.at < CACHE_MS) return cache.value;
  let value = DEFAULTS;
  try {
    const page = await request<{ records: { fields: Record<string, unknown> }[] }>(
      `/${airtableBaseId()}/${encodeURIComponent(tableKey())}?pageSize=100`,
    );
    const get = (k: string) => page.records.find((r) => r.fields[COL.key] === k)?.fields[COL.value];
    value = {
      onsiteLimit: parseLimit(get(KEY.onsiteLimit)),
      onlineLink: typeof get(KEY.onlineLink) === 'string' ? (get(KEY.onlineLink) as string).trim() : '',
    };
  } catch (e) {
    // No settings table yet: nothing has been set.
    if (!(e instanceof AirtableError && (SELF_HEAL_ERRORS.has(e.type) || e.status === 404))) throw e;
  }
  cache = { at: Date.now(), value };
  return value;
}

async function ensureSettingsTable() {
  const key = tableKey();
  const { tables } = await request<{ tables: MetaTable[] }>(`/meta/bases/${airtableBaseId()}/tables`);
  const existing = tables.find((t) => t.id === key || t.name === key);
  if (existing) return existing.id;
  const created = await request<MetaTable>(`/meta/bases/${airtableBaseId()}/tables`, {
    method: 'POST',
    body: {
      name: key.startsWith('tbl') ? SETTINGS_TABLE : key,
      description: 'Settings for the WEP Official Launch site (onsite limit, online link). Change them from the dashboard.',
      fields: FIELDS,
    },
  });
  return created.id;
}

/** Saves one or both settings. */
export async function saveSettings(changes: Partial<Settings>) {
  const records: { fields: Record<string, string> }[] = [];
  const now = new Date().toISOString();
  if ('onsiteLimit' in changes) {
    records.push({ fields: { [COL.key]: KEY.onsiteLimit, [COL.value]: changes.onsiteLimit == null ? '' : String(changes.onsiteLimit), [COL.updatedAt]: now } });
  }
  if ('onlineLink' in changes) {
    records.push({ fields: { [COL.key]: KEY.onlineLink, [COL.value]: changes.onlineLink ?? '', [COL.updatedAt]: now } });
  }
  if (!records.length) return getSettings(true);
  const send = (table: string) =>
    request(`/${airtableBaseId()}/${encodeURIComponent(table)}`, {
      method: 'PATCH',
      body: { performUpsert: { fieldsToMergeOn: [COL.key] }, records, typecast: true },
    });
  try {
    await send(tableKey());
  } catch (e) {
    if (!(e instanceof AirtableError) || !(SELF_HEAL_ERRORS.has(e.type) || e.status === 404)) throw e;
    await send(await ensureSettingsTable());
  }
  cache = null;
  onsiteCache = null;
  return getSettings(true);
}

export interface OnsiteStatus {
  /** null = no limit set */
  limit: number | null;
  /** People registered onsite (only counted when a limit is set). */
  taken: number | null;
  /** Seats left; null = no limit. */
  left: number | null;
  full: boolean;
}

let onsiteCache: { at: number; value: OnsiteStatus } | null = null;

/** Onsite seats against the limit. fresh: count again now (when someone submits). */
export async function onsiteStatus(fresh = false): Promise<OnsiteStatus> {
  if (!fresh && onsiteCache && Date.now() - onsiteCache.at < CACHE_MS) return onsiteCache.value;
  const { onsiteLimit } = await getSettings(fresh);
  let value: OnsiteStatus = { limit: null, taken: null, left: null, full: false };
  if (onsiteLimit != null) {
    const taken = await countOnsitePeople();
    const left = Math.max(0, onsiteLimit - taken);
    value = { limit: onsiteLimit, taken, left, full: left === 0 };
  }
  onsiteCache = { at: Date.now(), value };
  return value;
}

/** Forget cached numbers (after a registration or a settings change). */
export function forgetOnsiteStatus() {
  onsiteCache = null;
}

/** A usable meeting link: http(s) only. */
export function cleanLink(v: unknown) {
  const s = typeof v === 'string' ? v.trim() : '';
  if (!s) return '';
  try {
    const u = new URL(s);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null;
  } catch {
    return null;
  }
}
