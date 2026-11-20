import { create } from 'zustand';
import { storageService } from './storage-service';

export interface SubtitleSettings {
  autoLoadSubtitles: boolean; // 是否默认自动加载字幕 (默认开启)
  preferChinese: boolean;     // 优先匹配中文字幕 (默认开启)
  preferBilingual: boolean;   // 优先双语字幕 (默认开启)
}

const SUBTITLE_SETTINGS_KEY = 'subtitle_settings';

export const DEFAULT_SUBTITLE_SETTINGS: SubtitleSettings = {
  autoLoadSubtitles: true,
  preferChinese: true,
  preferBilingual: true,
};

export class SubtitleSettingsStorageService {
  static getSettings(): SubtitleSettings {
    const raw = storageService.preferences.getString(SUBTITLE_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SUBTITLE_SETTINGS };
    try {
      const parsed = JSON.parse(raw);
      return {
        ...DEFAULT_SUBTITLE_SETTINGS,
        ...parsed,
      };
    } catch {
      return { ...DEFAULT_SUBTITLE_SETTINGS };
    }
  }

  static saveSettings(settings: SubtitleSettings): void {
    storageService.preferences.setString(SUBTITLE_SETTINGS_KEY, JSON.stringify(settings));
  }
}

export interface SubtitleSettingsStore extends SubtitleSettings {
  setAutoLoadSubtitles: (enabled: boolean) => void;
  setPreferChinese: (prefer: boolean) => void;
  setPreferBilingual: (prefer: boolean) => void;
}

export const useSubtitleSettingsStore = create<SubtitleSettingsStore>((set, get) => {
  const initial = SubtitleSettingsStorageService.getSettings();

  return {
    ...initial,

    setAutoLoadSubtitles: (enabled: boolean) => {
      const updated = {
        autoLoadSubtitles: enabled,
        preferChinese: get().preferChinese,
        preferBilingual: get().preferBilingual,
      };
      set({ autoLoadSubtitles: enabled });
      SubtitleSettingsStorageService.saveSettings(updated);
    },

    setPreferChinese: (prefer: boolean) => {
      const updated = {
        autoLoadSubtitles: get().autoLoadSubtitles,
        preferChinese: prefer,
        preferBilingual: get().preferBilingual,
      };
      set({ preferChinese: prefer });
      SubtitleSettingsStorageService.saveSettings(updated);
    },

    setPreferBilingual: (prefer: boolean) => {
      const updated = {
        autoLoadSubtitles: get().autoLoadSubtitles,
        preferChinese: get().preferChinese,
        preferBilingual: prefer,
      };
      set({ preferBilingual: prefer });
      SubtitleSettingsStorageService.saveSettings(updated);
    },
  };
});
