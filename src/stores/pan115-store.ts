import { create } from 'zustand';
import {
  pan115Client,
  Pan115User,
  Pan115File,
  Pan115MediaItem,
} from '../services/pan115/pan115-client';
import { mediaSourceManager } from '../services/media-source/media-source-manager';

export interface DirectoryBreadcrumb {
  cid: string;
  name: string;
}

export interface Pan115State {
  isLoggedIn: boolean;
  isCheckingLogin: boolean;
  user: Pan115User | null;
  currentCid: string;
  directoryStack: DirectoryBreadcrumb[];
  isLoadingFiles: boolean;
  folders: Pan115File[];
  mediaItems: Pan115MediaItem[];
  otherFiles: Pan115File[];
  errorMessage: string | null;

  // Actions
  init: () => Promise<void>;
  loginWithCookies: (cookieStr: string) => Promise<boolean>;
  setLoggedInUser: (user: Pan115User) => void;
  logout: () => void;
  openFolder: (cid: string, name: string) => Promise<void>;
  navigateBack: () => Promise<void>;
  navigateToBreadcrumb: (index: number) => Promise<void>;
  refreshCurrentFolder: () => Promise<void>;
}

export const usePan115Store = create<Pan115State>((set, get) => ({
  isLoggedIn: pan115Client.isLoggedIn(),
  isCheckingLogin: false,
  user: pan115Client.getCurrentUser(),
  currentCid: '0',
  directoryStack: [{ cid: '0', name: '全部文件' }],
  isLoadingFiles: false,
  folders: [],
  mediaItems: [],
  otherFiles: [],
  errorMessage: null,

  init: async () => {
    if (!pan115Client.isLoggedIn()) {
      mediaSourceManager.syncPan115Provider(false);
      set({ isLoggedIn: false, user: null });
      return;
    }

    set({ isCheckingLogin: true });
    try {
      const isValid = await pan115Client.checkLoginStatus({ throwOnTimeout: true });
      if (isValid) {
        mediaSourceManager.syncPan115Provider(true);
        set({
          isLoggedIn: true,
          user: pan115Client.getCurrentUser(),
          isCheckingLogin: false,
        });
        get().refreshCurrentFolder();
      } else {
        pan115Client.logout();
        mediaSourceManager.syncPan115Provider(false);
        set({ isLoggedIn: false, user: null, isCheckingLogin: false });
      }
    } catch {
      set({ isCheckingLogin: false });
    }
  },

  loginWithCookies: async (cookieStr: string) => {
    pan115Client.setCookies(cookieStr);
    set({ isCheckingLogin: true, errorMessage: null });
    try {
      const isValid = await pan115Client.checkLoginStatus({ throwOnTimeout: true });
      if (isValid) {
        mediaSourceManager.syncPan115Provider(true);
        const dummyUser: Pan115User = {
          userId: '115_user',
          userName: '115 网盘用户',
        };
        set({
          isLoggedIn: true,
          user: dummyUser,
          isCheckingLogin: false,
          currentCid: '0',
          directoryStack: [{ cid: '0', name: '全部文件' }],
        });
        get().refreshCurrentFolder();
        return true;
      } else {
        pan115Client.logout();
        mediaSourceManager.syncPan115Provider(false);
        set({
          isLoggedIn: false,
          isCheckingLogin: false,
          errorMessage: 'Cookie 无效或已过期，请重新获取',
        });
        return false;
      }
    } catch (err: unknown) {
      pan115Client.logout();
      mediaSourceManager.syncPan115Provider(false);
      const msg = err instanceof Error ? err.message : '登录校验失败';
      set({
        isLoggedIn: false,
        user: null,
        isCheckingLogin: false,
        errorMessage: msg,
      });
      return false;
    }
  },

  setLoggedInUser: (user: Pan115User) => {
    mediaSourceManager.syncPan115Provider(true);
    set({
      isLoggedIn: true,
      user,
      currentCid: '0',
      directoryStack: [{ cid: '0', name: '全部文件' }],
    });
    get().refreshCurrentFolder();
  },

  logout: () => {
    pan115Client.logout();
    mediaSourceManager.syncPan115Provider(false);
    set({
      isLoggedIn: false,
      user: null,
      folders: [],
      mediaItems: [],
      otherFiles: [],
      currentCid: '0',
      directoryStack: [{ cid: '0', name: '全部文件' }],
    });
  },

  openFolder: async (cid: string, name: string) => {
    const stack = [...get().directoryStack, { cid, name }];
    set({ currentCid: cid, directoryStack: stack });
    await get().refreshCurrentFolder();
  },

  navigateBack: async () => {
    const stack = [...get().directoryStack];
    if (stack.length <= 1) return;
    stack.pop();
    const prev = stack[stack.length - 1];
    set({ currentCid: prev.cid, directoryStack: stack });
    await get().refreshCurrentFolder();
  },

  navigateToBreadcrumb: async (index: number) => {
    const stack = get().directoryStack.slice(0, index + 1);
    const target = stack[stack.length - 1];
    set({ currentCid: target.cid, directoryStack: stack });
    await get().refreshCurrentFolder();
  },

  refreshCurrentFolder: async () => {
    if (!pan115Client.isLoggedIn()) return;
    const cid = get().currentCid;
    set({ isLoadingFiles: true, errorMessage: null });

    try {
      const allFiles = await pan115Client.getFiles(cid);

      const folders = allFiles.filter((f) => f.isFolder);
      const mediaItems = await pan115Client.enrichDirectoryMedia(allFiles);
      const otherFiles = allFiles.filter(
        (f) => !f.isFolder && !f.isVideo && !f.isNfo && !f.isImage
      );

      set({
        folders,
        mediaItems,
        otherFiles,
        isLoadingFiles: false,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '加载文件失败';
      set({
        isLoadingFiles: false,
        errorMessage: msg,
      });
    }
  },
}));
