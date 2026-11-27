#!/usr/bin/env node
// Builds what the Certificate of Participation is drawn from (see lib/certificate), into assets/certificate:
//
//   node scripts/make-certificate-art.mjs
//
// - fonts/*.ttf    open-licence fonts that match the original certificate (Cert 1): Arimo (Arial),
//                  Caladea (Cambria), Carlito (Calibri) and Cinzel (Trajan-style names), from the
//                  @fontsource packages, converted from WOFF to TTF so they embed in the PDF
// - bg-print.jpg   the page's fixed artwork at 250 dpi for the PDF: the faded WEP drop, the MWSS RO
//                  mark, the Manila Water and Maynilad logos, the colour bar, the name underline and
//                  the signature lines (all the text is drawn on top, as real text)
// - bg-screen.jpg  the same artwork, smaller, for the on-screen preview
//
// Positions are in PDF points on a US Letter landscape page (792 × 612), measured from Cert 1.
// The WEP drop and the MWSS RO mark come from the vector logo (scripts/lib/lockup.mjs). The Manila
// Water and Maynilad logos are read from PARTNERS_DIR (default: "WEP Publication Materials/Assets",
// next to the WEP Forms folder); without them the fonts are still rebuilt and the backgrounds kept.

import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import sharp from 'sharp';
import { lockupSvg } from './lib/lockup.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'assets', 'certificate');
const FONTS = join(OUT, 'fonts');
mkdirSync(FONTS, { recursive: true });

// ---------------------------------------------------------------- fonts

/** WOFF 1.0 → TrueType: unpack each (zlib-compressed) table into a plain sfnt file. */
function woffToTtf(woff) {
  if (woff.toString('ascii', 0, 4) !== 'wOFF') throw new Error('Not a WOFF 1.0 file');
  const flavor = woff.readUInt32BE(4);
  const numTables = woff.readUInt16BE(12);
  const tables = [];
  for (let i = 0; i < numTables; i++) {
    const d = 44 + i * 20;
    const offset = woff.readUInt32BE(d + 4);
    const compLength = woff.readUInt32BE(d + 8);
    const origLength = woff.readUInt32BE(d + 12);
    const raw = woff.subarray(offset, offset + compLength);
    tables.push({
      tag: woff.subarray(d, d + 4),
      checksum: woff.readUInt32BE(d + 16),
      data: compLength < origLength ? inflateSync(raw) : raw,
    });
  }
  const pow = 2 ** Math.floor(Math.log2(numTables));
  const header = Buffer.alloc(12 + numTables * 16);
  header.writeUInt32BE(flavor, 0);
  header.writeUInt16BE(numTables, 4);
  header.writeUInt16BE(pow * 16, 6);
  header.writeUInt16BE(Math.log2(pow), 8);
  header.writeUInt16BE(numTables * 16 - pow * 16, 10);
  const chunks = [header];
  let offset = header.length;
  tables.forEach((t, i) => {
    const r = 12 + i * 16;
    t.tag.copy(header, r);
    header.writeUInt32BE(t.checksum, r + 4);
    header.writeUInt32BE(offset, r + 8);
    header.writeUInt32BE(t.data.length, r + 12);
    const padded = Buffer.alloc(Math.ceil(t.data.length / 4) * 4);
    t.data.copy(padded);
    chunks.push(padded);
    offset += padded.length;
  });
  return Buffer.concat(chunks);
}

const FONT_FILES = {
  'arimo-bold': ['arimo', 'arimo-latin-700-normal.woff'],
  'caladea-italic': ['caladea', 'caladea-latin-400-italic.woff'],
  'carlito-regular': ['carlito', 'carlito-latin-400-normal.woff'],
  'carlito-bold': ['carlito', 'carlito-latin-700-normal.woff'],
  'carlito-italic': ['carlito', 'carlito-latin-400-italic.woff'],
  'cinzel-semibold': ['cinzel', 'cinzel-latin-600-normal.woff'],
};
for (const [name, [pkg, file]] of Object.entries(FONT_FILES)) {
  const dir = join(ROOT, 'node_modules', '@fontsource', pkg);
  writeFileSync(join(FONTS, `${name}.ttf`), woffToTtf(readFileSync(join(dir, 'files', file))));
}
for (const pkg of new Set(Object.values(FONT_FILES).map(([p]) => p))) {
  copyFileSync(join(ROOT, 'node_modules', '@fontsource', pkg, 'LICENSE'), join(FONTS, `${pkg}-LICENSE.txt`));
}

// ---------------------------------------------------------------- page artwork

