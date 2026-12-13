/**
 * Native Keychain / Android Keystore backed master key vault via expo-secure-store.
 * The 32-byte XSalsa20-Poly1305 key is never written to MMKV or AsyncStorage.
 */

import * as ExpoCrypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import nacl from 'tweetnacl';
import { decodeBase64Url, encodeBase64Url } from '../license/crypto-utils';

export const VAULT_MASTER_KEY_ALIAS = 'qy_vault_master_key_v1';

let cachedMasterKey: Uint8Array | null = null;
let hydratingPromise: Promise<Uint8Array> | null = null;

function getSecureRandomBytes(length: number): Uint8Array {
  if (typeof ExpoCrypto.getRandomBytes === 'function') {
    return ExpoCrypto.getRandomBytes(length);
  }
  const cryptoObj = (
    globalThis as { crypto?: { getRandomValues?: (arr: Uint8Array) => Uint8Array } }
  ).crypto;
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    const out = new Uint8Array(length);
    cryptoObj.getRandomValues(out);
    return out;
  }
  throw new Error('No cryptographic random number generator available');
}

function generateMasterKey(): Uint8Array {
  return getSecureRandomBytes(nacl.secretbox.keyLength);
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
      await SecureStore.setItemAsync(VAULT_MASTER_KEY_ALIAS, encodeBase64Url(freshKey));
      cachedMasterKey = freshKey;
      return freshKey;
    } finally {
      hydratingPromise = null;
    }
  })();

  return hydratingPromise;
}

export function tryGetCachedMasterKey(): Uint8Array | null {
  if (cachedMasterKey) {
    return cachedMasterKey;
  }

  let syncExisting: string | null = null;
  try {
    syncExisting = SecureStore.getItem(VAULT_MASTER_KEY_ALIAS);
  } catch {
    return null;
  }

  const parsed = decodeValidKey(syncExisting);
  if (parsed) {
    cachedMasterKey = parsed;
    return parsed;
  }

  if (syncExisting !== null && syncExisting !== undefined) {
    // Do not overwrite an existing non-null entry if unexpected; only generate when genuinely absent
    return null;
  }

  const freshKey = generateMasterKey();
  const encoded = encodeBase64Url(freshKey);
  try {
    SecureStore.setItem(VAULT_MASTER_KEY_ALIAS, encoded);
    cachedMasterKey = freshKey;
    return freshKey;
  } catch {
    return null;
  }
}

export function getCachedMasterKey(): Uint8Array {
  const key = tryGetCachedMasterKey();
  if (!key) {
    throw new Error('Secure vault master key is unavailable');
  }
  return key;
}

export function clearSecureVaultForTests(): void {
  cachedMasterKey = null;
  hydratingPromise = null;
}

export function generateRandomNonce(): Uint8Array {
  return getSecureRandomBytes(nacl.secretbox.nonceLength);
}
