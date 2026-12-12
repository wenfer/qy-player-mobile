#!/usr/bin/env node
/**
 * QY PLAYER — brand asset builder
 *
 * Single source of truth for the brand geometry. Emits SVG sources and
 * rasterizes them to production PNGs with headless Chrome.
 *
 *   node scripts/build-brand-assets.mjs
 *
 * CHROME_PATH env var overrides the browser binary.
 */
import { existsSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_PNG = path.join(ROOT, 'assets/brand');
const OUT_SVG = path.join(OUT_PNG, 'svg');
const TMP = path.join(ROOT, '.tmp-export');

function resolveChromeBinary() {
  if (process.env.CHROME_PATH) {
    return process.env.CHROME_PATH;
  }
  const candidates = [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  ];
  return candidates.find((p) => existsSync(p)) || candidates[0];
}

const CHROME = resolveChromeBinary();

const r = (n) => Math.round(n * 100) / 100;

/* ------------------------------------------------------------------ */
/* Brand palette (mirrors src/theme/colors.ts)                         */
/* ------------------------------------------------------------------ */
const PAL = {
  blue: '#0A84FF',
  blueLight: '#0071E3',
  cinema: '#0B0E14',
  ink: '#0B1220',
  steel: '#C9D4E3',
  muted: '#6E6E73',
};

/* ------------------------------------------------------------------ */
/* Mark: the tail of the "Q" is a play triangle.                       */
/* Drawn in a 512 box; bounding box is derived below (MARK_MIN .. MARK_MAX). */
/* ------------------------------------------------------------------ */
const C = { x: 240, y: 240 };
const R_MID = 150;
const RING_W = 58; // outer 179 / inner 121
const U = Math.SQRT1_2;
const APEX = 191; // tail tip sits 12 units off the ring (outer edge 179)
const TAIL_H = 72;
const HALF = TAIL_H / Math.sqrt(3);
const FAR = APEX + TAIL_H;
// bounding box is derived, never hard-coded: x/y span from the ring's outer edge
// (top-left) to the tail's far corner (bottom-right).
const MARK_MIN = C.x - (R_MID + RING_W / 2);
const MARK_MAX = C.x + (FAR + HALF) * U;
const MARK_BOX = r(MARK_MAX - MARK_MIN);
const MARK_CENTER = r((MARK_MIN + MARK_MAX) / 2);
const TAIL = {
  apex: [C.x + APEX * U, C.y + APEX * U],
  p: [C.x + FAR * U - HALF * U, C.y + FAR * U + HALF * U],
  q: [C.x + FAR * U + HALF * U, C.y + FAR * U - HALF * U],
};
const tailPath = `M${r(TAIL.apex[0])} ${r(TAIL.apex[1])} L${r(TAIL.p[0])} ${r(
  TAIL.p[1]
)} L${r(TAIL.q[0])} ${r(TAIL.q[1])} Z`;

function paint(v, id, defs) {
  if (typeof v === 'string') return v;
  const stops = Object.entries(v)
    .map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`)
    .join('');
  defs.push(
    `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${r(MARK_MIN)}" y1="${r(MARK_MIN)}" x2="${r(MARK_MAX)}" y2="${r(MARK_MAX)}">${stops}</linearGradient>`
  );
  return `url(#${id})`;
}

/**
 * @param {{ring:string|object, play:string|object, tail:string|object}} colors
 * @param {{size?:number, cx?:number, cy?:number, simple?:boolean, shadow?:boolean, id?:string}} o
 */
function mark(colors, o = {}, defs = []) {
  const { size = MARK_BOX, cx = 256, cy = 256, simple = false, shadow = false, id = 'm' } = o;
  const s = size / MARK_BOX;
  const f = shadow ? ' filter="url(#shadow)"' : '';
  return (
    `<g transform="translate(${r(cx - size / 2)} ${r(cy - size / 2)}) scale(${r(s * 1000) / 1000}) translate(${-r(MARK_MIN)} ${-r(MARK_MIN)})"${f}>` +
    `<circle cx="240" cy="240" r="${R_MID}" fill="none" stroke="${paint(colors.ring, id + 'r', defs)}" stroke-width="${RING_W}"/>` +
    (simple
      ? ''
      : `<path d="M336 240 L198 160.5 L198 319.5 Z" fill="${paint(colors.play, id + 'p', defs)}"/>`) +
    `<path d="${tailPath}" fill="${paint(colors.tail, id + 't', defs)}"/>` +
    `</g>`
  );
}

