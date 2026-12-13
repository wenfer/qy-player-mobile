import * as SecureStore from 'expo-secure-store';
import {
  maskCredential,
  obfuscateCredential,
  deobfuscateCredential,
  sanitizeLogData,
  secureClearCredentials,
  getDeviceVaultSalt,
  setDeviceVaultSaltForTesting,
} from '../services/storage/credential-security';
import {
  VAULT_MASTER_KEY_ALIAS,
  clearSecureVaultForTests,
  ensureSecureVaultReady,
  tryGetCachedMasterKey,
} from '../services/storage/secure-vault';
import { IKeyValueStorage } from '../services/storage/types';

describe('CredentialSecurity', () => {
  it('correctly masks sensitive credentials', () => {
    expect(maskCredential('')).toBe('');
    expect(maskCredential('12345')).toBe('****');
    expect(maskCredential('eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9')).toBe('eyJh...VCJ9');
  });

  it('encrypts and decrypts credentials via enc3: AEAD with random nonces and tamper detection', async () => {
    clearSecureVaultForTests();
    await ensureSecureVaultReady();

    const originalToken = 'secret_token_12345_中文_🔐';
    const cipher1 = obfuscateCredential(originalToken);
    const cipher2 = obfuscateCredential(originalToken);

    expect(cipher1.startsWith('enc3:')).toBe(true);
    expect(cipher2.startsWith('enc3:')).toBe(true);
    expect(cipher1).not.toBe(cipher2);
    expect(deobfuscateCredential(cipher1)).toBe(originalToken);
    expect(deobfuscateCredential(cipher2)).toBe(originalToken);

    // Master key persists in SecureStore across memory cache clears
    clearSecureVaultForTests();
    expect(await SecureStore.getItemAsync(VAULT_MASTER_KEY_ALIAS)).toBeTruthy();
    expect(deobfuscateCredential(cipher1)).toBe(originalToken);

    // Tampered ciphertext is rejected
    const tampered = `${cipher1.slice(0, -4)}AAAA`;
    expect(deobfuscateCredential(tampered)).toBe('');
  });

  it('never overwrites existing SecureStore master key when getItem throws, and rejects ensureSecureVaultReady on storage error', async () => {
    clearSecureVaultForTests();
    await ensureSecureVaultReady();
    const originalCipher = obfuscateCredential('persist_me_token');
    const originalStoredKey = await SecureStore.getItemAsync(VAULT_MASTER_KEY_ALIAS);
    expect(originalStoredKey).toBeTruthy();

    clearSecureVaultForTests();
    const getItemSpy = jest.spyOn(SecureStore, 'getItem').mockImplementation(() => {
      throw new Error('Keychain locked');
    });
    const setItemSpy = jest.spyOn(SecureStore, 'setItem');

    expect(tryGetCachedMasterKey()).toBeNull();
    expect(deobfuscateCredential(originalCipher)).toBe('');
    expect(setItemSpy).not.toHaveBeenCalled();

    getItemSpy.mockRestore();
    setItemSpy.mockRestore();

    // Once Keychain is accessible again, original key still decrypts original ciphertext
    expect(await SecureStore.getItemAsync(VAULT_MASTER_KEY_ALIAS)).toBe(originalStoredKey);
    expect(deobfuscateCredential(originalCipher)).toBe('persist_me_token');

    // ensureSecureVaultReady rejects rather than caching an ephemeral unpersisted fallback key
    clearSecureVaultForTests();
    const getItemAsyncSpy = jest
      .spyOn(SecureStore, 'getItemAsync')
      .mockRejectedValueOnce(new Error('Keystore unavailable'));
    await expect(ensureSecureVaultReady()).rejects.toThrow('Keystore unavailable');
    getItemAsyncSpy.mockRestore();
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
