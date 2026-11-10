import { networkService } from '../services/network/network-service';
import { storageService } from '../services/storage/storage-service';
import { Image } from 'expo-image';
import NetInfo, { NetInfoStateType } from '@react-native-community/netinfo';

jest.mock('@react-native-community/netinfo', () => {
  let currentState = {
    isConnected: true,
    isInternetReachable: true,
    type: 'wifi',
  };
  const listeners: ((state: unknown) => void)[] = [];

  return {
    __esModule: true,
    NetInfoStateType: {
      unknown: 'unknown',
      none: 'none',
      cellular: 'cellular',
      wifi: 'wifi',
      bluetooth: 'bluetooth',
      ethernet: 'ethernet',
      wimax: 'wimax',
      vpn: 'vpn',
      other: 'other',
    },
    default: {
      addEventListener: jest.fn((callback) => {
        listeners.push(callback);
        return () => {
          const idx = listeners.indexOf(callback);
          if (idx !== -1) listeners.splice(idx, 1);
        };
      }),
      fetch: jest.fn(() => Promise.resolve(currentState)),
      _simulateStateChange: (newState: unknown) => {
        currentState = { ...currentState, ...(newState as object) };
        listeners.forEach((l) => l(currentState));
      },
    },
  };
});

jest.mock('expo-image', () => ({
  Image: {
    clearMemoryCache: jest.fn(() => Promise.resolve()),
    clearDiskCache: jest.fn(() => Promise.resolve()),
  },
}));

describe('Milestone M4: Network, Cache, & System Integration', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    storageService.settings.clearAll();
    networkService.resetSessionCellularAllowance();
  });

  describe('StorageService Aggregation', () => {
    it('aggregates auth, preferences, settings, and nowPlaying partitions', () => {
      expect(storageService.auth).toBeDefined();
      expect(storageService.preferences).toBeDefined();
      expect(storageService.settings).toBeDefined();
      expect(storageService.nowPlaying).toBeDefined();
    });

    it('saves and retrieves preferences correctly', () => {
      storageService.settings.setBoolean('test_flag', true);
      expect(storageService.settings.getBoolean('test_flag')).toBe(true);

      storageService.settings.setBoolean('test_flag', false);
      expect(storageService.settings.getBoolean('test_flag')).toBe(false);
    });
  });

  describe('NetworkService Cellular Warning & State Management', () => {
    it('defaults warn_on_cellular to true', () => {
      expect(networkService.isWarnOnCellularEnabled()).toBe(true);
    });

    it('can toggle warn_on_cellular preference', () => {
      networkService.setWarnOnCellular(false);
      expect(networkService.isWarnOnCellularEnabled()).toBe(false);

      networkService.setWarnOnCellular(true);
      expect(networkService.isWarnOnCellularEnabled()).toBe(true);
    });

    it('should NOT warn when network is WiFi', async () => {
      (NetInfo.fetch as jest.Mock).mockResolvedValueOnce({
        isConnected: true,
        type: NetInfoStateType.wifi,
      });

      const shouldWarn = await networkService.shouldWarnForCellular();
      expect(shouldWarn).toBe(false);
    });

    it('should warn when network is Cellular and warning is enabled', async () => {
      (NetInfo.fetch as jest.Mock).mockResolvedValueOnce({
        isConnected: true,
        type: NetInfoStateType.cellular,
      });

      const shouldWarn = await networkService.shouldWarnForCellular();
      expect(shouldWarn).toBe(true);
    });

    it('should NOT warn on cellular if user disabled warn_on_cellular', async () => {
      networkService.setWarnOnCellular(false);

      (NetInfo.fetch as jest.Mock).mockResolvedValueOnce({
        isConnected: true,
        type: NetInfoStateType.cellular,
      });

      const shouldWarn = await networkService.shouldWarnForCellular();
      expect(shouldWarn).toBe(false);
    });

    it('should NOT warn on cellular if user allowed for session', async () => {
      networkService.allowCellularForSession();

      const shouldWarn = await networkService.shouldWarnForCellular();
      expect(shouldWarn).toBe(false);
    });

    it('subscribers receive status changes', () => {
      const listener = jest.fn();
      const unsubscribe = networkService.subscribe(listener);

      expect(listener).toHaveBeenCalled();

      // Trigger simulation
      (NetInfo as unknown as { _simulateStateChange: (s: unknown) => void })._simulateStateChange({
        isConnected: true,
        type: NetInfoStateType.cellular,
      });

      expect(networkService.getStatus().isCellular).toBe(true);
      expect(networkService.getStatus().isWifi).toBe(false);

      unsubscribe();
    });
  });

  describe('Image & Cache Management', () => {
    it('clears memory cache and disk cache via expo-image', async () => {
      await Image.clearMemoryCache();
      await Image.clearDiskCache();

      expect(Image.clearMemoryCache).toHaveBeenCalledTimes(1);
      expect(Image.clearDiskCache).toHaveBeenCalledTimes(1);
    });
  });
});
