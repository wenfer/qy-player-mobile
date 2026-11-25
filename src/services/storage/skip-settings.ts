import { create } from 'zustand';
import { storageService } from './storage-service';

export interface SkipSettings {
  skipIntroSeconds: number; // 0 = 禁用, 60, 85, 90, 100, 120
  skipOutroSeconds: number; // 0 = 禁用, 60, 90, 120, 150
  autoSkipIntro: boolean;   // 是否片头自动跳过 (默认关闭，以防非标准剧集误跳)
  autoSkipOutro: boolean;   // 是否片尾自动跳转下一集
  autoPlayNextEpisode: boolean; // 剧集播放完毕自动连播下一集
  autoPlayCountdownSeconds: number; // 连播自动倒计时秒数: 3, 5, 10, 15
}

const SKIP_SETTINGS_KEY = 'skip_settings';

export const DEFAULT_SKIP_SETTINGS: SkipSettings = {
  skipIntroSeconds: 90,
  skipOutroSeconds: 120,
  autoSkipIntro: false,
  autoSkipOutro: false,
  autoPlayNextEpisode: true,
  autoPlayCountdownSeconds: 5,
};

export class SkipSettingsStorageService {
  static getSettings(): SkipSettings {
    const raw = storageService.preferences.getString(SKIP_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SKIP_SETTINGS };
    try {
      const parsed = JSON.parse(raw);
      return {
        ...DEFAULT_SKIP_SETTINGS,
        ...parsed,
      };
    } catch {
      return { ...DEFAULT_SKIP_SETTINGS };
    }
  }

  static saveSettings(settings: SkipSettings): void {
    storageService.preferences.setString(SKIP_SETTINGS_KEY, JSON.stringify(settings));
  }
}

export interface SkipSettingsStore extends SkipSettings {
  setSkipIntroSeconds: (seconds: number) => void;
  setSkipOutroSeconds: (seconds: number) => void;
  setAutoSkipIntro: (enabled: boolean) => void;
  setAutoSkipOutro: (enabled: boolean) => void;
  setAutoPlayNextEpisode: (enabled: boolean) => void;
  setAutoPlayCountdownSeconds: (seconds: number) => void;
}

export const useSkipSettingsStore = create<SkipSettingsStore>((set, get) => {
  const initial = SkipSettingsStorageService.getSettings();

  return {
    ...initial,

    setSkipIntroSeconds: (seconds: number) => {
      const updated = { ...get(), skipIntroSeconds: seconds };
      set({ skipIntroSeconds: seconds });
      SkipSettingsStorageService.saveSettings(updated);
    },

    setSkipOutroSeconds: (seconds: number) => {
      const updated = { ...get(), skipOutroSeconds: seconds };
      set({ skipOutroSeconds: seconds });
      SkipSettingsStorageService.saveSettings(updated);
    },

    setAutoSkipIntro: (enabled: boolean) => {
      const updated = { ...get(), autoSkipIntro: enabled };
      set({ autoSkipIntro: enabled });
      SkipSettingsStorageService.saveSettings(updated);
    },

    setAutoSkipOutro: (enabled: boolean) => {
      const updated = { ...get(), autoSkipOutro: enabled };
      set({ autoSkipOutro: enabled });
      SkipSettingsStorageService.saveSettings(updated);
    },

    setAutoPlayNextEpisode: (enabled: boolean) => {
      const updated = { ...get(), autoPlayNextEpisode: enabled };
      set({ autoPlayNextEpisode: enabled });
      SkipSettingsStorageService.saveSettings(updated);
    },

    setAutoPlayCountdownSeconds: (seconds: number) => {
      const updated = { ...get(), autoPlayCountdownSeconds: seconds };
      set({ autoPlayCountdownSeconds: seconds });
      SkipSettingsStorageService.saveSettings(updated);
    },
  };
});
