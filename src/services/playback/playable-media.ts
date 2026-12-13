import { JellyfinItem } from '../api/jellyfin-client';
import { UnifiedMediaItem } from '../media-source/types';
import { DownloadItem } from '../storage/download-store';
import { LocalVideoFile, formatFileSize } from './local-video-helper';

export interface Pan115PlayPayload {
  name: string;
  streamUrl: string;
  headers: Record<string, string>;
  overview?: string;
  year?: number;
  posterUrl?: string;
  pickcode: string;
}

export type MediaDetailTarget =
  | { kind: 'server'; item: JellyfinItem }
  | { kind: 'unified'; item: UnifiedMediaItem; seriesEpisodes?: UnifiedMediaItem[] };

export interface VideoPlayerRoutePayload {
  item: JellyfinItem | UnifiedMediaItem;
  episode?: JellyfinItem | UnifiedMediaItem;
  previousEpisode?: JellyfinItem | UnifiedMediaItem;
  nextEpisode?: JellyfinItem | UnifiedMediaItem;
  seriesEpisodes?: (JellyfinItem | UnifiedMediaItem)[];
  customStreamUrl?: string;
  customHeaders?: Record<string, string>;
  initialStartTimeSeconds?: number;
}

export function buildOfflinePlaybackPayload(download: DownloadItem): VideoPlayerRoutePayload | null {
  if (!download.localUri) return null;
  const descriptor: UnifiedMediaItem = {
    id: download.id,
    sourceType: 'offline',
    sourceId: 'offline_downloads',
    title: download.seriesName ? `${download.seriesName} · ${download.title}` : download.title,
    type: 'movie',
    path: download.localUri,
    posterUrl: download.posterUrl,
  };
  return {
    item: descriptor,
    customStreamUrl: download.localUri,
  };
}

export function buildLocalVideoPlaybackPayload(video: LocalVideoFile): VideoPlayerRoutePayload | null {
  if (!video.uri) return null;
  const descriptor: UnifiedMediaItem = {
    id: video.id,
    sourceType: 'local',
    sourceId: 'local_device',
    title: video.title,
    type: 'movie',
    path: video.uri,
    year: video.year,
    overview: `本地视频 · ${video.name} · ${formatFileSize(video.size)}`,
    sizeBytes: video.size,
  };
  return {
    item: descriptor,
    customStreamUrl: video.uri,
  };
}

export function buildPan115PlaybackPayload(payload: Pan115PlayPayload): VideoPlayerRoutePayload {
  const descriptor: UnifiedMediaItem = {
    id: `115_${payload.pickcode}`,
    sourceType: 'pan115',
    sourceId: 'pan115_default',
    title: payload.name,
    type: 'movie',
    overview: payload.overview,
    year: payload.year,
    posterUrl: payload.posterUrl,
  };
  return {
    item: descriptor,
    customStreamUrl: payload.streamUrl,
    customHeaders: payload.headers,
  };
}

export function buildUnifiedMediaPlaybackPayload(
  item: UnifiedMediaItem,
  customStreamUrl?: string,
  customHeaders?: Record<string, string>,
  seriesEpisodes?: UnifiedMediaItem[],
  options?: { initialStartTimeSeconds?: number }
): VideoPlayerRoutePayload {
  let previousEpisode: UnifiedMediaItem | undefined;
  let nextEpisode: UnifiedMediaItem | undefined;
  if (seriesEpisodes && seriesEpisodes.length > 0) {
    const idx = seriesEpisodes.findIndex((e) => e.id === item.id);
    if (idx > 0) previousEpisode = seriesEpisodes[idx - 1];
    if (idx >= 0 && idx + 1 < seriesEpisodes.length) nextEpisode = seriesEpisodes[idx + 1];
  }
  return {
    item,
    previousEpisode,
    nextEpisode,
    seriesEpisodes,
    customStreamUrl,
    customHeaders,
    ...(options?.initialStartTimeSeconds !== undefined
      ? { initialStartTimeSeconds: options.initialStartTimeSeconds }
      : {}),
  };
}

export function buildServerMediaPlaybackPayload(
  item: JellyfinItem,
  episode?: JellyfinItem,
  nextEpisode?: JellyfinItem,
  seriesEpisodes?: JellyfinItem[],
  offlineDownload?: DownloadItem,
  options?: { initialStartTimeSeconds?: number }
): { playData: VideoPlayerRoutePayload; isOfflineReady: boolean } {
  let previousEpisode: JellyfinItem | undefined;
  if (episode && seriesEpisodes && seriesEpisodes.length > 0) {
    const idx = seriesEpisodes.findIndex((e) => e.Id === episode.Id);
    if (idx > 0) {
      previousEpisode = seriesEpisodes[idx - 1];
    }
  }
  const isOfflineReady = Boolean(
    offlineDownload?.status === 'completed' && offlineDownload.localUri
  );
  const playData: VideoPlayerRoutePayload = {
    item,
    episode,
    previousEpisode,
    nextEpisode,
    seriesEpisodes,
    customStreamUrl: isOfflineReady ? offlineDownload?.localUri : undefined,
    ...(options?.initialStartTimeSeconds !== undefined
      ? { initialStartTimeSeconds: options.initialStartTimeSeconds }
      : {}),
  };
  return { playData, isOfflineReady };
}

