import * as FileSystem from 'expo-file-system/legacy';
import { isAllowedPan115LoginUrl } from '../services/pan115/pan115-cookie-helper';
import { debugLogger } from '../services/diagnostics/debug-logger';
import { useAuthStore } from '../stores/auth-store';
import { clientManager } from '../services/api/client-manager';
import { AuthStorageService } from '../services/storage/storage-service';
import {
  probeLocalAudioFileSize,
  scanDeviceMusicDirectory,
} from '../services/music-source/local-music-scanner';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const withNativeCrashLogger = require('../../plugins/withNativeCrashLogger');

describe('Phase 4: Security Hardening, UX & Boundary Convergence', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('Pan115 WebView domain whitelist', () => {
    it('allows 115.com / 115cdn.com https origins and about:blank, and blocks external or http origins', () => {
      expect(isAllowedPan115LoginUrl('https://115.com/')).toBe(true);
      expect(isAllowedPan115LoginUrl('https://passportapi.115.com/app/1.0/web')).toBe(true);
      expect(isAllowedPan115LoginUrl('https://static.115cdn.com/js/app.js')).toBe(true);
      expect(isAllowedPan115LoginUrl('about:blank')).toBe(true);

      expect(isAllowedPan115LoginUrl('http://115.com/')).toBe(false);
      expect(isAllowedPan115LoginUrl('https://evil115.com/')).toBe(false);
      expect(isAllowedPan115LoginUrl('https://115.com.attacker.io/login')).toBe(false);
      expect(isAllowedPan115LoginUrl('javascript:alert(1)')).toBe(false);
    });
  });

  describe('DebugLogger exported log cleanup & auth logout session revocation', () => {
    it('deletes exported qy-player-debug-*.txt files during clearAllLogs()', async () => {
      const readDirSpy = jest
        .spyOn(FileSystem, 'readDirectoryAsync')
        .mockResolvedValue(['qy-player-debug-old.txt', 'unrelated.json'] as never);
      const deleteSpy = jest.spyOn(FileSystem, 'deleteAsync').mockResolvedValue(undefined);
      jest.spyOn(FileSystem, 'writeAsStringAsync').mockResolvedValue(undefined);

      const exported = await debugLogger.exportDebugLogs();
      expect(exported.filePath).toContain('qy-player-debug-');

      await debugLogger.clearAllLogs();
      expect(readDirSpy).toHaveBeenCalled();
      expect(deleteSpy).toHaveBeenCalledWith(exported.filePath, { idempotent: true });
      expect(deleteSpy).toHaveBeenCalledWith(
        'file:///mock/documents/qy-player-debug-old.txt',
        { idempotent: true }
      );
      expect(deleteSpy).not.toHaveBeenCalledWith(
        'file:///mock/documents/unrelated.json',
        expect.anything()
      );
    });

    it('invokes best-effort server logoutSession() and clears activeServer on logout()', () => {
      AuthStorageService.clearAuth();
      const mockClient = {
        logoutSession: jest.fn().mockResolvedValue(undefined),
      };
      jest.spyOn(clientManager, 'getActiveClient').mockReturnValue(mockClient as never);
      const setActiveSpy = jest.spyOn(clientManager, 'setActiveServer');

      useAuthStore.setState({
        servers: [
          {
            id: 'srv_1',
            name: 'NAS',
            url: 'http://192.168.1.100:8096',
            serverType: 'jellyfin',
            username: 'u',
            userId: 'u_1',
            accessToken: 'tok',
            lastConnectedAt: 1,
          },
        ],
        activeServerId: 'srv_1',
        activeServer: {
          id: 'srv_1',
          name: 'NAS',
          url: 'http://192.168.1.100:8096',
          serverType: 'jellyfin',
          username: 'u',
          userId: 'u_1',
          accessToken: 'tok',
          lastConnectedAt: 1,
        },
        isAuthenticated: true,
      });

      useAuthStore.getState().logout();
      expect(mockClient.logoutSession).toHaveBeenCalledTimes(1);
      expect(setActiveSpy).toHaveBeenCalledWith(null);
      expect(useAuthStore.getState().isAuthenticated).toBe(false);
      expect(useAuthStore.getState().activeServer).toBeNull();
    });
  });

  describe('withNativeCrashLogger injection guards & SAF local music filter', () => {
    it('throws when MainApplication.kt lacks expected injection anchors', async () => {
      const modded = withNativeCrashLogger({
        name: 'test',
        slug: 'test',
        android: { package: 'com.qyplayer.mobile' },
      });
      const mainAppMod = modded.mods.android.mainApplication;

      await expect(
        mainAppMod({
          ...modded,
          modRequest: {} as never,
          modResults: {
            path: 'MainApplication.kt',
            language: 'kt',
            contents: 'class MainApplication : Application() {}',
          },
        })
      ).rejects.toThrow(/failed to inject NativeCrashLoggerPackage/);
    });

    it('filters call recordings/ringtones in scanDeviceMusicDirectory and probes content:// sizes', async () => {
      jest.spyOn(FileSystem.StorageAccessFramework, 'readDirectoryAsync').mockResolvedValue([
        'content://com.android.externalstorage.documents/tree/primary%3ARecordings%2FCall/call_2026.mp3',
        'content://com.android.externalstorage.documents/tree/primary%3ARingtones/bell.ogg',
        'content://com.android.externalstorage.documents/tree/primary%3AMusic/Jay%20Chou%20-%20Sunny.flac',
      ]);

      const scan = await scanDeviceMusicDirectory();
      expect(scan.canceled).toBe(false);
      expect(scan.files).toHaveLength(1);
      expect(scan.files[0].filename).toBe('Jay Chou - Sunny.flac');

      jest.spyOn(FileSystem, 'getInfoAsync').mockResolvedValue({
        exists: true,
        isDirectory: false,
        size: 42424242,
        uri: 'content://mock/song.flac',
      } as never);
      await expect(probeLocalAudioFileSize('content://mock/song.flac')).resolves.toBe(42424242);
    });
  });
});
