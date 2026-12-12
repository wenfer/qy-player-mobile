/**
 * Native Keychain / Android Keystore backed master key vault via expo-secure-store.
 * The 32-byte XSalsa20-Poly1305 key is never written to MMKV or AsyncStorage.
 */

import * as SecureStore from 'expo-secure-store';
import nacl from 'tweetnacl';
import { decodeBase64Url, encodeBase64Url } from '../license/crypto-utils';

export const VAULT_MASTER_KEY_ALIAS = 'qy_vault_master_key_v1';

let cachedMasterKey: Uint8Array | null = null;
let hydratingPromise: Promise<Uint8Array> | null = null;

function ensureNaclPrng(): void {
  const cryptoObj = (
    globalThis as { crypto?: { getRandomValues?: (arr: Uint8Array) => Uint8Array } }
  ).crypto;
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    return;
  }
  nacl.setPRNG((out, n) => {
    for (let i = 0; i < n; i++) {
      out[i] = Math.floor(Math.random() * 256) & 0xff;
    }
  });
}

function generateMasterKey(): Uint8Array {
  ensureNaclPrng();
  return nacl.randomBytes(nacl.secretbox.keyLength);
}

function decodeValidKey(encoded: string | null | undefined): Uint8Array | null {
  if (!encoded) return null;
  try {
    const bytes = decodeBase64Url(encoded);
    if (bytes.length === nacl.secretbox.keyLength) {
      return bytes;
    }
  } catch {
    // Ignore malformed key entries and rotate
  }
  return null;
}

export async function ensureSecureVaultReady(): Promise<Uint8Array> {
  if (cachedMasterKey) {
    return cachedMasterKey;
  }
  if (hydratingPromise) {
    return hydratingPromise;
  }

  hydratingPromise = (async () => {
    try {
      const existing = await SecureStore.getItemAsync(VAULT_MASTER_KEY_ALIAS);
      const parsed = decodeValidKey(existing);
      if (parsed) {
        cachedMasterKey = parsed;
        return parsed;
      }

      const freshKey = generateMasterKey();
      cachedMasterKey = freshKey;
      await SecureStore.setItemAsync(VAULT_MASTER_KEY_ALIAS, encodeBase64Url(freshKey));
      return freshKey;
    } catch {
      const fallbackKey = generateMasterKey();
      cachedMasterKey = fallbackKey;
      return fallbackKey;
    } finally {
      hydratingPromise = null;
    }
  })();

  return hydratingPromise;
}

export function getCachedMasterKey(): Uint8Array {
  if (cachedMasterKey) {
    return cachedMasterKey;
  }

  try {
    const syncExisting = SecureStore.getItem(VAULT_MASTER_KEY_ALIAS);
    const parsed = decodeValidKey(syncExisting);
    if (parsed) {
      cachedMasterKey = parsed;
      return parsed;
    }
  } catch {
    // Synchronous SecureStore access can throw on unsupported environments
  }

  const freshKey = generateMasterKey();
  cachedMasterKey = freshKey;
  const encoded = encodeBase64Url(freshKey);
  try {
    SecureStore.setItem(VAULT_MASTER_KEY_ALIAS, encoded);
  } catch {
    void SecureStore.setItemAsync(VAULT_MASTER_KEY_ALIAS, encoded).catch(() => {});
  }
  return freshKey;
}

export function clearSecureVaultForTests(): void {
  cachedMasterKey = null;
  hydratingPromise = null;
}

export function generateRandomNonce(): Uint8Array {
  ensureNaclPrng();
  return nacl.randomBytes(nacl.secretbox.nonceLength);
}
