import * as SecureStore from 'expo-secure-store';
import { ensureAllStorageReady } from '../services/storage/storage-service';
import {
  VAULT_MASTER_KEY_ALIAS,
  clearSecureVaultForTests,
} from '../services/storage/secure-vault';
import {
  deobfuscateCredential,
  obfuscateCredential,
} from '../services/storage/credential-security';

describe('Keychain SecureVault & Storage Readiness', () => {
  beforeEach(() => {
    clearSecureVaultForTests();
    const resetMock = (SecureStore as unknown as { __resetSecureStoreForTests?: () => void })
      .__resetSecureStoreForTests;
    resetMock?.();
  });

  it('hydrates SecureVault master key and storage partitions via ensureAllStorageReady()', async () => {
    await ensureAllStorageReady();
    const key = await SecureStore.getItemAsync(VAULT_MASTER_KEY_ALIAS);
    expect(typeof key).toBe('string');
    expect((key || '').length).toBeGreaterThanOrEqual(32);

    const token = 'emby_secret_token_2026_中文';
    const cipher = obfuscateCredential(token);
    expect(cipher.startsWith('enc3:')).toBe(true);
    expect(deobfuscateCredential(cipher)).toBe(token);
  });
});
