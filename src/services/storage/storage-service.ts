import AsyncStorage from '@react-native-async-storage/async-storage';
import { IKeyValueStorage, ServerConfig, CustomSourceConfig } from './types';
import {
  obfuscateCredential,
  deobfuscateCredential,
  getDeviceVaultSalt,
  secureClearCredentials,
} from './credential-security';
import { ensureSecureVaultReady } from './secure-vault';

// In-memory fallback adapter that also writes asynchronously to AsyncStorage
class FallbackStorageAdapter implements IKeyValueStorage {
  private cache = new Map<string, string>();
  private partitionId: string;
  private isLoaded = false;
  private readyPromise: Promise<void>;

  constructor(partitionId: string) {
    this.partitionId = partitionId;
    this.readyPromise = this.loadFromAsyncStorage();
  }

  public async ensureReady(): Promise<void> {
    await this.readyPromise;
  }

  public isReady(): boolean {
    return this.isLoaded;
  }

  private async loadFromAsyncStorage(): Promise<void> {
    try {
      const keys = await AsyncStorage.getAllKeys();
      const prefix = `@${this.partitionId}:`;
      const partitionKeys = keys.filter((k) => k.startsWith(prefix));
      if (partitionKeys.length > 0) {
        const pairs = await AsyncStorage.multiGet(partitionKeys);
        for (const [key, value] of pairs) {
          if (value !== null) {
            const rawKey = key.slice(prefix.length);
            this.cache.set(rawKey, value);
          }
        }
      }
      this.isLoaded = true;
    } catch {
      // Storage initialization error fallback silently
      this.isLoaded = true;
    }
  }

  private persistKey(key: string, value: string | null): void {
    const fullKey = `@${this.partitionId}:${key}`;
    if (value === null) {
      AsyncStorage.removeItem(fullKey).catch(() => {});
    } else {
      AsyncStorage.setItem(fullKey, value).catch(() => {});
    }
  }

  getString(key: string): string | null | undefined {
    return this.cache.get(key) ?? null;
  }

  setString(key: string, value: string): void {
    this.cache.set(key, value);
    this.persistKey(key, value);
  }

  getNumber(key: string): number | null | undefined {
    const val = this.cache.get(key);
    if (val === undefined || val === null) return null;
    const num = Number(val);
    return isNaN(num) ? null : num;
  }

  setNumber(key: string, value: number): void {
    this.setString(key, String(value));
  }

  getBoolean(key: string): boolean | null | undefined {
    const val = this.cache.get(key);
    if (val === undefined || val === null) return null;
    return val === 'true';
  }

  setBoolean(key: string, value: boolean): void {
    this.setString(key, String(value));
  }

  delete(key: string): void {
    this.cache.delete(key);
    this.persistKey(key, null);
  }

  clearAll(): void {
    for (const key of this.cache.keys()) {
      this.persistKey(key, null);
    }
    this.cache.clear();
  }

  getAllKeys(): string[] {
    return Array.from(this.cache.keys());
  }
}

// MMKV wrapper with graceful fallback
class MMKVAdapter implements IKeyValueStorage {
  private instance: IKeyValueStorage & { ensureReady?: () => Promise<void>; isReady?: () => boolean };

  constructor(partitionId: string) {
    try {
      // Try initializing react-native-mmkv (v4 createMMKV or legacy new MMKV)
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const mmkvModule = require('react-native-mmkv');
      const mmkvInstance =
        typeof mmkvModule.createMMKV === 'function'
          ? mmkvModule.createMMKV({ id: partitionId })
          : new mmkvModule.MMKV({ id: partitionId });

      this.instance = {
        getString: (k: string) => mmkvInstance.getString(k),
        setString: (k: string, v: string) => mmkvInstance.set(k, v),
        getNumber: (k: string) => mmkvInstance.getNumber(k),
        setNumber: (k: string, v: number) => mmkvInstance.set(k, v),
        getBoolean: (k: string) => mmkvInstance.getBoolean(k),
        setBoolean: (k: string, v: boolean) => mmkvInstance.set(k, v),
        delete: (k: string) => {
          if (typeof mmkvInstance.remove === 'function') {
            mmkvInstance.remove(k);
          } else if (typeof mmkvInstance.delete === 'function') {
            mmkvInstance.delete(k);
          }
        },
        clearAll: () => mmkvInstance.clearAll(),
        getAllKeys: () => mmkvInstance.getAllKeys(),
      };
    } catch {
      // MMKV native module not linked or running in mock/Expo Go
      this.instance = new FallbackStorageAdapter(partitionId);
    }
  }

