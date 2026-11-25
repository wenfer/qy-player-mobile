import { create } from 'zustand';
import { storageService } from './storage-service';

export type AudioLanguagePreference = 'auto' | 'chi' | 'eng' | 'jpn' | 'kor';
export type BassBoostLevel = 'off' | 'mild' | 'heavy';

export interface AudioSettings {
  audioBoost: number; // 1.0 (正常), 1.25 (+25%), 1.5 (+50%), 2.0 (200% 放大)
  nightMode: boolean; // 夜间动态范围压缩 (DRC)
  dialogueBoost: boolean; // 人声对白增强
  spatialAudio: boolean; // 3D 空间音频虚拟化 / 声场展宽
  bassBoost: BassBoostLevel; // 低音增强 ('off' | 'mild' +3dB | 'heavy' +6dB)
  audioPassThrough: boolean; // 多声道源码直通 (HDMI / eARC)
  audioDelay: number; // 音频延迟偏移（秒），-5.0 ~ +5.0，默认 0.0
  preferAudioLanguage: AudioLanguagePreference; // 自动 / 中文 / 英语 / 日语 / 韩语
}

const AUDIO_SETTINGS_KEY = 'audio_settings';

export const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  audioBoost: 1.0,
  nightMode: false,
  dialogueBoost: false,
  spatialAudio: false,
  bassBoost: 'off',
  audioPassThrough: false,
  audioDelay: 0.0,
  preferAudioLanguage: 'auto',
};

export class AudioSettingsStorageService {
  static getSettings(): AudioSettings {
    const raw = storageService.preferences.getString(AUDIO_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_AUDIO_SETTINGS };
    try {
      const parsed = JSON.parse(raw);
      return {
        ...DEFAULT_AUDIO_SETTINGS,
        ...parsed,
      };
    } catch {
      return { ...DEFAULT_AUDIO_SETTINGS };
    }
  }

  static saveSettings(settings: AudioSettings): void {
    storageService.preferences.setString(AUDIO_SETTINGS_KEY, JSON.stringify(settings));
  }
}

export interface AudioSettingsStore extends AudioSettings {
  setAudioBoost: (boost: number) => void;
  setNightMode: (enabled: boolean) => void;
  setDialogueBoost: (enabled: boolean) => void;
  setSpatialAudio: (enabled: boolean) => void;
  setBassBoost: (boost: BassBoostLevel) => void;
  setAudioPassThrough: (enabled: boolean) => void;
  setAudioDelay: (delay: number) => void;
  setPreferAudioLanguage: (lang: AudioLanguagePreference) => void;
}

export const useAudioSettingsStore = create<AudioSettingsStore>((set, get) => {
  const initial = AudioSettingsStorageService.getSettings();

  return {
    ...initial,

    setAudioBoost: (boost: number) => {
      const updated = { ...get(), audioBoost: boost };
      set({ audioBoost: boost });
      AudioSettingsStorageService.saveSettings(updated);
    },

    setNightMode: (enabled: boolean) => {
      const updated = { ...get(), nightMode: enabled };
      set({ nightMode: enabled });
      AudioSettingsStorageService.saveSettings(updated);
    },

    setDialogueBoost: (enabled: boolean) => {
      const updated = { ...get(), dialogueBoost: enabled };
      set({ dialogueBoost: enabled });
      AudioSettingsStorageService.saveSettings(updated);
    },

    setSpatialAudio: (enabled: boolean) => {
      const updated = { ...get(), spatialAudio: enabled };
      set({ spatialAudio: enabled });
      AudioSettingsStorageService.saveSettings(updated);
    },

    setBassBoost: (boost: BassBoostLevel) => {
      const updated = { ...get(), bassBoost: boost };
      set({ bassBoost: boost });
      AudioSettingsStorageService.saveSettings(updated);
    },

    setAudioPassThrough: (enabled: boolean) => {
      const updated = { ...get(), audioPassThrough: enabled };
      set({ audioPassThrough: enabled });
      AudioSettingsStorageService.saveSettings(updated);
    },

    setAudioDelay: (delay: number) => {
      const clamped = Math.max(-5.0, Math.min(5.0, Math.round(delay * 10) / 10));
      const updated = { ...get(), audioDelay: clamped };
      set({ audioDelay: clamped });
      AudioSettingsStorageService.saveSettings(updated);
    },

    setPreferAudioLanguage: (lang: AudioLanguagePreference) => {
      const updated = { ...get(), preferAudioLanguage: lang };
      set({ preferAudioLanguage: lang });
      AudioSettingsStorageService.saveSettings(updated);
    },
  };
});
