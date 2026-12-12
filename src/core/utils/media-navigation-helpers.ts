import type { JellyfinItem, JellyfinLibrary } from '../../services/api/jellyfin-client';

export interface LibraryOpenTarget {
  targetTab: 'MusicTab' | 'LibrariesTab';
  librariesMode?: 'server';
  selectedLibraryId: string | null;
}

export function resolveLibraryOpenTarget(lib?: JellyfinLibrary): LibraryOpenTarget {
  const type = lib?.CollectionType?.toLowerCase();
  if (type === 'music' || type === 'audio') {
    return {
      targetTab: 'MusicTab',
      selectedLibraryId: null,
    };
  }
  return {
    targetTab: 'LibrariesTab',
    librariesMode: 'server',
    selectedLibraryId: lib?.Id ?? null,
  };
}

export function sortEpisodes(episodes: JellyfinItem[], isDescending: boolean): JellyfinItem[] {
  return [...episodes].sort((a, b) =>
    isDescending
      ? (b.IndexNumber ?? 0) - (a.IndexNumber ?? 0)
      : (a.IndexNumber ?? 0) - (b.IndexNumber ?? 0)
  );
}

export function findNextUnplayedEpisode(episodes: JellyfinItem[]): {
  targetIndex: number;
  targetEpisode?: JellyfinItem;
  nextEpisode?: JellyfinItem;
} {
  if (episodes.length === 0) {
    return { targetIndex: -1 };
  }
  const idx = episodes.findIndex((ep) => !ep.UserData?.Played);
  const targetIndex = idx >= 0 ? idx : 0;
  return {
    targetIndex,
    targetEpisode: episodes[targetIndex],
    nextEpisode: episodes[targetIndex + 1],
  };
}

export function resolveEpisodeNavigation(
  currentId: string,
  episodes: JellyfinItem[]
): {
  isSeries: boolean;
  currentIndex: number;
  hasPreviousEpisode: boolean;
  hasNextEpisode: boolean;
  prevEpisode?: JellyfinItem;
  nextEpisode?: JellyfinItem;
} {
  const idx = episodes.findIndex((e) => e.Id === currentId);
  const isSeries = episodes.length > 0;
  const prevEpisode = idx > 0 ? episodes[idx - 1] : undefined;
  const nextEpisode = idx >= 0 && idx + 1 < episodes.length ? episodes[idx + 1] : undefined;
  return {
    isSeries,
    currentIndex: idx,
    hasPreviousEpisode: Boolean(prevEpisode),
    hasNextEpisode: Boolean(nextEpisode),
    prevEpisode,
    nextEpisode,
  };
}

export function calculateEpisodeProgressPercent(episode: JellyfinItem): number {
  const playedTicks = episode.UserData?.PlaybackPositionTicks || 0;
  const runTimeTicks = episode.RunTimeTicks || 0;
  if (runTimeTicks <= 0) return 0;
  return Math.min(100, Math.max(0, (playedTicks / runTimeTicks) * 100));
}

export interface EpisodeRangeBucket {
  label: string;
  startIndex: number;
  endIndex: number;
}

export function buildEpisodeRanges(
  episodes: JellyfinItem[],
  chunkSize = 50,
  threshold = 60
): EpisodeRangeBucket[] {
  if (!Array.isArray(episodes) || episodes.length <= threshold || chunkSize <= 0) {
    return [];
  }
  const buckets: EpisodeRangeBucket[] = [];
  for (let start = 0; start < episodes.length; start += chunkSize) {
    const end = Math.min(episodes.length, start + chunkSize);
    const first = episodes[start];
    const last = episodes[end - 1];
    const firstLabel = first?.IndexNumber ?? start + 1;
    const lastLabel = last?.IndexNumber ?? end;
    buckets.push({
      label: `${firstLabel}-${lastLabel}`,
      startIndex: start,
      endIndex: end,
    });
  }
  return buckets;
}

export function sortBoxSetItems(items: JellyfinItem[]): JellyfinItem[] {
  return [...items].sort((a, b) => (a.ProductionYear ?? 0) - (b.ProductionYear ?? 0));
}

export function resolveNextCollectionItem(
  currentId: string,
  items: JellyfinItem[]
): JellyfinItem | undefined {
  const sorted = sortBoxSetItems(items);
  const currentIndex = sorted.findIndex((f) => f.Id === currentId);
  return currentIndex >= 0 ? sorted[currentIndex + 1] : undefined;
}
