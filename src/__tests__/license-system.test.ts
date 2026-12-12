import axios from 'axios';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import {
  DEFAULT_LICENSE_PUBLIC_KEY_PEM,
  FREE_MAX_SERVERS,
  LICENSE_PRODUCT_ID,
  LICENSE_SOFT_CHECK_INTERVAL_MS,
  LicensePayload,
  LicenseService,
  createLicenseServerClient,
  encodeLicensePayload,
  formatMachineCode,
  hasFeature,
  hashMachineRaw,
  isProtectedLicenseConfigKey,
  normalizeMachineCode,
  resolveMachineId,
  resolvePublicKeyPem,
  sha256Hex,
  verifyLicenseToken,
} from '../services/license';
import { AuthStorageService, licenseStorage } from '../services/storage/storage-service';
import { IKeyValueStorage } from '../services/storage/types';
import { guardAddServer, guardProFeature, useLicenseStore } from '../stores/license-store';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const nodeCrypto = require('node:crypto') as {
  createHash: (alg: string) => { update: (data: string, enc: string) => { digest: (fmt: string) => string } };
  generateKeyPairSync: (
    type: string,
    opts: Record<string, unknown>
  ) => { publicKey: string; privateKey: string };
  sign: (alg: null, data: Uint8Array, key: string) => Uint8Array;
};

