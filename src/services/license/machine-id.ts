import { IKeyValueStorage } from '../storage/types';
import { generateRandomHex, sha256Hex } from './crypto-utils';

const INSTALL_ID_KEY = 'license.installId';

/**
 * Computes the 16-char lowercase hex machine fingerprint consistent with desktop QY Player.
 */
export function hashMachineRaw(raw: string): string {
  return sha256Hex(`qyp-mid-v1:${raw.trim().toLowerCase()}`).slice(0, 16);
}

/**
 * Resolves a persistent 16-char lowercase hex machineId backed by protected licenseStorage.
 */
export function resolveMachineId(storage?: IKeyValueStorage): string {
  if (storage) {
    try {
      const existing = storage.getString(INSTALL_ID_KEY);
      if (typeof existing === 'string' && existing.trim().length >= 8) {
        return hashMachineRaw(`install:${existing.trim()}`);
      }
      const generated = generateRandomHex(16);
      storage.setString(INSTALL_ID_KEY, generated);
      return hashMachineRaw(`install:${generated}`);
    } catch {
      // Fallback to ephemeral ID if storage throws so startup is never blocked
      return hashMachineRaw(`ephemeral:${generateRandomHex(16)}`);
    }
  }
  return hashMachineRaw(`ephemeral:${generateRandomHex(16)}`);
}