export type PlayMediaRequest =
  | {
      kind: 'server';
      item: JellyfinItem;
      episode?: JellyfinItem;
      nextEpisode?: JellyfinItem;
      seriesEpisodes?: JellyfinItem[];
      offlineDownload?: DownloadItem;
      options?: { initialStartTimeSeconds?: number };
    }
  | { kind: 'pan115'; payload: Pan115PlayPayload }
  | {
      kind: 'unified';
      item: UnifiedMediaItem;
      customStreamUrl?: string;
      customHeaders?: Record<string, string>;
      seriesEpisodes?: UnifiedMediaItem[];
      options?: { initialStartTimeSeconds?: number };
    }
  | { kind: 'offline'; download: DownloadItem }
  | { kind: 'local'; video: LocalVideoFile };

export function resolvePlayMediaRequest(
  request: PlayMediaRequest
): { playData: VideoPlayerRoutePayload; skipCellularWarning: boolean } | null {
  switch (request.kind) {
    case 'server': {
      const { playData, isOfflineReady } = buildServerMediaPlaybackPayload(
        request.item,
        request.episode,
        request.nextEpisode,
        request.seriesEpisodes,
        request.offlineDownload,
        request.options
      );
      return { playData, skipCellularWarning: isOfflineReady };
    }
    case 'pan115':
      return {
        playData: buildPan115PlaybackPayload(request.payload),
        skipCellularWarning: false,
      };
    case 'unified':
      return {
        playData: buildUnifiedMediaPlaybackPayload(
          request.item,
          request.customStreamUrl,
          request.customHeaders,
          request.seriesEpisodes,
          request.options
        ),
        skipCellularWarning: false,
      };
    case 'offline': {
      const playData = buildOfflinePlaybackPayload(request.download);
      return playData ? { playData, skipCellularWarning: true } : null;
    }
    case 'local': {
      const playData = buildLocalVideoPlaybackPayload(request.video);
      return playData ? { playData, skipCellularWarning: true } : null;
    }
  }
}

export function resolveEpisodeNeighbors(
  seriesEpisodes: (JellyfinItem | UnifiedMediaItem)[] | undefined,
  activeKey: string,
  fallbackPrev?: JellyfinItem | UnifiedMediaItem,
  fallbackNext?: JellyfinItem | UnifiedMediaItem
): {
  previousEpisode?: JellyfinItem | UnifiedMediaItem;
  nextEpisode?: JellyfinItem | UnifiedMediaItem;
} {
  if (!seriesEpisodes || seriesEpisodes.length === 0) {
    return {
      previousEpisode: fallbackPrev,
      nextEpisode: fallbackNext,
    };
  }
  const currentIdx = seriesEpisodes.findIndex((e) => {
    const eId = 'Id' in e ? e.Id : e.id;
    return eId === activeKey;
  });
  if (currentIdx < 0) {
    return {
      previousEpisode: fallbackPrev,
      nextEpisode: fallbackNext,
    };
  }
  return {
    previousEpisode: currentIdx > 0 ? seriesEpisodes[currentIdx - 1] : undefined,
    nextEpisode:
      currentIdx + 1 < seriesEpisodes.length ? seriesEpisodes[currentIdx + 1] : undefined,
  };
}

/**
 * Resolves updated VideoPlayer route params when switching to another episode, ensuring
 * stale `customStreamUrl` / `customHeaders` from the previous item are replaced or cleared.
 */
export async function resolveEpisodeSwitchPayload(params: {
  currentPayload: VideoPlayerRoutePayload;
  targetEpisode: JellyfinItem | UnifiedMediaItem;
  resolveUnifiedStream?: (
    item: UnifiedMediaItem
  ) => Promise<{ url: string; headers?: Record<string, string> }>;
  getOfflineDownload?: (itemId: string) => DownloadItem | undefined;
}): Promise<VideoPlayerRoutePayload> {
  const { currentPayload, targetEpisode, resolveUnifiedStream, getOfflineDownload } = params;
  const targetEpId = 'Id' in targetEpisode ? targetEpisode.Id : targetEpisode.id;
  const { previousEpisode, nextEpisode } = resolveEpisodeNeighbors(
    currentPayload.seriesEpisodes,
    targetEpId
  );

  if ('Id' in targetEpisode) {
    const offlineDownload = getOfflineDownload?.(targetEpisode.Id);
    const offlineUri =
      offlineDownload?.status === 'completed' && offlineDownload.localUri
        ? offlineDownload.localUri
        : undefined;
    return {
      ...currentPayload,
      episode: targetEpisode,
      previousEpisode,
      nextEpisode,
      customStreamUrl: offlineUri,
      customHeaders: undefined,
      initialStartTimeSeconds: undefined,
    };
  }

  const streamInfo = resolveUnifiedStream
    ? await resolveUnifiedStream(targetEpisode)
    : targetEpisode.streamInfo;
  return {
    ...currentPayload,
    episode: targetEpisode,
    previousEpisode,
    nextEpisode,
    customStreamUrl: streamInfo?.url,
    customHeaders: streamInfo?.headers,
    initialStartTimeSeconds: undefined,
  };
}