function createMemoryStorage(): IKeyValueStorage & { ensureReady: () => Promise<void> } {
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

function generateTestKeyPair() {
  const { publicKey, privateKey } = nodeCrypto.generateKeyPairSync('ed25519', {
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  return { publicKeyPem: publicKey, privateKeyPem: privateKey };
}

function toBase64Url(bytes: Uint8Array): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const hasB1 = i + 1 < bytes.length;
    const hasB2 = i + 2 < bytes.length;
    const b1 = hasB1 ? bytes[i + 1] : 0;
    const b2 = hasB2 ? bytes[i + 2] : 0;
    const triple = (b0 << 16) | (b1 << 8) | b2;
    out += chars[(triple >> 18) & 0x3f];
    out += chars[(triple >> 12) & 0x3f];
    if (hasB1) out += chars[(triple >> 6) & 0x3f];
    if (hasB2) out += chars[triple & 0x3f];
  }
  return out.replace(/\+/g, '-').replace(/\//g, '_');
}

function signTestToken(
  payload: LicensePayload,
  privateKeyPem: string
): string {
  const payloadB64 = encodeLicensePayload(payload);
  const signingInput = `lic1.${payloadB64}`;
  const sig = nodeCrypto.sign(null, new TextEncoder().encode(signingInput), privateKeyPem);
  return `${signingInput}.${toBase64Url(sig)}`;
}

function makePayload(overrides: Partial<LicensePayload> = {}): LicensePayload {
  return {
    v: 1,
    pid: LICENSE_PRODUCT_ID,
    lid: 'lic_test_001',
    keyHint: 'QYP-****-8F2A',
    plan: 'pro',
    mid: 'a3f98c1290b1e4d2',
    iat: 1700000000,
    exp: null,
    maxDevices: 6,
    ...overrides,
  };
}

describe('Licensing Hub Client Integration', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    delete process.env.EXPO_PUBLIC_LICENSE_PUBLIC_KEY;
    delete process.env.QY_LICENSE_PUBLIC_KEY;
  });

  describe('Crypto & Machine ID Utilities', () => {
    it('computes SHA-256 identical to Node crypto', () => {
      const samples = ['', 'qyp-mid-v1:install:abc123', 'Hello, Licensing Hub! 🚀'];
      for (const s of samples) {
        const expected = nodeCrypto.createHash('sha256').update(s, 'utf8').digest('hex');
        expect(sha256Hex(s)).toBe(expected);
      }
    });

    it('normalizes and formats machine codes consistently', () => {
      expect(normalizeMachineCode('MID-A3F9-8C12-90B1-E4D2')).toBe('a3f98c1290b1e4d2');
      expect(normalizeMachineCode(' mid a3f98c1290b1e4d2 ')).toBe('a3f98c1290b1e4d2');
      expect(normalizeMachineCode('invalid-short')).toBe('');
      expect(normalizeMachineCode('zzzzzzzzzzzzzzzz')).toBe('');
      expect(formatMachineCode('a3f98c1290b1e4d2')).toBe('MID-A3F9-8C12-90B1-E4D2');
      expect(formatMachineCode('bad')).toBe('MID-0000-0000-0000-0000');
    });

    it('resolves and persists stable 16-char hex machineId', () => {
      const storage = createMemoryStorage();
      const mid1 = resolveMachineId(storage);
      const mid2 = resolveMachineId(storage);
      expect(mid1).toMatch(/^[0-9a-f]{16}$/);
      expect(mid1).toBe(mid2);
      expect(hashMachineRaw('linux:test')).toHaveLength(16);
    });

    it('resolves public key PEM from env overrides with escaped newlines', () => {
      expect(resolvePublicKeyPem()).toBe(DEFAULT_LICENSE_PUBLIC_KEY_PEM);
      process.env.QY_LICENSE_PUBLIC_KEY = '-----BEGIN PUBLIC KEY-----\\nABC\\n-----END PUBLIC KEY-----';
      expect(resolvePublicKeyPem()).toBe('-----BEGIN PUBLIC KEY-----\nABC\n-----END PUBLIC KEY-----');
    });

    it('identifies protected license config keys', () => {
      expect(isProtectedLicenseConfigKey('license.token')).toBe(true);
      expect(isProtectedLicenseConfigKey('license.source')).toBe(true);
      expect(isProtectedLicenseConfigKey('license.installId')).toBe(true);
      expect(isProtectedLicenseConfigKey('license.lastCheckedAt')).toBe(true);
      expect(isProtectedLicenseConfigKey('license.lastClockSeen')).toBe(true);
      expect(isProtectedLicenseConfigKey('license.serverUrl')).toBe(false);
    });
  });

  describe('Ed25519 Offline Token Verification', () => {
    it('verifies a Node-signed Ed25519 lic1 token in pure JS', () => {
      const { publicKeyPem, privateKeyPem } = generateTestKeyPair();
      const token = signTestToken(makePayload(), privateKeyPem);
      const result = verifyLicenseToken(token, {
        machineId: 'a3f98c1290b1e4d2',
        publicKeyPem,
        nowSec: 1700000100,
      });
      expect(result.valid).toBe(true);
      if (result.valid) {
        expect(result.payload.lid).toBe('lic_test_001');
        expect(result.payload.pid).toBe(LICENSE_PRODUCT_ID);
      }
    });

    it('strips whitespace before verifying pasted tokens', () => {
      const { publicKeyPem, privateKeyPem } = generateTestKeyPair();
      const token = signTestToken(makePayload(), privateKeyPem);
      const formatted = `${token.slice(0, 12)}\n  ${token.slice(12, 30)}\t${token.slice(30)} `;
      const result = verifyLicenseToken(formatted, {
        machineId: 'a3f98c1290b1e4d2',
        publicKeyPem,
      });
      expect(result.valid).toBe(true);
    });

    it('allows empty mid for privileged demo/test tickets', () => {
      const { publicKeyPem, privateKeyPem } = generateTestKeyPair();
      const token = signTestToken(makePayload({ mid: '' }), privateKeyPem);
      const result = verifyLicenseToken(token, {
        machineId: 'ffffffffffffffff',
        publicKeyPem,
      });
      expect(result.valid).toBe(true);
    });

    it('rejects malformed, tampered, mismatched, expired, and clock-rolled-back tokens', () => {
      const { publicKeyPem, privateKeyPem } = generateTestKeyPair();
      const otherKeys = generateTestKeyPair();

      expect(
        verifyLicenseToken('not-a-token', { machineId: 'a3f98c1290b1e4d2', publicKeyPem })
      ).toMatchObject({ valid: false, reason: 'MALFORMED' });

      const wrongSigToken = signTestToken(makePayload(), otherKeys.privateKeyPem);
      expect(
        verifyLicenseToken(wrongSigToken, { machineId: 'a3f98c1290b1e4d2', publicKeyPem })
      ).toMatchObject({ valid: false, reason: 'INVALID_SIGNATURE' });

      const wrongProductToken = signTestToken(makePayload({ pid: 'other-app' }), privateKeyPem);
      expect(
        verifyLicenseToken(wrongProductToken, { machineId: 'a3f98c1290b1e4d2', publicKeyPem })
      ).toMatchObject({ valid: false, reason: 'PRODUCT_MISMATCH' });

      const wrongMachineToken = signTestToken(
        makePayload({ mid: '1111222233334444' }),
        privateKeyPem
      );
      expect(
        verifyLicenseToken(wrongMachineToken, { machineId: 'a3f98c1290b1e4d2', publicKeyPem })
      ).toMatchObject({ valid: false, reason: 'MACHINE_MISMATCH' });

      const expiredToken = signTestToken(makePayload({ exp: 1700001000 }), privateKeyPem);
      expect(
        verifyLicenseToken(expiredToken, {
          machineId: 'a3f98c1290b1e4d2',
          publicKeyPem,
          nowSec: 1700001001,
        })
      ).toMatchObject({ valid: false, reason: 'EXPIRED' });

      const validTimedToken = signTestToken(makePayload({ exp: 1800000000 }), privateKeyPem);
      expect(
        verifyLicenseToken(validTimedToken, {
          machineId: 'a3f98c1290b1e4d2',
          publicKeyPem,
          nowSec: 1700000000,
          lastClockSeenSec: 1700005000,
        })
      ).toMatchObject({ valid: false, reason: 'CLOCK_ROLLBACK' });
    });
  });

  describe('Feature Gate Logic', () => {
    it('evaluates fine-grained features when present and falls back to plan when empty', () => {
      expect(hasFeature({ plan: 'free' }, 'lx-music-source')).toBe(false);
      expect(hasFeature({ plan: 'pro' }, 'lx-music-source')).toBe(true);
      expect(hasFeature({ plan: 'pro', features: [] }, 'lx-music-source')).toBe(true);
      expect(hasFeature({ plan: 'pro', features: ['lx-music-source'] }, 'lx-music-source')).toBe(true);
      expect(hasFeature({ plan: 'pro', features: ['lx-music-source'] }, 'dual-subtitles')).toBe(false);
    });
  });

  describe('LicenseServerClient Error Mapping', () => {
    it('maps server error codes prioritizing body.code over HTTP status', async () => {
      const client = createLicenseServerClient();

      const cases: { status: number; data: Record<string, unknown>; expectedCode: string }[] = [
        { status: 403, data: { code: 'PRODUCT_MISMATCH', message: '产品不匹配' }, expectedCode: 'PRODUCT_MISMATCH' },
        { status: 403, data: { code: 'LICENSE_REVOKED', message: '已吊销' }, expectedCode: 'LICENSE_REVOKED' },
        { status: 403, data: { code: 'LICENSE_EXPIRED', message: '已过期' }, expectedCode: 'LICENSE_EXPIRED' },
        { status: 409, data: { code: 'MAX_DEVICES_REACHED', maxDevices: 6 }, expectedCode: 'MAX_DEVICES_REACHED' },
        { status: 404, data: { code: 'INVALID_KEY', message: '无效激活码' }, expectedCode: 'INVALID_KEY' },
        { status: 429, data: { code: 'RATE_LIMITED' }, expectedCode: 'RATE_LIMITED' },
      ];

      for (const c of cases) {
        jest.spyOn(axios, 'post').mockRejectedValueOnce({
          isAxiosError: true,
          message: 'Request failed',
          response: { status: c.status, data: c.data },
        });
        const res = await client.activate('https://license.example.com', {
          productId: LICENSE_PRODUCT_ID,
          licenseKey: 'QYP-1111-2222-3333',
          machineId: 'a3f98c1290b1e4d2',
          deviceName: 'Test-Phone',
          platform: 'android',
          appVersion: '26.48.27',
        });
        expect(res.ok).toBe(false);
        if (!res.ok) {
          expect(res.error.code).toBe(c.expectedCode);
        }
      }
    });
  });

  describe('LicenseService Lifecycle & Soft Check', () => {
    it('boots offline from storage without making any network requests', async () => {
      const { publicKeyPem, privateKeyPem } = generateTestKeyPair();
      const storage = createMemoryStorage();
      const mid = 'a3f98c1290b1e4d2';
      const token = signTestToken(makePayload({ mid }), privateKeyPem);
      storage.setString('license.token', token);
      storage.setString('license.source', 'online');

      const mockClient = {
        activate: jest.fn(),
        deactivate: jest.fn(),
        checkStatus: jest.fn(),
      };

      const svc = new LicenseService({
        storage,
        machineId: mid,
        publicKeyPem,
        client: mockClient,
        now: () => 1700000100 * 1000,
      });

      const status = await svc.init();
      expect(status.isPro).toBe(true);
      expect(status.source).toBe('online');
      expect(mockClient.activate).not.toHaveBeenCalled();
      expect(mockClient.checkStatus).not.toHaveBeenCalled();
    });

    it('verifies server-issued token locally before saving on online activation', async () => {
      const { publicKeyPem, privateKeyPem } = generateTestKeyPair();
      const otherKeys = generateTestKeyPair();
      const storage = createMemoryStorage();
      const mid = 'a3f98c1290b1e4d2';

      const badToken = signTestToken(makePayload({ mid }), otherKeys.privateKeyPem);
      const goodToken = signTestToken(makePayload({ mid }), privateKeyPem);

      const mockClient = {
        activate: jest
          .fn()
          .mockResolvedValueOnce({ ok: true, data: { token: badToken, maxDevices: 6 } })
          .mockResolvedValueOnce({ ok: true, data: { token: goodToken, maxDevices: 6 } }),
        deactivate: jest.fn(),
        checkStatus: jest.fn(),
      };

      const svc = new LicenseService({
        storage,
        machineId: mid,
        publicKeyPem,
        defaultServerUrl: 'https://license.example.com',
        client: mockClient,
        now: () => 1700000100 * 1000,
      });

      const badRes = await svc.activateOnline('QYP-AAAA-BBBB-CCCC');
      expect(badRes.ok).toBe(false);
      expect(svc.isPro()).toBe(false);

      const goodRes = await svc.activateOnline('QYP-AAAA-BBBB-CCCC');
      expect(goodRes.ok).toBe(true);
      expect(svc.isPro()).toBe(true);
      expect(svc.getStatus().source).toBe('online');
      expect(svc.getPortalUrl()).toBe('https://license.example.com/portal');
    });

    it('imports .lic file and activates offline', async () => {
      const { publicKeyPem, privateKeyPem } = generateTestKeyPair();
      const storage = createMemoryStorage();
      const mid = 'a3f98c1290b1e4d2';
      const token = signTestToken(makePayload({ mid }), privateKeyPem);

      (DocumentPicker.getDocumentAsync as jest.Mock).mockResolvedValueOnce({
        canceled: false,
        assets: [{ uri: 'file:///mock/license.lic', name: 'license.lic', size: 200 }],
      });
      (FileSystem.readAsStringAsync as jest.Mock).mockResolvedValueOnce(token);

      const svc = new LicenseService({
        storage,
        machineId: mid,
        publicKeyPem,
        now: () => 1700000100 * 1000,
      });

      const res = await svc.importLicenseFile();
      expect(res.ok).toBe(true);
      expect(svc.isPro()).toBe(true);
      expect(svc.getStatus().source).toBe('offline');
    });

    it('handles 7-day soft check: silent ignore on network failure, downgrade on revoked, update on active', async () => {
      const { publicKeyPem, privateKeyPem } = generateTestKeyPair();
      const storage = createMemoryStorage();
      const mid = 'a3f98c1290b1e4d2';
      const initialToken = signTestToken(makePayload({ mid, keyHint: 'QYP-****-1111' }), privateKeyPem);
      const renewedToken = signTestToken(makePayload({ mid, keyHint: 'QYP-****-2222' }), privateKeyPem);

      let currentTimeMs = 1700000100 * 1000;
      const mockClient = {
        activate: jest.fn().mockResolvedValue({ ok: true, data: { token: initialToken, maxDevices: 6 } }),
        deactivate: jest.fn(),
        checkStatus: jest
          .fn()
          .mockResolvedValueOnce({ ok: false, error: { code: 'NETWORK_ERROR', message: 'offline' } })
          .mockResolvedValueOnce({ ok: true, data: { status: 'active', token: renewedToken } })
          .mockResolvedValueOnce({ ok: true, data: { status: 'revoked' } }),
      };

      const svc = new LicenseService({
        storage,
        machineId: mid,
        publicKeyPem,
        defaultServerUrl: 'https://license.example.com',
        client: mockClient,
        now: () => currentTimeMs,
      });

      await svc.activateOnline('QYP-1111-2222-3333');

      // Within 7 days -> skips network
      await svc.checkOnlineStatus({ force: false });
      expect(mockClient.checkStatus).not.toHaveBeenCalled();

      // Advance past 7 days -> network error -> stays Pro silently
      currentTimeMs += LICENSE_SOFT_CHECK_INTERVAL_MS + 1000;
      const netFailRes = await svc.checkOnlineStatus({ force: false });
      expect(netFailRes.ok).toBe(true);
      expect(svc.isPro()).toBe(true);

      // Next check returns active + refreshed token -> updates token
      const renewRes = await svc.checkOnlineStatus({ force: true });
      expect(renewRes.ok).toBe(true);
      expect(svc.getStatus().keyHint).toBe('QYP-****-2222');

      // Revoked -> clears token and downgrades to free with warning
      const revokeRes = await svc.checkOnlineStatus({ force: true });
      expect(revokeRes.ok).toBe(true);
      expect(svc.isPro()).toBe(false);
      expect(svc.getStatus().warning).toContain('吊销');
    });

    it('supports forceLocal deactivation when server is unreachable', async () => {
      const { publicKeyPem, privateKeyPem } = generateTestKeyPair();
      const storage = createMemoryStorage();
      const mid = 'a3f98c1290b1e4d2';
      const token = signTestToken(makePayload({ mid }), privateKeyPem);

      const mockClient = {
        activate: jest.fn().mockResolvedValue({ ok: true, data: { token } }),
        deactivate: jest
          .fn()
          .mockResolvedValue({ ok: false, error: { code: 'NETWORK_ERROR', message: 'offline' } }),
        checkStatus: jest.fn(),
      };

      const svc = new LicenseService({
        storage,
        machineId: mid,
        publicKeyPem,
        defaultServerUrl: 'https://license.example.com',
        client: mockClient,
      });

      await svc.activateOnline('QYP-1111-2222-3333');
      const failDeactivate = await svc.deactivate({ forceLocal: false });
      expect(failDeactivate.ok).toBe(false);
      expect(svc.isPro()).toBe(true);

      const forceDeactivate = await svc.deactivate({ forceLocal: true });
      expect(forceDeactivate.ok).toBe(true);
      expect(svc.isPro()).toBe(false);
    });

    it('isolates licenseStorage from AuthStorageService.clearAuth()', () => {
      licenseStorage.setString('license.token', 'lic1.test.sig');
      AuthStorageService.clearAuth();
      expect(licenseStorage.getString('license.token')).toBe('lic1.test.sig');
      licenseStorage.delete('license.token');
    });
  });

  describe('useLicenseStore & Feature Guards', () => {
    it('blocks free users and opens LicenseModal with pendingFeature', () => {
      useLicenseStore.setState({
        status: {
          plan: 'free',
          isPro: false,
          source: 'none',
          machineId: 'a3f98c1290b1e4d2',
          machineCode: 'MID-A3F9-8C12-90B1-E4D2',
          maxDevices: 6,
          serverUrl: '',
        },
        modalOpen: false,
        pendingFeature: null,
      });

      expect(guardAddServer(0)).toBe(true);
      expect(FREE_MAX_SERVERS).toBe(1);
      expect(guardAddServer(1)).toBe(false);
      expect(useLicenseStore.getState().modalOpen).toBe(true);
      expect(useLicenseStore.getState().pendingFeature).toBe('unlimited-servers');

      useLicenseStore.getState().closeModal();
      expect(guardProFeature('lx-music-source')).toBe(false);
      expect(useLicenseStore.getState().modalOpen).toBe(true);
      expect(useLicenseStore.getState().pendingFeature).toBe('lx-music-source');

      useLicenseStore.setState((s) => ({
        status: { ...s.status, plan: 'pro', isPro: true },
        modalOpen: false,
        pendingFeature: null,
      }));
      expect(guardProFeature('lx-music-source')).toBe(true);
      expect(guardAddServer(5)).toBe(true);
    });
  });
});
