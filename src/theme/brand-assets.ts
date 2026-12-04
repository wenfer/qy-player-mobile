/**
 * QY-PLAYER Brand Kit v1.0 Asset Registry
 *
 * Illustrations must always be placed inside dark (#0B0E14) rounded containers
 * as pure visual decoration without overlaid text.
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
  illustrations: {
    heroActivation: require('../../assets/brand/illustrations/hero-activation.jpg') as BrandAssetSource,
    heroUnlocked: require('../../assets/brand/illustrations/hero-unlocked.jpg') as BrandAssetSource,
    heroStage: require('../../assets/brand/illustrations/hero-stage.jpg') as BrandAssetSource,
    stateLicenseKey: require('../../assets/brand/illustrations/state-license-key.jpg') as BrandAssetSource,
    stateTrial: require('../../assets/brand/illustrations/state-trial.jpg') as BrandAssetSource,
    stateExpired: require('../../assets/brand/illustrations/state-expired.jpg') as BrandAssetSource,
    stateDevices: require('../../assets/brand/illustrations/state-devices.jpg') as BrandAssetSource,
  },
} as const;
