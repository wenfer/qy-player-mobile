import { create } from 'zustand';
import * as FileSystem from 'expo-file-system/legacy';
import { storageService } from './storage-service';
import { JellyfinItem } from '../api/jellyfin-client';
import { formatByteSize } from '../../core/utils/formatters';

export type DownloadStatus = 'idle' | 'downloading' | 'paused' | 'completed' | 'failed';

export interface DownloadItem {
  id: string; // Item Id or Episode Id
  title: string;
  seriesName?: string;
  seasonEpisode?: string;
  posterUrl?: string;
  videoUrl: string; // Remote stream/file URL
  localUri?: string; // Local file:/// path once downloaded
  totalBytes: number;
  downloadedBytes: number;
  progress: number; // 0..1
  status: DownloadStatus;
  createdAt: number;
  completedAt?: number;
  error?: string;
}

const DOWNLOADS_KEY = 'offline_downloads';
const DOWNLOAD_DIR = `${FileSystem.documentDirectory || ''}offline_media/`;
const PROGRESS_PERSIST_INTERVAL_MS = 1000;
const lastProgressPersistAt = new Map<string, number>();

function fnv1aHex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function buildSafeDownloadFilename(itemId: string): string {
  const clean = itemId.replace(/[^a-zA-Z0-9_-]/g, '');
  if (clean === itemId && clean.length > 0 && clean.length <= 80) {
    return `${clean}.mp4`;
  }
  const hash = fnv1aHex(itemId);
  return `${clean.slice(0, 32) || 'media'}_${hash}.mp4`;
}

export const formatBytes = formatByteSize;

const SENSITIVE_DOWNLOAD_QUERY_KEYS = new Set([
  'api_key',
  'sign',
  'token',
  'auth',
  'p',
  't',
  's',
  'password',
  'key',
]);

export function sanitizeDownloadForStorage(item: DownloadItem): DownloadItem {
  if (item.status !== 'completed' || !item.localUri || !item.videoUrl) {
    return item;
  }
  try {
    const parsed = new URL(item.videoUrl);
    const keysToDelete: string[] = [];
    parsed.searchParams.forEach((_, paramKey) => {
      if (SENSITIVE_DOWNLOAD_QUERY_KEYS.has(paramKey.toLowerCase())) {
        keysToDelete.push(paramKey);
      }
    });
    if (keysToDelete.length === 0) return item;
    for (const k of keysToDelete) {
      parsed.searchParams.delete(k);
    }
    return {
      ...item,
      videoUrl: parsed.toString(),
    };
  } catch {
    return item;
  }
}

export class DownloadStorageService {
  static getDownloads(): DownloadItem[] {
    const raw = storageService.preferences.getString(DOWNLOADS_KEY);
    if (!raw) return [];
    try {
      return JSON.parse(raw);
    } catch {
      return [];
    }
  }

  static saveDownloads(items: DownloadItem[]): void {
    const sanitized = items.map(sanitizeDownloadForStorage);
    storageService.preferences.setString(DOWNLOADS_KEY, JSON.stringify(sanitized));
  }
}

// Active DownloadResumable map in module scope to prevent re-instantiation
const activeDownloadTasks = new Map<string, FileSystem.DownloadResumable>();

export interface DownloadStore {
  items: DownloadItem[];
  addDownload: (
    item: JellyfinItem,
    videoUrl: string,
    options?: { headers?: Record<string, string>; posterUrl?: string }
  ) => Promise<void>;
  pauseDownload: (id: string) => Promise<void>;
  resumeDownload: (id: string) => Promise<void>;
  removeDownload: (id: string) => Promise<void>;
  clearAllCompleted: () => Promise<void>;
  pauseAll: () => Promise<void>;
  resumeAll: () => Promise<void>;
  retryFailed: (id: string) => Promise<void>;
  retryAllFailed: () => Promise<void>;
  moveQueueItem: (id: string, direction: 'up' | 'down') => void;
  isItemDownloaded: (id: string) => boolean;
  getItemDownload: (id: string) => DownloadItem | undefined;
  getTotalDownloadedBytes: () => number;
}

