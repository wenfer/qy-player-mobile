export type ServerType = 'jellyfin' | 'emby';
export type CustomSourceType = 'webdav' | 'openlist';

export interface CustomSourceConfig {
  id: string; // Unique UUID/hash
  name: string; // Display name
  type: CustomSourceType;
  url: string; // Base URL
  username?: string;
  password?: string;
  token?: string;
  basePath?: string;
  createdAt: number;
}

export interface ServerConfig {
  id: string; // Server public ID or UUID
  name: string; // Server display name (e.g. "Home Media")
  url: string; // Normalized base URL (e.g. "http://192.168.1.100:8096")
  serverType: ServerType;
  version?: string;
  username: string;
  userId: string;
  accessToken: string;
  lastConnectedAt: number;
}

export interface IKeyValueStorage {
  getString(key: string): string | null | undefined;
  setString(key: string, value: string): void;
  getNumber(key: string): number | null | undefined;
  setNumber(key: string, value: number): void;
  getBoolean(key: string): boolean | null | undefined;
  setBoolean(key: string, value: boolean): void;
  delete(key: string): void;
  clearAll(): void;
  getAllKeys(): string[];
}
