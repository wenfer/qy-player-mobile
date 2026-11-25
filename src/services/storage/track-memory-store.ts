import { create } from 'zustand';
import { storageService } from './storage-service';

export interface SeriesTrackPreference {
  audioLanguage?: string;
  audioTitle?: string;
  subtitleLanguage?: string;
  subtitleTitle?: string;
  subtitleIsDisabled?: boolean;
  updatedAt: number;
}

const SERIES_TRACK_MEMORY_KEY = '@qy_series_track_memory_v1';
const MAX_SERIES_ENTRIES = 200;

export class TrackMemoryStorageService {
  static getPreferences(): Record<string, SeriesTrackPreference> {
    const raw = storageService.preferences.getString(SERIES_TRACK_MEMORY_KEY);
    if (!raw) return {};
    try {
      const parsed = JSON.parse(raw);
      return typeof parsed === 'object' && parsed !== null ? parsed : {};
    } catch {
      return {};
    }
  }

  static savePreferences(prefs: Record<string, SeriesTrackPreference>): void {
    const keys = Object.keys(prefs);
    if (keys.length > MAX_SERIES_ENTRIES) {
      // Prune oldest
      keys.sort((a, b) => (prefs[a]?.updatedAt || 0) - (prefs[b]?.updatedAt || 0));
      const pruned = { ...prefs };
      while (Object.keys(pruned).length > MAX_SERIES_ENTRIES) {
        const oldestKey = keys.shift();
        if (oldestKey) delete pruned[oldestKey];
      }
      storageService.preferences.setString(SERIES_TRACK_MEMORY_KEY, JSON.stringify(pruned));
      return;
    }
    storageService.preferences.setString(SERIES_TRACK_MEMORY_KEY, JSON.stringify(prefs));
  }
}

export interface TrackMemoryStore {
  preferences: Record<string, SeriesTrackPreference>;
  getSeriesPreference: (seriesId: string) => SeriesTrackPreference | undefined;
  saveSeriesAudioPreference: (
    seriesId: string,
    track: { language?: string; title?: string }
  ) => void;
  saveSeriesSubtitlePreference: (
    seriesId: string,
    track: { language?: string; title?: string; isDisabled?: boolean }
  ) => void;
  clearAllPreferences: () => void;
}

export const useTrackMemoryStore = create<TrackMemoryStore>((set, get) => {
  const initial = TrackMemoryStorageService.getPreferences();

  return {
    preferences: initial,

    getSeriesPreference: (seriesId: string) => {
      if (!seriesId) return undefined;
      return get().preferences[seriesId];
    },

    saveSeriesAudioPreference: (
      seriesId: string,
      track: { language?: string; title?: string }
    ) => {
      if (!seriesId) return;
      const current = get().preferences[seriesId] || { updatedAt: Date.now() };
      const updatedEntry: SeriesTrackPreference = {
        ...current,
        audioLanguage: track.language?.toLowerCase(),
        audioTitle: track.title,
        updatedAt: Date.now(),
      };
      const nextPrefs = {
        ...get().preferences,
        [seriesId]: updatedEntry,
      };
      set({ preferences: nextPrefs });
      TrackMemoryStorageService.savePreferences(nextPrefs);
    },

    saveSeriesSubtitlePreference: (
      seriesId: string,
      track: { language?: string; title?: string; isDisabled?: boolean }
    ) => {
      if (!seriesId) return;
      const current = get().preferences[seriesId] || { updatedAt: Date.now() };
      const updatedEntry: SeriesTrackPreference = {
        ...current,
        subtitleLanguage: track.language?.toLowerCase(),
        subtitleTitle: track.title,
        subtitleIsDisabled: Boolean(track.isDisabled),
        updatedAt: Date.now(),
      };
      const nextPrefs = {
        ...get().preferences,
        [seriesId]: updatedEntry,
      };
      set({ preferences: nextPrefs });
      TrackMemoryStorageService.savePreferences(nextPrefs);
    },

    clearAllPreferences: () => {
      set({ preferences: {} });
      TrackMemoryStorageService.savePreferences({});
    },
  };
});
