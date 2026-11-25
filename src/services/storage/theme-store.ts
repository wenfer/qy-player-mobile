import { ColorSchemeName } from 'react-native';
import { create } from 'zustand';
import { storageService } from './storage-service';

export type ThemeMode = 'system' | 'light' | 'dark';

export const THEME_MODE_STORAGE_KEY = '@qy_theme_mode_v1';

export function resolveIsDark(
  mode: ThemeMode,
  systemScheme: ColorSchemeName | null | undefined
): boolean {
  if (mode === 'dark') return true;
  if (mode === 'light') return false;
  return systemScheme === 'dark';
}

function loadSavedThemeMode(): ThemeMode {
  const saved = storageService.preferences.getString(THEME_MODE_STORAGE_KEY);
  if (saved === 'light' || saved === 'dark' || saved === 'system') {
    return saved;
  }
  return 'system';
}

interface ThemeStoreState {
  themeMode: ThemeMode;
  setThemeMode: (mode: ThemeMode) => void;
}

export const useThemeStore = create<ThemeStoreState>((set) => ({
  themeMode: loadSavedThemeMode(),
  setThemeMode: (themeMode: ThemeMode) => {
    storageService.preferences.setString(THEME_MODE_STORAGE_KEY, themeMode);
    set({ themeMode });
  },
}));
