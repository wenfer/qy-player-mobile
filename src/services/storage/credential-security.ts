/**
 * Credential Security & Sanitization Utilities
 * Provides masking, Keychain-backed XSalsa20-Poly1305 AEAD encryption (enc3:),
 * legacy enc:/enc2: migration, and log sanitization to protect user tokens & cookies.
 */

import nacl from 'tweetnacl';
import { decodeBase64Url, encodeBase64Url } from '../license/crypto-utils';
import { generateRandomNonce, getCachedMasterKey, tryGetCachedMasterKey } from './secure-vault';
import { IKeyValueStorage } from './types';

const SENSITIVE_KEY_PATTERNS = [
  /token/i,
  /cookie/i,
  /password/i,
  /secret/i,
  /authorization/i,
  /credential/i,
  /sign/i,
];

/**
 * Masks a sensitive token or password for safe UI display or diagnostics
 */
export function maskCredential(val?: string | null): string {
  if (!val) return '';
  if (val.length <= 8) return '****';
  return `${val.slice(0, 4)}...${val.slice(-4)}`;
}

function toBase64(input: string): string {
  if (typeof btoa === 'function') {
    return btoa(input);
  }
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=';
  let output = '';
  let block = 0;
  let charCode: number;
  let map = chars;

  for (let i = 0; input.charAt(i | 0) || (map = '=', i % 1); output += map.charAt(63 & block >> 8 - (i % 1) * 8)) {
    charCode = input.charCodeAt((i += 3 / 4));
    if (charCode > 0xff) {
      throw new Error('Invalid character for base64');
    }
    block = (block << 8) | charCode;
  }
  return output;
}

function fromBase64(input: string): string {
  if (typeof atob === 'function') {
    return atob(input);
  }
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=';
  const str = input.replace(/=+$/, '');
  let output = '';

  if (str.length % 4 === 1) {
    throw new Error('Invalid base64 string');
  }

  for (let bc = 0, bs = 0, buffer, idx = 0;
       (buffer = str.charAt(idx++));
       ~buffer && ((bs = bc % 4 ? bs * 64 + buffer : buffer), bc++ % 4)
         ? (output += String.fromCharCode(255 & (bs >> ((-2 * bc) & 6))))
         : 0) {
    buffer = chars.indexOf(buffer);
  }

  return output;
}

function utf8ToBytes(str: string): Uint8Array {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(str);
  }
  const bytes: number[] = [];
  for (let i = 0; i < str.length; i++) {
    let code = str.charCodeAt(i);
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < str.length) {
      const next = str.charCodeAt(++i);
      const cp = ((code - 0xd800) << 10) + (next - 0xdc00) + 0x10000;
      bytes.push(
        0xf0 | (cp >> 18),
        0x80 | ((cp >> 12) & 0x3f),
        0x80 | ((cp >> 6) & 0x3f),
        0x80 | (cp & 0x3f)
      );
    } else {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    }
  }
  return new Uint8Array(bytes);
}

function bytesToUtf8(bytes: Uint8Array): string {
  if (typeof TextDecoder !== 'undefined') {
    return new TextDecoder('utf-8').decode(bytes);
  }
  let out = '';
  let i = 0;
  while (i < bytes.length) {
    const b1 = bytes[i++];
    if (b1 < 0x80) {
      out += String.fromCharCode(b1);
    } else if ((b1 & 0xe0) === 0xc0) {
      const b2 = bytes[i++] & 0x3f;
      out += String.fromCharCode(((b1 & 0x1f) << 6) | b2);
    } else if ((b1 & 0xf0) === 0xe0) {
      const b2 = bytes[i++] & 0x3f;
      const b3 = bytes[i++] & 0x3f;
      out += String.fromCharCode(((b1 & 0x0f) << 12) | (b2 << 6) | b3);
    } else {
      const b2 = bytes[i++] & 0x3f;
      const b3 = bytes[i++] & 0x3f;
      const b4 = bytes[i++] & 0x3f;
      const cp = (((b1 & 0x07) << 18) | (b2 << 12) | (b3 << 6) | b4) - 0x10000;
      out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
    }
  }
  return out;
}

function hasNonLatin1(str: string): boolean {
  for (let i = 0; i < str.length; i++) {
    if (str.charCodeAt(i) > 0xff) return true;
  }
  return false;
}

let cachedDeviceVaultSalt: string | null = null;

/**
 * Retrieves or generates an installation-unique dynamic salt for credential encryption.
 * The salt is persisted into storage when provided, ensuring no static/hardcoded key is used.
 */
