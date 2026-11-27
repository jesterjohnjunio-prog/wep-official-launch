import 'server-only';
import { after } from 'next/server';
import { describeEmailError, EmailNotConfigured, emailConfigured, readArt, senderFields, siteUrl, transport } from '../email/send';
import { recordCertificateEmail } from '../feedback/airtable';
import { renderCertificateEmail, type CertificateEmailData, type CertificateImage } from './email';
import { certificateFileName, certificateImage, certificatePdf } from './render';
import { sealCertificate } from './token';

const cid = (name: CertificateImage) => `${name}@wep-certificate`;

/** The certificate's own link, which keeps working (it carries the certificate, sealed). */
export const certificateLink = (url: string, token: string) => `${url}/api/certificate/${token}`;

async function images(d: CertificateEmailData) {
  return {
    lockup: { content: await readArt('lockup.png'), type: 'image/png', file: 'lockup.png' },
    wave: { content: await readArt('wave.png'), type: 'image/png', file: 'wave.png' },
    certificate: { content: await certificateImage(d, 'jpeg', 1100), type: 'image/jpeg', file: 'certificate-preview.jpg' },
  } satisfies Record<CertificateImage, { content: Buffer; type: string; file: string }>;
}

/** Sends the certificate (PDF attached, picture inline). Throws when the mail server refuses it. */
export async function sendCertificateEmail(d: CertificateEmailData, opts: { siteUrl: string; token?: string }) {
  if (!emailConfigured()) throw new EmailNotConfigured();
  const token = opts.token ?? sealCertificate(d);
  const [img, pdf] = await Promise.all([images(d), certificatePdf(d)]);
  const { subject, html, text } = renderCertificateEmail(d, {
    siteUrl: opts.siteUrl,
    link: certificateLink(opts.siteUrl, token),
    src: (n) => `cid:${cid(n)}`,
  });
  const info = await transport().sendMail({
    ...senderFields(),
    to: { name: d.name, address: d.email },
    subject,
    html,
    text,
    attachments: [
      ...Object.entries(img).map(([n, i]) => ({
        filename: i.file,
        content: i.content,
        contentType: i.type,
        cid: cid(n as CertificateImage),
        contentDisposition: 'inline' as const,
      })),
      { filename: certificateFileName(d), content: pdf, contentType: 'application/pdf' },
    ],
  });
  return { messageId: info.messageId as string | undefined };
}

/**
 * After a feedback answer is saved: email the certificate once the response has gone back to the
 * browser, then note in Airtable whether it went out. A mail problem never fails the feedback.
 * Returns whether an email was queued.
 */
export function queueCertificateEmail(d: CertificateEmailData, token: string, req: Request) {
  try {
    if (!emailConfigured()) return false;
    const url = siteUrl(req);
    after(async () => {
      let result: { sentAt: string } | { error: string };
      try {
        await sendCertificateEmail(d, { siteUrl: url, token });
        result = { sentAt: new Date().toISOString() };
        console.info(`[certificate] emailed ${d.no}`);
      } catch (e) {
        result = { error: describeEmailError(e) };
        console.error(`[certificate] could not email ${d.no}:`, result.error);
      }
      try {
        await recordCertificateEmail(d.no, result);
      } catch (e) {
        console.error(`[certificate] could not record the email result for ${d.no}:`, e);
      }
    });
    return true;
  } catch (e) {
    console.error(`[certificate] could not queue the email for ${d.no}:`, e);
    return false;
  }
}

/** HTML for an organizer's preview: the same email, with its images inlined. */
export async function previewCertificateEmail(d: CertificateEmailData, url: string) {
  const img = await images(d);
  return renderCertificateEmail(d, {
    siteUrl: url,
    link: certificateLink(url, sealCertificate(d)),
    src: (n) => `data:${img[n].type};base64,${img[n].content.toString('base64')}`,
  });
}
