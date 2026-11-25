import { create } from 'zustand';
import { storageService } from './storage-service';
import { LocalVideoFile } from '../playback/local-video-helper';

const LOCAL_MEDIA_STORAGE_KEY = '@qy_local_media_items_v1';
const MAX_LOCAL_ITEMS = 200;

export class LocalMediaStorageService {
  static getItems(): LocalVideoFile[] {
    const raw = storageService.preferences.getString(LOCAL_MEDIA_STORAGE_KEY);
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  static saveItems(items: LocalVideoFile[]): void {
    storageService.preferences.setString(
      LOCAL_MEDIA_STORAGE_KEY,
      JSON.stringify(items.slice(0, MAX_LOCAL_ITEMS))
    );
  }
}

export interface LocalMediaStore {
  items: LocalVideoFile[];
  addLocalMedia: (file: LocalVideoFile) => boolean;
  removeLocalMedia: (id: string) => void;
  clearAllLocalMedia: () => void;
  setCompanionSubtitle: (videoId: string, subtitleUri?: string) => void;
}

export const useLocalMediaStore = create<LocalMediaStore>((set, get) => {
  const initial = LocalMediaStorageService.getItems();

  return {
    items: initial,

    addLocalMedia: (file: LocalVideoFile) => {
      const current = get().items;
      // Deduplicate by URI or filename + size
      const exists = current.some(
        (it) => it.uri === file.uri || (it.name === file.name && it.size === file.size)
      );

      if (exists) {
        // If already exists, move it to the top (most recently accessed)
        const filtered = current.filter(
          (it) => !(it.uri === file.uri || (it.name === file.name && it.size === file.size))
        );
        const updated = [file, ...filtered];
        set({ items: updated });
        LocalMediaStorageService.saveItems(updated);
        return false;
      }

      const updated = [file, ...current];
      set({ items: updated });
      LocalMediaStorageService.saveItems(updated);
      return true;
    },

    removeLocalMedia: (id: string) => {
      const current = get().items;
      const updated = current.filter((it) => it.id !== id);
      set({ items: updated });
      LocalMediaStorageService.saveItems(updated);
    },

    clearAllLocalMedia: () => {
      set({ items: [] });
      LocalMediaStorageService.saveItems([]);
    },

    setCompanionSubtitle: (videoId: string, subtitleUri?: string) => {
      const current = get().items;
      const updated = current.map((it) =>
        it.id === videoId ? { ...it, companionSubtitleUri: subtitleUri } : it
      );
      set({ items: updated });
      LocalMediaStorageService.saveItems(updated);
    },
  };
});