export function getDeviceVaultSalt(storage?: IKeyValueStorage): string {
  if (storage) {
    const persisted = storage.getString('_device_vault_salt');
    if (persisted && persisted.length >= 8) {
      cachedDeviceVaultSalt = persisted;
      return persisted;
    }
    if (cachedDeviceVaultSalt) {
      storage.setString('_device_vault_salt', cachedDeviceVaultSalt);
      return cachedDeviceVaultSalt;
    }
    const newSalt = `qy_v2_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
    storage.setString('_device_vault_salt', newSalt);
    cachedDeviceVaultSalt = newSalt;
    return newSalt;
  }
  if (cachedDeviceVaultSalt) {
    return cachedDeviceVaultSalt;
  }
  cachedDeviceVaultSalt = `qy_v2_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
  return cachedDeviceVaultSalt;
}

/**
 * Resets or sets the device vault salt (primarily for testing)
 */
export function setDeviceVaultSaltForTesting(salt: string | null): void {
  cachedDeviceVaultSalt = salt;
}

/**
 * Encrypts sensitive strings via Keychain-backed XSalsa20-Poly1305 AEAD (`enc3:`).
 * When an explicit `customSalt` is provided (legacy compatibility/tests), uses salted XOR (`enc:`/`enc2:`).
 */
export function obfuscateCredential(plain: string, customSalt?: string): string {
  if (!plain) return '';
  if (
    plain.startsWith('enc:') ||
    plain.startsWith('enc2:') ||
    plain.startsWith('enc3:')
  ) {
    return plain;
  }

  if (!customSalt) {
    const key = getCachedMasterKey();
    const nonce = generateRandomNonce();
    const plainBytes = utf8ToBytes(plain);
    const box = nacl.secretbox(plainBytes, nonce, key);
    const packed = new Uint8Array(nonce.length + box.length);
    packed.set(nonce, 0);
    packed.set(box, nonce.length);
    return `enc3:${encodeBase64Url(packed)}`;
  }

  const salt = customSalt;
  if (hasNonLatin1(plain) || hasNonLatin1(salt)) {
    const plainBytes = utf8ToBytes(plain);
    const saltBytes = utf8ToBytes(salt);
    let binary = '';
    for (let i = 0; i < plainBytes.length; i++) {
      binary += String.fromCharCode(plainBytes[i] ^ saltBytes[i % saltBytes.length]);
    }
    return `enc2:${toBase64(binary)}`;
  }

  let result = '';
  for (let i = 0; i < plain.length; i++) {
    const charCode = plain.charCodeAt(i) ^ salt.charCodeAt(i % salt.length);
    result += String.fromCharCode(charCode);
  }
  return `enc:${toBase64(result)}`;
}

/**
 * Decrypts `enc3:` AEAD payloads or migrates legacy `enc:`/`enc2:` credentials back to plaintext
 */
export function deobfuscateCredential(obfuscated: string, customSalt?: string): string {
  if (!obfuscated) return '';
  if (obfuscated.startsWith('enc3:')) {
    try {
      const packed = decodeBase64Url(obfuscated.slice(5));
      if (packed.length <= nacl.secretbox.nonceLength) {
        return '';
      }
      const nonce = packed.slice(0, nacl.secretbox.nonceLength);
      const box = packed.slice(nacl.secretbox.nonceLength);
      const key = tryGetCachedMasterKey();
      if (!key) {
        return '';
      }
      const opened = nacl.secretbox.open(box, nonce, key);
      if (!opened) {
        return '';
      }
      return bytesToUtf8(opened);
    } catch {
      return '';
    }
  }
  if (obfuscated.startsWith('enc2:')) {
    const raw = obfuscated.slice(5);
    const salt = customSalt || getDeviceVaultSalt();
    try {
      const binary = fromBase64(raw);
      const saltBytes = utf8ToBytes(salt);
      const outBytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        outBytes[i] = binary.charCodeAt(i) ^ saltBytes[i % saltBytes.length];
      }
      return bytesToUtf8(outBytes);
    } catch {
      return obfuscated;
    }
  }
  if (!obfuscated.startsWith('enc:')) {
    // Legacy support: if customSalt was passed and it might be un-prefixed raw base64
    if (customSalt) {
      try {
        const decoded = fromBase64(obfuscated);
        let result = '';
        for (let i = 0; i < decoded.length; i++) {
          const charCode = decoded.charCodeAt(i) ^ customSalt.charCodeAt(i % customSalt.length);
          result += String.fromCharCode(charCode);
        }
        return result;
      } catch {
        return obfuscated;
      }
    }
    return obfuscated;
  }

  const raw = obfuscated.slice(4);
  const salt = customSalt || getDeviceVaultSalt();
  try {
    const decoded = fromBase64(raw);
    let result = '';
    for (let i = 0; i < decoded.length; i++) {
      const charCode = decoded.charCodeAt(i) ^ salt.charCodeAt(i % salt.length);
      result += String.fromCharCode(charCode);
    }
    return result;
  } catch {
    return obfuscated;
  }
}

/**
 * Sanitizes object properties before logging or reporting errors, ensuring credentials are masked
 */
function sanitizeUnknownValue(val: unknown): unknown {
  if (Array.isArray(val)) {
    return val.map((item) => sanitizeUnknownValue(item));
  }
  if (val && typeof val === 'object') {
    return sanitizeLogData(val as Record<string, unknown>);
  }
  return val;
}

/**
 * Sanitizes object properties before logging or reporting errors, ensuring credentials are masked
 */
export function sanitizeLogData<T extends Record<string, unknown>>(data: T): Record<string, unknown> {
  if (!data || typeof data !== 'object') return data;

  const sanitized: Record<string, unknown> = {};

  for (const [key, val] of Object.entries(data)) {
    const isSensitive = SENSITIVE_KEY_PATTERNS.some((pattern) => pattern.test(key));

    if (isSensitive) {
      sanitized[key] = typeof val === 'string' ? maskCredential(val) : '[PROTECTED]';
    } else if (Array.isArray(val)) {
      sanitized[key] = val.map((item) => sanitizeUnknownValue(item));
    } else if (val && typeof val === 'object') {
      sanitized[key] = sanitizeLogData(val as Record<string, unknown>);
    } else {
      sanitized[key] = val;
    }
  }

  return sanitized;
}

/**
 * Securely overwrites and clears credential keys from storage
 */
export function secureClearCredentials(storage: IKeyValueStorage, keys: string[]): void {
  for (const key of keys) {
    // Overwrite with zeroes before deleting
    storage.setString(key, '00000000');
    storage.delete(key);
  }
}
