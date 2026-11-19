import {
  maskCredential,
  obfuscateCredential,
  deobfuscateCredential,
  sanitizeLogData,
  secureClearCredentials,
  getDeviceVaultSalt,
  setDeviceVaultSaltForTesting,
} from '../services/storage/credential-security';
import { IKeyValueStorage } from '../services/storage/types';

describe('CredentialSecurity', () => {
  it('correctly masks sensitive credentials', () => {
    expect(maskCredential('')).toBe('');
    expect(maskCredential('12345')).toBe('****');
    expect(maskCredential('eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9')).toBe('eyJh...VCJ9');
  });

  it('obfuscates and deobfuscates credentials symmetrically', () => {
    const originalToken = 'secret_token_12345_abcdef';
    const obfuscated = obfuscateCredential(originalToken);
    expect(obfuscated).not.toBe(originalToken);

    const restored = deobfuscateCredential(obfuscated);
    expect(restored).toBe(originalToken);
  });

  it('sanitizes log data and error payloads to prevent credential leakage', () => {
    const payload = {
      serverUrl: 'http://192.168.1.100:8096',
      userId: 'user_1',
      accessToken: 'jwt_very_secret_token_123456789',
      nested: {
        cookie: 'UID=100; CID=200; SEID=300;',
        deviceName: 'iPhone 15 Pro',
      },
      count: 42,
    };

    const sanitized = sanitizeLogData(payload);
    expect(sanitized.serverUrl).toBe('http://192.168.1.100:8096');
    expect(sanitized.userId).toBe('user_1');
    expect(sanitized.accessToken).toBe('jwt_...6789');
    expect((sanitized.nested as Record<string, unknown>).cookie).toBe('UID=...300;');
    expect((sanitized.nested as Record<string, unknown>).deviceName).toBe('iPhone 15 Pro');
  });

  it('securely zeroes out and clears credentials from storage', () => {
    const memory = new Map<string, string>();
    const mockStorage: IKeyValueStorage = {
      getString: (k: string) => memory.get(k) || null,
      setString: (k: string, v: string) => { memory.set(k, v); },
      getNumber: () => null,
      setNumber: () => {},
      getBoolean: () => null,
      setBoolean: () => {},
      delete: (k: string) => { memory.delete(k); },
      clearAll: () => { memory.clear(); },
      getAllKeys: () => Array.from(memory.keys()),
    };

    mockStorage.setString('token', 'sensitive_token');
    mockStorage.setString('cookie', 'sensitive_cookie');

    secureClearCredentials(mockStorage, ['token', 'cookie']);
    expect(mockStorage.getString('token')).toBeNull();
    expect(mockStorage.getString('cookie')).toBeNull();
  });

  it('generates a non-static dynamic salt and persists it in storage', () => {
    const memory = new Map<string, string>();
    const mockStorage: IKeyValueStorage = {
      getString: (k: string) => memory.get(k) || null,
      setString: (k: string, v: string) => { memory.set(k, v); },
      getNumber: () => null,
      setNumber: () => {},
      getBoolean: () => null,
      setBoolean: () => {},
      delete: (k: string) => { memory.delete(k); },
      clearAll: () => { memory.clear(); },
      getAllKeys: () => Array.from(memory.keys()),
    };

    setDeviceVaultSaltForTesting(null);
    const salt1 = getDeviceVaultSalt(mockStorage);
    expect(salt1).not.toBe('qy_vault_key');
    expect(salt1.startsWith('qy_v2_')).toBe(true);
    expect(mockStorage.getString('_device_vault_salt')).toBe(salt1);

    // Calling again returns the persisted salt
    const salt2 = getDeviceVaultSalt(mockStorage);
    expect(salt2).toBe(salt1);
  });
});