  async ensureReady(): Promise<void> {
    if (typeof this.instance.ensureReady === 'function') {
      await this.instance.ensureReady();
    }
  }

  isReady(): boolean {
    if (typeof this.instance.isReady === 'function') {
      return this.instance.isReady();
    }
    return true;
  }

  getString(key: string): string | null | undefined {
    return this.instance.getString(key);
  }

  setString(key: string, value: string): void {
    this.instance.setString(key, value);
  }

  getNumber(key: string): number | null | undefined {
    return this.instance.getNumber(key);
  }

  setNumber(key: string, value: number): void {
    this.instance.setNumber(key, value);
  }

  getBoolean(key: string): boolean | null | undefined {
    return this.instance.getBoolean(key);
  }

  setBoolean(key: string, value: boolean): void {
    this.instance.setBoolean(key, value);
  }

  delete(key: string): void {
    this.instance.delete(key);
  }

  clearAll(): void {
    this.instance.clearAll();
  }

  getAllKeys(): string[] {
    return this.instance.getAllKeys();
  }
}

// Storage partitions as documented in ARCHITECTURE.md
export const authStorage = new MMKVAdapter('auth_storage');
export const preferencesStorage = new MMKVAdapter('player_preferences');
export const nowPlayingStorage = new MMKVAdapter('now_playing');
export const pan115Storage = new MMKVAdapter('pan115_storage');
export const licenseStorage = new MMKVAdapter('license_storage');

function getActiveVaultSalt(): string | undefined {
  return authStorage.isReady() ? getDeviceVaultSalt(authStorage) : undefined;
}

export async function ensureAllStorageReady(): Promise<void> {
  await Promise.all([
    ensureSecureVaultReady(),
    authStorage.ensureReady(),
    preferencesStorage.ensureReady(),
    nowPlayingStorage.ensureReady(),
    pan115Storage.ensureReady(),
    licenseStorage.ensureReady(),
  ]);
  getDeviceVaultSalt(authStorage);
}

// Typed Auth Storage Keys
const KEYS = {
  SERVERS: 'saved_servers',
  ACTIVE_SERVER_ID: 'active_server_id',
  AUTO_RECONNECT: 'auto_reconnect',
};

export class AuthStorageService {
  /**
   * Ensures storage and Keychain vault are hydrated before synchronous reads
   */
  static async ensureReady(): Promise<void> {
    await Promise.all([ensureSecureVaultReady(), authStorage.ensureReady()]);
    getDeviceVaultSalt(authStorage);
  }

  /**
   * Retrieves all saved server profiles (deobfuscating credentials on read)
   */
  static getServers(): ServerConfig[] {
    try {
      const raw = authStorage.getString(KEYS.SERVERS);
      if (!raw) return [];
      const salt = getActiveVaultSalt();
      const parsed = JSON.parse(raw) as ServerConfig[];
      return parsed.map((s) => ({
        ...s,
        accessToken: s.accessToken ? deobfuscateCredential(s.accessToken, salt) : s.accessToken,
      }));
    } catch {
      return [];
    }
  }

  /**
   * Persists the list of server profiles with Keychain-backed AEAD credentials
   */
  static saveServers(servers: ServerConfig[]): void {
    const secureServers = servers.map((s) => ({
      ...s,
      accessToken: s.accessToken ? obfuscateCredential(s.accessToken) : s.accessToken,
    }));
    authStorage.setString(KEYS.SERVERS, JSON.stringify(secureServers));
  }

  /**
   * Adds or updates a server profile
   */
  static upsertServer(server: ServerConfig): void {
    const servers = this.getServers();
    const index = servers.findIndex((s) => s.id === server.id || s.url === server.url);
    if (index >= 0) {
      servers[index] = { ...servers[index], ...server };
    } else {
      servers.push(server);
    }
    this.saveServers(servers);
  }

  /**
   * Updates an existing server profile in-place by its ID
   */
  static updateServer(serverId: string, patch: Partial<ServerConfig>): ServerConfig | null {
    const servers = this.getServers();
    const index = servers.findIndex((s) => s.id === serverId);
    if (index < 0) return null;
    const updated: ServerConfig = { ...servers[index], ...patch, id: serverId };
    servers[index] = updated;
    this.saveServers(servers);
    return updated;
  }

