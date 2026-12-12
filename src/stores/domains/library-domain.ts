/**
 * Library Domain Facade
 * Consolidates library layout, NFO metadata scraping, local media, offline downloads,
 * playlists, bookmarks, deleted media tracking, and Trakt sync stores.
 */

export {
  useLibraryLayoutStore,
  type PosterGridColumns,
} from '../../services/storage/library-layout-store';
export { useNfoSettingsStore } from '../../services/storage/nfo-settings';
export { useLocalMediaStore } from '../../services/storage/local-media-store';
export { useDownloadStore } from '../../services/storage/download-store';
export { usePlaylistStore } from '../../services/storage/playlist-store';
export { useBookmarkStore } from '../../services/storage/bookmark-store';
export { useDeletedMediaStore } from '../deleted-media-store';
export { useSyncSettingsStore } from '../../services/storage/sync-settings';
