// The MWSS RO · Water Efficiency Program lockup as SVG, drawn from the vector artwork in
// assets/brand/lockup.json. Used by scripts/make-brand-art.mjs and scripts/make-certificate-art.mjs.

import { readFileSync } from 'node:fs';

const DATA = JSON.parse(readFileSync(new URL('../../assets/brand/lockup.json', import.meta.url), 'utf8'));

export const VIEW = DATA.view;
export const COLORS = DATA.colors;

/** The pieces, in drawing order (the splash animates each one). */
export const PIECES = ['sky', 'gold', 'navy', 'seal', 'M', 'W', 'S1', 'S2', 'R', 'O', 'line1', 'line2'];

/**
 * - dark:  for the ocean backgrounds: "MWSS" and the tagline in white, "RO" in gold
 * - light: the official colours, for white paper
 */
const textColor = (theme) => (theme === 'dark' ? '#ffffff' : COLORS.text);

const n = (v) => String(Math.round(v * 10) / 10);

// ---------------------------------------------------------------- bounding boxes

/** Every point along a path (curves sampled), to measure it. */
function pathPoints(d) {
  const tokens = d.match(/[MLCQZ]|-?\d*\.?\d+(?:e-?\d+)?/gi) ?? [];
  const pts = [];
  let cmd = 'M';
  let cur = [0, 0];
  let i = 0;
  const num = () => parseFloat(tokens[i++]);
  while (i < tokens.length) {
    if (/^[MLCQZ]$/i.test(tokens[i])) {
      cmd = tokens[i++].toUpperCase();
      if (cmd === 'Z') continue;
    }
    if (cmd === 'M' || cmd === 'L') {
      cur = [num(), num()];
      pts.push(cur);
    } else if (cmd === 'C' || cmd === 'Q') {
      const ctrl = cmd === 'C' ? [[num(), num()], [num(), num()]] : [[num(), num()]];
      const end = [num(), num()];
      const p = [cur, ...ctrl, end];
      for (let s = 1; s <= 16; s++) {
        const t = s / 16;
        if (cmd === 'C') {
          const a = (1 - t) ** 3, b = 3 * (1 - t) ** 2 * t, c = 3 * (1 - t) * t * t, e = t ** 3;
          pts.push([a * p[0][0] + b * p[1][0] + c * p[2][0] + e * p[3][0], a * p[0][1] + b * p[1][1] + c * p[2][1] + e * p[3][1]]);
        } else {
          const a = (1 - t) ** 2, b = 2 * (1 - t) * t, c = t * t;
          pts.push([a * p[0][0] + b * p[1][0] + c * p[2][0], a * p[0][1] + b * p[1][1] + c * p[2][1]]);
        }
      }
      cur = end;
    } else {
      i++; // unknown token: skip
    }
  }
  return pts;
}

const boxCache = new Map();
/** A piece's box in lockup units: { x, y, w, h }. */
export function pieceBox(name) {
  let b = boxCache.get(name);
  if (b) return b;
  if (name === 'seal') {
    const { cx, cy, outer } = DATA.seal;
    b = { x: cx - outer, y: cy - outer, w: outer * 2, h: outer * 2 };
  } else {
    const pts = pathPoints(DATA.paths[name]);
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    const x = Math.min(...xs), y = Math.min(...ys);
    b = { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
  }
  boxCache.set(name, b);
  return b;
}

/** The box around several pieces, with some padding. */
export function unionBox(names, pad = 0) {
  const bs = names.map(pieceBox);
  const x = Math.min(...bs.map((b) => b.x)) - pad;
  const y = Math.min(...bs.map((b) => b.y)) - pad;
  return { x, y, w: Math.max(...bs.map((b) => b.x + b.w)) + pad - x, h: Math.max(...bs.map((b) => b.y + b.h)) + pad - y };
}

// ---------------------------------------------------------------- drawing

const linear = (id, g) =>
  `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${g.x1}" y1="${g.y1}" x2="${g.x2}" y2="${g.y2}">${g.stops
    .map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`)
    .join('')}</linearGradient>`;

// A soft highlight with a Gaussian falloff (offsets in units of 2.6 σ).
const glow = (id, g) =>
  `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="1" gradientTransform="translate(${g.cx} ${g.cy}) rotate(${g.angle}) scale(${g.rx} ${g.ry})">${[0, 0.15, 0.3, 0.45, 0.6, 0.75, 1]
    .map((o) => `<stop offset="${o}" stop-color="${g.color}" stop-opacity="${Math.round(Math.exp(-((o * 2.6) ** 2) / 2) * 1000) / 1000}"/>`)
    .join('')}</radialGradient>`;

function defs(names, id) {
  const out = [];
  if (names.includes('sky')) out.push(linear(id('sky'), DATA.gradients.sky), glow(id('sky-glow'), DATA.glows.sky));
  if (names.includes('gold')) out.push(linear(id('gold'), DATA.gradients.gold), glow(id('gold-glow'), DATA.glows.gold));
  if (names.includes('navy')) out.push(linear(id('navy'), DATA.gradients.navy));
  return out.length ? `<defs>${out.join('')}</defs>` : '';
}

// Traced shapes use the even-odd rule; letters keep their font's own (non-zero) winding.
const traced = (fill, d) => `<path fill="${fill}" fill-rule="evenodd" d="${d}"/>`;

function piece(name, theme, id) {
  const P = DATA.paths;
  switch (name) {
    case 'sky':
    case 'gold':
      return `<g id="${name}">${traced(`url(#${id(name)})`, P[name])}${traced(`url(#${id(`${name}-glow`)})`, P[name])}</g>`;
    case 'navy':
      return `<g id="navy">${traced(`url(#${id('navy')})`, P.navy)}</g>`;
    case 'seal': {
      const { cx, cy, outer, ring, disc } = DATA.seal;
      return `<g id="seal"><circle cx="${cx}" cy="${cy}" r="${outer}" fill="${COLORS.navy}"/><circle cx="${cx}" cy="${cy}" r="${ring}" fill="#ffffff"/><circle cx="${cx}" cy="${cy}" r="${disc}" fill="${COLORS.navy}"/>${traced(COLORS.cyan, P.sealCyan)}${traced('#ffffff', P.sealWhite)}</g>`;
    }
    case 'R':
    case 'O':
      return `<path id="${name}" fill="${COLORS.gold}" d="${P[name]}"/>`;
    default:
      return `<path id="${name}" fill="${textColor(theme)}" d="${P[name]}"/>`;
  }
}

/**
 * The lockup, or some of its pieces, as a standalone SVG document.
 * box: the area to show (lockup units); defaults to the whole lockup, or to the chosen pieces.
 * width: the SVG's width attribute (the height follows); defaults to the box size.
 */
export function lockupSvg({ theme = 'dark', pieces = PIECES, box, pad = 0, width, idPrefix = 'wep', title } = {}) {
  const b = box ?? (pieces === PIECES ? { x: 0, y: 0, w: VIEW.w, h: VIEW.h } : unionBox(pieces, pad));
  const id = (s) => `${idPrefix}-${s}`;
  const w = width ?? b.w;
  const h = (w * b.h) / b.w;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${n(b.x)} ${n(b.y)} ${n(b.w)} ${n(b.h)}" width="${n(w)}" height="${n(h)}"${title ? ' role="img"' : ''}>${title ? `<title>${title}</title>` : ''}${defs(pieces, id)}${pieces.map((p) => piece(p, theme, id)).join('')}</svg>`;
}
