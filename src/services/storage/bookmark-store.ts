import { create } from 'zustand';
import { storageService } from './storage-service';

export interface PlaybackBookmark {
  id: string;
  itemId: string;
  mediaTitle: string;
  timeSeconds: number;
  note?: string;
  createdAt: number;
}

const BOOKMARKS_STORAGE_KEY = 'player_playback_bookmarks_v1';

export function formatBookmarkTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const h = Math.floor(m / 60);
  const remainM = m % 60;
  const remainS = s % 60;
  const pad = (n: number) => n.toString().padStart(2, '0');
  return h > 0 ? `${pad(h)}:${pad(remainM)}:${pad(remainS)}` : `${pad(remainM)}:${pad(remainS)}`;
}

export interface BookmarkStore {
  bookmarks: Record<string, PlaybackBookmark[]>;
  addBookmark: (
    itemId: string,
    mediaTitle: string,
    timeSeconds: number,
    note?: string
  ) => PlaybackBookmark;
  removeBookmark: (itemId: string, bookmarkId: string) => void;
  getBookmarks: (itemId: string) => PlaybackBookmark[];
  clearItemBookmarks: (itemId: string) => void;
}

function loadBookmarksFromStorage(): Record<string, PlaybackBookmark[]> {
  try {
    const raw = storageService.preferences.getString(BOOKMARKS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return typeof parsed === 'object' && parsed !== null ? parsed : {};
  } catch {
    return {};
  }
}

function persistBookmarksToStorage(data: Record<string, PlaybackBookmark[]>): void {
  try {
    storageService.preferences.setString(BOOKMARKS_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage write error
  }
}

export const useBookmarkStore = create<BookmarkStore>((set, get) => ({
  bookmarks: loadBookmarksFromStorage(),

  addBookmark: (itemId, mediaTitle, timeSeconds, note) => {
    const roundedTime = Math.round(timeSeconds * 10) / 10;
    const newBookmark: PlaybackBookmark = {
      id: `bm_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      itemId,
      mediaTitle,
      timeSeconds: roundedTime,
      note: note?.trim() || `精彩片段 (${formatBookmarkTime(roundedTime)})`,
      createdAt: Date.now(),
    };

    set((state) => {
      const currentList = state.bookmarks[itemId] || [];
      // Prevent exact duplicate timestamp within 1 second
      const filtered = currentList.filter(
        (b) => Math.abs(b.timeSeconds - roundedTime) > 0.8
      );
      const updatedList = [...filtered, newBookmark].sort(
        (a, b) => a.timeSeconds - b.timeSeconds
      );
      const updatedAll = {
        ...state.bookmarks,
        [itemId]: updatedList,
      };
      persistBookmarksToStorage(updatedAll);
      return { bookmarks: updatedAll };
    });

    return newBookmark;
  },

  removeBookmark: (itemId, bookmarkId) => {
    set((state) => {
      const currentList = state.bookmarks[itemId] || [];
      const updatedList = currentList.filter((b) => b.id !== bookmarkId);
      const updatedAll = {
        ...state.bookmarks,
        [itemId]: updatedList,
      };
      persistBookmarksToStorage(updatedAll);
      return { bookmarks: updatedAll };
    });
  },

  getBookmarks: (itemId) => {
    return get().bookmarks[itemId] || [];
  },

  clearItemBookmarks: (itemId) => {
    set((state) => {
      const updatedAll = { ...state.bookmarks };
      delete updatedAll[itemId];
      persistBookmarksToStorage(updatedAll);
      return { bookmarks: updatedAll };
    });
  },
}));
