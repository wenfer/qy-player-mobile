/**
 * Theme & Color Tokens for QY Player
 * Apple iOS / Human Interface Guidelines inspired aesthetic.
 * Clean, airy, frosted glass materials, and exquisite typography.
 */

export const colors = {
  // Backgrounds (Apple System Grouped Backgrounds)
  background: '#F2F4F8',        // Apple iOS System Grouped Background
  backgroundSecondary: '#E5E9F0', // Slightly deeper grouped background
  surface: '#FFFFFF',           // Pure crisp white cards
  surfaceGlass: 'rgba(255, 255, 255, 0.82)', // Frosted glass card overlay
  surfaceGlassBorder: 'rgba(255, 255, 255, 0.9)', // Glass highlight reflection
  surfaceSub: '#F4F5F8',        // Apple tertiary background / input fill
  surfaceHover: '#E8ECF2',      // Interactive pressed state

  // Borders & Dividers
  border: 'rgba(0, 0, 0, 0.06)', // Delicate hairline border
  borderLight: 'rgba(0, 0, 0, 0.03)', // Subtle divider
  borderOpaque: '#E5E7EB',      // Solid border fallback

  // Typography (San Francisco Inspired Hierarchy)
  textPrimary: '#1C1C1E',       // Apple System Label (nearly black, soft ink)
  textSecondary: '#6E6E73',     // Apple System Secondary Label
  textMuted: '#8E8E93',         // Apple System Tertiary / Placeholder
  textInverse: '#FFFFFF',       // White text on dark/colored buttons

  // Brand & Apple System Colors
  primary: '#0071E3',           // Apple Signature Luminous Blue
  primaryLight: '#EDF5FF',      // Soft ice blue tint for active badges
  primaryDark: '#005BB5',       // Pressed primary
  primaryGlass: 'rgba(0, 113, 227, 0.12)', // Translucent blue tint pill

  // Semantic Status (Apple System Tints)
  success: '#34C759',           // Apple System Green
  successLight: '#EDFAF0',
  successGlass: 'rgba(52, 199, 89, 0.12)',
  warning: '#FF9500',           // Apple System Orange
  warningLight: '#FFF8ED',
  warningGlass: 'rgba(255, 149, 0, 0.12)',
  error: '#FF3B30',             // Apple System Red
  errorLight: '#FFECEB',
  errorGlass: 'rgba(255, 59, 48, 0.12)',
  purple: '#AF52DE',            // Apple System Purple
  purpleLight: '#F7EEFC',
  indigo: '#5856D6',            // Apple System Indigo
  indigoLight: '#EFEBFF',
  gold: '#FFD60A',              // Apple Rating Gold

  // Bottom Tab Bar
  tabBarBg: 'rgba(255, 255, 255, 0.86)',
  tabBarBorder: 'rgba(0, 0, 0, 0.06)',
  tabBarActive: '#0071E3',
  tabBarInactive: '#8E8E93',

  // Media Playback (Cinematic tokens for video overlays)
  videoOverlayBg: 'rgba(0, 0, 0, 0.65)',
  videoBlack: '#000000',
};

export type ThemeColors = typeof colors;
