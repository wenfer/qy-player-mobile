/**
 * Pure-JS Base64 / RFC 4648 base64url encoding & decoding helpers.
 * Works identically on React Native (Hermes / iOS / Android) and Node/Jest without `Buffer`.
 */

const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const BASE64_LOOKUP = (() => {
  const table = new Int16Array(256).fill(-1);
  for (let i = 0; i < BASE64_ALPHABET.length; i++) {
    table[BASE64_ALPHABET.charCodeAt(i)] = i;
  }
  return table;
})();

/** Decodes standard Base64 (with optional `=` padding) into bytes. */
export function decodeBase64(b64: string): Uint8Array {
  const clean = b64.replace(/\s+/g, '');
  if (!clean || clean.length % 4 === 1) {
    throw new Error('Invalid base64 length');
  }
  let pad = 0;
  if (clean.endsWith('==')) pad = 2;
  else if (clean.endsWith('=')) pad = 1;

  const dataLen = clean.length - pad;
  const outLen = Math.floor((clean.length * 3) / 4) - pad;
  const out = new Uint8Array(outLen);

  let outIdx = 0;
  for (let i = 0; i < dataLen; ) {
    const c0 = BASE64_LOOKUP[clean.charCodeAt(i++)] ?? -1;
    const c1 = i < dataLen ? (BASE64_LOOKUP[clean.charCodeAt(i++)] ?? -1) : -1;
    if (c0 < 0 || c1 < 0) throw new Error('Invalid base64 character');

    const c2 = i < dataLen ? (BASE64_LOOKUP[clean.charCodeAt(i++)] ?? -1) : -2;
    const c3 = i < dataLen ? (BASE64_LOOKUP[clean.charCodeAt(i++)] ?? -1) : -2;
    if (c2 === -1 || c3 === -1) throw new Error('Invalid base64 character');

    const triple =
      (c0 << 18) |
      (c1 << 12) |
      ((c2 >= 0 ? c2 : 0) << 6) |
      (c3 >= 0 ? c3 : 0);

    if (outIdx < outLen) out[outIdx++] = (triple >> 16) & 0xff;
    if (c2 >= 0 && outIdx < outLen) out[outIdx++] = (triple >> 8) & 0xff;
    if (c3 >= 0 && outIdx < outLen) out[outIdx++] = triple & 0xff;
  }

  return out;
}

/** Decodes RFC 4648 base64url (unpadded) into bytes, rejecting `+`, `/`, `=`. */
export function decodeBase64Url(b64url: string): Uint8Array {
  if (!b64url || !/^[A-Za-z0-9_-]+$/.test(b64url)) {
    throw new Error('Invalid base64url string');
  }
  const std = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (std.length % 4)) % 4;
  return decodeBase64(std + '='.repeat(padLen));
}

/** Encodes bytes into RFC 4648 base64url without padding. */
export function encodeBase64Url(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const hasB1 = i + 1 < bytes.length;
    const hasB2 = i + 2 < bytes.length;
    const b1 = hasB1 ? bytes[i + 1] : 0;
    const b2 = hasB2 ? bytes[i + 2] : 0;

    const triple = (b0 << 16) | (b1 << 8) | b2;
    out += BASE64_ALPHABET[(triple >> 18) & 0x3f];
    out += BASE64_ALPHABET[(triple >> 12) & 0x3f];
    if (hasB1) out += BASE64_ALPHABET[(triple >> 6) & 0x3f];
    if (hasB2) out += BASE64_ALPHABET[triple & 0x3f];
  }
  return out.replace(/\+/g, '-').replace(/\//g, '_');
}
