/**
 * ResumeResolver — Pure business functions ported from QY Player Core.
 *
 * Single Source of Truth for Resume Position & Reason:
 * - Valid resume: position >= 30s and duration > 0 and !isFinished
 * - Finished threshold: position / duration > 90% (RESUME_FINISHED_RATIO)
 * - 0/null progress represents no history.
 *
 * Series Rules:
 * 1. Most recently watched episode unfinished -> resume that episode at that position.
 * 2. Most recently watched episode finished -> play next episode starting at 0.
 * 3. No valid history -> if any touched episode exists (>0s), start that episode at 0; else start Ep 1 at 0.
 * 4. All episodes finished -> replay first episode from 0 (reason 'replay').
 */

import {
  RESUME_FINISHED_RATIO,
  RESUME_MIN_POSITION_S,
  type ResumeEpisodeInput,
  type ResumeProgress,
  type ResumeReason,
  type ResumeTarget,
} from '../types/playback';

export function isProgressFinished(progress: ResumeProgress): boolean {
  if (progress.isFinished === true) return true;
  const { position, duration } = progress;
  if (typeof duration === 'number' && duration > 0 && typeof position === 'number' && position > 0) {
    return position / duration > RESUME_FINISHED_RATIO;
  }
  return false;
}

export function hasValidProgress(progress: ResumeProgress | null | undefined): progress is ResumeProgress {
  if (!hasWatchHistory(progress)) return false;
  if (isProgressFinished(progress)) return false;
  return true;
}

export function hasWatchHistory(progress: ResumeProgress | null | undefined): progress is ResumeProgress {
  if (!progress || typeof progress !== 'object') return false;
  const { position } = progress;
  if (typeof position === 'number' && Number.isFinite(position) && position >= RESUME_MIN_POSITION_S) {
    return true;
  }
  return isProgressFinished(progress);
}

export function resolveSingleResume(progress: ResumeProgress | null | undefined): {
  position: number;
  reason: ResumeReason;
} {
  if (!hasValidProgress(progress)) {
    return { position: 0, reason: 'start' };
  }
  return { position: progress.position, reason: 'resume' };
}

function episodeOrderKey(episode: ResumeEpisodeInput): [number, number] {
  const season = typeof episode.seasonNumber === 'number' && episode.seasonNumber >= 0 ? episode.seasonNumber : 0;
  const ep = typeof episode.episodeNumber === 'number' && episode.episodeNumber >= 0 ? episode.episodeNumber : 0;
  return [season, ep];
}

function sortedEpisodes(episodes: ResumeEpisodeInput[]): ResumeEpisodeInput[] {
  return [...episodes].sort((a, b) => {
    const [sa, ea] = episodeOrderKey(a);
    const [sb, eb] = episodeOrderKey(b);
    return sa - sb || ea - eb;
  });
}

export function resolveSeriesResume(episodes: ResumeEpisodeInput[]): ResumeTarget | null {
  if (!Array.isArray(episodes) || episodes.length === 0) return null;
  const sorted = sortedEpisodes(episodes);

  const watched = sorted.filter((entry) => hasWatchHistory(entry.progress));
  if (watched.length === 0) {
    const touched = sorted.filter(
      (entry) =>
        (typeof entry.progress?.position === 'number' && entry.progress.position > 0) ||
        (typeof entry.progress?.updatedAt === 'number' && entry.progress.updatedAt > 0)
    );
    if (touched.length > 0) {
      const lastTouched = touched.reduce((acc, entry) => {
        const a = acc.progress?.updatedAt ?? -1;
        const b = entry.progress?.updatedAt ?? -1;
        return b > a ? entry : acc;
      }, touched[0]);
      return toTarget(lastTouched, 0, 'start');
    }
    const first = sorted[0];
    return toTarget(first, 0, 'start');
  }

  const last = watched.reduce((acc, entry) => {
    const a = acc.progress?.updatedAt ?? -1;
    const b = entry.progress?.updatedAt ?? -1;
    return b > a ? entry : acc;
  }, watched[0]);

  const lastFinished = isProgressFinished(last.progress as ResumeProgress);
  if (!lastFinished) {
    return toTarget(last, last.progress!.position, 'resume');
  }

  const lastKey = episodeOrderKey(last);
  const next = sorted.find((entry) => {
    const key = episodeOrderKey(entry);
    return key[0] > lastKey[0] || (key[0] === lastKey[0] && key[1] > lastKey[1]);
  });
  if (next) {
    return toTarget(next, 0, 'next-episode');
  }

  return toTarget(sorted[0], 0, 'replay');
}

function toTarget(
  episode: ResumeEpisodeInput,
  position: number,
  reason: ResumeReason
): ResumeTarget {
  return {
    itemId: episode.itemId,
    position: Number.isFinite(position) && position > 0 ? position : 0,
    reason,
    seasonNumber: episode.seasonNumber ?? null,
    episodeNumber: episode.episodeNumber ?? null,
    ...(episode.title != null ? { title: episode.title } : {}),
  };
}
