import { create } from 'zustand';
import { storageService } from './storage-service';
import { deobfuscateCredential, obfuscateCredential } from './credential-security';

export interface TraktSyncConfig {
  enabled: boolean;
  clientId: string;
  accessToken: string;
  autoScrobble: boolean;
  scrobbleThresholdPercent: number; // default 80%
  lastSyncAt?: number;
}

export interface SyncSettings {
  trakt: TraktSyncConfig;
}

const SYNC_SETTINGS_KEY = 'sync_trakt_douban_settings';

export const DEFAULT_TRAKT_CONFIG: TraktSyncConfig = {
  enabled: false,
  clientId: '',
  accessToken: '',
  autoScrobble: true,
  scrobbleThresholdPercent: 80,
};

export const DEFAULT_SYNC_SETTINGS: SyncSettings = {
  trakt: DEFAULT_TRAKT_CONFIG,
};

export class SyncSettingsStorageService {
  static getSettings(): SyncSettings {
    const raw = storageService.preferences.getString(SYNC_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SYNC_SETTINGS };
    try {
      const parsed = JSON.parse(raw);
      const traktRaw = parsed.trakt || {};
      return {
        trakt: {
          ...DEFAULT_TRAKT_CONFIG,
          ...traktRaw,
          accessToken: traktRaw.accessToken
            ? deobfuscateCredential(traktRaw.accessToken)
            : '',
        },
      };
    } catch {
      return { ...DEFAULT_SYNC_SETTINGS };
    }
  }

  static saveSettings(settings: Partial<SyncSettings>): void {
    const current = this.getSettings();
    const updated: SyncSettings = {
      trakt: { ...current.trakt, ...(settings.trakt || {}) },
    };
    const secured: SyncSettings = {
      trakt: {
        ...updated.trakt,
        accessToken: updated.trakt.accessToken
          ? obfuscateCredential(updated.trakt.accessToken)
          : '',
      },
    };
    storageService.preferences.setString(SYNC_SETTINGS_KEY, JSON.stringify(secured));
  }
}

export interface SyncSettingsStore extends SyncSettings {
  updateTraktConfig: (config: Partial<TraktSyncConfig>) => void;
  resetSettings: () => void;
  rehydrate: () => void;
}

export const useSyncSettingsStore = create<SyncSettingsStore>((set, get) => {
  const initial = SyncSettingsStorageService.getSettings();

  return {
    ...initial,

    updateTraktConfig: (config: Partial<TraktSyncConfig>) => {
      const currentTrakt = get().trakt;
      const newTrakt = { ...currentTrakt, ...config };
      const updated: SyncSettings = { trakt: newTrakt };
      set({ trakt: newTrakt });
      SyncSettingsStorageService.saveSettings(updated);
    },

    resetSettings: () => {
      set({ ...DEFAULT_SYNC_SETTINGS });
      SyncSettingsStorageService.saveSettings(DEFAULT_SYNC_SETTINGS);
    },

    rehydrate: () => {
      set(SyncSettingsStorageService.getSettings());
    },
  };
});
