import { JellyfinItem } from '../api/jellyfin-client';
import { UnifiedMediaItem } from '../media-source/types';

export interface ChapterOption {
  index: number;
  name: string;
  startTimeSeconds: number;
  startPositionTicks: number;
  imageTag?: string;
}

/**
 * Formats a duration in seconds to standard timestamp HH:MM:SS or MM:SS
 */
export function formatChapterTime(seconds: number): string {
  if (isNaN(seconds) || seconds < 0) return '00:00';
  const totalSecs = Math.floor(seconds);
  const hrs = Math.floor(totalSecs / 3600);
  const mins = Math.floor((totalSecs % 3600) / 60);
  const secs = totalSecs % 60;

  const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);

  if (hrs > 0) {
    return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
  }
  return `${pad(mins)}:${pad(secs)}`;
}

/**
 * Extracts and normalizes chapters from Jellyfin/Emby item metadata.
 */
export function extractChaptersFromMediaItem(
  item?: JellyfinItem | UnifiedMediaItem | null
): ChapterOption[] {
  if (!item) return [];

  const rawChapters = (item as JellyfinItem).Chapters;
  if (!rawChapters || !Array.isArray(rawChapters) || rawChapters.length === 0) {
    return [];
  }

  // Sort by StartPositionTicks ascending
  const sorted = [...rawChapters].sort(
    (a, b) => (a.StartPositionTicks || 0) - (b.StartPositionTicks || 0)
  );

  return sorted.map((c, idx) => {
    const ticks = c.StartPositionTicks || 0;
    // 1 tick = 100 ns = 0.0000001 seconds (10,000,000 ticks = 1 second)
    const startTimeSeconds = Math.max(0, Math.floor(ticks / 10000000));
    const fallbackName = `第 ${idx + 1} 幕 / 章节`;

    return {
      index: idx,
      name: c.Name && c.Name.trim() ? c.Name.trim() : fallbackName,
      startTimeSeconds,
      startPositionTicks: ticks,
      imageTag: c.ImageTag,
    };
  });
}

/**
 * Identifies the active chapter matching the playback head.
 */
export function findCurrentChapter(
  chapters: ChapterOption[],
  currentTimeSeconds: number
): ChapterOption | null {
  if (!chapters || chapters.length === 0) return null;

  for (let i = chapters.length - 1; i >= 0; i--) {
    if (currentTimeSeconds >= chapters[i].startTimeSeconds) {
      return chapters[i];
    }
  }

  return chapters[0];
}

/**
 * Returns the next chapter to seek forward to.
 */
export function getNextChapter(
  chapters: ChapterOption[],
  currentTimeSeconds: number
): ChapterOption | null {
  if (!chapters || chapters.length === 0) return null;

  for (let i = 0; i < chapters.length; i++) {
    if (chapters[i].startTimeSeconds > currentTimeSeconds + 1) {
      return chapters[i];
    }
  }

  return null;
}

/**
 * Returns the previous chapter to seek back to.
 * If playback has progressed more than 3 seconds into the current chapter,
 * it returns the start of the current chapter first (standard media player behavior).
 */
export function getPreviousChapter(
  chapters: ChapterOption[],
  currentTimeSeconds: number
): ChapterOption | null {
  if (!chapters || chapters.length === 0) return null;

  const current = findCurrentChapter(chapters, currentTimeSeconds);
  if (!current) return chapters[0];

  // If already at least 3 seconds past the start of the current chapter, restart it
  if (currentTimeSeconds - current.startTimeSeconds > 3) {
    return current;
  }

  // Otherwise, seek to previous chapter
  if (current.index > 0) {
    return chapters[current.index - 1];
  }

  return chapters[0];
}
