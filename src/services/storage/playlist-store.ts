import { create } from 'zustand';
import { storageService } from './storage-service';
import { trimRawMediaItem } from './storage-trim-helper';
import { JellyfinItem } from '../api/jellyfin-client';
import { UnifiedMediaItem } from '../media-source/types';

export interface PlaylistItem {
  id: string; // item id
  title: string;
  subtitle?: string;
  posterUrl?: string;
  type: string; // 'Movie' | 'Series' | 'Episode' | 'Video'
  year?: number;
  rating?: number;
  durationSeconds?: number;
  addedAt: number;
  rawItem?: JellyfinItem | UnifiedMediaItem;
}

export interface Playlist {
  id: string;
  name: string;
  description?: string;
  isDefault?: boolean;
  coverUrl?: string;
  createdAt: number;
  updatedAt: number;
  items: PlaylistItem[];
}

export const PLAYLISTS_STORAGE_KEY = '@qy_custom_playlists_v1';
export const DEFAULT_WATCHLIST_ID = 'default_watchlist';
export const MAX_ITEMS_PER_PLAYLIST = 500;

export function createDefaultWatchlist(): Playlist {
  return {
    id: DEFAULT_WATCHLIST_ID,
    name: '我的想看清单',
    description: '收藏待看的精选影视',
    isDefault: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    items: [],
  };
}

export class PlaylistStorageService {
  static getPlaylists(): Playlist[] {
    const raw = storageService.preferences.getString(PLAYLISTS_STORAGE_KEY);
    if (!raw) {
      const initial = [createDefaultWatchlist()];
      this.savePlaylists(initial);
      return initial;
    }
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
      const initial = [createDefaultWatchlist()];
      this.savePlaylists(initial);
      return initial;
    } catch {
      const initial = [createDefaultWatchlist()];
      this.savePlaylists(initial);
      return initial;
    }
  }

  static savePlaylists(playlists: Playlist[]): void {
    const slim = playlists.map((p) => ({
      ...p,
      items: p.items.slice(0, MAX_ITEMS_PER_PLAYLIST).map((it) => ({
        ...it,
        rawItem: trimRawMediaItem(it.rawItem),
      })),
    }));
    storageService.preferences.setString(PLAYLISTS_STORAGE_KEY, JSON.stringify(slim));
  }
}

export interface PlaylistStore {
  playlists: Playlist[];
  createPlaylist: (name: string, description?: string) => Playlist;
  deletePlaylist: (id: string) => boolean;
  renamePlaylist: (id: string, name: string, description?: string) => void;
  addItemToPlaylist: (playlistId: string, item: Omit<PlaylistItem, 'addedAt'>) => boolean;
  removeItemFromPlaylist: (playlistId: string, itemId: string) => void;
  reorderItems: (playlistId: string, fromIndex: number, toIndex: number) => void;
  clearPlaylist: (playlistId: string) => void;
  isItemInPlaylist: (playlistId: string, itemId: string) => boolean;
  getPlaylistsContainingItem: (itemId: string) => string[];
  getPlaylist: (id: string) => Playlist | undefined;
}

export const usePlaylistStore = create<PlaylistStore>((set, get) => {
  const initial = PlaylistStorageService.getPlaylists();

  return {
    playlists: initial,

    createPlaylist: (name: string, description?: string) => {
      const trimmed = name.trim();
      const newPlaylist: Playlist = {
        id: `pl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        name: trimmed || '新建片单',
        description: description?.trim() || undefined,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        items: [],
      };
      const updated = [newPlaylist, ...get().playlists];
      set({ playlists: updated });
      PlaylistStorageService.savePlaylists(updated);
      return newPlaylist;
    },

    deletePlaylist: (id: string) => {
      const target = get().playlists.find((p) => p.id === id);
      if (!target || target.isDefault) {
        return false;
      }
      const updated = get().playlists.filter((p) => p.id !== id);
      set({ playlists: updated });
      PlaylistStorageService.savePlaylists(updated);
      return true;
    },

    renamePlaylist: (id: string, name: string, description?: string) => {
      const trimmedName = name.trim();
      if (!trimmedName) return;
      const updated = get().playlists.map((p) => {
        if (p.id === id) {
          return {
            ...p,
            name: trimmedName,
            description: description !== undefined ? description.trim() : p.description,
            updatedAt: Date.now(),
          };
        }
        return p;
      });
      set({ playlists: updated });
      PlaylistStorageService.savePlaylists(updated);
    },

    addItemToPlaylist: (playlistId: string, itemData: Omit<PlaylistItem, 'addedAt'>) => {
      const state = get();
      const target = state.playlists.find((p) => p.id === playlistId);
      if (!target) return false;

      // Check if already in playlist
      const exists = target.items.some((it) => it.id === itemData.id);
      if (exists) return false;

      const newItem: PlaylistItem = {
        ...itemData,
        addedAt: Date.now(),
      };

      const updated = state.playlists.map((p) => {
        if (p.id === playlistId) {
          return {
            ...p,
            items: [newItem, ...p.items].slice(0, MAX_ITEMS_PER_PLAYLIST),
            coverUrl: p.coverUrl || newItem.posterUrl,
            updatedAt: Date.now(),
          };
        }
        return p;
      });

      set({ playlists: updated });
      PlaylistStorageService.savePlaylists(updated);
      return true;
    },

    removeItemFromPlaylist: (playlistId: string, itemId: string) => {
      const updated = get().playlists.map((p) => {
        if (p.id === playlistId) {
          const remainingItems = p.items.filter((it) => it.id !== itemId);
          return {
            ...p,
            items: remainingItems,
            coverUrl: remainingItems[0]?.posterUrl || undefined,
            updatedAt: Date.now(),
          };
        }
        return p;
      });
      set({ playlists: updated });
      PlaylistStorageService.savePlaylists(updated);
    },

    reorderItems: (playlistId: string, fromIndex: number, toIndex: number) => {
      const updated = get().playlists.map((p) => {
        if (p.id === playlistId) {
          if (
            fromIndex < 0 ||
            fromIndex >= p.items.length ||
            toIndex < 0 ||
            toIndex >= p.items.length ||
            fromIndex === toIndex
          ) {
            return p;
          }
          const nextItems = [...p.items];
          const [moved] = nextItems.splice(fromIndex, 1);
          nextItems.splice(toIndex, 0, moved);
          return {
            ...p,
            items: nextItems,
            coverUrl: nextItems[0]?.posterUrl || undefined,
            updatedAt: Date.now(),
          };
        }
        return p;
      });
      set({ playlists: updated });
      PlaylistStorageService.savePlaylists(updated);
    },

    clearPlaylist: (playlistId: string) => {
      const updated = get().playlists.map((p) => {
        if (p.id === playlistId) {
          return {
            ...p,
            items: [],
            coverUrl: undefined,
            updatedAt: Date.now(),
          };
        }
        return p;
      });
      set({ playlists: updated });
      PlaylistStorageService.savePlaylists(updated);
    },

    isItemInPlaylist: (playlistId: string, itemId: string) => {
      const target = get().playlists.find((p) => p.id === playlistId);
      if (!target) return false;
      return target.items.some((it) => it.id === itemId);
    },

    getPlaylistsContainingItem: (itemId: string) => {
      return get()
        .playlists.filter((p) => p.items.some((it) => it.id === itemId))
        .map((p) => p.id);
    },

    getPlaylist: (id: string) => {
      return get().playlists.find((p) => p.id === id);
    },
  };
});
