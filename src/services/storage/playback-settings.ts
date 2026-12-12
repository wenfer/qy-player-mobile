import { create } from 'zustand';
import { storageService } from './storage-service';

export type SmartVersionPreference = 'quality' | 'speed' | 'balanced';

export interface PlaybackSettings {
  rememberSpeed: boolean; // 是否记住上次播放倍速 (默认开启)
  defaultSpeed: number;   // 默认播放倍速 (默认 1.0)
  lastSpeed: number;      // 上次使用的倍速 (例如 1.25)
  showStatsForNerds: boolean; // 默认是否开启技术参数看板 (默认关闭)
  defaultQualityPreset: string; // 默认播放画质预设 ('direct', '1080p_6m' 等，默认 'direct')
  smartVersionPreference: SmartVersionPreference; // 多版本智能比选偏好 ('quality' | 'speed' | 'balanced'，默认 'quality')
}

const PLAYBACK_SETTINGS_KEY = 'playback_preferences_settings';

export const DEFAULT_PLAYBACK_SETTINGS: PlaybackSettings = {
  rememberSpeed: true,
  defaultSpeed: 1.0,
  lastSpeed: 1.0,
  showStatsForNerds: false,
  defaultQualityPreset: 'direct',
  smartVersionPreference: 'quality',
};

export function pickPlaybackSettings(state: PlaybackSettings): PlaybackSettings {
  return {
    rememberSpeed: state.rememberSpeed,
    defaultSpeed: state.defaultSpeed,
    lastSpeed: state.lastSpeed,
    showStatsForNerds: state.showStatsForNerds,
    defaultQualityPreset: state.defaultQualityPreset,
    smartVersionPreference: state.smartVersionPreference,
  };
}

export class PlaybackSettingsStorageService {
  static getSettings(): PlaybackSettings {
    const raw = storageService.preferences.getString(PLAYBACK_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_PLAYBACK_SETTINGS };
    try {
      const parsed = JSON.parse(raw);
      return {
        ...DEFAULT_PLAYBACK_SETTINGS,
        ...parsed,
      };
    } catch {
      return { ...DEFAULT_PLAYBACK_SETTINGS };
    }
  }

  static saveSettings(settings: PlaybackSettings): void {
    storageService.preferences.setString(
      PLAYBACK_SETTINGS_KEY,
      JSON.stringify(pickPlaybackSettings(settings))
    );
  }
}

export interface PlaybackSettingsStore extends PlaybackSettings {
  setRememberSpeed: (enabled: boolean) => void;
  setDefaultSpeed: (speed: number) => void;
  setLastSpeed: (speed: number) => void;
  setShowStatsForNerds: (show: boolean) => void;
  setDefaultQualityPreset: (presetId: string) => void;
  setSmartVersionPreference: (pref: SmartVersionPreference) => void;
}

export const usePlaybackSettingsStore = create<PlaybackSettingsStore>((set, get) => {
  const initial = PlaybackSettingsStorageService.getSettings();

  return {
    ...initial,

    setRememberSpeed: (enabled: boolean) => {
      const updated = { ...get(), rememberSpeed: enabled };
      set({ rememberSpeed: enabled });
      PlaybackSettingsStorageService.saveSettings(updated);
    },

    setDefaultSpeed: (speed: number) => {
      const updated = { ...get(), defaultSpeed: speed };
      set({ defaultSpeed: speed });
      PlaybackSettingsStorageService.saveSettings(updated);
    },

    setLastSpeed: (speed: number) => {
      const updated = { ...get(), lastSpeed: speed };
      set({ lastSpeed: speed });
      PlaybackSettingsStorageService.saveSettings(updated);
    },

    setShowStatsForNerds: (show: boolean) => {
      const updated = { ...get(), showStatsForNerds: show };
      set({ showStatsForNerds: show });
      PlaybackSettingsStorageService.saveSettings(updated);
    },

    setDefaultQualityPreset: (presetId: string) => {
      const updated = { ...get(), defaultQualityPreset: presetId };
      set({ defaultQualityPreset: presetId });
      PlaybackSettingsStorageService.saveSettings(updated);
    },

    setSmartVersionPreference: (pref: SmartVersionPreference) => {
      const updated = { ...get(), smartVersionPreference: pref };
      set({ smartVersionPreference: pref });
      PlaybackSettingsStorageService.saveSettings(updated);
    },
  };
});
