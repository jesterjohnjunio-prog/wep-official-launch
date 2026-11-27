import 'server-only';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import fontkit from '@pdf-lib/fontkit';
import { EVENT } from '../config';
import type { CertificateData } from './token';

// The Certificate of Participation, laid out once and drawn two ways (render.ts): as a PDF with real
// text, and as an SVG for the on-screen preview. Based on the original certificate (Cert 1): US Letter
// landscape, measured in PDF points (792 × 612) from the top-left corner. The fixed artwork (faded drop,
// logos, colour bar, underline, signature lines) is a background image made by
// scripts/make-certificate-art.mjs.

/** Who signs the certificate (as on Cert 1). The lines above the names are left blank. */
export const SIGNATORIES = [
  { name: 'JOAN MICHELLE S. ANTONIO', title: 'WEC Vice Chairperson' },
  { name: 'CLAUDINE B. OROCIO-ISORENA', title: 'WEC Chairperson' },
] as const;

export const PAGE = { w: 792, h: 612 } as const;
export const ASSETS = path.join(process.cwd(), 'assets', 'certificate');

export type FontKey = 'arimo-bold' | 'caladea-italic' | 'carlito-regular' | 'carlito-bold' | 'carlito-italic' | 'cinzel-semibold';

// fontkit's own types are minimal; these are the parts used here.
export interface Glyph {
  advanceWidth: number;
  path: { commands: { command: string; args: number[] }[] };
}
export interface Font {
  unitsPerEm: number;
  layout(text: string, features?: Record<string, boolean>): { glyphs: Glyph[]; positions: { xAdvance: number }[] };
  hasGlyphForCodePoint(cp: number): boolean;
}

const fonts = new Map<FontKey, { bytes: Buffer; font: Font }>();
export function loadFont(key: FontKey) {
  let f = fonts.get(key);
  if (!f) {
    const bytes = readFileSync(path.join(ASSETS, 'fonts', `${key}.ttf`));
    f = { bytes, font: fontkit.create(bytes) as unknown as Font };
    fonts.set(key, f);
  }
  return f;
}

/** One line of text in one font. `kern` lines are placed glyph by glyph with the font's kerning. */
export interface TextRun {
  text: string;
  font: FontKey;
  size: number;
  color: string;
  x: number;
  /** Baseline, from the top of the page. */
  y: number;
  kern?: boolean;
  /** Extra space after each letter, in points (letter-spacing); kerned lines only. */
  tracking?: number;
}

/** Width of text in points, the same way the PDF draws it (ligatures, no kerning). */
export function widthOf(text: string, key: FontKey, size: number) {
  const { font } = loadFont(key);
  return (font.layout(text).glyphs.reduce((s, g) => s + g.advanceWidth, 0) / font.unitsPerEm) * size;
}

/** Per-character x offsets with kerning, for display lines; null if the font would merge characters. */
export function kernedOffsets(text: string, key: FontKey, size: number) {
  const { font } = loadFont(key);
  const { glyphs, positions } = font.layout(text, { liga: false, dlig: false, calt: false });
  if (glyphs.length !== [...text].length) return null;
  const k = size / font.unitsPerEm;
  let x = 0;
  const offsets = positions.map((p) => {
    const at = x;
    x += p.xAdvance * k;
    return at;
  });
  return { offsets, width: x };
}

/** Swaps characters a font can't draw for their unaccented letter (or drops them). */
function drawable(text: string, key: FontKey) {
  const { font } = loadFont(key);
  return [...text]
    .map((ch) => {
      if (font.hasGlyphForCodePoint(ch.codePointAt(0)!)) return ch;
      const plain = ch.normalize('NFD').replace(/\p{M}/gu, '');
      return [...plain].every((c) => font.hasGlyphForCodePoint(c.codePointAt(0)!)) ? plain : '';
    })
    .join('');
}

const C = {
  navy: '#1e3568',
  gold: '#b88b2d',
  muted: '#63798e',
  body: '#3c5065',
  ink: '#0f2033',
};

