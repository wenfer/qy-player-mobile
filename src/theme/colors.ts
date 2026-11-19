/**
 * Theme & Color Tokens for QY Player
 * Bright, luminous, high-contrast modern design.
 */

export const colors = {
  // Backgrounds
  background: '#F8FAFC',        // Clean, airy porcelain slate background
  surface: '#FFFFFF',           // Pure crisp white cards
  surfaceSub: '#F1F5F9',        // Soft slate container / input fill
  surfaceHover: '#E2E8F0',      // Interactive pressed state

  // Borders & Dividers
  border: '#E2E8F0',            // Delicate crisp border
  borderLight: '#F1F5F9',       // Subtle divider

  // Typography
  textPrimary: '#0F172A',       // Deep ink slate, high-contrast readability
  textSecondary: '#475569',     // Refined slate secondary text
  textMuted: '#94A3B8',         // Placeholder and subtle captions
  textInverse: '#FFFFFF',       // White text on dark/colored buttons

  // Brand & Accents
  primary: '#2563EB',           // Vivid cobalt royal primary
  primaryLight: '#EFF6FF',      // Soft ice blue for active pills / badges
  primaryDark: '#1D4ED8',       // Active / pressed primary

  // Semantic Status
  success: '#059669',           // Clean emerald for Emby & online status
  successLight: '#ECFDF5',      // Soft emerald pill
  warning: '#D97706',           // Warm amber for cellular warnings
  warningLight: '#FFFBEB',
  error: '#DC2626',             // Crimson error
  errorLight: '#FEF2F2',

  // Bottom Tab Bar
  tabBarBg: '#FFFFFF',
  tabBarBorder: '#E2E8F0',
  tabBarActive: '#2563EB',
  tabBarInactive: '#64748B',

  // Media Playback (Dedicated cinematic tokens for video overlays)
  videoOverlayBg: 'rgba(15, 23, 42, 0.75)',
  videoBlack: '#000000',
};

export type ThemeColors = typeof colors;
