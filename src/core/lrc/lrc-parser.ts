/**
 * Pure LRC Parser for mobile client
 * Ported from QY Player Desktop
 */

export interface LrcLine {
  time: number; // in seconds
  text: string;
  words?: Array<{ time: number; text: string }>;
}

export interface LrcMetadata {
  title?: string;
  artist?: string;
  album?: string;
  offset: number; // in milliseconds
}

export interface ParsedLrc {
  lines: LrcLine[];
  meta: LrcMetadata;
  warnings: string[];
}

const WORD_TAG = /<(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?>/g;
const META_TAG = /^\[(ti|ar|al|by|offset|re|ve):(.*)\]$/i;

function timeParts(min: string, sec: string, frac: string | undefined): number {
  const f = frac ? Number(`0.${frac}`) : 0;
  return Number(min) * 60 + Number(sec) + f;
}

export function parseLrc(content: string): ParsedLrc {
  const meta: LrcMetadata = { offset: 0 };
  const warnings: string[] = [];
  const rawLines: Array<{ times: number[]; text: string; words?: Array<{ time: number; text: string }> }> = [];

  for (const raw of content.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;

    const metaMatch = line.match(META_TAG);
    if (metaMatch) {
      const key = metaMatch[1].toLowerCase();
      const value = metaMatch[2].trim();
      if (key === 'ti') meta.title = value;
      else if (key === 'ar') meta.artist = value;
      else if (key === 'al') meta.album = value;
      else if (key === 'offset') {
        const off = Number(value);
        if (Number.isFinite(off)) meta.offset = off;
      }
      continue;
    }

    const times: number[] = [];
    let rest = line;
    for (;;) {
      const m = rest.match(/^\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/);
      if (!m) break;
      times.push(timeParts(m[1], m[2], m[3]));
      rest = rest.slice(m[0].length);
    }
    if (times.length === 0) {
      if (rest) warnings.push(line.slice(0, 60));
      continue;
    }

    let text = rest;
    let words: Array<{ time: number; text: string }> | undefined;
    if (WORD_TAG.test(rest)) {
      WORD_TAG.lastIndex = 0;
      const tokens: Array<{ time: number; text: string }> = [];
      let cursor = 0;
      for (;;) {
        WORD_TAG.lastIndex = cursor;
        const wm = WORD_TAG.exec(rest);
        if (!wm) break;
        const after = rest.slice(wm.index + wm[0].length);
        const nextTag = after.match(/<\d{1,3}:\d{1,2}/);
        const wordText = nextTag ? after.slice(0, nextTag.index) : after;
        tokens.push({ time: timeParts(wm[1], wm[2], wm[3]), text: wordText });
        cursor = wm.index + wm[0].length;
      }
      if (tokens.length > 0) {
        words = tokens;
        text = rest.replace(WORD_TAG, '');
      }
      WORD_TAG.lastIndex = 0;
    }

    for (const t of times) {
      rawLines.push({ times: [t], text, ...(words && words.length > 0 ? { words } : {}) });
    }
  }

  const offsetSec = meta.offset / 1000;
  const lines: LrcLine[] = rawLines
    .map((r) => ({
      time: Math.max(0, r.times[0] - offsetSec),
      text: r.text,
      ...(r.words ? { words: r.words } : {}),
    }))
    .sort((a, b) => a.time - b.time);

  return { lines, meta, warnings };
}

export function findCurrentLine(lines: LrcLine[], time: number): number {
  if (lines.length === 0) return -1;
  let lo = 0;
  let hi = lines.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].time <= time) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return ans;
}

export function findNextLine(lines: LrcLine[], time: number): number {
  const idx = findCurrentLine(lines, time);
  return Math.min(idx + 1, lines.length - 1);
}
