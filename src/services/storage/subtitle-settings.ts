import { create } from 'zustand';
import { storageService } from './storage-service';

export type SubtitleFontSize = 14 | 18 | 22 | 26;
export type SubtitleBottomPadding = 12 | 24 | 44;
export type SubtitleOpacity = 1.0 | 0.85 | 0.7 | 0.55;
export type SubtitleBackgroundStyle = 'none' | 'subtle' | 'translucent';

export function resolveSubtitleBackgroundColor(style?: SubtitleBackgroundStyle): string {
  switch (style) {
    case 'subtle':
      return 'rgba(0, 0, 0, 0.22)';
    case 'translucent':
      return 'rgba(0, 0, 0, 0.45)';
    case 'none':
    default:
      return 'transparent';
  }
}

export interface SubtitleSettings {
  autoLoadSubtitles: boolean; // 是否默认自动加载字幕 (默认开启)
  preferChinese: boolean;     // 优先匹配中文字幕 (默认开启)
  preferBilingual: boolean;   // 优先双语字幕 (默认开启)
  fontSize: SubtitleFontSize; // 字幕字号 (默认 18)
  bottomPadding: SubtitleBottomPadding; // 字幕距底距离 (默认 24)
  opacity: SubtitleOpacity;   // 字幕透明度 (默认 1.0)
  backgroundStyle: SubtitleBackgroundStyle; // 字幕背景样式 (默认无背景)
  subtitlesFollowVideo: boolean; // 是否随视频画面缩放 (默认 true)
}

const SUBTITLE_SETTINGS_KEY = 'subtitle_settings';

export const DEFAULT_SUBTITLE_SETTINGS: SubtitleSettings = {
  autoLoadSubtitles: true,
  preferChinese: true,
  preferBilingual: true,
  fontSize: 18,
  bottomPadding: 24,
  opacity: 1.0,
  backgroundStyle: 'none',
  subtitlesFollowVideo: true,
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

  static saveSettings(settings: Partial<SubtitleSettings>): void {
    const current = this.getSettings();
    const updated = {
      ...current,
      ...settings,
    };
    storageService.preferences.setString(SUBTITLE_SETTINGS_KEY, JSON.stringify(updated));
  }
}

export interface SubtitleSettingsStore extends SubtitleSettings {
  setAutoLoadSubtitles: (enabled: boolean) => void;
  setPreferChinese: (prefer: boolean) => void;
  setPreferBilingual: (prefer: boolean) => void;
  setFontSize: (fontSize: SubtitleFontSize) => void;
  setBottomPadding: (padding: SubtitleBottomPadding) => void;
  setOpacity: (opacity: SubtitleOpacity) => void;
  setBackgroundStyle: (backgroundStyle: SubtitleBackgroundStyle) => void;
  setSubtitlesFollowVideo: (follow: boolean) => void;
  resetAppearance: () => void;
}

export const useSubtitleSettingsStore = create<SubtitleSettingsStore>((set, get) => {
  const initial = SubtitleSettingsStorageService.getSettings();

  const persistCurrent = () => {
    const state = get();
    SubtitleSettingsStorageService.saveSettings({
      autoLoadSubtitles: state.autoLoadSubtitles,
      preferChinese: state.preferChinese,
      preferBilingual: state.preferBilingual,
      fontSize: state.fontSize,
      bottomPadding: state.bottomPadding,
      opacity: state.opacity,
      backgroundStyle: state.backgroundStyle,
      subtitlesFollowVideo: state.subtitlesFollowVideo,
    });
  };

  return {
    ...initial,

    setAutoLoadSubtitles: (enabled: boolean) => {
      set({ autoLoadSubtitles: enabled });
      persistCurrent();
    },

    setPreferChinese: (prefer: boolean) => {
      set({ preferChinese: prefer });
      persistCurrent();
    },

    setPreferBilingual: (prefer: boolean) => {
      set({ preferBilingual: prefer });
      persistCurrent();
    },

    setFontSize: (fontSize: SubtitleFontSize) => {
      set({ fontSize });
      persistCurrent();
    },

    setBottomPadding: (padding: SubtitleBottomPadding) => {
      set({ bottomPadding: padding });
      persistCurrent();
    },

    setOpacity: (opacity: SubtitleOpacity) => {
      set({ opacity });
      persistCurrent();
    },

    setBackgroundStyle: (backgroundStyle: SubtitleBackgroundStyle) => {
      set({ backgroundStyle });
      persistCurrent();
    },

    setSubtitlesFollowVideo: (follow: boolean) => {
      set({ subtitlesFollowVideo: follow });
      persistCurrent();
    },

    resetAppearance: () => {
      set({
        fontSize: DEFAULT_SUBTITLE_SETTINGS.fontSize,
        bottomPadding: DEFAULT_SUBTITLE_SETTINGS.bottomPadding,
        opacity: DEFAULT_SUBTITLE_SETTINGS.opacity,
        backgroundStyle: DEFAULT_SUBTITLE_SETTINGS.backgroundStyle,
        subtitlesFollowVideo: DEFAULT_SUBTITLE_SETTINGS.subtitlesFollowVideo,
      });
      persistCurrent();
    },
  };
});
