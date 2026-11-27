import { resolveSeriesResume, resolveSingleResume } from '../../core/resume/resume-resolver';
import { JellyfinItem } from '../api/jellyfin-client';
import { UnifiedMediaItem } from '../media-source/types';
import { RecentPlaybackProgress } from '../storage/watch-history-store';

export type InitialPlaybackReason = 'explicit' | 'restart' | 'resume' | 'skip-intro' | 'start';

export interface InitialPlaybackTarget {
  positionSeconds: number;
  reason: InitialPlaybackReason;
}

export type InitialSeekAction = 'settled' | 'retry' | 'wait' | 'give-up';

const TICKS_PER_SECOND = 10_000_000;

/**
 * Merges a recent local playback progress entry onto a JellyfinItem's UserData
 * so screens returning from the player reflect up-to-date progress before server sync finishes.
 */
export function mergeRecentProgressIntoItem(
  item: JellyfinItem,
  recent?: RecentPlaybackProgress
): JellyfinItem {
  if (!recent) return item;
  const ticks = Math.floor(Math.max(0, recent.positionSeconds) * TICKS_PER_SECOND);
  return {
    ...item,
    UserData: {
      ...item.UserData,
      PlaybackPositionTicks: ticks,
      ...(recent.isFinished !== undefined ? { Played: recent.isFinished } : {}),
    },
  };
}

/**
 * Resolves the effective resume position (in seconds) for a media item,
 * preferring fresh local recent progress when the passed item snapshot is stale.
 */
export function resolveItemResumeSeconds(
  item: JellyfinItem | UnifiedMediaItem,
  recentProgress?: RecentPlaybackProgress
): number {
  let itemPosition = 0;
  let itemDuration = 0;
  let itemFinished = false;

  if ('UserData' in item) {
    itemPosition = (item.UserData?.PlaybackPositionTicks ?? 0) / TICKS_PER_SECOND;
    itemDuration = (item.RunTimeTicks ?? 0) / TICKS_PER_SECOND;
    itemFinished = item.UserData?.Played ?? false;
  } else if ('playbackPositionSeconds' in item) {
    itemPosition = item.playbackPositionSeconds ?? 0;
    itemDuration = item.durationSeconds ?? 0;
  }

  if (recentProgress) {
    if (recentProgress.isFinished) {
      return 0;
    }
    const recentDecision = resolveSingleResume({
      position: recentProgress.positionSeconds,
      duration: recentProgress.durationSeconds > 0 ? recentProgress.durationSeconds : itemDuration,
      isFinished: false,
    });
    if (recentDecision.position > 0) {
      return recentDecision.position;
    }
    // If user just watched < 30s in the immediately preceding session, respect recent position = 0
    return 0;
  }

  return resolveSingleResume({
    position: itemPosition,
    duration: itemDuration,
    isFinished: itemFinished,
  }).position;
}

/**
 * Computes the target start position (and reason) when opening a video in VideoPlayerScreen.
 */
export function resolveInitialPlaybackTarget(params: {
  item: JellyfinItem | UnifiedMediaItem;
  initialStartTimeSeconds?: number;
  recentProgress?: RecentPlaybackProgress;
  isSeries: boolean;
  autoSkipIntro: boolean;
  skipIntroSeconds: number;
}): InitialPlaybackTarget {
  const {
    item,
    initialStartTimeSeconds,
    recentProgress,
    isSeries,
    autoSkipIntro,
    skipIntroSeconds,
  } = params;

  if (initialStartTimeSeconds !== undefined) {
    const clamped = Math.max(0, initialStartTimeSeconds);
    return {
      positionSeconds: clamped,
      reason: clamped > 0 ? 'explicit' : 'restart',
    };
  }

  const resumePos = resolveItemResumeSeconds(item, recentProgress);
  if (resumePos > 0) {
    return { positionSeconds: resumePos, reason: 'resume' };
  }

  if (isSeries && autoSkipIntro && skipIntroSeconds > 0) {
    return { positionSeconds: skipIntroSeconds, reason: 'skip-intro' };
  }

  return { positionSeconds: 0, reason: 'start' };
}

/**
 * Picks the best episode to play/resume when pressing the main Play button on a Series.
 */
export function pickSeriesTargetEpisodeIndex(chronologicalEpisodes: JellyfinItem[]): number {
  if (chronologicalEpisodes.length === 0) return -1;

  const target = resolveSeriesResume(
    chronologicalEpisodes.map((ep, idx) => {
      const parsedLastPlayed = ep.UserData?.LastPlayedDate
        ? Date.parse(ep.UserData.LastPlayedDate)
        : NaN;
      const hasProgress = (ep.UserData?.PlaybackPositionTicks ?? 0) > 0;
      const fallbackOrder = hasProgress ? idx + 1 : 0;
      return {
        itemId: ep.Id,
        seasonNumber: ep.ParentIndexNumber ?? 1,
        episodeNumber: ep.IndexNumber ?? idx + 1,
        progress: {
          position: (ep.UserData?.PlaybackPositionTicks ?? 0) / TICKS_PER_SECOND,
          duration: (ep.RunTimeTicks ?? 0) / TICKS_PER_SECOND,
          isFinished: Boolean(ep.UserData?.Played),
          updatedAt: Number.isFinite(parsedLastPlayed) ? parsedLastPlayed : fallbackOrder,
        },
      };
    })
  );

  if (target) {
    const matchedIdx = chronologicalEpisodes.findIndex((ep) => ep.Id === target.itemId);
    if (matchedIdx >= 0) return matchedIdx;
  }

  const firstUnwatchedIdx = chronologicalEpisodes.findIndex((ep) => !ep.UserData?.Played);
  return firstUnwatchedIdx >= 0 ? firstUnwatchedIdx : 0;
}

export interface InitialSeekEvaluation {
  action: InitialSeekAction;
  timestampMs: number;
}

/**
 * Evaluates a progress tick while an initial resume/skip-intro seek is still pending.
 * Prevents pre-seek 0s ticks from overwriting progress and schedules retries if native startPosition missed.
 */
export function evaluateInitialSeekProgress(params: {
  targetSeconds: number;
  reportedTimeSeconds: number;
  attempts: number;
  lastAttemptAtMs: number;
  nowMs?: number;
  toleranceSeconds?: number;
  maxAttempts?: number;
  retryCooldownMs?: number;
}): InitialSeekAction {
  const {
    targetSeconds,
    reportedTimeSeconds,
    attempts,
    lastAttemptAtMs,
    nowMs = Date.now(),
    toleranceSeconds = 5,
    maxAttempts = 5,
    retryCooldownMs = 450,
  } = params;

  if (reportedTimeSeconds >= Math.max(0, targetSeconds - toleranceSeconds)) {
    return 'settled';
  }

  if (attempts >= maxAttempts) {
    return 'give-up';
  }

  if (nowMs - lastAttemptAtMs >= retryCooldownMs) {
    return 'retry';
  }

  return 'wait';
}

export function evaluateInitialSeekProgressWithTimestamp(params: {
  targetSeconds: number;
  reportedTimeSeconds: number;
  attempts: number;
  lastAttemptAtMs: number;
  nowMs?: number;
}): InitialSeekEvaluation {
  const timestampMs = params.nowMs ?? Date.now();
  const action = evaluateInitialSeekProgress({ ...params, nowMs: timestampMs });
  return { action, timestampMs };
}
