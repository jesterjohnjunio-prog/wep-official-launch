import 'server-only';
import { airtableBaseId, AirtableError, request, SELF_HEAL_ERRORS, type MetaTable } from '../airtable';
import { ALL_CITIES, GENDERS } from '../config';
import type { FieldSpec } from '../fields';
import {
  BASELINE_BILLS,
  FEEDBACK,
  OPEN_QUESTIONS,
  PARTICIPANT_TYPES,
  PLANNED_INITIATIVES,
  RATINGS,
  SUPPORT_NEEDED,
  WILL_JOIN,
} from './questions';
import { affiliationOf, type FeedbackInput } from './validation';

// The feedback answers live in their own table, "WEP Official Launch Feedback", in the same Airtable
// base as the registrations. It is created (or completed) automatically the first time it is needed.
// One row per participant: answering again with the same name and email updates that row.

/** Airtable column names. Renaming a column in Airtable requires renaming it here too. */
export const FB = {
  no: 'Certificate No.',
  submittedAt: 'Submitted At',
  name: 'Full Name',
  email: 'Email',
  type: 'Participant Type',
  affiliation: 'Affiliation',
  city: 'City/Municipality',
  barangay: 'Barangay',
  organization: 'Organization',
  gender: 'Gender',
  willJoin: 'Will Join WEP',
  bills: 'Baseline Water Bills (Jan–Dec 2026)',
  plans: 'Planned Initiatives',
  support: 'Support Needed',
  consent: 'Data Privacy Consent',
  emailedAt: 'Certificate Emailed At',
  emailError: 'Certificate Email Error',
} as const;

const tableKey = () => process.env.AIRTABLE_FEEDBACK_TABLE?.trim() || FEEDBACK.tableName;

const choices = (list: readonly { value: string }[] | readonly string[]) => ({
  choices: list.map((o) => ({ name: typeof o === 'string' ? o : o.value })),
});
const PH_TIME = { dateFormat: { name: 'local' }, timeFormat: { name: '12hour' }, timeZone: 'Asia/Manila' };

/** Table schema, in column order. The first entry is the primary field. */
export const FEEDBACK_FIELDS: FieldSpec[] = [
  { name: FB.no, type: 'singleLineText', description: 'Certificate of Participation number (one per participant: same name and email, same number).' },
  { name: FB.submittedAt, type: 'dateTime', description: 'When the feedback was last sent (Philippine time).', options: PH_TIME },
  { name: FB.name, type: 'singleLineText', description: 'As printed on the certificate.' },
  { name: FB.email, type: 'email', description: 'Where the certificate was sent.' },
  { name: FB.type, type: 'singleSelect', options: choices(PARTICIPANT_TYPES) },
  { name: FB.affiliation, type: 'singleLineText', description: 'As printed on the certificate ("of …").' },
  { name: FB.city, type: 'singleSelect', options: choices(ALL_CITIES) },
  { name: FB.barangay, type: 'singleLineText' },
  { name: FB.organization, type: 'singleLineText' },
  { name: FB.gender, type: 'singleSelect', options: choices(GENDERS) },
  ...RATINGS.map((r): FieldSpec => ({
    name: r.column,
    type: 'rating',
    description: `${r.en} (1–5)`,
    options: { max: 5, icon: 'star', color: 'yellowBright' },
  })),
  { name: FB.willJoin, type: 'singleSelect', description: 'Barangays only.', options: choices(WILL_JOIN) },
  { name: FB.bills, type: 'singleSelect', description: 'Barangays only: water bills for the 2026 baseline.', options: choices(BASELINE_BILLS) },
  { name: FB.plans, type: 'multipleSelects', description: 'Barangays only.', options: choices(PLANNED_INITIATIVES) },
  { name: FB.support, type: 'multipleSelects', description: 'Barangays only.', options: choices(SUPPORT_NEEDED) },
  ...OPEN_QUESTIONS.map((q): FieldSpec => ({ name: q.column, type: 'multilineText', description: q.en })),
  { name: FB.consent, type: 'singleSelect', options: { choices: [{ name: 'Agree', color: 'greenLight2' }] } },
  { name: FB.emailedAt, type: 'dateTime', description: 'When the certificate email went out.', options: PH_TIME },
  { name: FB.emailError, type: 'singleLineText', description: 'Why the certificate email could not be sent, if it failed.' },
];