/* Palettes for the mark */
const MARK_ON_DARK = {
  ring: { 0: '#FFFFFF', 1: '#D5E4FA' },
  play: { 0: '#6FC3FF', 1: PAL.blue },
  tail: { 0: '#FFFFFF', 1: '#D5E4FA' },
};
const MARK_ON_LIGHT = {
  ring: PAL.ink,
  play: { 0: '#3B9BFF', 1: '#0066D6' },
  tail: PAL.ink,
};
const MARK_MONO = (c) => ({ ring: c, play: c, tail: c });

/* ------------------------------------------------------------------ */
/* Wordmark "QY PLAYER" — hand-drawn monoline caps, no font dependency. */
/* Cap height 80, stroke 14. Letters are clipped to the cap box.        */
/* ------------------------------------------------------------------ */
const GAP = 18;
const LETTERS = {
  Q: { w: 76, d: ['M33 40 m-33 0 a33 33 0 1 0 66 0 a33 33 0 1 0 -66 0', 'M50 57 L67.6 74.6'] },
  Y: { w: 60, d: ['M2 0 L29 38 L56 0', 'M29 34 L29 80'] },
  ' ': { w: 30, d: [] },
  P: { w: 60, d: ['M7 0 L7 80', 'M7 7 H30 a19 19 0 0 1 0 38 H7'] },
  L: { w: 57, d: ['M7 0 L7 80 H46'] },
  A: { w: 68, d: ['M3 80 L32 7 L61 80', 'M17 52 H47'] },
  E: { w: 59, d: ['M7 0 L7 80', 'M7 0 H48', 'M7 40 H42', 'M7 80 H48'] },
  R: { w: 62, d: ['M7 0 L7 80', 'M7 7 H30 a19 19 0 0 1 0 38 H7', 'M30 45 L54 80'] },
};
const WORD = [...'QY PLAYER'];
const WORD_W = WORD.reduce((a, ch) => a + LETTERS[ch].w, 0) + GAP * (WORD.length - 1);

function wordmark({ qy, player, x = 0, y = 0, scale = 1, id = 'w' }, defs) {
  let cx = 0;
  let i = 0;
  const out = [];
  for (const ch of WORD) {
    const L = LETTERS[ch];
    if (L.d.length) {
      const cid = `${id}c${i}`;
      defs.push(
        `<clipPath id="${cid}"><rect x="-30" y="0" width="${L.w + 60}" height="80"/></clipPath>`
      );
      const stroke = i < 2 ? qy : player;
      out.push(
        `<g transform="translate(${cx} 0)" clip-path="url(#${cid})">` +
          L.d.map(
            (d) => `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="14" stroke-linejoin="round"/>`
          ).join('') +
          `</g>`
      );
    }
    cx += L.w + GAP;
    i += 1;
  }
  return `<g transform="translate(${x} ${y}) scale(${scale})">${out.join('')}</g>`;
}
const TEXT_SCALE = 0.8; // cap height 64 next to the symbol
const TEXT_W = WORD_W * TEXT_SCALE;

/* ------------------------------------------------------------------ */
/* Shared defs                                                         */
/* ------------------------------------------------------------------ */
const GRAIN =
  '<filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/></filter>';
const SHADOW =
  '<filter id="shadow" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="10" stdDeviation="16" flood-color="#000000" flood-opacity="0.38"/></filter>';
const lin = (id, deg, stops, W = 1024) => {
  // approximate CSS linear-gradient angle (deg) into SVG endpoints on a square
  const a = ((deg - 180) * Math.PI) / 180;
  const half = W / 2;
  const x = (half * Math.sin(a)) / Math.max(Math.abs(Math.sin(a)), Math.abs(Math.cos(a)));
  const y = (half * -Math.cos(a)) / Math.max(Math.abs(Math.sin(a)), Math.abs(Math.cos(a)));
  return `<linearGradient id="${id}" x1="${r(half - x)}" y1="${r(half - y)}" x2="${r(half + x)}" y2="${r(half + y)}">${stops}</linearGradient>`;
};
const ST = (list) => list.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('');