  /**
   * Removes a server profile by its ID
   */
  static removeServer(serverId: string): void {
    const servers = this.getServers().filter((s) => s.id !== serverId);
    this.saveServers(servers);
    const activeId = this.getActiveServerId();
    if (activeId === serverId) {
      this.setActiveServerId(servers.length > 0 ? servers[0].id : null);
    }
  }

  /**
   * Gets the currently active server ID
   */
  static getActiveServerId(): string | null {
    return authStorage.getString(KEYS.ACTIVE_SERVER_ID) || null;
  }

  /**
   * Sets the active server ID
   */
  static setActiveServerId(serverId: string | null): void {
    if (serverId) {
      authStorage.setString(KEYS.ACTIVE_SERVER_ID, serverId);
    } else {
      authStorage.delete(KEYS.ACTIVE_SERVER_ID);
    }
  }

  /**
   * Gets the active server profile
   */
  static getActiveServer(): ServerConfig | null {
    const activeId = this.getActiveServerId();
    const servers = this.getServers();
    if (activeId) {
      const found = servers.find((s) => s.id === activeId);
      if (found) return found;
    }
    return servers.length > 0 ? servers[0] : null;
  }

  /**
   * Whether automatic reconnection on cold start is enabled (default: true)
   */
  static getAutoReconnect(): boolean {
    const val = authStorage.getBoolean(KEYS.AUTO_RECONNECT);
    return val === null || val === undefined ? true : val;
  }

  /**
   * Sets the auto reconnect preference
   */
  static setAutoReconnect(enabled: boolean): void {
    authStorage.setBoolean(KEYS.AUTO_RECONNECT, enabled);
  }

  /**
   * Securely clears all auth information (overwriting with zero bytes first)
   */
  static clearAuth(): void {
    secureClearCredentials(authStorage, [
      KEYS.SERVERS,
      KEYS.ACTIVE_SERVER_ID,
      KEYS.AUTO_RECONNECT,
    ]);
    authStorage.clearAll();
  }
}

const CUSTOM_SOURCES_KEY = 'custom_media_sources';

export class CustomSourceStorageService {
  private static listeners = new Set<() => void>();

  static subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private static notifyListeners(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }

  static async ensureReady(): Promise<void> {
    await Promise.all([
      ensureSecureVaultReady(),
      preferencesStorage.ensureReady(),
      authStorage.ensureReady(),
    ]);
    getDeviceVaultSalt(authStorage);
  }

  static getCustomSources(): CustomSourceConfig[] {
    const raw = preferencesStorage.getString(CUSTOM_SOURCES_KEY);
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      const salt = getActiveVaultSalt();
      return parsed.map((s: CustomSourceConfig) => ({
        ...s,
        password: s.password ? deobfuscateCredential(s.password, salt) : s.password,
        token: s.token ? deobfuscateCredential(s.token, salt) : s.token,
      }));
    } catch {
      return [];
    }
  }

  static saveCustomSources(sources: CustomSourceConfig[]): void {
    const secureSources = sources.map((s) => ({
      ...s,
      password: s.password ? obfuscateCredential(s.password) : s.password,
      token: s.token ? obfuscateCredential(s.token) : s.token,
    }));
    preferencesStorage.setString(CUSTOM_SOURCES_KEY, JSON.stringify(secureSources));
    this.notifyListeners();
  }

  static addCustomSource(source: CustomSourceConfig): void {
    const existing = this.getCustomSources().filter((s) => s.id !== source.id);
    existing.push(source);
    this.saveCustomSources(existing);
  }

  static updateCustomSource(source: CustomSourceConfig): void {
    const existing = this.getCustomSources();
    const index = existing.findIndex((s) => s.id === source.id);
    if (index >= 0) {
      existing[index] = source;
    } else {
      existing.push(source);
    }
    this.saveCustomSources(existing);
  }

  static removeCustomSource(id: string): void {
    const remaining = this.getCustomSources().filter((s) => s.id !== id);
    this.saveCustomSources(remaining);
  }
}

export const storageService = {
  auth: authStorage,
  preferences: preferencesStorage,
  settings: preferencesStorage,
  nowPlaying: nowPlayingStorage,
  pan115: pan115Storage,
  license: licenseStorage,
};
