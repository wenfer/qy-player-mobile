/**
 * App Domain Facade
 * Consolidates app-level theme, licensing, local music scan settings, and Keychain/storage boot readiness.
 */

import { ensureAllStorageReady } from '../../services/storage/storage-service';

export { useThemeStore } from '../../services/storage/theme-store';
export { useLicenseStore } from '../license-store';
export {
  LOCAL_MUSIC_MIN_SIZE_OPTIONS,
  formatMinFileSizeLabel,
  useLocalMusicScanSettingsStore,
} from '../../services/storage/local-music-scan-settings';
export { ensureSecureVaultReady } from '../../services/storage/secure-vault';
export { ensureAllStorageReady };

export async function ensureAppReady(): Promise<void> {
  await ensureAllStorageReady();
}