const ordinal = (n: number) => {
  const v = n % 100;
  return `${n}${v >= 11 && v <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
};

/** "Given this 3rd day of December 2026." from the event date. */
function givenLine() {
  const d = new Date(`${EVENT.dateIso}T12:00:00+08:00`);
  const month = d.toLocaleString('en-US', { month: 'long', timeZone: 'Asia/Manila' });
  return `Given this ${ordinal(d.getUTCDate())} day of ${month} ${d.getUTCFullYear()}.`;
}

// ---------------------------------------------------------------- the name

const NAME = { x: 60.2, maxW: 440, size: 46.7, minOne: 30, baseline: 331.9, two: { max: 34, last: 349 } };

function nameRuns(raw: string): TextRun[] {
  const name = drawable(raw.trim().toLocaleUpperCase('fil-PH').replace(/\s+/g, ' '), 'cinzel-semibold');
  const run = (text: string, size: number, y: number): TextRun => ({ text, font: 'cinzel-semibold', size, color: C.navy, x: NAME.x, y, kern: true });
  const unit = kernedOffsets(name, 'cinzel-semibold', 1)?.width ?? widthOf(name, 'cinzel-semibold', 1);
  const one = Math.min(NAME.size, NAME.maxW / unit);
  if (one >= NAME.minOne || !name.includes(' ')) return [run(name, one, NAME.baseline)];

  // Long names go on two lines, split at the space nearest the middle.
  const words = name.split(' ');
  let best = { a: name, b: '', worst: Infinity };
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(' ');
    const b = words.slice(i).join(' ');
    const worst = Math.max(widthOf(a, 'cinzel-semibold', 1), widthOf(b, 'cinzel-semibold', 1));
    if (worst < best.worst) best = { a, b, worst };
  }
  const size = Math.min(NAME.two.max, NAME.maxW / best.worst);
  return [run(best.a, size, NAME.two.last - size * 1.08), run(best.b, size, NAME.two.last)];
}

// ---------------------------------------------------------------- the paragraph

const BODY = { x: 61.4, maxW: 420, size: 11.9, leading: 14.3, first: 378.2 };
const NBSP = ' ';

function bodyRuns(affiliation: string): TextRun[] {
  // the date never splits across lines ("December 3, / 2026")
  const held = `, held on ${EVENT.dateEn.replace(/ /g, NBSP)}${EVENT.venue ? ` at the ${EVENT.venue}` : ''}.`;
  const parts: [string, FontKey][] = [
    ...(affiliation ? ([['of ', 'carlito-regular'], [drawable(affiliation, 'carlito-bold'), 'carlito-bold'], [', for actively', 'carlito-regular']] as [string, FontKey][]) : [['for actively', 'carlito-regular'] as [string, FontKey]]),
    [' participating in the ', 'carlito-regular'],
    ['Official Launch', 'carlito-bold'],
    [' of the MWSS Regulatory Office ', 'carlito-regular'],
    ['Water Efficiency Program (WEP)', 'carlito-bold'],
    [held, 'carlito-regular'],
  ];
  // Words keep their font; spaces stay attached to the word before them. Lines break at ordinary
  // spaces only, so no-break spaces hold words together.
  const words = parts.flatMap(([text, font]) => (text.match(/[^ ]+ *| +/g) ?? []).map((w) => ({ w, font })));
  const lines: { w: string; font: FontKey }[][] = [[]];
  let width = 0;
  for (const word of words) {
    const ww = widthOf(word.w.trimEnd(), word.font, BODY.size);
    if (width + ww > BODY.maxW && lines[lines.length - 1].length) {
      lines.push([]);
      width = 0;
    }
    lines[lines.length - 1].push(word);
    width += widthOf(word.w, word.font, BODY.size);
  }
  const out: TextRun[] = [];
  lines.forEach((line, i) => {
    let x = BODY.x;
    const y = BODY.first + i * BODY.leading;
    // Merge neighbouring words in the same font into one run.
    const runs: { text: string; font: FontKey }[] = [];
    for (const { w, font } of line) {
      const last = runs[runs.length - 1];
      if (last?.font === font) last.text += w;
      else runs.push({ text: w, font });
    }
    runs.forEach((r, j) => {
      const text = j === runs.length - 1 ? r.text.trimEnd() : r.text;
      out.push({ text, font: r.font, size: BODY.size, color: C.body, x, y });
      x += widthOf(text, r.font, BODY.size);
    });
  });
  return out;
}

// ---------------------------------------------------------------- the page

export function layoutCertificate(d: CertificateData): TextRun[] {
  return [
    // size, position and letter-spacing measured from Cert 1
    { text: 'CERTIFICATE', font: 'arimo-bold', size: 59.5, color: C.navy, x: 52, y: 157.4, kern: true, tracking: 1.15 },
    { text: 'of Participation', font: 'caladea-italic', size: 35, color: C.gold, x: 55, y: 202.8 },
    { text: 'This certificate is proudly presented to', font: 'carlito-italic', size: 12.9, color: C.muted, x: 61.4, y: 264.5 },
    ...nameRuns(d.name),
    ...bodyRuns(d.affiliation.trim()),
    { text: givenLine(), font: 'carlito-italic', size: 11.4, color: C.muted, x: 55.4, y: 452.6 },
    ...SIGNATORIES.flatMap((s, i): TextRun[] => [
      { text: s.name, font: 'arimo-bold', size: 11.4, color: C.ink, x: [61.4, 270.1][i], y: 524.7 },
      { text: s.title, font: 'carlito-regular', size: 9.9, color: C.muted, x: [61.4, 270.1][i], y: 541.7 },
    ]),
    { text: `Certificate No. ${d.no}`, font: 'carlito-regular', size: 7.6, color: C.muted, x: 61.4, y: 586 },
  ];
}
