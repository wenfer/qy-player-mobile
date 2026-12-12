import { useEffect, useMemo } from 'react';
import { AccessibilityInfo, Appearance, useColorScheme } from 'react-native';
import { create } from 'zustand';
import { getThemeColors, ThemeColors } from './colors';
import { resolveIsDark, ThemeMode, useThemeStore } from '../services/storage/theme-store';

export type { ThemeMode };

export interface AppThemeValue {
  themeMode: ThemeMode;
  setThemeMode: (mode: ThemeMode) => void;
  isDark: boolean;
  colors: ThemeColors;
  reduceTransparency: boolean;
  reduceMotion: boolean;
}

const useDeviceColorScheme: () => ReturnType<typeof useColorScheme> =
  typeof useColorScheme === 'function' ? useColorScheme : () => 'light';

let cachedReduceTransparency = false;
let accessibilityInitialized = false;

interface AccessibilityPrefsState {
  reduceTransparency: boolean;
  reduceMotion: boolean;
}

export const useAccessibilityPrefsStore = create<AccessibilityPrefsState>(() => ({
  reduceTransparency: false,
  reduceMotion: false,
}));

export function initAccessibilityPrefs(): void {
  if (accessibilityInitialized) return;
  accessibilityInitialized = true;

  if (typeof AccessibilityInfo?.isReduceTransparencyEnabled === 'function') {
    AccessibilityInfo.isReduceTransparencyEnabled()
      .then((enabled) => {
        const val = Boolean(enabled);
        cachedReduceTransparency = val;
        useAccessibilityPrefsStore.setState({ reduceTransparency: val });
      })
      .catch(() => {});
  }

  if (typeof AccessibilityInfo?.isReduceMotionEnabled === 'function') {
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        useAccessibilityPrefsStore.setState({ reduceMotion: Boolean(enabled) });
      })
      .catch(() => {});
  }

  if (typeof AccessibilityInfo?.addEventListener === 'function') {
    AccessibilityInfo.addEventListener('reduceTransparencyChanged', (enabled) => {
      const val = Boolean(enabled);
      cachedReduceTransparency = val;
      useAccessibilityPrefsStore.setState({ reduceTransparency: val });
    });
    AccessibilityInfo.addEventListener('reduceMotionChanged', (enabled) => {
      useAccessibilityPrefsStore.setState({ reduceMotion: Boolean(enabled) });
    });
  }
}

export function resetAccessibilityPrefsForTests(): void {
  accessibilityInitialized = false;
  cachedReduceTransparency = false;
  useAccessibilityPrefsStore.setState({ reduceTransparency: false, reduceMotion: false });
}

/**
 * Synchronous getter for Reduce Transparency preference, safe for non-hook callers.
 */
export function getReduceTransparencyEnabled(): boolean {
  return cachedReduceTransparency;
}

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
 * against the OS color scheme and singleton accessibility display preferences.
 */
export function useAppTheme(): AppThemeValue {
  const themeMode = useThemeStore((s) => s.themeMode);
  const setThemeMode = useThemeStore((s) => s.setThemeMode);
  const systemScheme = useDeviceColorScheme();
  const isDark = resolveIsDark(themeMode, systemScheme);
  const themeColors = useMemo(() => getThemeColors(isDark), [isDark]);
  const reduceTransparency = useAccessibilityPrefsStore((s) => s.reduceTransparency);
  const reduceMotion = useAccessibilityPrefsStore((s) => s.reduceMotion);

  useEffect(() => {
    initAccessibilityPrefs();
  }, []);

  return {
    themeMode,
    setThemeMode,
    isDark,
    colors: themeColors,
    reduceTransparency,
    reduceMotion,
  };
}
