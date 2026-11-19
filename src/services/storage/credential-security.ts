/**
 * Credential Security & Sanitization Utilities
 * Provides masking, obfuscated storage, and log sanitization to protect user tokens & cookies.
 */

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

/**
 * Obfuscates sensitive strings with salted XOR + Base64
 */
export function obfuscateCredential(plain: string, salt = 'qy_vault_key'): string {
  if (!plain) return '';
  let result = '';
  for (let i = 0; i < plain.length; i++) {
    const charCode = plain.charCodeAt(i) ^ salt.charCodeAt(i % salt.length);
    result += String.fromCharCode(charCode);
  }
  return toBase64(result);
}

/**
 * Reverses obfuscation back to original credential
 */
export function deobfuscateCredential(obfuscated: string, salt = 'qy_vault_key'): string {
  if (!obfuscated) return '';
  try {
    const decoded = fromBase64(obfuscated);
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
export function sanitizeLogData<T extends Record<string, unknown>>(data: T): Record<string, unknown> {
  if (!data || typeof data !== 'object') return data;

  const sanitized: Record<string, unknown> = {};

  for (const [key, val] of Object.entries(data)) {
    const isSensitive = SENSITIVE_KEY_PATTERNS.some((pattern) => pattern.test(key));

    if (isSensitive) {
      sanitized[key] = typeof val === 'string' ? maskCredential(val) : '[PROTECTED]';
    } else if (val && typeof val === 'object' && !Array.isArray(val)) {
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
