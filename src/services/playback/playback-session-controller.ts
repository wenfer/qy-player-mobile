/**
 * Headless Playback Session Controller Helpers
 * Pure, UI-agnostic functions for resolving media display metadata, stream URLs/headers,
 * transcode fallback decisions, and unified watch-history records across all media sources.
 */

import { JellyfinClient, JellyfinItem } from '../api/jellyfin-client';
import { UnifiedMediaItem } from '../media-source/types';
import { QualityPreset, getQualityPresetById } from './quality-preset-helper';
import { isNonRetryableHttpStatus } from './playback-error-helper';
import { PlaybackStreamMode } from './video-playback-service';
import { WatchHistoryRecord } from '../storage/watch-history-store';

export interface MediaDisplayMeta {
  itemId: string;
  title: string;
  subtitle?: string;
  posterUrl?: string;
  type: string;
}

export interface PlaybackStreamConfig {
  streamUrl: string;
  customStreamUrl?: string;
  customHeaders?: Record<string, string>;
  headers?: Record<string, string>;
  isDirect: boolean;
  canFallbackToTranscode: boolean;
}

export type PlaybackFallbackDecision =
  | {
      action: 'fallback_transcode';
      preset: QualityPreset;
      resumeAtSeconds: number;
    }
  | {
      action: 'terminal_error';
    };

export function resolveMediaDisplayMeta(
  item: JellyfinItem | UnifiedMediaItem,
  client?: JellyfinClient | null
): MediaDisplayMeta {
  const itemId = 'Id' in item ? item.Id : item.id;
  const title =
    'SeriesName' in item && item.SeriesName
      ? item.SeriesName
      : 'Name' in item
        ? item.Name
        : item.title;
  const subtitle =
    'SeriesName' in item && item.SeriesName
      ? `S${item.ParentIndexNumber ?? 1} E${item.IndexNumber ?? 1} · ${item.Name}`
      : 'overview' in item
        ? item.overview
        : undefined;
  const posterUrl =
    ('posterUrl' in item && item.posterUrl) ||
    (client && 'Id' in item ? client.getImageUrl(item.Id, 'Primary', 300) : undefined);
  const type = 'Type' in item ? item.Type : 'Video';

  return { itemId, title, subtitle, posterUrl, type };
}

export function resolvePlaybackStreamConfig(params: {
  item: JellyfinItem | UnifiedMediaItem;
  client: JellyfinClient | null;
  mediaSourceId: string;
  qualityPreset: QualityPreset;
  playSessionId: string;
  customStreamUrl?: string;
  customHeaders?: Record<string, string>;
}): PlaybackStreamConfig {
  const {
    item,
    client,
    mediaSourceId,
    qualityPreset,
    playSessionId,
    customStreamUrl,
    customHeaders,
  } = params;

  const resolvedCustomUrl =
    customStreamUrl || ('streamInfo' in item ? item.streamInfo?.url : undefined);
  const resolvedCustomHeaders =
    customHeaders || ('streamInfo' in item ? item.streamInfo?.headers : undefined);

  const streamUrl =
    resolvedCustomUrl ||
    (client && 'Id' in item
      ? client.getStreamingUrl(
          item.Id,
          mediaSourceId,
          qualityPreset.mode,
          playSessionId,
          qualityPreset.maxBitrate
        )
      : '');

  const headers =
    resolvedCustomHeaders ||
    (client?.accessToken ? { 'X-Emby-Token': client.accessToken } : undefined);

  const isDirect = resolvedCustomUrl
    ? 'streamInfo' in item && item.streamInfo
      ? item.streamInfo.isDirect
      : true
    : qualityPreset.mode === 'direct';

  const canFallbackToTranscode = Boolean(
    !resolvedCustomUrl &&
      qualityPreset.mode === 'direct' &&
      client &&
      'Id' in item &&
      !('sourceType' in item)
  );

  return {
    streamUrl,
    customStreamUrl: resolvedCustomUrl,
    customHeaders: resolvedCustomHeaders,
    headers,
    isDirect,
    canFallbackToTranscode,
  };
}

export function resolveFallbackDecision(params: {
  streamMode: PlaybackStreamMode;
  hasClient: boolean;
  hasMediaSources: boolean;
  hasCustomStreamUrl?: boolean;
  hasAttemptedFallback: boolean;
  currentTimeSeconds: number;
  fallbackPresetId?: string;
  httpStatusCode?: number;
}): PlaybackFallbackDecision {
  if (isNonRetryableHttpStatus(params.httpStatusCode)) {
    return { action: 'terminal_error' };
  }
  if (
    params.streamMode === 'direct' &&
    params.hasClient &&
    params.hasMediaSources &&
    !params.hasCustomStreamUrl &&
    !params.hasAttemptedFallback
  ) {
    return {
      action: 'fallback_transcode',
      preset: getQualityPresetById(params.fallbackPresetId || '1080p_6m'),
      resumeAtSeconds: Math.max(0, params.currentTimeSeconds),
    };
  }
  return { action: 'terminal_error' };
}

export function buildWatchHistoryEntry(params: {
  item: JellyfinItem | UnifiedMediaItem;
  meta: MediaDisplayMeta;
  positionSeconds: number;
  durationSeconds: number;
  isFinished: boolean;
}): Omit<WatchHistoryRecord, 'updatedAt' | 'progressPercent' | 'id'> {
  return {
    itemId: params.meta.itemId,
    title: params.meta.title,
    subtitle: params.meta.subtitle,
    posterUrl: params.meta.posterUrl,
    type: params.meta.type,
    positionSeconds: Math.floor(Math.max(0, params.positionSeconds)),
    durationSeconds: Math.floor(Math.max(0, params.durationSeconds)),
    isFinished: params.isFinished,
    rawItem: params.item,
  };
}
