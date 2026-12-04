import { create } from 'zustand';
import { storageService } from './storage-service';

export interface LocalMusicScanSettings {
  excludeCallRecordings: boolean;
  minFileSizeKB: number; // 0 = 不限制，默认 500 KB
}

const LOCAL_MUSIC_SCAN_SETTINGS_KEY = 'local_music_scan_settings';
const MAX_MIN_FILE_SIZE_KB = 102400; // 100 MB upper bound

export const DEFAULT_LOCAL_MUSIC_SCAN_SETTINGS: LocalMusicScanSettings = {
  excludeCallRecordings: true,
  minFileSizeKB: 500,
};

export interface LocalMusicMinSizeOption {
  value: number;
  label: string;
}

export const LOCAL_MUSIC_MIN_SIZE_OPTIONS: readonly LocalMusicMinSizeOption[] = [
  { value: 0, label: '不限制' },
  { value: 200, label: '≥ 200 KB' },
  { value: 500, label: '≥ 500 KB（推荐）' },
  { value: 1024, label: '≥ 1 MB' },
  { value: 2048, label: '≥ 2 MB' },
  { value: 5120, label: '≥ 5 MB' },
];

export function clampMinFileSizeKB(kb: number): number {
  if (!Number.isFinite(kb) || kb <= 0) {
    return 0;
  }
  return Math.min(MAX_MIN_FILE_SIZE_KB, Math.round(kb));
}

export function formatMinFileSizeLabel(minFileSizeKB: number): string {
  const clamped = clampMinFileSizeKB(minFileSizeKB);
  if (clamped <= 0) {
    return '不限制';
  }
  if (clamped >= 1024) {
    const mb = clamped % 1024 === 0 ? `${clamped / 1024}` : (clamped / 1024).toFixed(1);
    return `≥ ${mb} MB`;
  }
  return `≥ ${clamped} KB`;
}

export class LocalMusicScanSettingsStorageService {
  static getSettings(): LocalMusicScanSettings {
    const raw = storageService.preferences.getString(LOCAL_MUSIC_SCAN_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_LOCAL_MUSIC_SCAN_SETTINGS };
    try {
      const parsed = JSON.parse(raw) as Partial<LocalMusicScanSettings>;
      return {
        excludeCallRecordings:
          typeof parsed.excludeCallRecordings === 'boolean'
            ? parsed.excludeCallRecordings
            : DEFAULT_LOCAL_MUSIC_SCAN_SETTINGS.excludeCallRecordings,
        minFileSizeKB:
          typeof parsed.minFileSizeKB === 'number'
            ? clampMinFileSizeKB(parsed.minFileSizeKB)
            : DEFAULT_LOCAL_MUSIC_SCAN_SETTINGS.minFileSizeKB,
      };
    } catch {
      return { ...DEFAULT_LOCAL_MUSIC_SCAN_SETTINGS };
    }
  }

  static saveSettings(settings: LocalMusicScanSettings): void {
    storageService.preferences.setString(
      LOCAL_MUSIC_SCAN_SETTINGS_KEY,
      JSON.stringify({
        excludeCallRecordings: Boolean(settings.excludeCallRecordings),
        minFileSizeKB: clampMinFileSizeKB(settings.minFileSizeKB),
      })
    );
  }
}

export interface LocalMusicScanSettingsStore extends LocalMusicScanSettings {
  setExcludeCallRecordings: (enabled: boolean) => void;
  setMinFileSizeKB: (kb: number) => void;
  updateSettings: (partial: Partial<LocalMusicScanSettings>) => LocalMusicScanSettings;
  resetDefaults: () => void;
}

export const useLocalMusicScanSettingsStore = create<LocalMusicScanSettingsStore>((set, get) => {
  const initial = LocalMusicScanSettingsStorageService.getSettings();

  return {
    ...initial,

    setExcludeCallRecordings: (enabled: boolean) => {
      const next: LocalMusicScanSettings = {
        excludeCallRecordings: enabled,
        minFileSizeKB: get().minFileSizeKB,
      };
      set(next);
      LocalMusicScanSettingsStorageService.saveSettings(next);
    },

    setMinFileSizeKB: (kb: number) => {
      const next: LocalMusicScanSettings = {
        excludeCallRecordings: get().excludeCallRecordings,
        minFileSizeKB: clampMinFileSizeKB(kb),
      };
      set(next);
      LocalMusicScanSettingsStorageService.saveSettings(next);
    },

    updateSettings: (partial: Partial<LocalMusicScanSettings>) => {
      const current = get();
      const next: LocalMusicScanSettings = {
        excludeCallRecordings:
          typeof partial.excludeCallRecordings === 'boolean'
            ? partial.excludeCallRecordings
            : current.excludeCallRecordings,
        minFileSizeKB:
          typeof partial.minFileSizeKB === 'number'
            ? clampMinFileSizeKB(partial.minFileSizeKB)
            : current.minFileSizeKB,
      };
      set(next);
      LocalMusicScanSettingsStorageService.saveSettings(next);
      return next;
    },

    resetDefaults: () => {
      const next = { ...DEFAULT_LOCAL_MUSIC_SCAN_SETTINGS };
      set(next);
      LocalMusicScanSettingsStorageService.saveSettings(next);
    },
  };
});
