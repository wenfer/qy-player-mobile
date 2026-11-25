/**
 * Universal Subtitle Parser (SRT / WebVTT / ASS) & Binary-Search Cue Lookup
 * Powers Dual Subtitle Overlay & External Text Subtitle Sync Rendering.
 */

export interface SubtitleCue {
  id: string;
  startSeconds: number;
  endSeconds: number;
  text: string;
}

/**
 * Parse timestamp strings like:
 * - "01:02:03,450" (SRT)
 * - "01:02:03.450" / "02:03.450" (VTT)
 * - "0:02:03.45" (ASS centiseconds)
 */
export function parseTimestampToSeconds(raw: string): number {
  const cleaned = raw.trim().replace(',', '.');
  const parts = cleaned.split(':');
  if (parts.length === 3) {
    const hours = parseFloat(parts[0]) || 0;
    const minutes = parseFloat(parts[1]) || 0;
    const seconds = parseFloat(parts[2]) || 0;
    return hours * 3600 + minutes * 60 + seconds;
  }
  if (parts.length === 2) {
    const minutes = parseFloat(parts[0]) || 0;
    const seconds = parseFloat(parts[1]) || 0;
    return minutes * 60 + seconds;
  }
  return parseFloat(cleaned) || 0;
}

/**
 * Strip HTML formatting tags and ASS override blocks (`{\an8}`, `{\b1}`, etc.)
 * and normalize line breaks.
 */
export function cleanSubtitleText(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/\\N/g, '\n')
    .replace(/\\n/g, '\n')
    .replace(/\\h/g, ' ')
    .replace(/\{[^}]*\}/g, '') // Strip ASS override tags {...}
    .replace(/<[^>]+>/g, '') // Strip HTML/VTT tags <i>, <b>, <font>, <c>
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .trim();
}

/**
 * Parse SRT (SubRip) subtitle text.
 */
export function parseSrtSubtitles(content: string): SubtitleCue[] {
  const normalized = content.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const blocks = normalized.split(/\n{2,}/);
  const cues: SubtitleCue[] = [];

  for (let i = 0; i < blocks.length; i++) {
    const lines = blocks[i].split('\n').map((l) => l.trimEnd());
    if (lines.length === 0) continue;

    // Locate the arrow line (`-->`)
    let arrowLineIdx = -1;
    for (let j = 0; j < Math.min(2, lines.length); j++) {
      if (lines[j].includes('-->')) {
        arrowLineIdx = j;
        break;
      }
    }
    if (arrowLineIdx === -1) continue;

    const timeLine = lines[arrowLineIdx];
    const [startRaw, endAndSettingsRaw] = timeLine.split('-->');
    if (!startRaw || !endAndSettingsRaw) continue;

    const endRaw = endAndSettingsRaw.trim().split(/\s+/)[0];
    const startSeconds = parseTimestampToSeconds(startRaw);
    const endSeconds = parseTimestampToSeconds(endRaw);

    if (!Number.isFinite(startSeconds) || !Number.isFinite(endSeconds) || endSeconds <= startSeconds) {
      continue;
    }

    const rawText = lines.slice(arrowLineIdx + 1).join('\n');
    const text = cleanSubtitleText(rawText);
    if (!text) continue;

    cues.push({
      id: `srt_${i}_${Math.round(startSeconds * 1000)}`,
      startSeconds,
      endSeconds,
      text,
    });
  }

  return cues;
}

/**
 * Parse WebVTT subtitle text.
 */
export function parseVttSubtitles(content: string): SubtitleCue[] {
  const stripped = content
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/^WEBVTT[^\n]*\n+/i, '');
  return parseSrtSubtitles(stripped);
}

/**
 * Parse ASS / SSA Dialogue lines.
 */
export function parseAssSubtitles(content: string): SubtitleCue[] {
  const normalized = content.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = normalized.split('\n');
  const cues: SubtitleCue[] = [];

  // Default column indices per ASS v4+ spec: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
  let startCol = 1;
  let endCol = 2;
  let textCol = 9;
  let totalFormatCols = 10;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    if (line.toLowerCase().startsWith('format:')) {
      const cols = line
        .slice(7)
        .split(',')
        .map((c) => c.trim().toLowerCase());
      const sIdx = cols.indexOf('start');
      const eIdx = cols.indexOf('end');
      const tIdx = cols.indexOf('text');
      if (sIdx >= 0 && eIdx >= 0 && tIdx >= 0) {
        startCol = sIdx;
        endCol = eIdx;
        textCol = tIdx;
        totalFormatCols = cols.length;
      }
      continue;
    }

    if (line.toLowerCase().startsWith('dialogue:')) {
      const payload = line.slice(9).trim();
      const parts: string[] = [];
      let cursor = 0;
      for (let col = 0; col < totalFormatCols - 1; col++) {
        const commaIdx = payload.indexOf(',', cursor);
        if (commaIdx === -1) break;
        parts.push(payload.slice(cursor, commaIdx).trim());
        cursor = commaIdx + 1;
      }
      parts.push(payload.slice(cursor));

      if (parts.length <= textCol) continue;

      const startSeconds = parseTimestampToSeconds(parts[startCol]);
      const endSeconds = parseTimestampToSeconds(parts[endCol]);
      if (!Number.isFinite(startSeconds) || !Number.isFinite(endSeconds) || endSeconds <= startSeconds) {
        continue;
      }

      const text = cleanSubtitleText(parts[textCol]);
      if (!text) continue;

      cues.push({
        id: `ass_${i}_${Math.round(startSeconds * 1000)}`,
        startSeconds,
        endSeconds,
        text,
      });
    }
  }

  return cues;
}

/**
 * Auto-detect subtitle format and parse sorted SubtitleCue array.
 */
export function parseSubtitleCues(content: string, formatHint?: string): SubtitleCue[] {
  if (!content || !content.trim()) return [];

  const hint = (formatHint || '').toLowerCase();
  const sample = content.slice(0, 600);

  let cues: SubtitleCue[];
  if (hint.includes('ass') || hint.includes('ssa') || sample.includes('[Script Info]') || sample.includes('Dialogue:')) {
    cues = parseAssSubtitles(content);
  } else if (hint.includes('vtt') || sample.trimStart().startsWith('WEBVTT')) {
    cues = parseVttSubtitles(content);
  } else {
    cues = parseSrtSubtitles(content);
  }

  return cues.sort((a, b) => a.startSeconds - b.startSeconds);
}

/**
 * Binary-search lookup for active subtitle cue at `timeSeconds`.
 * Handles overlapping cues cleanly by scanning backwards slightly for matches.
 */
export function findActiveSubtitleCue(
  cues: SubtitleCue[],
  timeSeconds: number
): SubtitleCue | null {
  if (!cues || cues.length === 0 || !Number.isFinite(timeSeconds) || timeSeconds < 0) {
    return null;
  }

  let lo = 0;
  let hi = cues.length - 1;
  let candidateIdx = -1;

  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    if (cues[mid].startSeconds <= timeSeconds) {
      candidateIdx = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }

  if (candidateIdx === -1) return null;

  // Check candidate and a small lookback window in case of overlapping longer cues
  const minScan = Math.max(0, candidateIdx - 5);
  for (let i = candidateIdx; i >= minScan; i--) {
    const cue = cues[i];
    if (timeSeconds >= cue.startSeconds && timeSeconds <= cue.endSeconds) {
      return cue;
    }
  }

  return null;
}
