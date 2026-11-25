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
});
