import { NextResponse } from 'next/server';
import { AirtableError, ConfigError } from '@/lib/airtable';
import { queueCertificateEmail } from '@/lib/certificate/send';
import { certificateNumber, sealCertificate, type CertificateData } from '@/lib/certificate/token';
import { saveFeedback } from '@/lib/feedback/airtable';
import { feedbackAvailable } from '@/lib/feedback/gate';
import { affiliationOf, normalizeFeedback, validateFeedback } from '@/lib/feedback/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
// When everyone sends the form at the end of the launch, Airtable may ask us to slow down; give the
// retries room to finish.
export const maxDuration = 60;

const fail = (status: number, message: string, extra: object = {}) =>
  NextResponse.json({ ok: false, message, ...extra }, { status });

/**
 * Saves a participant's feedback and issues their Certificate of Participation: the answer goes to
 * Airtable, the certificate comes back as a link (shown and downloadable at once), and a copy is
 * emailed after the response.
 */
export async function POST(req: Request) {
  const raw = await req.text();
  if (raw.length > 20_000) return fail(413, 'Request too large.');
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return fail(400, 'Invalid request.');
  }

  if (!(await feedbackAvailable())) {
    return fail(403, 'Bubuksan ang feedback form sa araw ng paglulunsad. (The feedback form opens on the day of the launch.)');
  }

  const input = normalizeFeedback(body);
  const errors = validateFeedback(input);
  if (Object.keys(errors).length) {
    return fail(400, 'Pakisuri ang mga sagot na may marka (Please check the highlighted answers.)', { errors });
  }

  const cert: CertificateData = { no: certificateNumber(input.email, input.name), name: input.name, affiliation: affiliationOf(input) };
  const token = sealCertificate(cert);
  // Honeypot filled in → almost certainly a bot. Answer as usual, but store and send nothing.
  if (input.website) return NextResponse.json({ ok: true, ...cert, token, emailed: false });

  try {
    await saveFeedback(cert.no, input);
  } catch (e) {
    if (e instanceof ConfigError) {
      console.error('[feedback] configuration error:', e.message);
      return fail(503, 'Ang form ay hindi pa handa (The form is not configured yet. Please contact MWSS RO.)');
    }
    console.error('[feedback] Airtable error:', e instanceof AirtableError ? `${e.status} ${e.type}: ${e.message}` : e);
    return fail(502, 'Hindi naisumite ang form. Pakisubukang muli. (We could not save your answers. Please try again.)');
  }

  const emailed = queueCertificateEmail({ ...cert, email: input.email }, token, req);
  return NextResponse.json({ ok: true, ...cert, token, emailed });
}
