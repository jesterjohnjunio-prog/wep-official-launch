import { NextResponse } from 'next/server';
import { isAuthenticated } from '@/lib/auth';
import { certificateFileName, certificateImage, certificatePdf, certificateSvg } from '@/lib/certificate/render';
import { previewCertificateEmail } from '@/lib/certificate/send';
import { openCertificate, type CertificateData } from '@/lib/certificate/token';
import { siteUrl } from '@/lib/email/send';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const SAMPLE: CertificateData = { no: 'WEP-OL-COP-7KQ3MX2A', name: 'Juan Dela Cruz', affiliation: 'Barangay Blue Ridge B, Quezon City' };

/**
 * A participant's certificate: /api/certificate/<link token> downloads the PDF, ?view=png downloads it
 * as a picture, ?view=svg returns the on-screen preview, ?view=pdf opens the PDF in the browser. The
 * token comes from the feedback form (lib/certificate/token.ts), so nothing is looked up. Organizers
 * signed in to the dashboard can open /api/certificate/sample (with ?name=…&affiliation=…) to see how
 * a certificate comes out, and /api/certificate/sample?view=email for the email that delivers it.
 */
export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const url = new URL(req.url);
  let d: CertificateData | null;
  if (token === 'sample') {
    if (!(await isAuthenticated()) && process.env.NODE_ENV === 'production') {
      return NextResponse.json({ message: 'Sign in to the dashboard first.' }, { status: 401 });
    }
    d = {
      ...SAMPLE,
      name: url.searchParams.get('name')?.slice(0, 80) || SAMPLE.name,
      affiliation: url.searchParams.get('affiliation')?.slice(0, 120) ?? SAMPLE.affiliation,
    };
  } else {
    d = openCertificate(token);
  }
  if (!d) return NextResponse.json({ message: 'This certificate link is not valid.' }, { status: 404 });

  const headers = { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex' };
  // filename* carries ñ and other accents; the plain one is a fallback for old browsers
  const disposition = (how: 'inline' | 'attachment', name: string) =>
    `${how}; filename="${name.replace(/[^\x20-\x7e]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(name)}`;
  const view = url.searchParams.get('view');
  if (view === 'email' && token === 'sample') {
    // the email a participant gets, for organizers to check
    const { html } = await previewCertificateEmail({ ...d, email: 'participant@example.com' }, siteUrl(req));
    return new NextResponse(html, { headers: { ...headers, 'Content-Type': 'text/html; charset=utf-8' } });
  }
  if (view === 'svg') {
    return new NextResponse(certificateSvg(d), {
      headers: {
        ...headers,
        'Content-Type': 'image/svg+xml; charset=utf-8',
        'Content-Security-Policy': "default-src 'none'; img-src data:; style-src 'unsafe-inline'",
      },
    });
  }
  if (view === 'png') {
    const png = await certificateImage(d, 'png');
    return new NextResponse(new Uint8Array(png), {
      headers: { ...headers, 'Content-Type': 'image/png', 'Content-Disposition': disposition('attachment', certificateFileName(d, 'png')) },
    });
  }
  const pdf = await certificatePdf(d);
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      ...headers,
      'Content-Type': 'application/pdf',
      'Content-Disposition': disposition(view === 'pdf' ? 'inline' : 'attachment', certificateFileName(d)),
    },
  });
}
