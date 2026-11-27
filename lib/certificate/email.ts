// The email a participant receives after the feedback form: their Certificate of Participation,
// attached as a PDF and shown as a picture, with download links. Same ocean-and-gold header as the
// registration email; plain tables with inline styles so it holds together in every mail app.
import { EVENT } from '../config';
import type { CertificateData } from './token';

export interface CertificateEmailData extends CertificateData {
  email: string;
}

export type CertificateImage = 'lockup' | 'wave' | 'certificate';

export interface CertificateRenderOptions {
  siteUrl: string;
  /** The certificate's own link (PDF); "?view=png" gives the picture. */
  link: string;
  /** Where each image comes from: "cid:…" in a sent email, a data: URL in a preview. */
  src: (image: CertificateImage) => string;
}

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const C = {
  page: '#e6f1f9',
  card: '#ffffff',
  soft: '#f2f8fc',
  line: '#d6e4ef',
  ocean: '#04407f',
  ocean6: '#0a5aa8',
  aqua: '#22b8e8',
  aqua3: '#5fd3f3',
  gold: '#fdc500',
  gold3: '#ffe27a',
  goldInk: '#2b1d00',
  ink: '#0b1f33',
  ink2: '#3c5065',
  ink3: '#62778c',
};
const FONT = "'Plus Jakarta Sans', 'Segoe UI', Roboto, 'Helvetica Neue', Helvetica, Arial, sans-serif";

export const certificateSubject = (d: Pick<CertificateData, 'no'>) =>
  `Sertipiko ng Paglahok (Certificate of Participation) · WEP Official Launch · ${d.no}`;

const label = (text: string) =>
  `<div style="font-family:${FONT};font-size:11px;line-height:15px;font-weight:bold;letter-spacing:1.5px;text-transform:uppercase;color:${C.ocean6};">${text}</div>`;

