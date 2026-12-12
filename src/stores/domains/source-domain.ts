/**
 * Source Domain Facade
 * Consolidates server auth, 115 Cloud Drive, custom WebDAV/OpenList, and music sources.
 */

import {
  AuthStorageService,
  CustomSourceStorageService,
} from '../../services/storage/storage-service';

export { useAuthStore } from '../auth-store';
export { usePan115Store } from '../pan115-store';
export { useMusicSourceStore } from '../../services/music-source/music-source-store';
export { useCustomSources } from '../../services/storage/use-custom-sources';
export { AuthStorageService, CustomSourceStorageService };

export async function ensureAllSourcesReady(): Promise<void> {
  await Promise.all([
    AuthStorageService.ensureReady(),
    CustomSourceStorageService.ensureReady(),
  ]);
}
