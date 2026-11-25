import { JellyfinItem } from '../api/jellyfin-client';
import { UnifiedMediaItem } from '../media-source/types';
import { DownloadItem } from '../storage/download-store';

export type SeasonDownloadMode = 'all' | 'unwatched';

export interface SeasonDownloadPlan {
  toQueue: JellyfinItem[];
  skippedCount: number;
  totalMatched: number;
}

/**
 * Filter and sort episodes for batch season offline caching,
 * skipping episodes that are already downloaded or actively downloading.
 */
export function selectSeasonEpisodesForDownload(
  episodes: JellyfinItem[],
  mode: SeasonDownloadMode,
  existingDownloads: DownloadItem[]
): SeasonDownloadPlan {
  if (!episodes || episodes.length === 0) {
    return { toQueue: [], skippedCount: 0, totalMatched: 0 };
  }

  const chronological = [...episodes].sort(
    (a, b) => (a.IndexNumber ?? 0) - (b.IndexNumber ?? 0)
  );

  const matched =
    mode === 'unwatched'
      ? chronological.filter((ep) => !ep.UserData?.Played)
      : chronological;

  const activeOrDoneIds = new Set(
    existingDownloads
      .filter((d) => d.status === 'completed' || d.status === 'downloading')
      .map((d) => d.id)
  );

  const toQueue: JellyfinItem[] = [];
  let skippedCount = 0;

  for (const ep of matched) {
    if (activeOrDoneIds.has(ep.Id)) {
      skippedCount++;
    } else {
      toQueue.push(ep);
    }
  }

  return {
    toQueue,
    skippedCount,
    totalMatched: matched.length,
  };
}

/**
 * Convert a UnifiedMediaItem (WebDAV / OpenList) into a synthetic JellyfinItem
 * compatible with DownloadStore.
 */
export function buildCustomMountDownloadItem(
  mediaItem: UnifiedMediaItem,
  streamUrl: string
): JellyfinItem {
  return {
    Id: mediaItem.id,
    Name: mediaItem.title,
    Type: mediaItem.type === 'episode' ? 'Episode' : 'Movie',
    Overview: mediaItem.overview,
    ProductionYear: mediaItem.year,
    CommunityRating: mediaItem.rating,
    RunTimeTicks: mediaItem.durationSeconds
      ? Math.round(mediaItem.durationSeconds * 10000000)
      : undefined,
    MediaSources: [
      {
        Id: mediaItem.id,
        Name: mediaItem.title,
        Path: mediaItem.path || streamUrl,
        Size: mediaItem.sizeBytes,
        MediaStreams: [],
      },
    ],
  };
}
