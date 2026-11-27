import 'server-only';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, rgb, type PDFFont } from 'pdf-lib';
import sharp from 'sharp';
import { ASSETS, kernedOffsets, layoutCertificate, loadFont, PAGE, type FontKey, type TextRun } from './layout';
import type { CertificateData } from './token';

const art = new Map<string, Buffer>();
const background = (file: 'bg-print.jpg' | 'bg-screen.jpg') => {
  let b = art.get(file);
  if (!b) art.set(file, (b = readFileSync(path.join(ASSETS, file))));
  return b;
};

const hex = (c: string) => rgb(parseInt(c.slice(1, 3), 16) / 255, parseInt(c.slice(3, 5), 16) / 255, parseInt(c.slice(5, 7), 16) / 255);

/** The file name participants get, e.g. "WEP Certificate of Participation - Juan Dela Cruz.pdf". */
export const certificateFileName = (d: CertificateData, ext: 'pdf' | 'png' = 'pdf') =>
  `WEP Certificate of Participation - ${d.name.replace(/[^\p{L}\p{N} .,'-]+/gu, '').replace(/\s+/g, ' ').trim() || d.no}.${ext}`;

/** The certificate as a print-ready PDF (US Letter landscape) with real, selectable text. */
export async function certificatePdf(d: CertificateData) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  doc.setTitle(`Certificate of Participation — ${d.name}`);
  doc.setAuthor('MWSS Regulatory Office');
  doc.setSubject('WEP Official Launch · Certificate of Participation');
  doc.setCreator('MWSS RO Water Efficiency Program');
  doc.setProducer('MWSS RO Water Efficiency Program');

  const page = doc.addPage([PAGE.w, PAGE.h]);
  const bg = await doc.embedJpg(background('bg-print.jpg'));
  page.drawImage(bg, { x: 0, y: 0, width: PAGE.w, height: PAGE.h });

  const embedded = new Map<FontKey, PDFFont>();
  const pdfFont = async (key: FontKey) => {
    let f = embedded.get(key);
    if (!f) embedded.set(key, (f = await doc.embedFont(loadFont(key).bytes, { subset: true })));
    return f;
  };

  for (const r of layoutCertificate(d)) {
    const font = await pdfFont(r.font);
    const color = hex(r.color);
    const y = PAGE.h - r.y;
    const kerned = r.kern ? kernedOffsets(r.text, r.font, r.size) : null;
    if (kerned) {
      const t = r.tracking ?? 0;
      [...r.text].forEach((ch, i) => page.drawText(ch, { x: r.x + kerned.offsets[i] + i * t, y, size: r.size, font, color }));
    } else {
      page.drawText(r.text, { x: r.x, y, size: r.size, font, color });
    }
  }
  return Buffer.from(await doc.save());
}

// ---------------------------------------------------------------- SVG (on-screen preview)

const n = (v: number) => Math.round(v * 100) / 100;

/** Outlines of a line of text as SVG path data, positioned on the page exactly as in the PDF. */
function runPath(r: TextRun) {
  const { font } = loadFont(r.font);
  const k = r.size / font.unitsPerEm;
  const kerned = r.kern ? kernedOffsets(r.text, r.font, r.size) : null;
  const glyphs = kerned ? font.layout(r.text, { liga: false, dlig: false, calt: false }).glyphs : font.layout(r.text).glyphs;
  let x = r.x;
  let d = '';
  glyphs.forEach((g, i) => {
    const gx = kerned ? r.x + kerned.offsets[i] + i * (r.tracking ?? 0) : x;
    for (const { command, args } of g.path.commands) {
      const p = (j: number) => `${n(gx + args[j] * k)} ${n(r.y - args[j + 1] * k)}`;
      if (command === 'moveTo') d += `M${p(0)}`;
      else if (command === 'lineTo') d += `L${p(0)}`;
      else if (command === 'quadraticCurveTo') d += `Q${p(0)} ${p(2)}`;
      else if (command === 'bezierCurveTo') d += `C${p(0)} ${p(2)} ${p(4)}`;
      else if (command === 'closePath') d += 'Z';
    }
    x += g.advanceWidth * k;
  });
  return d;
}

/**
 * The certificate as a picture: PNG for "Save as image" (1650 px wide, the on-screen artwork's own
 * size), or a lighter JPEG for the preview inside the email.
 */
export async function certificateImage(d: CertificateData, format: 'png' | 'jpeg' = 'png', width = 1650) {
  const svg = Buffer.from(certificateSvg(d));
  // the SVG says it is 2 × 792 px wide; render it at the size wanted
  const img = sharp(svg, { density: Math.ceil((72 * width) / (PAGE.w * 2)) + 1 })
    .resize({ width })
    .flatten({ background: '#ffffff' });
  return format === 'png' ? img.png({ compressionLevel: 9 }).toBuffer() : img.jpeg({ quality: 84, mozjpeg: true }).toBuffer();
}

/** The certificate as a self-contained SVG (text as outlines, artwork inlined) for previews. */
export function certificateSvg(d: CertificateData) {
  const runs = layoutCertificate(d);
  const byColor = new Map<string, string>();
  for (const r of runs) byColor.set(r.color, (byColor.get(r.color) ?? '') + runPath(r));
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${PAGE.w} ${PAGE.h}" width="${PAGE.w * 2}" height="${PAGE.h * 2}" role="img" aria-label="${esc(`Certificate of Participation for ${d.name}`)}">
<title>${esc(`Certificate of Participation — ${d.name}`)}</title>
<image href="data:image/jpeg;base64,${background('bg-screen.jpg').toString('base64')}" x="0" y="0" width="${PAGE.w}" height="${PAGE.h}" preserveAspectRatio="none"/>
${[...byColor].map(([color, path]) => `<path fill="${color}" d="${path}"/>`).join('\n')}
</svg>`;
}
