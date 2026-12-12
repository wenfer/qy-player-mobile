import { JellyfinItem, JellyfinMediaSource } from '../../services/api/jellyfin-client';
import { mediaSourceManager } from '../../services/media-source/media-source-manager';
import { UnifiedMediaItem } from '../../services/media-source/types';
import { mergeRecentProgressIntoItem } from '../../services/playback/resume-seek-helper';
import { RecentPlaybackProgress } from '../../services/storage/watch-history-store';

function mapUnifiedTypeToJellyfinType(type: UnifiedMediaItem['type']): JellyfinItem['Type'] {
  switch (type) {
    case 'movie':
      return 'Movie';
    case 'series':
      return 'Series';
    case 'episode':
      return 'Episode';
    default:
      return 'Video';
  }
}

/**
 * Adapts a UnifiedMediaItem (WebDAV / OpenList / 115 / Offline / Local) into a
 * JellyfinItem-compatible shape for unified rendering in MediaDetailScreen.
 */
export function adaptUnifiedMediaToDetailItem(
  unifiedItem: UnifiedMediaItem,
  recentProgress?: RecentPlaybackProgress | null
): JellyfinItem {
  const runTimeTicks =
    unifiedItem.durationSeconds && unifiedItem.durationSeconds > 0
      ? Math.round(unifiedItem.durationSeconds * 10000000)
      : undefined;

  const initialPosTicks =
    unifiedItem.playbackPositionSeconds && unifiedItem.playbackPositionSeconds > 0
      ? Math.round(unifiedItem.playbackPositionSeconds * 10000000)
      : 0;

  const mediaSources: JellyfinMediaSource[] | undefined =
    unifiedItem.sizeBytes !== undefined || unifiedItem.path
      ? [
          {
            Id: unifiedItem.id,
            Name: unifiedItem.title,
            Path: unifiedItem.path,
            Size: unifiedItem.sizeBytes,
          },
        ]
      : undefined;

  const baseItem: JellyfinItem = {
    Id: unifiedItem.id,
    Name: unifiedItem.title,
    Type: mapUnifiedTypeToJellyfinType(unifiedItem.type),
    Overview: unifiedItem.overview,
    ProductionYear: unifiedItem.year,
    CommunityRating: unifiedItem.rating,
    RunTimeTicks: runTimeTicks,
    Path: unifiedItem.path,
    CanDelete: false,
    MediaSources: mediaSources,
    UserData:
      initialPosTicks > 0
        ? {
            PlaybackPositionTicks: initialPosTicks,
            Played: false,
            PlayCount: 0,
            IsFavorite: false,
          }
        : undefined,
  };

  return mergeRecentProgressIntoItem(baseItem, recentProgress ?? undefined);
}

/**
 * Resolves a playable stream URL and optional HTTP headers for a UnifiedMediaItem.
 */
export async function resolveUnifiedPlayStream(
  unifiedItem: UnifiedMediaItem
): Promise<{ url: string; headers?: Record<string, string> }> {
  if (
    (unifiedItem.sourceType === 'local' || unifiedItem.sourceType === 'offline') &&
    unifiedItem.path
  ) {
    return { url: unifiedItem.path };
  }

  mediaSourceManager.initCustomSources();
  const provider = mediaSourceManager.getProvider(unifiedItem.sourceId);
  if (provider) {
    const info = await provider.getStreamInfo(unifiedItem.id, unifiedItem.path);
    return {
      url: info.url,
      headers: info.headers,
    };
  }
  if (unifiedItem.streamInfo?.url) {
    return {
      url: unifiedItem.streamInfo.url,
      headers: unifiedItem.streamInfo.headers,
    };
  }
  throw new Error('无法解析该媒体源的播放地址');
}

export type StoredMediaTarget =
  | { kind: 'unified'; item: UnifiedMediaItem }
  | { kind: 'server'; item: JellyfinItem };

/**
 * Resolves a stored Watch History or Playlist record back into either a native `UnifiedMediaItem`
 * or a `JellyfinItem` while preserving the latest playback position.
 */
export function resolveStoredMediaTarget(params: {
  rawItem?: JellyfinItem | UnifiedMediaItem;
  id: string;
  title: string;
  type?: string;
  year?: number;
  rating?: number;
  positionSeconds?: number;
  durationSeconds?: number;
  isFinished?: boolean;
}): StoredMediaTarget {
  const {
    rawItem,
    id,
    title,
    type,
    year,
    rating,
    positionSeconds,
    durationSeconds,
    isFinished,
  } = params;

  if (rawItem && 'sourceType' in rawItem) {
    return {
      kind: 'unified',
      item: {
        ...rawItem,
        ...(positionSeconds !== undefined ? { playbackPositionSeconds: positionSeconds } : {}),
        ...(durationSeconds && !rawItem.durationSeconds ? { durationSeconds } : {}),
      },
    };
  }

  const positionTicks =
    positionSeconds !== undefined
      ? Math.floor(Math.max(0, positionSeconds) * 10000000)
      : undefined;

  if (rawItem && 'Id' in rawItem) {
    return {
      kind: 'server',
      item: {
        ...rawItem,
        ...(positionTicks !== undefined || isFinished !== undefined
          ? {
              UserData: {
                ...rawItem.UserData,
                ...(positionTicks !== undefined ? { PlaybackPositionTicks: positionTicks } : {}),
                ...(isFinished !== undefined ? { Played: isFinished } : {}),
              },
            }
          : {}),
      },
    };
  }

  return {
    kind: 'server',
    item: {
      Id: id,
      Name: title,
      Type: (type as JellyfinItem['Type']) || 'Movie',
      ...(year !== undefined ? { ProductionYear: year } : {}),
      ...(rating !== undefined ? { CommunityRating: rating } : {}),
      ...(positionTicks !== undefined || isFinished !== undefined
        ? {
            UserData: {
              PlaybackPositionTicks: positionTicks ?? 0,
              Played: Boolean(isFinished),
              PlayCount: 1,
              IsFavorite: false,
            },
          }
        : {}),
    },
  };
}
