import { create } from 'zustand';
import { storageService } from './storage-service';

export interface GestureSettings {
  doubleTapSeekSeconds: number; // 5, 10, 15, 30
  longPressRate: number; // 1.5, 2.0, 2.5, 3.0
  enableEdgeGestures: boolean; // 亮度与音量边缘手势
  invertEdgeGestures: boolean; // false: 左侧亮度/右侧音量; true: 左侧音量/右侧亮度 (左手友好)
  enableSwipeSeek: boolean; // 横向滑动快进/快退手势
  seekSensitivity: number; // 滑动快进灵敏度: 0.5 (精细), 1.0 (标准), 1.5 (敏捷), 2.0 (极速)
  enableDoubleTapSeek: boolean;
  enableLongPressSpeed: boolean;
}

const GESTURE_SETTINGS_KEY = 'gesture_settings';

export const DEFAULT_GESTURE_SETTINGS: GestureSettings = {
  doubleTapSeekSeconds: 10,
  longPressRate: 2.0,
  enableEdgeGestures: true,
  invertEdgeGestures: false,
  enableSwipeSeek: true,
  seekSensitivity: 1.0,
  enableDoubleTapSeek: true,
  enableLongPressSpeed: true,
};

export class GestureSettingsStorageService {
  static getSettings(): GestureSettings {
    const raw = storageService.preferences.getString(GESTURE_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_GESTURE_SETTINGS };
    try {
      const parsed = JSON.parse(raw);
      return {
        ...DEFAULT_GESTURE_SETTINGS,
        ...parsed,
      };
    } catch {
      return { ...DEFAULT_GESTURE_SETTINGS };
    }
  }

  static saveSettings(settings: GestureSettings): void {
    storageService.preferences.setString(GESTURE_SETTINGS_KEY, JSON.stringify(settings));
  }
}

export interface GestureSettingsStore extends GestureSettings {
  setDoubleTapSeekSeconds: (seconds: number) => void;
  setLongPressRate: (rate: number) => void;
  setEnableEdgeGestures: (enabled: boolean) => void;
  setInvertEdgeGestures: (invert: boolean) => void;
  setEnableSwipeSeek: (enabled: boolean) => void;
  setSeekSensitivity: (sensitivity: number) => void;
  setEnableDoubleTapSeek: (enabled: boolean) => void;
  setEnableLongPressSpeed: (enabled: boolean) => void;
}

export const useGestureSettingsStore = create<GestureSettingsStore>((set, get) => {
  const initial = GestureSettingsStorageService.getSettings();

  return {
    ...initial,

    setDoubleTapSeekSeconds: (seconds: number) => {
      const updated = { ...get(), doubleTapSeekSeconds: seconds };
      set({ doubleTapSeekSeconds: seconds });
      GestureSettingsStorageService.saveSettings(updated);
    },

    setLongPressRate: (rate: number) => {
      const updated = { ...get(), longPressRate: rate };
      set({ longPressRate: rate });
      GestureSettingsStorageService.saveSettings(updated);
    },

    setEnableEdgeGestures: (enabled: boolean) => {
      const updated = { ...get(), enableEdgeGestures: enabled };
      set({ enableEdgeGestures: enabled });
      GestureSettingsStorageService.saveSettings(updated);
    },

    setInvertEdgeGestures: (invert: boolean) => {
      const updated = { ...get(), invertEdgeGestures: invert };
      set({ invertEdgeGestures: invert });
      GestureSettingsStorageService.saveSettings(updated);
    },

    setEnableSwipeSeek: (enabled: boolean) => {
      const updated = { ...get(), enableSwipeSeek: enabled };
      set({ enableSwipeSeek: enabled });
      GestureSettingsStorageService.saveSettings(updated);
    },

    setSeekSensitivity: (sensitivity: number) => {
      const updated = { ...get(), seekSensitivity: sensitivity };
      set({ seekSensitivity: sensitivity });
      GestureSettingsStorageService.saveSettings(updated);
    },

    setEnableDoubleTapSeek: (enabled: boolean) => {
      const updated = { ...get(), enableDoubleTapSeek: enabled };
      set({ enableDoubleTapSeek: enabled });
      GestureSettingsStorageService.saveSettings(updated);
    },

    setEnableLongPressSpeed: (enabled: boolean) => {
      const updated = { ...get(), enableLongPressSpeed: enabled };
      set({ enableLongPressSpeed: enabled });
      GestureSettingsStorageService.saveSettings(updated);
    },
  };
});
