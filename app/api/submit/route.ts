import { randomInt } from 'node:crypto';
import { NextResponse } from 'next/server';
import { AirtableError, ConfigError, createRegistration } from '@/lib/airtable';
import { provinceOf } from '@/lib/config';
import { queueConfirmationEmail } from '@/lib/email/send';
import { ATTENDEE_FIELDS, F } from '@/lib/fields';
import { forgetOnsiteStatus, getSettings, onsiteStatus } from '@/lib/settings';
import { REF_ALPHABET, REF_CODE_LENGTH, REF_PREFIX } from '@/lib/ticket';
import { attendeeIsBlank, MSG, normalizeInput, validateAll } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function makeRef() {
  let s = '';
  for (let i = 0; i < REF_CODE_LENGTH; i++) s += REF_ALPHABET[randomInt(REF_ALPHABET.length)];
  return `${REF_PREFIX}-${s}`;
}

const fail = (status: number, message: string, extra: object = {}) =>
  NextResponse.json({ ok: false, message, ...extra }, { status });

export async function POST(req: Request) {
  const raw = await req.text();
  if (raw.length > 20_000) return fail(413, 'Request too large.');

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return fail(400, 'Invalid request.');
  }

  const input = normalizeInput(body);
  // Honeypot filled in → almost certainly a bot. Pretend it worked and store nothing.
  if (input.website) return NextResponse.json({ ok: true, ref: makeRef() });

  const errors = validateAll(input);
  if (Object.keys(errors).length) {
    return fail(400, 'Pakisuri ang mga sagot na may marka (Please check the highlighted answers.)', { errors });
  }

  const attendees =
    input.willAttend === 'Yes' ? input.attendees.filter((a, i) => i === 0 || !attendeeIsBlank(a)) : [];
  const ref = makeRef();
  const onsite = input.willAttend === 'Yes' && input.mode === 'Onsite';

  // The onsite limit set in the dashboard: count again now, so the last seats aren't given twice.
  let onlineLink = '';
  try {
    if (onsite) {
      const status = await onsiteStatus(true);
      if (status.left !== null && attendees.length > status.left) {
        const message =
          status.left === 0
            ? MSG.onsiteFull
            : `${status.left} na lamang ang natitirang upuan onsite. (Only ${status.left} onsite seat${status.left === 1 ? ' is' : 's are'} left.)`;
        return fail(409, message, { errors: { mode: message }, onsite: { limit: status.limit, left: status.left, full: status.full } });
      }
    } else if (input.willAttend === 'Yes') {
      onlineLink = (await getSettings()).onlineLink;
    }
  } catch (e) {
    if (e instanceof ConfigError) {
      console.error('[submit] configuration error:', e.message);
      return fail(503, 'Ang form ay hindi pa handa (The form is not configured yet. Please contact MWSS RO.)');
    }
    console.error('[submit] could not check onsite seats:', e instanceof AirtableError ? `${e.status} ${e.type}: ${e.message}` : e);
    return fail(502, 'Hindi naisumite ang form. Pakisubukang muli. (We could not save your response. Please try again.)');
  }

  const fields: Record<string, string | number> = {
    [F.ref]: ref,
    [F.submittedAt]: new Date().toISOString(),
    [F.consent]: 'Agree',
    [F.province]: provinceOf(input.city),
    [F.city]: input.city,
    [F.barangay]: input.barangay,
    [F.hallAddress]: input.hallAddress,
    [F.brgyContact]: input.brgyContact,
    [F.brgyEmail]: input.brgyEmail,
    [F.chairperson]: input.chairperson,
    [F.focalPerson]: input.focalPerson,
    [F.focalContact]: input.focalContact,
    [F.focalEmail]: input.focalEmail,
    [F.willAttend]: input.willAttend,
    [F.mode]: input.willAttend === 'Yes' ? input.mode : '',
    [F.attendeeCount]: attendees.length,
  };
  attendees.forEach((a, i) => {
    const k = ATTENDEE_FIELDS[i];
    fields[k.name] = a.name;
    fields[k.contact] = a.contact;
    fields[k.gender] = a.gender;
    fields[k.pwd] = a.pwd;
  });
  for (const k of Object.keys(fields)) if (fields[k] === '') delete fields[k];

  try {
    await createRegistration(fields);
    if (onsite) forgetOnsiteStatus();
    // The confirmation (with each attendee's QR ticket) also goes out by email, after this response,
    // so it never holds up or fails the registration.
    const emailed = queueConfirmationEmail(
      {
        ref,
        barangay: input.barangay,
        city: input.city,
        focalPerson: input.focalPerson,
        focalEmail: input.focalEmail,
        brgyEmail: input.brgyEmail,
        willAttend: input.willAttend,
        mode: input.mode,
        onlineLink,
        attendees: attendees.map((a, i) => ({ slot: (i + 1) as 1 | 2, name: a.name })),
      },
      req,
    );
    return NextResponse.json({ ok: true, ref, emailed, mode: input.mode, onlineLink });
  } catch (e) {
    if (e instanceof ConfigError) {
      console.error('[submit] configuration error:', e.message);
      return fail(503, 'Ang form ay hindi pa handa (The form is not configured yet. Please contact MWSS RO.)');
    }
    console.error('[submit] Airtable error:', e instanceof AirtableError ? `${e.status} ${e.type}: ${e.message}` : e);
    return fail(502, 'Hindi naisumite ang form. Pakisubukang muli. (We could not save your response. Please try again.)');
  }
}
