/**
 * QY-PLAYER Brand Kit v1.0 Asset Registry
 *
 * Illustrations must always be placed inside dark (#0B0E14) rounded containers
 * as pure visual decoration without overlaid text.
 */
import type { ImageSourcePropType } from 'react-native';

export const BRAND_ASSETS = {
  mark: {
    dark: require('../../assets/brand/mark-on-dark.png') as ImageSourcePropType,
    light: require('../../assets/brand/mark-on-light.png') as ImageSourcePropType,
    mono: require('../../assets/brand/mark-mono.png') as ImageSourcePropType,
  },
  logoHorizontal: {
    dark: require('../../assets/brand/logo-horizontal-on-dark.png') as ImageSourcePropType,
    light: require('../../assets/brand/logo-horizontal-on-light.png') as ImageSourcePropType,
  },
  logoStacked: {
    dark: require('../../assets/brand/logo-stacked-on-dark.png') as ImageSourcePropType,
    light: require('../../assets/brand/logo-stacked-on-light.png') as ImageSourcePropType,
  },
  splashMark: {
    dark: require('../../assets/brand/splash-mark-on-dark.png') as ImageSourcePropType,
    light: require('../../assets/brand/splash-mark-on-light.png') as ImageSourcePropType,
  },
  illustrations: {
    heroActivation: require('../../assets/brand/illustrations/hero-activation.jpg') as ImageSourcePropType,
    heroUnlocked: require('../../assets/brand/illustrations/hero-unlocked.jpg') as ImageSourcePropType,
    heroStage: require('../../assets/brand/illustrations/hero-stage.jpg') as ImageSourcePropType,
    stateLicenseKey: require('../../assets/brand/illustrations/state-license-key.jpg') as ImageSourcePropType,
    stateTrial: require('../../assets/brand/illustrations/state-trial.jpg') as ImageSourcePropType,
    stateExpired: require('../../assets/brand/illustrations/state-expired.jpg') as ImageSourcePropType,
    stateDevices: require('../../assets/brand/illustrations/state-devices.jpg') as ImageSourcePropType,
  },
} as const;
