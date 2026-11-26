import { create } from 'zustand';
import { JellyfinItem } from '../services/api/jellyfin-client';
import { UnifiedMediaItem } from '../services/media-source/types';
import { storageService } from '../services/storage/storage-service';
import {
  setRecentPlaybackProgress,
  useWatchHistoryStore,
} from '../services/storage/watch-history-store';
import { clientManager } from '../services/api/client-manager';

const AUTO_ENTER_SYSTEM_PIP_KEY = 'pip_auto_enter_system';

export interface PiPSession {
  item: JellyfinItem | UnifiedMediaItem;
  episode?: JellyfinItem | UnifiedMediaItem;
  previousEpisode?: JellyfinItem | UnifiedMediaItem;
  nextEpisode?: JellyfinItem | UnifiedMediaItem;
  seriesEpisodes?: (JellyfinItem | UnifiedMediaItem)[];
  streamUrl: string;
  headers?: Record<string, string>;
  customStreamUrl?: string;
  customHeaders?: Record<string, string>;
  title: string;
  subtitle?: string;
  positionSeconds: number;
  durationSeconds: number;
  playbackRate: number;
  isPlaying: boolean;
}

interface PiPStoreState {
  session: PiPSession | null;
  autoEnterSystemPiP: boolean;
  startPiP: (session: PiPSession) => void;
  updateProgress: (positionSeconds: number, durationSeconds?: number) => void;
  setIsPlaying: (isPlaying: boolean) => void;
  setAutoEnterSystemPiP: (enabled: boolean) => void;
  closePiP: (options?: { syncProgress?: boolean }) => void;
}

function loadAutoEnterSystemPiP(): boolean {
  const saved = storageService.settings.getBoolean(AUTO_ENTER_SYSTEM_PIP_KEY);
  return saved === undefined || saved === null ? true : saved;
}

export const usePiPStore = create<PiPStoreState>((set, get) => ({
  session: null,
  autoEnterSystemPiP: loadAutoEnterSystemPiP(),

  startPiP: (session) => {
    set({ session });
  },

  updateProgress: (positionSeconds, durationSeconds) => {
    const current = get().session;
    if (!current) return;
    set({
      session: {
        ...current,
        positionSeconds: Math.max(0, positionSeconds),
        durationSeconds:
          durationSeconds !== undefined && durationSeconds > 0
            ? durationSeconds
            : current.durationSeconds,
      },
    });
  },

  setIsPlaying: (isPlaying) => {
    const current = get().session;
    if (!current) return;
    set({
      session: {
        ...current,
        isPlaying,
      },
    });
  },

  setAutoEnterSystemPiP: (enabled) => {
    storageService.settings.setBoolean(AUTO_ENTER_SYSTEM_PIP_KEY, enabled);
    set({ autoEnterSystemPiP: enabled });
  },

  closePiP: (options) => {
    const syncProgress = options?.syncProgress ?? true;
    const current = get().session;
    if (current && syncProgress && current.positionSeconds > 0) {
      const targetItem = current.episode || current.item;
      const itemId = 'Id' in targetItem ? targetItem.Id : targetItem.id;
      const dur = current.durationSeconds;
      const isFinished = dur > 0 && current.positionSeconds >= dur * 0.95;

      setRecentPlaybackProgress(itemId, current.positionSeconds, dur, isFinished);

      const client = clientManager.getActiveClient();
      useWatchHistoryStore.getState().addOrUpdateRecord({
        itemId,
        title: current.title,
        subtitle: current.subtitle,
        posterUrl:
          client && 'Id' in targetItem
            ? client.getImageUrl(targetItem.Id, 'Primary', 300)
            : undefined,
        type: 'Type' in targetItem ? targetItem.Type : 'Video',
        positionSeconds: Math.floor(current.positionSeconds),
        durationSeconds: Math.floor(dur),
        isFinished,
        rawItem: targetItem,
      });
    }
    set({ session: null });
  },
}));
