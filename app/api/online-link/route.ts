import { NextResponse } from 'next/server';
import { AirtableError, ConfigError, listRegistrations, markOnlineLinkSent } from '@/lib/airtable';
import { isAuthenticated, sameOrigin } from '@/lib/auth';
import { confirmationDataFrom, describeEmailError, EmailNotConfigured, sendConfirmationEmail, siteUrl } from '@/lib/email/send';
import { getSettings } from '@/lib/settings';
import type { Registration } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const noStore = { 'Cache-Control': 'no-store' };
const json = (body: object, status = 200) => NextResponse.json(body, { status, headers: noStore });

/** Emails sent per request; the dashboard keeps calling until none are left. */
const BATCH = 12;

/** Online registrations that should get the link: not sent yet, or sent before `resendBefore`. */
const due = (rows: Registration[], resendBefore?: string) =>
  rows.filter(
    (r) =>
      r.willAttend === 'Yes' &&
      r.mode === 'Online' &&
      r.focalEmail &&
      (!r.onlineLinkSentAt || (resendBefore !== undefined && r.onlineLinkSentAt < resendBefore)),
  );

/**
 * Dashboard: email the online link to barangays attending online (the same confirmation email, with
 * the link and a "here is your link" heading). Body: { resendBefore?: ISO time } to send again to
 * those emailed before that time. Sends a batch per call and says how many are left.
 */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return json({ message: 'Forbidden.' }, 403);
  if (!(await isAuthenticated())) return json({ message: 'Not signed in.' }, 401);
  const body = (await req.json().catch(() => ({}))) as { resendBefore?: unknown };
  const resendBefore = typeof body.resendBefore === 'string' && !Number.isNaN(Date.parse(body.resendBefore)) ? new Date(body.resendBefore).toISOString() : undefined;

  try {
    const { onlineLink } = await getSettings(true);
    if (!onlineLink) return json({ message: 'Save the online link first.' }, 400);
    const pending = due(await listRegistrations(), resendBefore);
    const url = siteUrl(req);
    let sent = 0;
    const failed: { ref: string; barangay: string; message: string }[] = [];
    for (const r of pending.slice(0, BATCH)) {
      try {
        await sendConfirmationEmail({ ...confirmationDataFrom(r, onlineLink), linkNotice: true }, { siteUrl: url });
        await markOnlineLinkSent(r.id);
        sent++;
      } catch (e) {
        if (e instanceof EmailNotConfigured) return json({ message: e.message }, 503);
        if (e instanceof AirtableError || e instanceof ConfigError) throw e;
        failed.push({ ref: r.ref, barangay: r.barangay, message: describeEmailError(e) });
      }
    }
    return json({ ok: true, sent, failed, remaining: pending.length - sent });
  } catch (e) {
    console.error('[online-link]', e);
    const message =
      e instanceof ConfigError
        ? 'Airtable is not connected (AIRTABLE_TOKEN is missing in this deployment).'
        : e instanceof AirtableError
          ? `Airtable: ${e.message}`
          : 'Could not send the link. Try again.';
    return json({ message }, 502);
  }
}
