import { useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, Appearance, useColorScheme } from 'react-native';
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
 * against the OS color scheme and accessibility display preferences cleanly.
 */
export function useAppTheme(): AppThemeValue {
  const themeMode = useThemeStore((s) => s.themeMode);
  const setThemeMode = useThemeStore((s) => s.setThemeMode);
  const systemScheme = useDeviceColorScheme();
  const isDark = resolveIsDark(themeMode, systemScheme);
  const themeColors = useMemo(() => getThemeColors(isDark), [isDark]);
  const [reduceTransparency, setReduceTransparency] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    let mounted = true;
    if (typeof AccessibilityInfo?.isReduceTransparencyEnabled === 'function') {
      AccessibilityInfo.isReduceTransparencyEnabled()
        .then((enabled) => {
          const val = Boolean(enabled);
          cachedReduceTransparency = val;
          if (mounted) setReduceTransparency(val);
        })
        .catch(() => {});
    }
    if (typeof AccessibilityInfo?.isReduceMotionEnabled === 'function') {
      AccessibilityInfo.isReduceMotionEnabled()
        .then((enabled) => {
          if (mounted) setReduceMotion(Boolean(enabled));
        })
        .catch(() => {});
    }

    const transparencySub =
      typeof AccessibilityInfo?.addEventListener === 'function'
        ? AccessibilityInfo.addEventListener('reduceTransparencyChanged', (enabled) => {
            const val = Boolean(enabled);
            cachedReduceTransparency = val;
            if (mounted) setReduceTransparency(val);
          })
        : undefined;
    const motionSub =
      typeof AccessibilityInfo?.addEventListener === 'function'
        ? AccessibilityInfo.addEventListener('reduceMotionChanged', (enabled) => {
            if (mounted) setReduceMotion(Boolean(enabled));
          })
        : undefined;

    return () => {
      mounted = false;
      transparencySub?.remove?.();
      motionSub?.remove?.();
    };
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