/** Cinema field: deep navy gradient + projector beam + blue spotlight. */
function cinemaField({ glow = 0.52, beam = true, grain = true, top = '#1A3A6E' } = {}) {
  const defs = [
    lin('bg', 165, ST([[0, top], [0.55, '#0D1729'], [1, '#0A0D14']])),
    `<radialGradient id="glow" cx="0.5" cy="0.49" r="0.5"><stop offset="0" stop-color="${PAL.blue}" stop-opacity="${glow}"/><stop offset="0.4" stop-color="${PAL.blue}" stop-opacity="${r(glow * 0.82)}"/><stop offset="0.68" stop-color="${PAL.blue}" stop-opacity="${r(glow * 0.22)}"/><stop offset="1" stop-color="${PAL.blue}" stop-opacity="0"/></radialGradient>`,
  ];
  let body = `<rect width="1024" height="1024" fill="url(#bg)"/>`;
  if (beam) {
    const beamStops = [
      [0, '#FFFFFF', 0],
      [0.24, '#A8CCFF', 0.1],
      [0.46, '#FFFFFF', 0.26],
      [0.6, '#A8CCFF', 0.09],
      [1, '#FFFFFF', 0],
    ]
      .map(([o, c, op]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${op}"/>`)
      .join('');
    defs.push(lin('beam', 118, beamStops));
    body += `<rect width="1024" height="1024" fill="url(#beam)"/>`;
  }
  body += `<circle cx="512" cy="500" r="470" fill="url(#glow)"/>`;
  if (grain) {
    defs.push(GRAIN);
    body += `<rect width="1024" height="1024" filter="url(#grain)" opacity="0.07"/>`;
  }
  return { defs, body };
}

const svgDoc = (w, h, body, defs = []) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${r(w)}" height="${r(h)}" viewBox="0 0 ${r(w)} ${r(h)}">${
    defs.length ? `<defs>${[...new Set(defs)].join('')}</defs>` : ''
  }${body}</svg>`;

/* ------------------------------------------------------------------ */
/* Rasterizer                                                          */
/* ------------------------------------------------------------------ */
function shot(name, svg, w, h, scale = 1) {
  const W = Math.round(w * scale);
  const H = Math.round(h * scale);
  // re-issue the SVG at the pixel size so the viewport maps 1:1
  const sized = svg
    .replace(/width="[\d.]+" height="[\d.]+" viewBox=/, `width="${W}" height="${H}" viewBox=`);
  const tmp = path.join(TMP, `${name}.svg`);
  writeFileSync(tmp, sized);
  const out = path.join(OUT_PNG, `${name}.png`);
  execFileSync(
    CHROME,
    [
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu',
      '--hide-scrollbars',
      '--no-first-run',
      `--user-data-dir=${path.join(TMP, 'prof')}`,
      '--force-device-scale-factor=1',
      '--default-background-color=00000000',
      `--window-size=${W},${H}`,
      `--screenshot=${out}`,
      `file://${tmp}`,
    ],
    { stdio: 'ignore' }
  );
  console.log(`  png  ${path.relative(ROOT, out)}  ${W}x${H}`);
}

function both(name, svg, w, h, scale = 1) {
  writeFileSync(path.join(OUT_SVG, `${name}.svg`), svg);
  shot(name, svg, w, h, scale);
}

/* ------------------------------------------------------------------ */
/* Build                                                               */
/* ------------------------------------------------------------------ */
mkdirSync(OUT_SVG, { recursive: true });
mkdirSync(TMP, { recursive: true });
console.log('QY PLAYER brand assets');

/* --- Mark (transparent) --- */
{
  const d = [];
  const body = mark(MARK_ON_DARK, {}, d);
  both('mark-on-dark', svgDoc(512, 512, body, d), 512, 512);
}
{
  const d = [];
  const body = mark(MARK_ON_LIGHT, {}, d);
  both('mark-on-light', svgDoc(512, 512, body, d), 512, 512);
}
both(
  'mark-mono',
  svgDoc(512, 512, `<g fill="currentColor">${mark(MARK_MONO('currentColor'), {})}</g>`),
  512,
  512
);

/* --- Lockups --- */
const MARK_H = 140;
function horizontal(colors, name) {
  const W = MARK_H + 36 + TEXT_W + 20;
  const H = MARK_H + 20;
  const d = [];
  const body =
    mark(colors.mark, { size: MARK_H, cx: MARK_H / 2 + 10, cy: MARK_H / 2 + 10, id: 'h' }, d) +
    wordmark(
      { ...colors.text, x: MARK_H + 46, y: (MARK_H - 80 * TEXT_SCALE) / 2 + 10, scale: TEXT_SCALE, id: 'h' },
      d
    );
  both(name, svgDoc(W, H, body, d), W, H, 2);
}
function stacked(colors, name) {
  const MARK = 168;
  const W = Math.round(TEXT_W) + 20;
  const H = MARK + 30 + 80 * TEXT_SCALE + 20;
  const d = [];
  const body =
    mark(colors.mark, { size: MARK, cx: W / 2, cy: MARK / 2 + 10, id: 's' }, d) +
    wordmark({ ...colors.text, x: 10, y: MARK + 40, scale: TEXT_SCALE, id: 's' }, d);
  both(name, svgDoc(W, H, body, d), W, H, 2);
}
horizontal({ mark: MARK_ON_DARK, text: { qy: '#FFFFFF', player: 'rgba(255,255,255,0.62)' } }, 'logo-horizontal-on-dark');
horizontal({ mark: MARK_ON_LIGHT, text: { qy: PAL.ink, player: PAL.muted } }, 'logo-horizontal-on-light');
horizontal({ mark: MARK_MONO('#FFFFFF'), text: { qy: '#FFFFFF', player: '#FFFFFF' } }, 'logo-horizontal-mono-white');
horizontal({ mark: MARK_MONO('#000000'), text: { qy: '#000000', player: '#000000' } }, 'logo-horizontal-mono-black');
stacked({ mark: MARK_ON_DARK, text: { qy: '#FFFFFF', player: 'rgba(255,255,255,0.62)' } }, 'logo-stacked-on-dark');
stacked({ mark: MARK_ON_LIGHT, text: { qy: PAL.ink, player: PAL.muted } }, 'logo-stacked-on-light');

