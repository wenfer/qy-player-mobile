import { create } from 'zustand';
import { storageService } from './storage-service';

export interface TraktSyncConfig {
  enabled: boolean;
  clientId: string;
  accessToken: string;
  autoScrobble: boolean;
  scrobbleThresholdPercent: number; // default 80%
  lastSyncAt?: number;
}

export interface DoubanSyncConfig {
  enabled: boolean;
  apiKey?: string;
  cookie?: string;
  showDoubanRating: boolean;
  showDoubanReviews: boolean;
  autoSyncWatched: boolean;
  lastSyncAt?: number;
}

export interface SyncSettings {
  trakt: TraktSyncConfig;
  douban: DoubanSyncConfig;
}

const SYNC_SETTINGS_KEY = 'sync_trakt_douban_settings';

export const DEFAULT_TRAKT_CONFIG: TraktSyncConfig = {
  enabled: false,
  clientId: '',
  accessToken: '',
  autoScrobble: true,
  scrobbleThresholdPercent: 80,
};

export const DEFAULT_DOUBAN_CONFIG: DoubanSyncConfig = {
  enabled: true,
  showDoubanRating: true,
  showDoubanReviews: true,
  autoSyncWatched: false,
};

export const DEFAULT_SYNC_SETTINGS: SyncSettings = {
  trakt: DEFAULT_TRAKT_CONFIG,
  douban: DEFAULT_DOUBAN_CONFIG,
};

export class SyncSettingsStorageService {
  static getSettings(): SyncSettings {
    const raw = storageService.preferences.getString(SYNC_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SYNC_SETTINGS };
    try {
      const parsed = JSON.parse(raw);
      return {
        trakt: { ...DEFAULT_TRAKT_CONFIG, ...(parsed.trakt || {}) },
        douban: { ...DEFAULT_DOUBAN_CONFIG, ...(parsed.douban || {}) },
      };
    } catch {
      return { ...DEFAULT_SYNC_SETTINGS };
    }
  }

  static saveSettings(settings: Partial<SyncSettings>): void {
    const current = this.getSettings();
    const updated: SyncSettings = {
      trakt: { ...current.trakt, ...(settings.trakt || {}) },
      douban: { ...current.douban, ...(settings.douban || {}) },
    };
    storageService.preferences.setString(SYNC_SETTINGS_KEY, JSON.stringify(updated));
  }
}

export interface SyncSettingsStore extends SyncSettings {
  updateTraktConfig: (config: Partial<TraktSyncConfig>) => void;
  updateDoubanConfig: (config: Partial<DoubanSyncConfig>) => void;
  resetSettings: () => void;
}

export const useSyncSettingsStore = create<SyncSettingsStore>((set, get) => {
  const initial = SyncSettingsStorageService.getSettings();

  return {
    ...initial,

    updateTraktConfig: (config: Partial<TraktSyncConfig>) => {
      const currentTrakt = get().trakt;
      const newTrakt = { ...currentTrakt, ...config };
      const currentDouban = get().douban;
      const updated: SyncSettings = { trakt: newTrakt, douban: currentDouban };
      set({ trakt: newTrakt });
      SyncSettingsStorageService.saveSettings(updated);
    },

    updateDoubanConfig: (config: Partial<DoubanSyncConfig>) => {
      const currentDouban = get().douban;
      const newDouban = { ...currentDouban, ...config };
      const currentTrakt = get().trakt;
      const updated: SyncSettings = { trakt: currentTrakt, douban: newDouban };
      set({ douban: newDouban });
      SyncSettingsStorageService.saveSettings(updated);
    },

    resetSettings: () => {
      set({ ...DEFAULT_SYNC_SETTINGS });
      SyncSettingsStorageService.saveSettings(DEFAULT_SYNC_SETTINGS);
    },
  };
});
