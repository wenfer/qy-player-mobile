import { create } from 'zustand';
import { storageService } from './storage-service';

export interface NfoSettings {
  enableNfoScraping: boolean; // 是否开启读取本地 .nfo 影视元数据 (默认开启)
  preferNfoTitle: boolean;    // 优先使用 NFO 片名替换原始文件名 (默认开启)
  preferNfoPoster: boolean;   // 优先提取 NFO 海报与同级剧照 (默认开启)
}

const NFO_SETTINGS_KEY = 'nfo_scraper_settings';

const DEFAULT_NFO_SETTINGS: NfoSettings = {
  enableNfoScraping: true,
  preferNfoTitle: true,
  preferNfoPoster: true,
};

export class NfoSettingsStorageService {
  static getSettings(): NfoSettings {
    const raw = storageService.preferences.getString(NFO_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_NFO_SETTINGS };
    try {
      const parsed = JSON.parse(raw);
      return {
        ...DEFAULT_NFO_SETTINGS,
        ...parsed,
      };
    } catch {
      return { ...DEFAULT_NFO_SETTINGS };
    }
  }

  static saveSettings(settings: NfoSettings): void {
    storageService.preferences.setString(NFO_SETTINGS_KEY, JSON.stringify(settings));
  }
}

export interface NfoSettingsStore extends NfoSettings {
  setEnableNfoScraping: (enabled: boolean) => void;
  setPreferNfoTitle: (prefer: boolean) => void;
  setPreferNfoPoster: (prefer: boolean) => void;
}

export const useNfoSettingsStore = create<NfoSettingsStore>((set, get) => {
  const initial = NfoSettingsStorageService.getSettings();

  return {
    ...initial,

    setEnableNfoScraping: (enabled: boolean) => {
      const updated = { ...get(), enableNfoScraping: enabled };
      set({ enableNfoScraping: enabled });
      NfoSettingsStorageService.saveSettings(updated);
    },

    setPreferNfoTitle: (prefer: boolean) => {
      const updated = { ...get(), preferNfoTitle: prefer };
      set({ preferNfoTitle: prefer });
      NfoSettingsStorageService.saveSettings(updated);
    },

    setPreferNfoPoster: (prefer: boolean) => {
      const updated = { ...get(), preferNfoPoster: prefer };
      set({ preferNfoPoster: prefer });
      NfoSettingsStorageService.saveSettings(updated);
    },
  };
});
