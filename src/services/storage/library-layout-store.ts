import { create } from 'zustand';
import { storageService } from './storage-service';

export type PosterGridColumns = 2 | 3 | 4;

export interface LibraryLayoutSettings {
  posterColumns: PosterGridColumns; // 2 列大图 / 3 列标准 / 4 列紧凑
  showResolutionBadge: boolean; // 显示画质分辨率角标 (4K / 1080P)
  showRatingBadge: boolean; // 显示社区/豆瓣星级评分
  showYear: boolean; // 显示上映年份
}

const LIBRARY_LAYOUT_SETTINGS_KEY = 'library_layout_density_settings_v1';

export const DEFAULT_LIBRARY_LAYOUT_SETTINGS: LibraryLayoutSettings = {
  posterColumns: 3,
  showResolutionBadge: true,
  showRatingBadge: true,
  showYear: true,
};

export class LibraryLayoutStorageService {
  static getSettings(): LibraryLayoutSettings {
    const raw = storageService.preferences.getString(LIBRARY_LAYOUT_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_LIBRARY_LAYOUT_SETTINGS };
    try {
      const parsed = JSON.parse(raw);
      return {
        ...DEFAULT_LIBRARY_LAYOUT_SETTINGS,
        ...parsed,
      };
    } catch {
      return { ...DEFAULT_LIBRARY_LAYOUT_SETTINGS };
    }
  }

  static saveSettings(settings: LibraryLayoutSettings): void {
    storageService.preferences.setString(
      LIBRARY_LAYOUT_SETTINGS_KEY,
      JSON.stringify(settings)
    );
  }
}

export interface LibraryLayoutStore extends LibraryLayoutSettings {
  setPosterColumns: (cols: PosterGridColumns) => void;
  setShowResolutionBadge: (show: boolean) => void;
  setShowRatingBadge: (show: boolean) => void;
  setShowYear: (show: boolean) => void;
  resetLayoutSettings: () => void;
}

export const useLibraryLayoutStore = create<LibraryLayoutStore>((set, get) => {
  const initial = LibraryLayoutStorageService.getSettings();

  return {
    ...initial,

    setPosterColumns: (cols: PosterGridColumns) => {
      const updated = { ...get(), posterColumns: cols };
      set({ posterColumns: cols });
      LibraryLayoutStorageService.saveSettings(updated);
    },

    setShowResolutionBadge: (show: boolean) => {
      const updated = { ...get(), showResolutionBadge: show };
      set({ showResolutionBadge: show });
      LibraryLayoutStorageService.saveSettings(updated);
    },

    setShowRatingBadge: (show: boolean) => {
      const updated = { ...get(), showRatingBadge: show };
      set({ showRatingBadge: show });
      LibraryLayoutStorageService.saveSettings(updated);
    },

    setShowYear: (show: boolean) => {
      const updated = { ...get(), showYear: show };
      set({ showYear: show });
      LibraryLayoutStorageService.saveSettings(updated);
    },

    resetLayoutSettings: () => {
      set({ ...DEFAULT_LIBRARY_LAYOUT_SETTINGS });
      LibraryLayoutStorageService.saveSettings(DEFAULT_LIBRARY_LAYOUT_SETTINGS);
    },
  };
});
