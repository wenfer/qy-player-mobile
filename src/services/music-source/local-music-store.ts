import { create } from 'zustand';
import * as FileSystem from 'expo-file-system/legacy';
import { storageService } from '../storage/storage-service';
import { MusicTrackItem } from './types';
import {
  evaluateLocalAudioFilter,
  extractFileNameFromUri,
  LocalAudioFilterOptions,
  probeLocalAudioFileSize,
  ScannedLocalAudio,
  SUPPORTED_AUDIO_EXTENSIONS,
} from './local-music-scanner';

export const LOCAL_MUSIC_PLAYLIST_KEY = '@qy_local_music_playlist_v1';
export const LOCAL_MUSIC_CACHE_DIR = `${FileSystem.documentDirectory || ''}local_music/`;

export type LocalMusicDownloadStatus = 'idle' | 'downloading' | 'completed' | 'failed';
export type LocalMusicOrigin = 'cached' | 'scanned';

export interface LocalMusicEntry {
  id: string;
  track: MusicTrackItem;
  localUri?: string;
  remoteUrl?: string;
  headers?: Record<string, string>;
  origin: LocalMusicOrigin;
  downloadStatus: LocalMusicDownloadStatus;
  progress: number;
  fileSize?: number;
  addedAt: number;
  lastPlayedAt: number;
  error?: string;
}

const activeMusicDownloads = new Map<string, FileSystem.DownloadResumable>();

function hashId(input: string): string {
  let hash = 5381;
  for (let i = 0; i < input.length; i++) {
    hash = ((hash << 5) + hash + input.charCodeAt(i)) >>> 0;
  }
  return hash.toString(36);
}

export function isManagedCacheFile(uri?: string): boolean {
  if (!uri) return false;
  return uri.startsWith(LOCAL_MUSIC_CACHE_DIR) || uri.includes('/local_music/');
}

export function inferAudioExtension(url: string): string {
  const clean = (url || '').split('?')[0].split('#')[0].toLowerCase();
  for (const ext of SUPPORTED_AUDIO_EXTENSIONS) {
    if (clean.endsWith(ext)) return ext;
  }
  return '.mp3';
}

export function buildCacheFileUri(id: string, streamUrl: string): string {
  const safePrefix = id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 32) || 'track';
  const ext = inferAudioExtension(streamUrl);
  return `${LOCAL_MUSIC_CACHE_DIR}${safePrefix}_${hashId(id)}${ext}`;
}

const SENSITIVE_HEADER_KEYS = new Set([
  'authorization',
  'x-emby-token',
  'cookie',
  'set-cookie',
]);

function stripSensitiveHeaders(headers?: Record<string, string>): Record<string, string> | undefined {
  if (!headers) return undefined;
  const cleaned: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers)) {
    if (!SENSITIVE_HEADER_KEYS.has(k.toLowerCase())) {
      cleaned[k] = v;
    }
  }
  return Object.keys(cleaned).length > 0 ? cleaned : undefined;
}

export class LocalMusicStorageService {
  static getEntries(): LocalMusicEntry[] {
    const raw = storageService.preferences.getString(LOCAL_MUSIC_PLAYLIST_KEY);
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as LocalMusicEntry[]) : [];
    } catch {
      return [];
    }
  }

  static saveEntries(entries: LocalMusicEntry[]): void {
    const sanitized = entries.map((entry) => ({
      ...entry,
      headers: stripSensitiveHeaders(entry.headers),
      track: entry.track.ExternalHeaders
        ? { ...entry.track, ExternalHeaders: stripSensitiveHeaders(entry.track.ExternalHeaders) }
        : entry.track,
    }));
    storageService.preferences.setString(LOCAL_MUSIC_PLAYLIST_KEY, JSON.stringify(sanitized));
  }
}

export interface LocalMusicStore {
  entries: LocalMusicEntry[];
  recordAndCacheTrack: (
    track: MusicTrackItem,
    streamUrl: string,
    headers?: Record<string, string>
  ) => Promise<void>;
  retryDownload: (id: string) => Promise<void>;
  getUsableLocalUri: (id: string) => Promise<string | null>;
  addScannedTracks: (files: ScannedLocalAudio[]) => { added: number; skipped: number };
  pruneFilteredScannedTracks: (
    options: LocalAudioFilterOptions
  ) => Promise<{ removed: number }>;
  removeTrack: (id: string) => Promise<{ deletedFile: boolean }>;
  removeTracks: (ids: string[]) => Promise<{ removedCount: number; deletedFiles: number }>;
  clearPlaylist: () => Promise<{ deletedFiles: number }>;
  getTotalCachedBytes: () => number;
  isTrackCached: (id: string) => boolean;
  getPlaylistTracks: () => MusicTrackItem[];
}

