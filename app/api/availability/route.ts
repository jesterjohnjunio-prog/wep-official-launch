import { NextResponse } from 'next/server';
import { getSettings, onsiteStatus } from '@/lib/settings';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * For the registration form: whether onsite seats are left (when the organizers set a limit) and
 * whether the online link is ready. Nothing private. If Airtable can't be reached, the form simply
 * offers both choices and /api/submit checks the limit again.
 */
export async function GET() {
  try {
    const [onsite, settings] = await Promise.all([onsiteStatus(), getSettings()]);
    return NextResponse.json(
      { onsite: { limit: onsite.limit, left: onsite.left, full: onsite.full }, onlineLinkReady: Boolean(settings.onlineLink) },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (e) {
    console.error('[availability]', e);
    return NextResponse.json({ onsite: null, onlineLinkReady: false }, { headers: { 'Cache-Control': 'no-store' } });
  }
}