export function renderCertificateEmail(d: CertificateEmailData, o: CertificateRenderOptions) {
  const name = esc(d.name.trim());
  const no = esc(d.no);
  const pdf = esc(o.link);
  const png = esc(`${o.link}?view=png`);
  const site = esc(o.siteUrl);
  const siteLabel = esc(o.siteUrl.replace(/^https?:\/\//, ''));
  const preheader = `Salamat sa pagdalo at sa inyong feedback, ${d.name.trim()}. Naka-attach ang inyong Sertipiko ng Paglahok.`;

  const html = `<!doctype html>
<html lang="fil" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="X-UA-Compatible" content="IE=edge">
<meta name="x-apple-disable-message-reformatting">
<meta name="format-detection" content="telephone=no, date=no, address=no, email=no, url=no">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${esc(certificateSubject(d))}</title>
<!--[if mso]><noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript><![endif]-->
<link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;700;800&display=swap" rel="stylesheet">
<style>
  body { margin:0 !important; padding:0 !important; width:100% !important; background:${C.page}; }
  a { color:${C.ocean6}; }
  .btn:hover { opacity:.92; }
  @media (max-width: 520px) {
    .px { padding-left:20px !important; padding-right:20px !important; }
    .h1 { font-size:25px !important; line-height:30px !important; }
    .btn { display:block !important; margin:8px 0 !important; text-align:center !important; }
    .lockup { width:150px !important; height:auto !important; }
  }
</style>
</head>
<body style="margin:0;padding:0;background:${C.page};" bgcolor="${C.page}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;font-size:1px;line-height:1px;color:${C.page};">${esc(preheader)}${'&#8199;&#847; '.repeat(40)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.page}" style="background:${C.page};">
<tr><td align="center" style="padding:24px 10px 32px;">
<!--[if mso]><table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" align="center"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;margin:0 auto;">

  <!-- header -->
  <tr><td align="center" bgcolor="${C.ocean}" style="padding:26px 24px 0;border-radius:24px 24px 0 0;background:${C.ocean};background-image:radial-gradient(520px 220px at 50% -20%, rgba(253,197,0,.28), transparent 70%),linear-gradient(180deg,#0b6cbd 0%,${C.ocean} 55%,#03316a 100%);font-family:${FONT};">
    <img class="lockup" src="${o.src('lockup')}" width="170" height="157" alt="MWSS RO Water Efficiency Program" style="display:block;margin:0 auto;width:170px;height:157px;border:0;color:#ffffff;font-family:${FONT};font-size:18px;font-weight:bold;">
    <div style="padding-top:18px;">
      <span style="display:inline-block;padding:7px 16px;border-radius:999px;background:${C.gold};background-image:linear-gradient(110deg,#f5b800,${C.gold3} 45%,${C.gold});font-size:12px;line-height:16px;font-weight:800;letter-spacing:2.5px;text-transform:uppercase;color:${C.goldInk};">&#10022;&nbsp; Official Launch &nbsp;&#10022;</span>
    </div>
    <div style="padding-top:12px;font-size:14px;line-height:20px;font-weight:bold;color:${C.gold3};">Certificate of Participation</div>
    <img src="${o.src('wave')}" width="600" height="36" alt="" style="display:block;width:100%;max-width:600px;height:36px;border:0;margin-top:22px;">
  </td></tr>

  <!-- greeting -->
  <tr><td class="px" style="padding:12px 36px 4px;background:${C.card};font-family:${FONT};" bgcolor="${C.card}">
    <div style="font-size:15px;line-height:22px;color:${C.ocean6};font-weight:bold;">Magandang araw po, ${name}!</div>
    <h1 class="h1" style="margin:6px 0 0;font-size:28px;line-height:33px;font-weight:800;color:${C.ink};">Narito ang inyong Sertipiko ng Paglahok.</h1>
    <div style="padding-top:2px;font-size:16px;line-height:22px;color:${C.ink3};font-weight:bold;">Here is your Certificate of Participation.</div>
    <p style="margin:14px 0 0;font-size:15px;line-height:24px;color:${C.ink2};">Maraming salamat sa pagdalo sa ${esc(EVENT.titleFil)} at sa pagsagot sa aming feedback form. Naka-attach sa email na ito ang inyong sertipiko (PDF), handang i-print.<br><span style="color:${C.ink3};">Thank you for attending the ${esc(EVENT.title)} and for answering our feedback form. Your certificate is attached to this email as a print-ready PDF.</span></p>
  </td></tr>

  <!-- the certificate -->
  <tr><td class="px" style="padding:22px 28px 6px;background:${C.card};" bgcolor="${C.card}">
    <a href="${pdf}" target="_blank" style="display:block;text-decoration:none;border:0;">
      <img src="${o.src('certificate')}" width="544" alt="Certificate of Participation — ${name}" style="display:block;width:100%;max-width:544px;height:auto;margin:0 auto;border:1px solid ${C.line};border-radius:12px;">
    </a>
  </td></tr>

  <!-- buttons -->
  <tr><td class="px" align="center" style="padding:18px 28px 4px;background:${C.card};font-family:${FONT};" bgcolor="${C.card}">
    <a class="btn" href="${pdf}" target="_blank" style="display:inline-block;margin:6px;padding:14px 24px;border-radius:14px;background:${C.gold};background-image:linear-gradient(135deg,${C.gold3},${C.gold} 50%,#e9a800);color:${C.goldInk};font-family:${FONT};font-size:15px;line-height:20px;font-weight:bold;text-decoration:none;">I-download ang PDF</a>
    <a class="btn" href="${png}" target="_blank" style="display:inline-block;margin:6px;padding:12px 24px;border-radius:14px;border:2px solid ${C.ocean6};color:${C.ocean};font-family:${FONT};font-size:15px;line-height:20px;font-weight:bold;text-decoration:none;">I-save bilang larawan</a>
    <div style="padding-top:10px;font-size:13px;line-height:19px;color:${C.ink3};">Download the PDF, or save it as a picture (PNG). The links keep working, so you can come back to them any time.</div>
  </td></tr>

  <!-- summary -->
  <tr><td class="px" style="padding:24px 36px 32px;background:${C.card};font-family:${FONT};" bgcolor="${C.card}">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${C.soft};border-radius:14px;" bgcolor="${C.soft}">
      <tr><td style="padding:16px 18px;">
        ${label('Detalye ng sertipiko &middot; Certificate details')}
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:8px;font-family:${FONT};font-size:14px;line-height:21px;color:${C.ink2};">
          <tr><td width="38%" style="padding:3px 0;color:${C.ink3};">Certificate No.</td><td style="padding:3px 0;font-weight:bold;color:${C.ink};">${no}</td></tr>
          <tr><td style="padding:3px 0;color:${C.ink3};">Pangalan (Name)</td><td style="padding:3px 0;font-weight:bold;color:${C.ink};">${name}</td></tr>
          ${d.affiliation ? `<tr><td style="padding:3px 0;color:${C.ink3};">Mula sa (Of)</td><td style="padding:3px 0;font-weight:bold;color:${C.ink};">${esc(d.affiliation)}</td></tr>` : ''}
          <tr><td style="padding:3px 0;color:${C.ink3};">Petsa (Date)</td><td style="padding:3px 0;font-weight:bold;color:${C.ink};">${esc(EVENT.dateEn)}</td></tr>
        </table>
      </td></tr>
    </table>
    <p style="margin:14px 0 0;font-size:13px;line-height:20px;color:${C.ink3};">May mali sa pangalan? Sagutan muli ang feedback form gamit ang tamang pangalan. (Name misspelled? Just answer the feedback form again with the correct name.)</p>
  </td></tr>

  <!-- closing bar -->
  <tr><td height="6" style="height:6px;font-size:0;line-height:0;border-radius:0 0 24px 24px;background:${C.aqua};background-image:linear-gradient(90deg,${C.aqua3},${C.ocean6} 35%,${C.gold} 65%,${C.gold3});" bgcolor="${C.aqua}">&nbsp;</td></tr>

  <!-- footer -->
  <tr><td align="center" style="padding:24px 24px 0;font-family:${FONT};font-size:12px;line-height:19px;color:${C.ink3};">
    <div style="font-size:13px;font-weight:bold;color:${C.ink2};">Metropolitan Waterworks and Sewerage System &ndash; Regulatory Office</div>
    <div>Water Efficiency Program &middot; Official Launch &middot; 2026</div>
    <div style="padding-top:8px;">Natanggap ninyo ito dahil ginamit ang ${esc(d.email)} sa feedback form sa <a href="${site}/feedback" target="_blank" style="color:${C.ocean6};text-decoration:underline;">${siteLabel}/feedback</a>. May tanong? I-reply lamang ang email na ito.<br>You received this because this address was used in the feedback form. Questions? Just reply to this email.</div>
  </td></tr>

</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr>
</table>
</body>
</html>`;

  const text = [
    `Magandang araw po, ${d.name.trim()}!`,
    '',
    'Narito ang inyong Sertipiko ng Paglahok. (Here is your Certificate of Participation.)',
    `Maraming salamat sa pagdalo sa ${EVENT.titleFil} at sa pagsagot sa aming feedback form.`,
    '',
    `Certificate No.: ${d.no}`,
    `Pangalan (Name): ${d.name.trim()}`,
    ...(d.affiliation ? [`Mula sa (Of): ${d.affiliation}`] : []),
    '',
    'Naka-attach ang PDF. (The PDF is attached.)',
    `I-download (Download): ${o.link}`,
    `Bilang larawan (As a picture): ${o.link}?view=png`,
    '',
    'Salamat po!',
    'Metropolitan Waterworks and Sewerage System – Regulatory Office',
    o.siteUrl,
  ].join('\n');

  return { subject: certificateSubject(d), html, text };
}
