import { create } from 'zustand';
import { storageService } from './storage-service';
import { trimRawMediaItem } from './storage-trim-helper';
import { JellyfinItem } from '../api/jellyfin-client';
import { UnifiedMediaItem } from '../media-source/types';

export interface WatchHistoryRecord {
  id: string; // usually itemId
  itemId: string;
  title: string;
  subtitle?: string;
  posterUrl?: string;
  type?: string;
  positionSeconds: number;
  durationSeconds: number;
  progressPercent: number;
  updatedAt: number; // Date.now()
  isFinished: boolean;
  rawItem?: JellyfinItem | UnifiedMediaItem;
}

const WATCH_HISTORY_STORAGE_KEY = '@qy_watch_history_records_v1';
const MAX_HISTORY_ITEMS = 100;

export class WatchHistoryStorageService {
  static getRecords(): WatchHistoryRecord[] {
    const raw = storageService.preferences.getString(WATCH_HISTORY_STORAGE_KEY);
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  static saveRecords(records: WatchHistoryRecord[]): void {
    const slim = records.slice(0, MAX_HISTORY_ITEMS).map((r) => ({
      ...r,
      rawItem: trimRawMediaItem(r.rawItem),
    }));
    storageService.preferences.setString(
      WATCH_HISTORY_STORAGE_KEY,
      JSON.stringify(slim)
    );
  }
}

export interface WatchHistoryStore {
  records: WatchHistoryRecord[];
  addOrUpdateRecord: (
    record: Omit<WatchHistoryRecord, 'updatedAt' | 'progressPercent' | 'id'> & { id?: string }
  ) => void;
  removeRecord: (itemId: string) => void;
  clearAll: () => void;
}

export const useWatchHistoryStore = create<WatchHistoryStore>((set, get) => {
  const initial = WatchHistoryStorageService.getRecords();

  return {
    records: initial,

    addOrUpdateRecord: (record) => {
      const now = Date.now();
      const id = record.id || record.itemId;
      const duration = record.durationSeconds > 0 ? record.durationSeconds : 1;
      const progressPercent = Math.min(
        100,
        Math.max(0, Math.round((record.positionSeconds / duration) * 100))
      );

      const newRecord: WatchHistoryRecord = {
        ...record,
        id,
        progressPercent,
        updatedAt: now,
      };

      const existing = get().records.filter((r) => r.itemId !== record.itemId);
      const updated = [newRecord, ...existing].slice(0, MAX_HISTORY_ITEMS);

      set({ records: updated });
      WatchHistoryStorageService.saveRecords(updated);
    },

    removeRecord: (itemId) => {
      const updated = get().records.filter((r) => r.itemId !== itemId);
      set({ records: updated });
      WatchHistoryStorageService.saveRecords(updated);
    },

    clearAll: () => {
      set({ records: [] });
      WatchHistoryStorageService.saveRecords([]);
    },
  };
});

/**
 * Format timestamp into user-friendly Chinese time string
 */
export function formatRelativeWatchTime(timestamp: number): string {
  const diffSec = Math.floor((Date.now() - timestamp) / 1000);
  if (diffSec < 60) return '刚刚';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}分钟前`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}小时前`;

  const date = new Date(timestamp);
  const now = new Date();
  const isYesterday =
    now.getDate() - date.getDate() === 1 &&
    now.getMonth() === date.getMonth() &&
    now.getFullYear() === date.getFullYear();

  const pad = (n: number) => (n < 10 ? `0${n}` : String(n));
  const timeStr = `${pad(date.getHours())}:${pad(date.getMinutes())}`;

  if (isYesterday) {
    return `昨天 ${timeStr}`;
  }

  return `${date.getMonth() + 1}月${date.getDate()}日 ${timeStr}`;
}

export interface WatchHistoryAnalytics {
  totalSecondsWatched: number;
  totalHoursWatched: string;
  totalRecordsCount: number;
  completedCount: number;
  uncompletedCount: number;
  moviesCount: number;
  seriesCount: number;
  completionRatePercent: number;
}

export function calculateWatchHistoryAnalytics(records: WatchHistoryRecord[]): WatchHistoryAnalytics {
  let totalSecs = 0;
  let completed = 0;
  let uncompleted = 0;
  let movies = 0;
  let series = 0;

  for (const r of records) {
    totalSecs += r.positionSeconds > 0 ? r.positionSeconds : 0;
    const isDone = r.isFinished || r.progressPercent >= 90;
    if (isDone) {
      completed++;
    } else {
      uncompleted++;
    }
    if (r.type === 'Movie') {
      movies++;
    } else if (r.type === 'Episode' || r.type === 'Series') {
      series++;
    }
  }

  const hours = (totalSecs / 3600).toFixed(1);
  const totalCount = records.length;
  const rate = totalCount > 0 ? Math.round((completed / totalCount) * 100) : 0;

  return {
    totalSecondsWatched: totalSecs,
    totalHoursWatched: hours,
    totalRecordsCount: totalCount,
    completedCount: completed,
    uncompletedCount: uncompleted,
    moviesCount: movies,
    seriesCount: series,
    completionRatePercent: rate,
  };
}

export interface RecentPlaybackProgress {
  positionSeconds: number;
  durationSeconds: number;
  isFinished?: boolean;
  updatedAt: number;
}

const recentPlaybackProgressMap = new Map<string, RecentPlaybackProgress>();

export function setRecentPlaybackProgress(
  itemId: string,
  positionSeconds: number,
  durationSeconds = 0,
  isFinished?: boolean
): void {
  if (!itemId || positionSeconds < 0) return;
  recentPlaybackProgressMap.set(itemId, {
    positionSeconds,
    durationSeconds,
    isFinished: isFinished ?? (durationSeconds > 0 && positionSeconds >= durationSeconds * 0.95),
    updatedAt: Date.now(),
  });
}

export function getRecentPlaybackProgress(
  itemId: string,
  maxAgeMs = 30000
): RecentPlaybackProgress | undefined {
  const entry = recentPlaybackProgressMap.get(itemId);
  if (!entry) return undefined;
  if (Date.now() - entry.updatedAt > maxAgeMs) {
    recentPlaybackProgressMap.delete(itemId);
    return undefined;
  }
  return entry;
}

export function clearRecentPlaybackProgress(itemId: string): void {
  if (!itemId) return;
  recentPlaybackProgressMap.delete(itemId);
}