export const useLocalMusicStore = create<LocalMusicStore>((set, get) => {
  const persist = (entries: LocalMusicEntry[]) => {
    set({ entries });
    LocalMusicStorageService.saveEntries(entries);
  };

  const ensureCacheDirectory = async () => {
    try {
      const dirInfo = await FileSystem.getInfoAsync(LOCAL_MUSIC_CACHE_DIR);
      if (!dirInfo.exists) {
        await FileSystem.makeDirectoryAsync(LOCAL_MUSIC_CACHE_DIR, { intermediates: true });
      }
    } catch {
      // ignore directory creation error
    }
  };

  const startDownloadForEntry = async (
    id: string,
    remoteUrl: string,
    headers?: Record<string, string>
  ): Promise<void> => {
    if (activeMusicDownloads.has(id)) return;

    await ensureCacheDirectory();
    if (!get().entries.some((e) => e.id === id)) return;

    const targetUri = buildCacheFileUri(id, remoteUrl);
    persist(
      get().entries.map((e) =>
        e.id === id
          ? {
              ...e,
              remoteUrl,
              headers,
              localUri: targetUri,
              downloadStatus: 'downloading',
              progress: 0,
              error: undefined,
            }
          : e
      )
    );

    let lastReportedProgress = -1;
    let lastProgressUpdateAt = 0;

    const onProgress: FileSystem.FileSystemNetworkTaskProgressCallback<FileSystem.DownloadProgressData> =
      (progressData) => {
        const total = progressData.totalBytesExpectedToWrite;
        const written = progressData.totalBytesWritten;
        const prog = total > 0 ? Math.min(1, written / total) : 0;
        const now = Date.now();
        if (
          lastReportedProgress >= 0 &&
          prog < 1 &&
          prog - lastReportedProgress < 0.05 &&
          now - lastProgressUpdateAt < 250
        ) {
          return;
        }
        lastReportedProgress = prog;
        lastProgressUpdateAt = now;

        if (!get().entries.some((e) => e.id === id)) return;
        set({
          entries: get().entries.map((e) =>
            e.id === id
              ? {
                  ...e,
                  downloadStatus: 'downloading',
                  progress: prog,
                  fileSize: total > 0 ? total : written > 0 ? written : e.fileSize,
                }
              : e
          ),
        });
      };

    const resumable = FileSystem.createDownloadResumable(
      remoteUrl,
      targetUri,
      headers ? { headers } : {},
      onProgress
    );
    activeMusicDownloads.set(id, resumable);

    try {
      const result = await resumable.downloadAsync();
      activeMusicDownloads.delete(id);

      const stillExists = get().entries.some((e) => e.id === id);
      if (!stillExists) {
        await FileSystem.deleteAsync(targetUri, { idempotent: true }).catch(() => {});
        return;
      }

      if (result?.uri) {
        let finalSize: number | undefined;
        try {
          const info = await FileSystem.getInfoAsync(result.uri);
          if (info.exists && !info.isDirectory && typeof info.size === 'number') {
            finalSize = info.size;
          }
        } catch {
          // ignore size probe error
        }

        persist(
          get().entries.map((e) =>
            e.id === id
              ? {
                  ...e,
                  localUri: result.uri,
                  downloadStatus: 'completed',
                  progress: 1,
                  fileSize: finalSize ?? e.fileSize,
                  error: undefined,
                  track: {
                    ...e.track,
                    LocalAudioUri: result.uri,
                    LocalFileSize: finalSize ?? e.fileSize,
                  },
                }
              : e
          )
        );
      } else {
        throw new Error('下载结果为空');
      }
    } catch (err: unknown) {
      activeMusicDownloads.delete(id);
      await FileSystem.deleteAsync(targetUri, { idempotent: true }).catch(() => {});

      if (!get().entries.some((e) => e.id === id)) return;
      const errMsg = err instanceof Error ? err.message : '音频缓存失败';
      persist(
        get().entries.map((e) =>
          e.id === id
            ? {
                ...e,
                localUri: undefined,
                downloadStatus: 'failed',
                progress: 0,
                error: errMsg,
              }
            : e
        )
      );
    }
  };

  return {
    entries: LocalMusicStorageService.getEntries(),

    recordAndCacheTrack: async (track, streamUrl, headers) => {
      const now = Date.now();
      const current = get().entries;
      const existing = current.find((e) => e.id === track.Id);
      const isLocalSource =
        streamUrl.startsWith('file://') ||
        streamUrl.startsWith('content://') ||
        track.ExternalSourceType === 'local';

      const cleanTrack: MusicTrackItem = {
        ...track,
        ExternalAudioStreamUrl: streamUrl,
        ExternalLazyResolve: false,
      };

      if (isLocalSource) {
        const entry: LocalMusicEntry = {
          id: track.Id,
          track: {
            ...cleanTrack,
            LocalAudioUri: streamUrl,
          },
          localUri: streamUrl,
          remoteUrl: existing?.remoteUrl,
          origin: existing?.origin || (isManagedCacheFile(streamUrl) ? 'cached' : 'scanned'),
          downloadStatus: 'completed',
          progress: 1,
          fileSize: existing?.fileSize ?? track.LocalFileSize,
          addedAt: existing?.addedAt ?? now,
          lastPlayedAt: now,
        };
        persist([entry, ...current.filter((e) => e.id !== track.Id)]);
        return;
      }

      if (existing && existing.downloadStatus === 'completed' && existing.localUri) {
        const refreshed: LocalMusicEntry = {
          ...existing,
          track: {
            ...cleanTrack,
            LocalAudioUri: existing.localUri,
            LocalFileSize: existing.fileSize,
          },
          remoteUrl: streamUrl,
          headers,
          lastPlayedAt: now,
        };
        persist([refreshed, ...current.filter((e) => e.id !== track.Id)]);
        return;
      }

      const initialEntry: LocalMusicEntry = {
        id: track.Id,
        track: cleanTrack,
        remoteUrl: streamUrl,
        headers,
        origin: 'cached',
        downloadStatus: existing?.downloadStatus === 'downloading' ? 'downloading' : 'idle',
        progress: existing?.progress ?? 0,
        fileSize: existing?.fileSize,
        addedAt: existing?.addedAt ?? now,
        lastPlayedAt: now,
      };

      persist([initialEntry, ...current.filter((e) => e.id !== track.Id)]);
      await startDownloadForEntry(track.Id, streamUrl, headers);
    },

    retryDownload: async (id) => {
      const entry = get().entries.find((e) => e.id === id);
      if (!entry || !entry.remoteUrl) return;
      await startDownloadForEntry(id, entry.remoteUrl, entry.headers);
    },

    getUsableLocalUri: async (id) => {
      const entry = get().entries.find((e) => e.id === id);
      if (!entry || entry.downloadStatus !== 'completed' || !entry.localUri) {
        return null;
      }
      if (entry.localUri.startsWith('content://')) {
        return entry.localUri;
      }
      try {
        const info = await FileSystem.getInfoAsync(entry.localUri);
        if (info.exists) {
          return entry.localUri;
        }
      } catch {
        // file missing or unreadable
      }
      persist(
        get().entries.map((e) =>
          e.id === id
            ? {
                ...e,
                localUri: undefined,
                downloadStatus: 'idle',
                progress: 0,
              }
            : e
        )
      );
      return null;
    },

    addScannedTracks: (files) => {
      if (files.length === 0) return { added: 0, skipped: 0 };
      const current = get().entries;
      const existingIds = new Set(current.map((e) => e.id));
      const existingUris = new Set(current.map((e) => e.localUri).filter(Boolean));
      const now = Date.now();
      const newEntries: LocalMusicEntry[] = [];
      let skipped = 0;

      for (const file of files) {
        if (existingIds.has(file.id) || existingUris.has(file.localUri)) {
          skipped += 1;
          continue;
        }
        existingIds.add(file.id);
        existingUris.add(file.localUri);
        newEntries.push({
          id: file.id,
          track: file.track,
          localUri: file.localUri,
          origin: 'scanned',
          downloadStatus: 'completed',
          progress: 1,
          fileSize: file.fileSize,
          addedAt: now,
          lastPlayedAt: now,
        });
      }

      if (newEntries.length > 0) {
        persist([...newEntries, ...current]);
      }

      return { added: newEntries.length, skipped };
    },

    pruneFilteredScannedTracks: async (options) => {
      const current = get().entries;
      if (current.length === 0) return { removed: 0 };

      const minBytes = Math.max(0, options.minFileSizeBytes ?? 0);
      const keptEntries: LocalMusicEntry[] = [];
      let removed = 0;
      let changed = false;

      for (const entry of current) {
        if (entry.origin !== 'scanned') {
          keptEntries.push(entry);
          continue;
        }

        const uri = entry.localUri || entry.track.LocalAudioUri || '';
        const filename = uri ? extractFileNameFromUri(uri) : entry.track.Name;
        let fileSize = entry.fileSize ?? entry.track.LocalFileSize;

        if (fileSize === undefined && minBytes > 0 && uri.startsWith('file://')) {
          fileSize = await probeLocalAudioFileSize(uri);
        }

        const verdict = evaluateLocalAudioFilter(
          {
            uri,
            filename,
            fileSize,
          },
          options
        );

        if (!verdict.included) {
          removed += 1;
          changed = true;
          continue;
        }

        if (fileSize !== undefined && entry.fileSize === undefined) {
          changed = true;
          keptEntries.push({
            ...entry,
            fileSize,
            track: {
              ...entry.track,
              LocalFileSize: fileSize,
            },
          });
        } else {
          keptEntries.push(entry);
        }
      }

      if (changed) {
        persist(keptEntries);
      }

      return { removed };
    },

    removeTrack: async (id) => {
      const task = activeMusicDownloads.get(id);
      if (task) {
        activeMusicDownloads.delete(id);
        await task.pauseAsync().catch(() => {});
      }

      const target = get().entries.find((e) => e.id === id);
      persist(get().entries.filter((e) => e.id !== id));

      if (
        target?.localUri &&
        (target.origin === 'cached' || isManagedCacheFile(target.localUri))
      ) {
        await FileSystem.deleteAsync(target.localUri, { idempotent: true }).catch(() => {});
        return { deletedFile: true };
      }

      return { deletedFile: false };
    },

    removeTracks: async (ids) => {
      const idSet = new Set(ids.filter(Boolean));
      if (idSet.size === 0) {
        return { removedCount: 0, deletedFiles: 0 };
      }

      const tasksToPause: FileSystem.DownloadResumable[] = [];
      for (const id of idSet) {
        const task = activeMusicDownloads.get(id);
        if (task) {
          activeMusicDownloads.delete(id);
          tasksToPause.push(task);
        }
      }
      if (tasksToPause.length > 0) {
        await Promise.all(tasksToPause.map((task) => task.pauseAsync().catch(() => {})));
      }

      const current = get().entries;
      const removedEntries = current.filter((e) => idSet.has(e.id));
      if (removedEntries.length === 0) {
        return { removedCount: 0, deletedFiles: 0 };
      }

      const remainingEntries = current.filter((e) => !idSet.has(e.id));
      persist(remainingEntries);

      let deletedFiles = 0;
      const deletedUris = new Set<string>();
      for (const entry of removedEntries) {
        if (
          entry.localUri &&
          (entry.origin === 'cached' || isManagedCacheFile(entry.localUri)) &&
          !deletedUris.has(entry.localUri)
        ) {
          deletedUris.add(entry.localUri);
          await FileSystem.deleteAsync(entry.localUri, { idempotent: true }).catch(() => {});
          deletedFiles += 1;
        }
      }

      return { removedCount: removedEntries.length, deletedFiles };
    },

    clearPlaylist: async () => {
      const tasks = Array.from(activeMusicDownloads.entries());
      activeMusicDownloads.clear();
      await Promise.all(tasks.map(([, task]) => task.pauseAsync().catch(() => {})));

      persist([]);
      return { deletedFiles: 0 };
    },

    getTotalCachedBytes: () => {
      return get().entries.reduce((sum, entry) => {
        if (entry.downloadStatus === 'completed') {
          return sum + (entry.fileSize || 0);
        }
        return sum;
      }, 0);
    },

    isTrackCached: (id) => {
      const found = get().entries.find((e) => e.id === id);
      return Boolean(found && found.downloadStatus === 'completed' && found.localUri);
    },

    getPlaylistTracks: () => {
      return get().entries.map((entry) => {
        const usableUrl =
          entry.localUri || entry.remoteUrl || entry.track.ExternalAudioStreamUrl;
        return {
          ...entry.track,
          ExternalAudioStreamUrl: usableUrl,
          LocalAudioUri: entry.localUri,
          LocalFileSize: entry.fileSize,
          ExternalLazyResolve: !usableUrl,
          ExternalSourceType:
            entry.track.ExternalSourceType || (entry.origin === 'scanned' ? 'local' : undefined),
        };
      });
    },
  };
});