const PAGE = { w: 792, h: 612 };
const PARTNERS = process.env.PARTNERS_DIR ?? join(ROOT, '..', '..', 'WEP Publication Materials', 'Assets');
const PARTNER_FILES = [join(PARTNERS, 'Manila Water.png'), join(PARTNERS, 'Maynilad.png')];

// From the WEP logo: its drop (the faded watermark) and the seal with "MWSS RO" (top right).
const DROP = ['sky', 'gold', 'navy'];
const MARK = ['seal', 'M', 'W', 'S1', 'S2', 'R', 'O'];

/** Draws an SVG at an exact size, sharp at any resolution. */
async function vector(svg, size) {
  const vb = svg.match(/viewBox="([^"]+)"/)[1].split(' ').map(Number);
  const scale = size.width ? size.width / vb[2] : size.height / vb[3];
  return sharp(Buffer.from(svg), { density: Math.min(2400, 72 * scale * 1.02) }).resize(size).png().toBuffer();
}

async function background(dpi) {
  const k = dpi / 72;
  const px = (v) => Math.round(v * k);
  const W = px(PAGE.w);
  const H = px(PAGE.h);

  // The giant WEP drop, faded, bleeding off the bottom-right corner (as in Cert 1).
  const dropH = px(520);
  const drop = await vector(lockupSvg({ theme: 'light', pieces: DROP, idPrefix: 'drop' }), { height: dropH });
  const faded = await sharp(drop)
    .composite([{ input: Buffer.from([255, 255, 255, Math.round(255 * 0.1)]), raw: { width: 1, height: 1, channels: 4 }, tile: true, blend: 'dest-in' }])
    .png()
    .toBuffer();
  const dropMeta = await sharp(faded).metadata();
  const dropX = px(458);
  const dropY = px(142);
  const visible = await sharp(faded)
    .extract({ left: 0, top: 0, width: Math.min(dropMeta.width, W - dropX), height: Math.min(dropMeta.height, H - dropY) })
    .toBuffer();

  const logo = (file, x, y, w) => sharp(file).resize({ width: px(w) }).png().toBuffer().then((input) => ({ input, left: px(x), top: px(y) }));
  const mark = await vector(lockupSvg({ theme: 'light', pieces: MARK, idPrefix: 'mark' }), { width: px(133.5) });

  // Vector bits: the three-colour bar, the gradient underline for the name, the signature lines.
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${PAGE.w} ${PAGE.h}">
  <defs>
    <linearGradient id="rule" x1="0" x2="1" y1="0" y2="0">
      <stop offset="0" stop-color="#22b9ea"/>
      <stop offset="0.33" stop-color="#2690cd"/>
      <stop offset="0.52" stop-color="#1d7abf"/>
      <stop offset="0.68" stop-color="#8c9cb5"/>
      <stop offset="0.82" stop-color="#d5cdbd"/>
      <stop offset="0.92" stop-color="#f2ead2"/>
      <stop offset="1" stop-color="#fffdf7" stop-opacity="0"/>
    </linearGradient>
  </defs>
  <rect x="61" y="230.9" width="26" height="2.4" fill="#23baea"/>
  <rect x="87" y="230.9" width="26" height="2.4" fill="#fdc60c"/>
  <rect x="113" y="230.9" width="26" height="2.4" fill="#1e3568"/>
  <rect x="56.6" y="359.2" width="424.5" height="2.2" fill="url(#rule)"/>
  <rect x="60.6" y="507" width="181" height="0.9" fill="#b4cadc"/>
  <rect x="269.3" y="507" width="181" height="0.9" fill="#b4cadc"/>
</svg>`;

  return sharp({ create: { width: W, height: H, channels: 3, background: '#ffffff' } })
    .composite([
      { input: visible, left: dropX, top: dropY },
      { input: Buffer.from(svg), left: 0, top: 0 },
      { input: mark, left: px(632.8), top: px(24.6) },
      await logo(PARTNER_FILES[0], 617.8, 552.4, 76),
      await logo(PARTNER_FILES[1], 704.9, 553.6, 76),
    ])
    .jpeg({ quality: 90, chromaSubsampling: '4:4:4', mozjpeg: true })
    .toBuffer();
}

if (PARTNER_FILES.every((f) => existsSync(f))) {
  writeFileSync(join(OUT, 'bg-print.jpg'), await background(250));
  writeFileSync(join(OUT, 'bg-screen.jpg'), await sharp(await background(150)).jpeg({ quality: 84, mozjpeg: true }).toBuffer());
  console.log(`Certificate art written to assets/certificate (${Object.keys(FONT_FILES).length} fonts, 2 backgrounds).`);
} else {
  console.log(`Fonts written. The Manila Water and Maynilad logos were not found in ${PARTNERS} (set PARTNERS_DIR), so the backgrounds were kept as they are.`);
}
