import { useMemo } from 'react';
import { Appearance, useColorScheme } from 'react-native';
import { getThemeColors, ThemeColors } from './colors';
import { resolveIsDark, ThemeMode, useThemeStore } from '../services/storage/theme-store';

export type { ThemeMode };

export interface AppThemeValue {
  themeMode: ThemeMode;
  setThemeMode: (mode: ThemeMode) => void;
  isDark: boolean;
  colors: ThemeColors;
}

const useDeviceColorScheme: () => ReturnType<typeof useColorScheme> =
  typeof useColorScheme === 'function' ? useColorScheme : () => 'light';

/**
 * Synchronous theme color resolver safe for leaf components & non-React tests.
 */
export function getCurrentThemeColors(): ThemeColors {
  const mode = useThemeStore.getState().themeMode;
  const systemScheme =
    typeof Appearance?.getColorScheme === 'function' ? Appearance.getColorScheme() : 'light';
  return getThemeColors(resolveIsDark(mode, systemScheme));
}

/**
 * Reactive theme hook resolving user preference ('system' | 'light' | 'dark')
 * against the OS color scheme cleanly.
 */
export function useAppTheme(): AppThemeValue {
  const themeMode = useThemeStore((s) => s.themeMode);
  const setThemeMode = useThemeStore((s) => s.setThemeMode);
  const systemScheme = useDeviceColorScheme();
  const isDark = resolveIsDark(themeMode, systemScheme);
  const themeColors = useMemo(() => getThemeColors(isDark), [isDark]);

  return {
    themeMode,
    setThemeMode,
    isDark,
    colors: themeColors,
  };
}
