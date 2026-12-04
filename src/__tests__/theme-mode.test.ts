import {
  darkColors,
  getThemeColors,
  lightColors,
} from '../theme/colors';
import {
  resolveIsDark,
  useThemeStore,
} from '../services/storage/theme-store';

describe('Theme Mode & Dark Cinema Palette', () => {
  it('resolves dark/light correctly against system scheme', () => {
    expect(resolveIsDark('light', 'dark')).toBe(false);
    expect(resolveIsDark('dark', 'light')).toBe(true);
    expect(resolveIsDark('system', 'dark')).toBe(true);
    expect(resolveIsDark('system', 'light')).toBe(false);
    expect(resolveIsDark('system', null)).toBe(false);
  });

  it('returns distinct high-contrast palettes for light and dark modes', () => {
    const light = getThemeColors(false);
    const dark = getThemeColors(true);

    expect(light).toEqual(lightColors);
    expect(dark).toEqual(darkColors);
    expect(light.background).not.toBe(dark.background);
    expect(light.surface).not.toBe(dark.surface);
    expect(light.textPrimary).not.toBe(dark.textPrimary);
  });

  it('updates themeMode via useThemeStore', () => {
    useThemeStore.getState().setThemeMode('dark');
    expect(useThemeStore.getState().themeMode).toBe('dark');

    useThemeStore.getState().setThemeMode('light');
    expect(useThemeStore.getState().themeMode).toBe('light');

    useThemeStore.getState().setThemeMode('system');
    expect(useThemeStore.getState().themeMode).toBe('system');
  });

  it('meets WCAG AA 4.5:1 contrast for primary, secondary, and muted text tokens', () => {
    const relativeLuminance = (hex: string) => {
      const normalized = hex.replace('#', '');
      const channels = [0, 2, 4].map((idx) => {
        const v = parseInt(normalized.slice(idx, idx + 2), 16) / 255;
        return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
      });
      return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
    };
    const contrastRatio = (fg: string, bg: string) => {
      const l1 = relativeLuminance(fg);
      const l2 = relativeLuminance(bg);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };

    for (const palette of [lightColors, darkColors]) {
      for (const fg of [palette.textPrimary, palette.textSecondary, palette.textMuted]) {
        expect(contrastRatio(fg, palette.background)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(fg, palette.surface)).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});