export const useDownloadStore = create<DownloadStore>((set, get) => {
  const initialItems = DownloadStorageService.getDownloads();

  const persist = (items: DownloadItem[]) => {
    set({ items });
    DownloadStorageService.saveDownloads(items);
  };

  const ensureDownloadDirectory = async () => {
    try {
      const dirInfo = await FileSystem.getInfoAsync(DOWNLOAD_DIR);
      if (!dirInfo.exists) {
        await FileSystem.makeDirectoryAsync(DOWNLOAD_DIR, { intermediates: true });
      }
    } catch {
      // directory creation attempt
    }
  };

  return {
    items: initialItems,

    isItemDownloaded: (id: string) => {
      const found = get().items.find((i) => i.id === id);
      return found?.status === 'completed';
    },

    getItemDownload: (id: string) => {
      return get().items.find((i) => i.id === id);
    },

    getTotalDownloadedBytes: () => {
      return get().items.reduce((acc, curr) => {
        if (curr.status === 'completed') {
          return acc + (curr.totalBytes || curr.downloadedBytes || 0);
        }
        return acc + (curr.downloadedBytes || 0);
      }, 0);
    },

    addDownload: async (
      item: JellyfinItem,
      videoUrl: string,
      options?: { headers?: Record<string, string>; posterUrl?: string }
    ) => {
      await ensureDownloadDirectory();

      const existing = get().items.find((i) => i.id === item.Id);
      if (existing && existing.status === 'completed') {
        return;
      }

      const displayTitle = item.SeriesName ? item.SeriesName : item.Name;
      const seasonEpisode = item.SeriesName
        ? `S${item.ParentIndexNumber ?? 1} E${item.IndexNumber ?? 1} · ${item.Name}`
        : undefined;

      // Generate collision-free local file path
      const fileUri = `${DOWNLOAD_DIR}${buildSafeDownloadFilename(item.Id)}`;

      const newDownload: DownloadItem = {
        id: item.Id,
        title: displayTitle,
        seriesName: item.SeriesName,
        seasonEpisode,
        posterUrl: options?.posterUrl,
        videoUrl,
        localUri: fileUri,
        totalBytes: 0,
        downloadedBytes: 0,
        progress: 0,
        status: 'downloading',
        createdAt: Date.now(),
      };

      const updated = [newDownload, ...get().items.filter((i) => i.id !== item.Id)];
      persist(updated);

      // Setup callback
      const callback: FileSystem.FileSystemNetworkTaskProgressCallback<FileSystem.DownloadProgressData> = (
        progressData
      ) => {
        const total = progressData.totalBytesExpectedToWrite;
        const written = progressData.totalBytesWritten;
        const prog = total > 0 ? Math.min(1, written / total) : 0;

        const currentItems = get().items;
        const nextItems = currentItems.map((it) => {
          if (it.id === item.Id) {
            return {
              ...it,
              totalBytes: total > 0 ? total : it.totalBytes,
              downloadedBytes: written,
              progress: prog,
              status: 'downloading' as DownloadStatus,
            };
          }
          return it;
        });

        set({ items: nextItems });
        const now = Date.now();
        if (now - (lastProgressPersistAt.get(item.Id) ?? 0) >= PROGRESS_PERSIST_INTERVAL_MS) {
          lastProgressPersistAt.set(item.Id, now);
          DownloadStorageService.saveDownloads(nextItems);
        }
      };

      try {
        const downloadTask = FileSystem.createDownloadResumable(
          videoUrl,
          fileUri,
          { headers: options?.headers },
          callback
        );

        activeDownloadTasks.set(item.Id, downloadTask);

        const result = await downloadTask.downloadAsync();
        activeDownloadTasks.delete(item.Id);
        lastProgressPersistAt.delete(item.Id);

        if (result && result.uri) {
          const finalItems = get().items.map((it) => {
            if (it.id === item.Id) {
              return {
                ...it,
                localUri: result.uri,
                status: 'completed' as DownloadStatus,
                progress: 1,
                completedAt: Date.now(),
              };
            }
            return it;
          });
          persist(finalItems);
        }
      } catch (err: any) {
        activeDownloadTasks.delete(item.Id);
        lastProgressPersistAt.delete(item.Id);
        const failedItems = get().items.map((it) => {
          if (it.id === item.Id) {
            return {
              ...it,
              status: 'failed' as DownloadStatus,
              error: err?.message || '下载中断或网络错误',
            };
          }
          return it;
        });
        persist(failedItems);
      }
    },

    pauseDownload: async (id: string) => {
      const task = activeDownloadTasks.get(id);
      if (task) {
        try {
          await task.pauseAsync();
        } catch {
          // ignore pause error
        }
        activeDownloadTasks.delete(id);
      }
      lastProgressPersistAt.delete(id);

      const updated = get().items.map((it) => {
        if (it.id === id) {
          return { ...it, status: 'paused' as DownloadStatus };
        }
        return it;
      });
      persist(updated);
    },

    resumeDownload: async (id: string) => {
      const item = get().items.find((i) => i.id === id);
      if (!item) return;

      const updated = get().items.map((it) => {
        if (it.id === id) {
          return { ...it, status: 'downloading' as DownloadStatus, error: undefined };
        }
        return it;
      });
      persist(updated);

      const callback: FileSystem.FileSystemNetworkTaskProgressCallback<FileSystem.DownloadProgressData> = (
        progressData
      ) => {
        const total = progressData.totalBytesExpectedToWrite;
        const written = progressData.totalBytesWritten;
        const prog = total > 0 ? Math.min(1, written / total) : 0;

        const currentItems = get().items;
        const nextItems = currentItems.map((it) => {
          if (it.id === id) {
            return {
              ...it,
              totalBytes: total > 0 ? total : it.totalBytes,
              downloadedBytes: written,
              progress: prog,
              status: 'downloading' as DownloadStatus,
            };
          }
          return it;
        });
        set({ items: nextItems });
        const now = Date.now();
        if (now - (lastProgressPersistAt.get(id) ?? 0) >= PROGRESS_PERSIST_INTERVAL_MS) {
          lastProgressPersistAt.set(id, now);
          DownloadStorageService.saveDownloads(nextItems);
        }
      };

      try {
        const downloadTask = FileSystem.createDownloadResumable(
          item.videoUrl,
          item.localUri || `${DOWNLOAD_DIR}${buildSafeDownloadFilename(id)}`,
          {},
          callback
        );

        activeDownloadTasks.set(id, downloadTask);
        const result = await downloadTask.resumeAsync();
        activeDownloadTasks.delete(id);
        lastProgressPersistAt.delete(id);

        if (result && result.uri) {
          const finalItems = get().items.map((it) => {
            if (it.id === id) {
              return {
                ...it,
                localUri: result.uri,
                status: 'completed' as DownloadStatus,
                progress: 1,
                completedAt: Date.now(),
              };
            }
            return it;
          });
          persist(finalItems);
        }
      } catch (err: any) {
        activeDownloadTasks.delete(id);
        lastProgressPersistAt.delete(id);
        const failedItems = get().items.map((it) => {
          if (it.id === id) {
            return {
              ...it,
              status: 'failed' as DownloadStatus,
              error: err?.message || '继续下载失败',
            };
          }
          return it;
        });
        persist(failedItems);
      }
    },

    removeDownload: async (id: string) => {
      const task = activeDownloadTasks.get(id);
      if (task) {
        try {
          await task.pauseAsync();
        } catch {
          // ignore
        }
        activeDownloadTasks.delete(id);
      }
      lastProgressPersistAt.delete(id);

      const item = get().items.find((i) => i.id === id);
      if (item?.localUri) {
        try {
          await FileSystem.deleteAsync(item.localUri, { idempotent: true });
        } catch {
          // ignore delete error
        }
      }

      const updated = get().items.filter((i) => i.id !== id);
      persist(updated);
    },

    clearAllCompleted: async () => {
      const completed = get().items.filter((i) => i.status === 'completed');
      for (const it of completed) {
        if (it.localUri) {
          try {
            await FileSystem.deleteAsync(it.localUri, { idempotent: true });
          } catch {
            // ignore
          }
        }
      }

      const remaining = get().items.filter((i) => i.status !== 'completed');
      persist(remaining);
    },

    pauseAll: async () => {
      const downloading = get().items.filter((i) => i.status === 'downloading');
      await Promise.all(downloading.map((it) => get().pauseDownload(it.id)));
    },

    resumeAll: async () => {
      const pausedOrFailed = get().items.filter(
        (i) => i.status === 'paused' || i.status === 'failed'
      );
      for (const it of pausedOrFailed) {
        // Resume sequentially or in parallel
        await get().resumeDownload(it.id);
      }
    },

    retryFailed: async (id: string) => {
      await get().resumeDownload(id);
    },

    retryAllFailed: async () => {
      const failed = get().items.filter((i) => i.status === 'failed');
      for (const it of failed) {
        await get().resumeDownload(it.id);
      }
    },

    moveQueueItem: (id: string, direction: 'up' | 'down') => {
      const current = [...get().items];
      const index = current.findIndex((i) => i.id === id);
      if (index === -1) return;

      if (direction === 'up' && index > 0) {
        const temp = current[index];
        current[index] = current[index - 1];
        current[index - 1] = temp;
        persist(current);
      } else if (direction === 'down' && index < current.length - 1) {
        const temp = current[index];
        current[index] = current[index + 1];
        current[index + 1] = temp;
        persist(current);
      }
    },
  };
});
