import { create } from 'zustand';
import {
  FREE_MAX_SERVERS,
  LICENSE_MAX_DEVICES,
  hasFeature as checkPlanFeature,
  licenseService,
  type FeatureId,
  type LicenseActionResult,
  type LicenseStatus,
} from '../services/license';

function createDefaultFreeStatus(): LicenseStatus {
  return {
    plan: 'free',
    isPro: false,
    source: 'none',
    machineId: '',
    machineCode: 'MID-0000-0000-0000-0000',
    maxDevices: LICENSE_MAX_DEVICES,
    serverUrl: '',
  };
}

interface LicenseStoreState {
  status: LicenseStatus;
  loaded: boolean;
  busy: boolean;
  modalOpen: boolean;
  pendingFeature: FeatureId | null;
  init: () => Promise<void>;
  openModal: (feature?: FeatureId) => void;
  closeModal: () => void;
  activateOnline: (
    licenseKey: string,
    serverUrl?: string
  ) => Promise<LicenseActionResult<LicenseStatus>>;
  activateOffline: (token: string) => Promise<LicenseActionResult<LicenseStatus>>;
  importLicenseFile: () => Promise<LicenseActionResult<LicenseStatus>>;
  deactivate: (forceLocal?: boolean) => Promise<LicenseActionResult<LicenseStatus>>;
  checkStatus: (force?: boolean) => Promise<LicenseActionResult<LicenseStatus>>;
  hasFeature: (feature: FeatureId) => boolean;
}

let softCheckTimer: ReturnType<typeof setTimeout> | null = null;

export const useLicenseStore = create<LicenseStoreState>((set, get) => ({
  status: createDefaultFreeStatus(),
  loaded: false,
  busy: false,
  modalOpen: false,
  pendingFeature: null,

  init: async () => {
    try {
      const status = await licenseService.init();
      set({ status, loaded: true });

      if (softCheckTimer) {
        clearTimeout(softCheckTimer);
      }
      // Non-blocking background 7-day soft status check
      softCheckTimer = setTimeout(() => {
        softCheckTimer = null;
        void licenseService
          .checkOnlineStatus({ force: false })
          .then((res) => {
            if (res.ok) {
              set({ status: res.data });
            }
          })
          .catch(() => {
            // Silent ignore on network failure
          });
      }, 1500);
    } catch {
      set({ loaded: true });
    }
  },

  openModal: (feature) => set({ modalOpen: true, pendingFeature: feature ?? null }),
  closeModal: () => set({ modalOpen: false, pendingFeature: null }),

  activateOnline: async (licenseKey, serverUrl) => {
    set({ busy: true });
    try {
      const res = await licenseService.activateOnline(licenseKey, serverUrl);
      if (res.ok) {
        set({ status: res.data, loaded: true });
      }
      return res;
    } finally {
      set({ busy: false });
    }
  },

  activateOffline: async (token) => {
    set({ busy: true });
    try {
      const res = await licenseService.activateOffline(token);
      if (res.ok) {
        set({ status: res.data, loaded: true });
      }
      return res;
    } finally {
      set({ busy: false });
    }
  },

  importLicenseFile: async () => {
    set({ busy: true });
    try {
      const res = await licenseService.importLicenseFile();
      if (res.ok) {
        set({ status: res.data, loaded: true });
      }
      return res;
    } finally {
      set({ busy: false });
    }
  },

  deactivate: async (forceLocal) => {
    set({ busy: true });
    try {
      const res = await licenseService.deactivate({ forceLocal });
      if (res.ok) {
        set({ status: res.data, loaded: true });
      }
      return res;
    } finally {
      set({ busy: false });
    }
  },

  checkStatus: async (force = true) => {
    set({ busy: true });
    try {
      const res = await licenseService.checkOnlineStatus({ force });
      if (res.ok) {
        set({ status: res.data, loaded: true });
      }
      return res;
    } finally {
      set({ busy: false });
    }
  },

  hasFeature: (feature) => {
    return checkPlanFeature(get().status, feature);
  },
}));

/**
 * Guards a Pro feature action. Returns `true` if allowed; otherwise opens LicenseModal and returns `false`.
 */
export function guardProFeature(feature: FeatureId): boolean {
  const state = useLicenseStore.getState();
  if (checkPlanFeature(state.status, feature)) return true;
  state.openModal(feature);
  return false;
}

/**
 * Guards adding a new media server. Free plan allows up to FREE_MAX_SERVERS (1).
 */
export function guardAddServer(existingServerCount: number): boolean {
  if (existingServerCount < FREE_MAX_SERVERS) return true;
  return guardProFeature('unlimited-servers');
}
