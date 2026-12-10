import { NextResponse } from 'next/server';
import { AirtableError, ConfigError } from '@/lib/airtable';
import { isAuthenticated, sameOrigin } from '@/lib/auth';
import { cleanLink, getSettings, onsiteStatus, saveSettings, type Settings } from '@/lib/settings';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const noStore = { 'Cache-Control': 'no-store' };
const json = (body: object, status = 200) => NextResponse.json(body, { status, headers: noStore });

function failure(e: unknown) {
  console.error('[settings]', e);
  const message =
    e instanceof ConfigError
      ? 'Airtable is not connected (AIRTABLE_TOKEN is missing in this deployment).'
      : e instanceof AirtableError
        ? `Airtable: ${e.message}`
        : 'Could not reach Airtable. Try again.';
  return json({ message }, 502);
}

/** Dashboard: the onsite limit, the online link, and where onsite registration stands. */
export async function GET() {
  if (!(await isAuthenticated())) return json({ message: 'Not signed in.' }, 401);
  try {
    const [settings, onsite] = await Promise.all([getSettings(true), onsiteStatus(true)]);
    return json({ settings, onsite });
  } catch (e) {
    return failure(e);
  }
}

/** Dashboard: change the onsite limit (a number, or empty for no limit) and/or the online link. */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return json({ message: 'Forbidden.' }, 403);
  if (!(await isAuthenticated())) return json({ message: 'Not signed in.' }, 401);
  const body = (await req.json().catch(() => ({}))) as { onsiteLimit?: unknown; onlineLink?: unknown };
  const changes: Partial<Settings> = {};
  if ('onsiteLimit' in body) {
    const raw = body.onsiteLimit;
    if (raw === null || raw === '') changes.onsiteLimit = null;
    else {
      const n = Number(raw);
      if (!Number.isInteger(n) || n < 0 || n > 100_000) return json({ message: 'The onsite limit must be a whole number (or empty for no limit).' }, 400);
      changes.onsiteLimit = n;
    }
  }
  if ('onlineLink' in body) {
    const link = cleanLink(body.onlineLink);
    if (link === null) return json({ message: 'The online link must be a full web address starting with https://' }, 400);
    changes.onlineLink = link;
  }
  try {
    const settings = await saveSettings(changes);
    return json({ ok: true, settings, onsite: await onsiteStatus(true) });
  } catch (e) {
    return failure(e);
  }
}
