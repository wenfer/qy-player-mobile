/**
 * Library Sorting & Filtering Helpers
 * Pure business logic and options definitions for Emby / Jellyfin media libraries.
 */
import { JellyfinItem } from './jellyfin-client';

export type SortOptionKey = 'SortName' | 'DateCreated' | 'CommunityRating' | 'PremiereDate';

export interface SortOption {
  key: SortOptionKey;
  label: string;
  defaultOrder: 'Ascending' | 'Descending';
}

export const SORT_OPTIONS: SortOption[] = [
  { key: 'SortName', label: '名称', defaultOrder: 'Ascending' },
  { key: 'DateCreated', label: '最近添加', defaultOrder: 'Descending' },
  { key: 'CommunityRating', label: '评分', defaultOrder: 'Descending' },
  { key: 'PremiereDate', label: '最新上映', defaultOrder: 'Descending' },
];

export const GENRE_TAGS: string[] = [
  '全部',
  '动作',
  '科幻',
  '剧情',
  '动画',
  '悬疑',
  '冒险',
  '喜剧',
  '惊悚',
  '奇幻',
];

export type StatusFilterKey = 'all' | 'unplayed' | 'played' | 'favorite';

export interface StatusFilterOption {
  key: StatusFilterKey;
  label: string;
  filters?: string;
}

export const STATUS_FILTER_OPTIONS: StatusFilterOption[] = [
  { key: 'all', label: '全部' },
  { key: 'unplayed', label: '未播放', filters: 'IsUnplayed' },
  { key: 'played', label: '已播放', filters: 'IsPlayed' },
  { key: 'favorite', label: '我的收藏', filters: 'IsFavorite' },
];

export type YearRangeKey = 'all' | '2020s' | '2010s' | '2000s' | '1990s' | 'classic';

export interface YearFilterOption {
  key: YearRangeKey;
  label: string;
  startYear?: number;
  endYear?: number;
  minPremiereDate?: string;
  maxPremiereDate?: string;
}

export const YEAR_FILTER_OPTIONS: YearFilterOption[] = [
  { key: 'all', label: '全部年代' },
  {
    key: '2020s',
    label: '2020年代',
    startYear: 2020,
    endYear: 2029,
    minPremiereDate: '2020-01-01T00:00:00Z',
  },
  {
    key: '2010s',
    label: '2010年代',
    startYear: 2010,
    endYear: 2019,
    minPremiereDate: '2010-01-01T00:00:00Z',
    maxPremiereDate: '2019-12-31T23:59:59Z',
  },
  {
    key: '2000s',
    label: '2000年代',
    startYear: 2000,
    endYear: 2009,
    minPremiereDate: '2000-01-01T00:00:00Z',
    maxPremiereDate: '2009-12-31T23:59:59Z',
  },
  {
    key: '1990s',
    label: '90年代',
    startYear: 1990,
    endYear: 1999,
    minPremiereDate: '1990-01-01T00:00:00Z',
    maxPremiereDate: '1999-12-31T23:59:59Z',
  },
  {
    key: 'classic',
    label: '经典老片 (<1990)',
    endYear: 1989,
    maxPremiereDate: '1989-12-31T23:59:59Z',
  },
];

export type MinRatingKey = 'all' | '7' | '8' | '8.5' | '9';

export interface RatingFilterOption {
  key: MinRatingKey;
  label: string;
  minRating?: number;
}

export const RATING_FILTER_OPTIONS: RatingFilterOption[] = [
  { key: 'all', label: '全部评分' },
  { key: '7', label: '7.0分+', minRating: 7.0 },
  { key: '8', label: '8.0分+', minRating: 8.0 },
  { key: '8.5', label: '8.5分+', minRating: 8.5 },
  { key: '9', label: '9.0神作', minRating: 9.0 },
];

export interface LibraryFilterState {
  selectedGenre: string;
  selectedStatus: StatusFilterKey;
  selectedYearRange: YearRangeKey;
  selectedMinRating: MinRatingKey;
}

/**
 * Build Jellyfin/Emby API query parameters from multi-dimensional filter state.
 */
export function buildLibraryFilterParams(state: LibraryFilterState): {
  genres?: string;
  filters?: string;
  minPremiereDate?: string;
  maxPremiereDate?: string;
  minCommunityRating?: number;
} {
  const statusOpt = STATUS_FILTER_OPTIONS.find((s) => s.key === state.selectedStatus);
  const yearOpt = YEAR_FILTER_OPTIONS.find((y) => y.key === state.selectedYearRange);
  const ratingOpt = RATING_FILTER_OPTIONS.find((r) => r.key === state.selectedMinRating);

  return {
    genres: state.selectedGenre === '全部' ? undefined : state.selectedGenre,
    filters: statusOpt?.filters,
    minPremiereDate: yearOpt?.minPremiereDate,
    maxPremiereDate: yearOpt?.maxPremiereDate,
    minCommunityRating: ratingOpt?.minRating,
  };
}

/**
 * Client-side fallback filter for year ranges and minimum rating
 * to ensure consistent results across Emby/Jellyfin server versions.
 */
export function filterLibraryItemsClientSide(
  items: JellyfinItem[],
  state: Pick<LibraryFilterState, 'selectedYearRange' | 'selectedMinRating'>
): JellyfinItem[] {
  const yearOpt = YEAR_FILTER_OPTIONS.find((y) => y.key === state.selectedYearRange);
  const ratingOpt = RATING_FILTER_OPTIONS.find((r) => r.key === state.selectedMinRating);

  if (
    (!yearOpt || yearOpt.key === 'all') &&
    (!ratingOpt || ratingOpt.key === 'all')
  ) {
    return items;
  }

  return items.filter((item) => {
    if (yearOpt && yearOpt.key !== 'all') {
      const year = item.ProductionYear;
      if (!year) return false;
      if (yearOpt.startYear !== undefined && year < yearOpt.startYear) return false;
      if (yearOpt.endYear !== undefined && year > yearOpt.endYear) return false;
    }

    if (ratingOpt?.minRating !== undefined) {
      const rating = item.CommunityRating;
      if (typeof rating !== 'number' || rating < ratingOpt.minRating) {
        return false;
      }
    }

    return true;
  });
}

/**
 * Count active non-default filters across all dimensions.
 */
export function countActiveLibraryFilters(state: LibraryFilterState): number {
  let count = 0;
  if (state.selectedGenre && state.selectedGenre !== '全部') count++;
  if (state.selectedStatus && state.selectedStatus !== 'all') count++;
  if (state.selectedYearRange && state.selectedYearRange !== 'all') count++;
  if (state.selectedMinRating && state.selectedMinRating !== 'all') count++;
  return count;
}

/**
 * Deduplicate Next Up episodes against already-shown Continue Watching items
 * so the exact same in-progress episode does not appear twice on HomeScreen.
 */
export function deduplicateNextUpEpisodes(
  nextUp: JellyfinItem[],
  continueWatching: JellyfinItem[]
): JellyfinItem[] {
  if (!nextUp || nextUp.length === 0) return [];
  if (!continueWatching || continueWatching.length === 0) return nextUp;
  const resumeIds = new Set(continueWatching.map((item) => item.Id));
  return nextUp.filter((ep) => !resumeIds.has(ep.Id));
}

