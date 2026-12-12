import nacl from 'tweetnacl';
import {
  bytesToUtf8,
  decodeBase64Url,
  encodeBase64Url,
  parseEd25519SpkiPublicKey,
  utf8ToBytes,
} from './crypto-utils';
import {
  LICENSE_CLOCK_ROLLBACK_TOLERANCE_SEC,
  LICENSE_PRODUCT_ID,
  LICENSE_SCHEMA_VERSION,
  LICENSE_TOKEN_PREFIX,
  normalizeMachineCode,
  type LicensePayload,
} from './types';

/**
 * Default built-in Ed25519 SPKI PEM public key aligned with desktop QY Player.
 * Can be overridden via `EXPO_PUBLIC_LICENSE_PUBLIC_KEY` or `QY_LICENSE_PUBLIC_KEY`.
 */
export const DEFAULT_LICENSE_PUBLIC_KEY_PEM = [
  '-----BEGIN PUBLIC KEY-----',
  'MCowBQYDK2VwAyEAydYmRO5YM9alh4j/cFX6T4OVXddiwjDll4jOm0+94fE=',
  '-----END PUBLIC KEY-----',
].join('\n');

export function resolvePublicKeyPem(override?: string): string {
  const raw =
    override?.trim() ||
    process.env.EXPO_PUBLIC_LICENSE_PUBLIC_KEY?.trim() ||
    process.env.QY_LICENSE_PUBLIC_KEY?.trim();
  if (!raw) return DEFAULT_LICENSE_PUBLIC_KEY_PEM;
  return raw.includes('\\n') ? raw.replace(/\\n/g, '\n') : raw;
}

export function encodeLicensePayload(payload: LicensePayload): string {
  return encodeBase64Url(utf8ToBytes(JSON.stringify(payload)));
}

export interface ParsedLicenseToken {
  signingInput: string;
  payload: LicensePayload;
  signature: Uint8Array;
}

function isValidPayload(obj: unknown): obj is LicensePayload {
  if (!obj || typeof obj !== 'object') return false;
  const p = obj as Record<string, unknown>;
  if (p.v !== LICENSE_SCHEMA_VERSION) return false;
  if (typeof p.pid !== 'string' || p.pid.trim().length === 0) return false;
  if (typeof p.lid !== 'string' || p.lid.trim().length === 0) return false;
  if (typeof p.keyHint !== 'string') return false;
  if (typeof p.plan !== 'string' || p.plan.trim().length === 0) return false;
  if (
    p.features !== undefined &&
    (!Array.isArray(p.features) || !p.features.every((f) => typeof f === 'string'))
  ) {
    return false;
  }
  if (typeof p.mid !== 'string') return false;
  if (p.mid !== '' && !normalizeMachineCode(p.mid)) return false;
  if (typeof p.iat !== 'number' || !Number.isFinite(p.iat) || p.iat <= 0) return false;
  if (p.exp !== null && (typeof p.exp !== 'number' || !Number.isFinite(p.exp) || p.exp <= 0)) {
    return false;
  }
  if (
    p.maxDevices !== undefined &&
    (typeof p.maxDevices !== 'number' || !Number.isInteger(p.maxDevices) || p.maxDevices <= 0)
  ) {
    return false;
  }
  return true;
}

export function parseLicenseToken(rawToken: string): ParsedLicenseToken | null {
  if (typeof rawToken !== 'string') return null;
  const compact = rawToken.replace(/\s+/g, '');
  if (!compact) return null;

  const parts = compact.split('.');
  if (parts.length !== 3) return null;
  const [prefix, payloadB64, sigB64] = parts;
  if (prefix !== LICENSE_TOKEN_PREFIX || !payloadB64 || !sigB64) return null;

  try {
    const payloadJson = bytesToUtf8(decodeBase64Url(payloadB64));
    const parsedPayload = JSON.parse(payloadJson) as unknown;
    if (!isValidPayload(parsedPayload)) return null;
    const signature = decodeBase64Url(sigB64);
    if (signature.length !== nacl.sign.signatureLength) return null;
    return {
      signingInput: `${prefix}.${payloadB64}`,
      payload: parsedPayload,
      signature,
    };
  } catch {
    return null;
  }
}

export type VerifyFailureReason =
  | 'MALFORMED'
  | 'INVALID_SIGNATURE'
  | 'PRODUCT_MISMATCH'
  | 'MACHINE_MISMATCH'
  | 'EXPIRED'
  | 'CLOCK_ROLLBACK';

export type VerifyResult =
  | { valid: true; payload: LicensePayload }
  | { valid: false; reason: VerifyFailureReason; message: string };

export interface VerifyLicenseOptions {
  machineId: string;
  productId?: string;
  publicKeyPem?: string;
  nowSec?: number;
  lastClockSeenSec?: number;
  allowWildcardMid?: boolean;
}

export function verifyLicenseToken(rawToken: string, opts: VerifyLicenseOptions): VerifyResult {
  const parsed = parseLicenseToken(rawToken);
  if (!parsed) {
    return { valid: false, reason: 'MALFORMED', message: '授权凭证格式无效' };
  }

  let signatureOk = false;
  try {
    const pubKeyBytes = parseEd25519SpkiPublicKey(resolvePublicKeyPem(opts.publicKeyPem));
    signatureOk = nacl.sign.detached.verify(
      utf8ToBytes(parsed.signingInput),
      parsed.signature,
      pubKeyBytes
    );
  } catch {
    signatureOk = false;
  }

  if (!signatureOk) {
    return {
      valid: false,
      reason: 'INVALID_SIGNATURE',
      message: '授权签名校验失败，请确认激活码来源',
    };
  }

  const { payload } = parsed;
  const expectedProductId = opts.productId ?? LICENSE_PRODUCT_ID;
  if (payload.pid !== expectedProductId) {
    return {
      valid: false,
      reason: 'PRODUCT_MISMATCH',
      message: '该授权凭证不属于当前软件产品',
    };
  }

  const allowWildcardMid =
    opts.allowWildcardMid ?? (typeof __DEV__ === 'boolean' ? __DEV__ : true);
  if (payload.mid === '' && !allowWildcardMid) {
    return {
      valid: false,
      reason: 'MACHINE_MISMATCH',
      message: '生产环境禁止使用未绑定设备机器码的通配授权凭证',
    };
  }

  if (payload.mid !== '') {
    const tokenMid = normalizeMachineCode(payload.mid);
    const localMid = normalizeMachineCode(opts.machineId);
    if (!tokenMid || !localMid || tokenMid !== localMid) {
      return {
        valid: false,
        reason: 'MACHINE_MISMATCH',
        message: '该离线授权码与当前设备机器码不匹配',
      };
    }
  }

  const nowSec = opts.nowSec ?? Math.floor(Date.now() / 1000);
  if (payload.exp !== null) {
    if (
      typeof opts.lastClockSeenSec === 'number' &&
      Number.isFinite(opts.lastClockSeenSec) &&
      nowSec + LICENSE_CLOCK_ROLLBACK_TOLERANCE_SEC < opts.lastClockSeenSec
    ) {
      return {
        valid: false,
        reason: 'CLOCK_ROLLBACK',
        message: '检测到系统时间异常回退，请校准系统时间后重新验证授权',
      };
    }
    if (nowSec > payload.exp) {
      return { valid: false, reason: 'EXPIRED', message: '当前授权已过期，请续期或重新激活' };
    }
  }

  return { valid: true, payload };
}