async function findTable() {
  const key = tableKey();
  const { tables } = await request<{ tables: MetaTable[] }>(`/meta/bases/${airtableBaseId()}/tables`);
  return tables.find((t) => t.id === key || t.name === key);
}

/** Creates the feedback table, or adds any missing columns. Existing columns and rows are left alone. */
export async function ensureFeedbackSchema() {
  const base = airtableBaseId();
  const existing = await findTable();
  if (!existing) {
    const key = tableKey();
    const created = await request<MetaTable>(`/meta/bases/${base}/tables`, {
      method: 'POST',
      body: {
        name: key.startsWith('tbl') ? FEEDBACK.tableName : key,
        description: 'Answers to the WEP Official Launch feedback form, and the Certificate of Participation each participant received.',
        fields: FEEDBACK_FIELDS,
      },
    });
    return { tableId: created.id, createdTable: true, createdFields: FEEDBACK_FIELDS.map((f) => f.name) };
  }
  const names = new Set(existing.fields.map((f) => f.name));
  const createdFields: string[] = [];
  for (const spec of FEEDBACK_FIELDS) {
    if (names.has(spec.name)) continue;
    await request(`/meta/bases/${base}/tables/${existing.id}/fields`, { method: 'POST', body: spec });
    createdFields.push(spec.name);
  }
  return { tableId: existing.id, createdTable: false, createdFields };
}

type Fields = Record<string, unknown>;

/** Adds or updates the participant's row, matched on the certificate number. */
async function upsert(fields: Fields) {
  const send = (table: string) =>
    request<{ records: { id: string }[] }>(`/${airtableBaseId()}/${encodeURIComponent(table)}`, {
      method: 'PATCH',
      body: { performUpsert: { fieldsToMergeOn: [FB.no] }, records: [{ fields }], typecast: true },
    });
  try {
    return (await send(tableKey())).records[0]?.id;
  } catch (e) {
    if (!(e instanceof AirtableError) || !SELF_HEAL_ERRORS.has(e.type)) throw e;
    const { tableId } = await ensureFeedbackSchema();
    return (await send(tableId)).records[0]?.id;
  }
}

/** Saves one participant's feedback. */
export async function saveFeedback(no: string, d: FeedbackInput) {
  const fields: Fields = {
    [FB.no]: no,
    [FB.submittedAt]: new Date().toISOString(),
    [FB.name]: d.name,
    [FB.email]: d.email,
    [FB.type]: d.type,
    [FB.affiliation]: affiliationOf(d),
    [FB.city]: d.city || null,
    [FB.barangay]: d.barangay,
    [FB.organization]: d.organization,
    [FB.gender]: d.gender,
    [FB.willJoin]: d.willJoin || null,
    [FB.bills]: d.bills || null,
    [FB.plans]: d.plans,
    [FB.support]: d.support,
    [FB.consent]: 'Agree',
    // a fresh answer clears the last email result; the new email fills it in again
    [FB.emailedAt]: null,
    [FB.emailError]: '',
  };
  for (const r of RATINGS) fields[r.column] = d.ratings[r.key] ?? null;
  for (const q of OPEN_QUESTIONS) fields[q.column] = d[q.key];
  return upsert(fields);
}

/** Records whether the certificate email went out. */
export async function recordCertificateEmail(no: string, result: { sentAt: string } | { error: string }) {
  await upsert({
    [FB.no]: no,
    ...('sentAt' in result ? { [FB.emailedAt]: result.sentAt, [FB.emailError]: '' } : { [FB.emailError]: result.error.slice(0, 250) }),
  });
}
