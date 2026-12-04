/**
 * Theme & Color Tokens for QY Player
 * Apple iOS / Human Interface Guidelines inspired aesthetic.
 * Supports Light & Dark cinema modes.
 */

export interface ThemeColors {
  background: string;
  backgroundSecondary: string;
  surface: string;
  surfaceGlass: string;
  surfaceGlassBorder: string;
  surfaceSub: string;
  surfaceHover: string;
  border: string;
  borderLight: string;
  borderOpaque: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  textInverse: string;
  primary: string;
  primaryLight: string;
  primaryDark: string;
  primaryGlass: string;
  success: string;
  successLight: string;
  successGlass: string;
  warning: string;
  warningLight: string;
  warningGlass: string;
  error: string;
  errorLight: string;
  errorGlass: string;
  purple: string;
  purpleLight: string;
  indigo: string;
  indigoLight: string;
  gold: string;
  tabBarBg: string;
  tabBarBorder: string;
  tabBarActive: string;
  tabBarInactive: string;
  videoOverlayBg: string;
  videoBlack: string;
}

export const lightColors: ThemeColors = {
  // Backgrounds (Apple System Grouped Backgrounds)
  background: '#F2F4F8',
  backgroundSecondary: '#E5E9F0',
  surface: '#FFFFFF',
  surfaceGlass: 'rgba(255, 255, 255, 0.82)',
  surfaceGlassBorder: 'rgba(255, 255, 255, 0.9)',
  surfaceSub: '#F4F5F8',
  surfaceHover: '#E8ECF2',

  // Borders & Dividers
  border: 'rgba(0, 0, 0, 0.06)',
  borderLight: 'rgba(0, 0, 0, 0.03)',
  borderOpaque: '#E5E7EB',

  // Typography (San Francisco Inspired Hierarchy)
  textPrimary: '#1C1C1E',
  textSecondary: '#6E6E73',
  textMuted: '#636366',
  textInverse: '#FFFFFF',

  // Brand & Apple System Colors
  primary: '#0071E3',
  primaryLight: '#EDF5FF',
  primaryDark: '#005BB5',
  primaryGlass: 'rgba(0, 113, 227, 0.12)',

  // Semantic Status (AA-compliant dark shades on light surfaces)
  success: '#1B7A3D',
  successLight: '#EDFAF0',
  successGlass: 'rgba(27, 122, 61, 0.12)',
  warning: '#A35A00',
  warningLight: '#FFF8ED',
  warningGlass: 'rgba(163, 90, 0, 0.12)',
  error: '#D70015',
  errorLight: '#FFECEB',
  errorGlass: 'rgba(215, 0, 21, 0.12)',
  purple: '#AF52DE',
  purpleLight: '#F7EEFC',
  indigo: '#5856D6',
  indigoLight: '#EFEBFF',
  gold: '#FFD60A',

  // Bottom Tab Bar
  tabBarBg: 'rgba(255, 255, 255, 0.86)',
  tabBarBorder: 'rgba(0, 0, 0, 0.06)',
  tabBarActive: '#0071E3',
  tabBarInactive: '#636366',

  // Media Playback (Cinematic tokens for video overlays)
  videoOverlayBg: 'rgba(0, 0, 0, 0.65)',
  videoBlack: '#000000',
};

export const darkColors: ThemeColors = {
  // Backgrounds (Apple iOS Dark Grouped / Cinema Backgrounds)
  background: '#0B0E14',
  backgroundSecondary: '#141923',
  surface: '#161B24',
  surfaceGlass: 'rgba(22, 27, 36, 0.85)',
  surfaceGlassBorder: 'rgba(255, 255, 255, 0.1)',
  surfaceSub: '#1E2532',
  surfaceHover: '#262F40',

  // Borders & Dividers
  border: 'rgba(255, 255, 255, 0.08)',
  borderLight: 'rgba(255, 255, 255, 0.04)',
  borderOpaque: '#2B3444',

  // Typography
  textPrimary: '#F3F4F6',
  textSecondary: '#9CA3AF',
  textMuted: '#8B95A5',
  textInverse: '#FFFFFF',

  // Brand & Apple Dark System Colors
  primary: '#0A84FF',
  primaryLight: 'rgba(10, 132, 255, 0.16)',
  primaryDark: '#0066CC',
  primaryGlass: 'rgba(10, 132, 255, 0.22)',

  // Semantic Status
  success: '#30D158',
  successLight: 'rgba(48, 209, 88, 0.15)',
  successGlass: 'rgba(48, 209, 88, 0.18)',
  warning: '#FF9F0A',
  warningLight: 'rgba(255, 159, 10, 0.15)',
  warningGlass: 'rgba(255, 159, 10, 0.18)',
  error: '#FF453A',
  errorLight: 'rgba(255, 69, 58, 0.15)',
  errorGlass: 'rgba(255, 69, 58, 0.18)',
  purple: '#BF5AF2',
  purpleLight: 'rgba(191, 90, 242, 0.15)',
  indigo: '#5E5CE6',
  indigoLight: 'rgba(94, 92, 230, 0.16)',
  gold: '#FFD60A',

  // Bottom Tab Bar
  tabBarBg: 'rgba(22, 27, 36, 0.88)',
  tabBarBorder: 'rgba(255, 255, 255, 0.1)',
  tabBarActive: '#0A84FF',
  tabBarInactive: '#8E8E93',

  // Media Playback
  videoOverlayBg: 'rgba(0, 0, 0, 0.65)',
  videoBlack: '#000000',
};

export function getThemeColors(isDark: boolean): ThemeColors {
  return isDark ? darkColors : lightColors;
}

// Backwards-compatible default static export
export const colors: ThemeColors = lightColors;