/* --- App icons (iOS: light / dark / tinted) --- */
function appIcon(field, colors, name, extra = []) {
  const d = [...field.defs, SHADOW, ...extra];
  const body = field.body + mark(colors, { size: 586, cx: 512, cy: 512, shadow: true, id: 'i' }, d);
  both(name, svgDoc(1024, 1024, body, d), 1024, 1024);
}
appIcon(
  cinemaField(),
  MARK_ON_DARK,
  'icon'
);
appIcon(
  cinemaField({ glow: 0.16, beam: false, top: '#0E1320' }),
  { ring: PAL.steel, play: { 0: '#5B9BE8', 1: '#1F5FB8' }, tail: PAL.steel },
  'icon-dark'
);
appIcon(
  cinemaField({ glow: 0, beam: false, grain: false, top: '#2A2A2D' }),
  { ring: '#F2F2F7', play: '#7C7C80', tail: '#F2F2F7' },
  'icon-tinted'
);

/* --- Android adaptive layers (1024, safe zone = 627px circle) --- */
{
  const d = [SHADOW];
  const body = mark(MARK_ON_DARK, { size: 469, cx: 512, cy: 512, shadow: true, id: 'a' }, d);
  both('android-icon-foreground', svgDoc(1024, 1024, body, d), 1024, 1024);
}
both(
  'android-icon-monochrome',
  svgDoc(1024, 1024, `<g fill="#FFFFFF">${mark(MARK_MONO('#FFFFFF'), { size: 469, cx: 512, cy: 512 })}</g>`),
  1024,
  1024
);
{
  const f = cinemaField();
  both('android-icon-background', svgDoc(1024, 1024, f.body, f.defs), 1024, 1024);
}

/* --- Splash marks (transparent, for light / dark splash backgrounds) --- */
{
  const d = [];
  both(
    'splash-mark-on-light',
    svgDoc(1024, 1024, mark(MARK_ON_LIGHT, { size: 625, cx: 512, cy: 512 }, d), d),
    1024,
    1024
  );
}
{
  const d = [SHADOW];
  both(
    'splash-mark-on-dark',
    svgDoc(1024, 1024, mark(MARK_ON_DARK, { size: 625, cx: 512, cy: 512, shadow: true }, d), d),
    1024,
    1024
  );
}

/* --- Web: favicons --- */
const webField = cinemaField({ beam: false, grain: false });
for (const s of [180, 64, 48]) {
  const d = [...webField.defs];
  const svg = svgDoc(
    s,
    s,
    webField.body.replace(/1024/g, String(s)) +
      mark(MARK_ON_DARK, { size: s * 0.64, cx: s / 2, cy: s / 2, id: 'f' }, d),
    d
  );
  writeFileSync(path.join(OUT_SVG, `icon-${s}.svg`), svg);
  shot(s === 180 ? 'apple-touch-icon' : `favicon-${s}`, svg, s, s);
}
{
  // 32px: drop the inner play triangle so the silhouette stays crisp
  const s = 32;
  const d = [...webField.defs];
  const svg = svgDoc(
    s,
    s,
    webField.body.replace(/1024/g, String(s)) +
      mark(MARK_ON_DARK, { simple: true, size: s * 0.76, cx: s / 2, cy: s / 2, id: 'f' }, d),
    d
  );
  writeFileSync(path.join(OUT_SVG, 'icon-32.svg'), svg);
  shot('favicon-32', svg, s, s);
}

rmSync(TMP, { recursive: true, force: true });
console.log(`done → ${path.relative(ROOT, OUT_PNG)}`);
