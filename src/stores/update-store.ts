import { create } from 'zustand';
import { UpdateService, AppReleaseInfo } from '../services/update/update-service';

export type UpdateStatus =
  | 'idle'
  | 'checking'
  | 'available'
  | 'downloading'
  | 'ready'
  | 'up-to-date'
  | 'error';

interface UpdateState {
  status: UpdateStatus;
  progress: number;
  releaseInfo: AppReleaseInfo | null;
  lastCheckedTime: Date | null;
  errorMessage: string | null;

  checkForUpdates: (forceMock?: boolean) => Promise<void>;
  startUpdate: () => Promise<void>;
  installAndRestart: () => Promise<void>;
  dismissUpdate: () => void;
  reset: () => void;
}

export const useUpdateStore = create<UpdateState>((set, get) => ({
  status: 'idle',
  progress: 0,
  releaseInfo: null,
  lastCheckedTime: null,
  errorMessage: null,

  checkForUpdates: async (forceMock = false) => {
    set({ status: 'checking', errorMessage: null, progress: 0 });
    try {
      // Simulate 400ms network latency for smooth UI response
      await new Promise((res) => setTimeout(res, 400));
      const result = await UpdateService.checkForUpdate(forceMock);
      if (result.hasUpdate && result.releaseInfo) {
        set({
          status: 'available',
          releaseInfo: result.releaseInfo,
          lastCheckedTime: new Date(),
        });
      } else {
        set({
          status: 'up-to-date',
          releaseInfo: null,
          lastCheckedTime: new Date(),
        });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '检查更新失败';
      set({ status: 'error', errorMessage: msg, lastCheckedTime: new Date() });
    }
  },

  startUpdate: async () => {
    if (get().status === 'downloading') return;
    set({ status: 'downloading', progress: 0, errorMessage: null });
    try {
      await UpdateService.downloadUpdate((percent) => {
        set({ progress: percent });
      });
      set({ status: 'ready', progress: 100 });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '下载更新失败';
      set({ status: 'error', errorMessage: msg });
    }
  },

  installAndRestart: async () => {
    await UpdateService.applyUpdate();
    set({ status: 'idle', progress: 0, releaseInfo: null });
  },

  dismissUpdate: () => {
    set({ status: 'idle', progress: 0, errorMessage: null });
  },

  reset: () => {
    set({
      status: 'idle',
      progress: 0,
      releaseInfo: null,
      lastCheckedTime: null,
      errorMessage: null,
    });
  },
}));
