/**
 * QY-PLAYER Brand Kit v1.0 Asset Registry
 */
type BrandAssetSource = number;

export const BRAND_ASSETS = {
  mark: {
    dark: require('../../assets/brand/mark-on-dark.png') as BrandAssetSource,
    light: require('../../assets/brand/mark-on-light.png') as BrandAssetSource,
    mono: require('../../assets/brand/mark-mono.png') as BrandAssetSource,
  },
  logoHorizontal: {
    dark: require('../../assets/brand/logo-horizontal-on-dark.png') as BrandAssetSource,
    light: require('../../assets/brand/logo-horizontal-on-light.png') as BrandAssetSource,
  },
  logoStacked: {
    dark: require('../../assets/brand/logo-stacked-on-dark.png') as BrandAssetSource,
    light: require('../../assets/brand/logo-stacked-on-light.png') as BrandAssetSource,
  },
  splashMark: {
    dark: require('../../assets/brand/splash-mark-on-dark.png') as BrandAssetSource,
    light: require('../../assets/brand/splash-mark-on-light.png') as BrandAssetSource,
  },
} as const;
