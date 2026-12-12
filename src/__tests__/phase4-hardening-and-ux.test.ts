import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import {
  encodeLicensePayload,
  LicensePayload,
  LICENSE_PRODUCT_ID,
  verifyLicenseToken,
} from '../services/license';
import { encodeBase64Url, utf8ToBytes } from '../services/license/crypto-utils';
import {
  isAllowedLicenseServerUrl,
  LicenseService,
} from '../services/license/license-service';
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
const nodeCrypto = require('node:crypto') as {
  generateKeyPairSync: (
    type: string,
    opts: Record<string, unknown>
  ) => { publicKey: string; privateKey: string };
  sign: (alg: null, data: Uint8Array, key: string) => Uint8Array;
};

// eslint-disable-next-line @typescript-eslint/no-require-imports
const withNativeCrashLogger = require('../../plugins/withNativeCrashLogger');

function generateTestKeys() {
  return nodeCrypto.generateKeyPairSync('ed25519', {
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
}

function signTestToken(payload: LicensePayload, privateKeyPem: string): string {
  const signingInput = `lic1.${encodeLicensePayload(payload)}`;
  const sig = nodeCrypto.sign(null, utf8ToBytes(signingInput), privateKeyPem);
  return `${signingInput}.${encodeBase64Url(new Uint8Array(sig))}`;
}

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    async ensureReady() {},
    getString(key: string) {
      return map.get(key) ?? null;
    },
    setString(key: string, value: string) {
      map.set(key, value);
    },
    getNumber(key: string) {
      const val = map.get(key);
      if (val === undefined) return null;
      const num = Number(val);
      return Number.isNaN(num) ? null : num;
    },
    setNumber(key: string, value: number) {
      map.set(key, String(value));
    },
    getBoolean(key: string) {
      const val = map.get(key);
      if (val === undefined) return null;
      return val === 'true';
    },
    setBoolean(key: string, value: boolean) {
      map.set(key, String(value));
    },
    delete(key: string) {
      map.delete(key);
    },
    clearAll() {
      map.clear();
    },
    getAllKeys() {
      return Array.from(map.keys());
    },
  };
}

describe('Phase 4: Security Hardening, UX & Boundary Convergence', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('License production hardening', () => {
    it('blocks wildcard empty mid when allowWildcardMid is false', () => {
      const { publicKey, privateKey } = generateTestKeys();
      const token = signTestToken(
        {
          v: 1,
          pid: LICENSE_PRODUCT_ID,
          lid: 'lic_wild_1',
          keyHint: 'QYP-****-0001',
          plan: 'pro',
          features: [],
          mid: '',
          iat: 1700000000,
          exp: null,
          maxDevices: 6,
        },
        privateKey
      );

      expect(
        verifyLicenseToken(token, {
          machineId: '1234567890abcdef',
          publicKeyPem: publicKey,
          allowWildcardMid: false,
        })
      ).toMatchObject({ valid: false, reason: 'MACHINE_MISMATCH' });

      expect(
        verifyLicenseToken(token, {
          machineId: '1234567890abcdef',
          publicKeyPem: publicKey,
          allowWildcardMid: true,
        })
      ).toMatchObject({ valid: true });
    });

    it('allows https and private LAN/localhost http license URLs while rejecting public http URLs', async () => {
      expect(isAllowedLicenseServerUrl('https://license.example.com')).toBe(true);
      expect(isAllowedLicenseServerUrl('http://localhost:8787')).toBe(true);
      expect(isAllowedLicenseServerUrl('http://127.0.0.1:8787')).toBe(true);
      expect(isAllowedLicenseServerUrl('http://192.168.1.50:8787')).toBe(true);
      expect(isAllowedLicenseServerUrl('http://10.0.0.5:8787')).toBe(true);
      expect(isAllowedLicenseServerUrl('http://172.20.1.2:8787')).toBe(true);
      expect(isAllowedLicenseServerUrl('http://public-license.example.com')).toBe(false);
      expect(isAllowedLicenseServerUrl('http://172.32.0.1')).toBe(false);

      const svc = new LicenseService({
        storage: createMemoryStorage(),
        machineId: 'a3f98c1290b1e4d2',
      });
      const res = await svc.activateOnline('QYP-TEST-1234', 'http://public-license.example.com');
      expect(res.ok).toBe(false);
    });

    it('enforces 64KB cap on imported .lic files and rejects rolled-back online tokens', async () => {
      jest.spyOn(DocumentPicker, 'getDocumentAsync').mockResolvedValue({
        canceled: false,
        assets: [
          {
            uri: 'file:///mock/huge.lic',
            name: 'huge.lic',
            size: 128 * 1024,
            mimeType: 'text/plain',
          },
        ],
      } as never);

      const svcOversize = new LicenseService({
        storage: createMemoryStorage(),
        machineId: 'a3f98c1290b1e4d2',
      });
      const importRes = await svcOversize.importLicenseFile();
      expect(importRes.ok).toBe(false);
      if (!importRes.ok) {
        expect(importRes.error.message).toContain('64KB');
      }

      const { publicKey, privateKey } = generateTestKeys();
      const expToken = signTestToken(
        {
          v: 1,
          pid: LICENSE_PRODUCT_ID,
          lid: 'lic_exp_1',
          keyHint: 'QYP-****-9999',
          plan: 'pro',
          features: [],
          mid: 'a3f98c1290b1e4d2',
          iat: 1700000000,
          exp: 1700050000,
          maxDevices: 6,
        },
        privateKey
      );
      const storage = createMemoryStorage();
      storage.setNumber('license.lastClockSeen', 1700020000);
      const mockClient = {
        activate: jest.fn().mockResolvedValue({
          ok: true,
          data: { token: expToken, licenseId: 'lic_exp_1', maxDevices: 6 },
        }),
        deactivate: jest.fn(),
        checkStatus: jest.fn(),
      };
      const svcClock = new LicenseService({
        storage,
        machineId: 'a3f98c1290b1e4d2',
        publicKeyPem: publicKey,
        defaultServerUrl: 'https://license.example.com',
        client: mockClient as never,
        now: () => 1700010000 * 1000, // 10,000s rollback (> 3600s tolerance)
      });
      const onlineRes = await svcClock.activateOnline('QYP-TEST-9999');
      expect(onlineRes.ok).toBe(false);
    });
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
