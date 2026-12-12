/**
 * OpenList API Client
 * Supports directory browsing, token authentication, and direct streaming link resolution.
 */

import { DEFAULT_CONNECT_TIMEOUT_MS, fetchWithTimeout } from '../network/timeout-helper';

export interface OpenListConfig {
  url: string; // e.g. "https://openlist.example.com"
  token?: string;
  username?: string;
  password?: string;
  timeoutMs?: number;
}

export interface OpenListFileItem {
  name: string;
  size: number;
  isDir: boolean;
  modified: string;
  rawUrl?: string;
  sign?: string;
  thumb?: string;
  type: number; // 0: general, 1: folder, 2: video, 3: audio, 4: text, 5: image
  path: string;
}

function encodeOpenListPath(filePath: string): string {
  const normalized = filePath.startsWith('/') ? filePath : `/${filePath}`;
  const encoded = normalized
    .split('/')
    .filter((seg) => seg.length > 0)
    .map((seg) => {
      let decoded = seg;
      try {
        decoded = decodeURIComponent(seg);
      } catch {
        // Keep original segment on invalid percent sequence
      }
      return encodeURIComponent(decoded);
    })
    .join('/');
  return encoded ? `/${encoded}` : '/';
}

export class OpenListClient {
  private baseUrl: string;
  private token?: string;
  private username?: string;
  private password?: string;
  private timeoutMs: number;

  constructor(config: OpenListConfig) {
    this.baseUrl = config.url.replace(/\/+$/, '');
    this.token = config.token;
    this.username = config.username;
    this.password = config.password;
    this.timeoutMs = config.timeoutMs ?? DEFAULT_CONNECT_TIMEOUT_MS;
  }

  public getToken(): string | undefined {
    return this.token;
  }

  public setToken(token: string): void {
    this.token = token;
  }

  private getHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (this.token) {
      headers.Authorization = this.token;
    }
    return headers;
  }

  /**
   * Logs in with username/password to retrieve authorization token
   */
  public async login(): Promise<string> {
    if (!this.username || !this.password) {
      throw new Error('Username and password are required for OpenList login');
    }

    const res = await fetchWithTimeout(
      `${this.baseUrl}/api/auth/login`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: this.username,
          password: this.password,
        }),
      },
      this.timeoutMs,
      '连接 OpenList / AList 超时，请检查服务器地址、端口或网络状态'
    );

    if (!res.ok) {
      throw new Error(`OpenList login failed with HTTP ${res.status}`);
    }

    const data = await res.json();
    if (data.code !== 200 || !data.data?.token) {
      throw new Error(data.message || 'Login failed: token missing');
    }

    this.token = String(data.data.token);
    return this.token;
  }

  /**
   * Retrieves directory listing for a given path
   */
  public async listFiles(dirPath = '/', page = 1, perPage = 100): Promise<{
    items: OpenListFileItem[];
    total: number;
  }> {
    const normalizedPath = dirPath.startsWith('/') ? dirPath : `/${dirPath}`;

    const res = await fetchWithTimeout(
      `${this.baseUrl}/api/fs/list`,
      {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify({
          path: normalizedPath,
          page,
          per_page: perPage,
          refresh: false,
        }),
      },
      this.timeoutMs,
      '连接 OpenList / AList 超时，请检查服务器地址、端口或网络状态'
    );

    if (!res.ok) {
      throw new Error(`OpenList list failed: HTTP ${res.status}`);
    }

    const json = await res.json();
    if (json.code !== 200) {
      throw new Error(json.message || 'Failed to list OpenList files');
    }

    const contentList = json.data?.content || [];
    const total = json.data?.total || contentList.length;

    const items: OpenListFileItem[] = contentList.map((item: Record<string, unknown>) => {
      const isDir = Boolean(item.is_dir);
      const name = String(item.name || '');
      const itemPath = normalizedPath.endsWith('/')
        ? `${normalizedPath}${name}`
        : `${normalizedPath}/${name}`;

      return {
        name,
        size: Number(item.size) || 0,
        isDir,
        modified: String(item.modified || ''),
        rawUrl: item.raw_url ? String(item.raw_url) : undefined,
        thumb: item.thumb ? String(item.thumb) : undefined,
        type: Number(item.type) || (isDir ? 1 : 0),
        path: itemPath,
      };
    });

    return { items, total };
  }

  /**
   * Fetches single file details including the direct download/streaming rawUrl
   */
  public async getFileDetail(filePath: string): Promise<OpenListFileItem> {
    const normalizedPath = filePath.startsWith('/') ? filePath : `/${filePath}`;

    const res = await fetchWithTimeout(
      `${this.baseUrl}/api/fs/get`,
      {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify({
          path: normalizedPath,
        }),
      },
      this.timeoutMs,
      '连接 OpenList / AList 超时，请检查服务器地址、端口或网络状态'
    );

    if (!res.ok) {
      throw new Error(`OpenList getFileDetail failed: HTTP ${res.status}`);
    }

    const json = await res.json();
    if (json.code !== 200 || !json.data) {
      throw new Error(json.message || 'Failed to get file detail from OpenList');
    }

    const data = json.data;
    const sign = data.sign ? String(data.sign) : undefined;
    const encodedPath = encodeOpenListPath(normalizedPath);
    const rawUrl = data.raw_url
      ? String(data.raw_url)
      : `${this.baseUrl}/d${encodedPath}${sign ? `?sign=${encodeURIComponent(sign)}` : ''}`;

    return {
      name: String(data.name || ''),
      size: Number(data.size) || 0,
      isDir: Boolean(data.is_dir),
      modified: String(data.modified || ''),
      rawUrl,
      sign,
      thumb: data.thumb ? String(data.thumb) : undefined,
      type: Number(data.type) || 2,
      path: normalizedPath,
    };
  }

  /**
   * Resolves the playable direct stream URL for a file path
   */
  public async getStreamUrl(filePath: string): Promise<string> {
    try {
      const detail = await this.getFileDetail(filePath);
      if (detail.rawUrl) {
        return detail.rawUrl;
      }
    } catch {
      // Fallback to /d standard endpoint without leaking login JWT into ?sign=
    }

    return `${this.baseUrl}/d${encodeOpenListPath(filePath)}`;
  }

  /**
   * Searches files by keyword in OpenList
   */
  public async search(keyword: string, parentPath = '/'): Promise<OpenListFileItem[]> {
    const res = await fetchWithTimeout(
      `${this.baseUrl}/api/fs/search`,
      {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify({
          parent: parentPath,
          keywords: keyword,
          page: 1,
          per_page: 50,
        }),
      },
      this.timeoutMs,
      '连接 OpenList / AList 超时，请检查服务器地址、端口或网络状态'
    );

    if (!res.ok) {
      throw new Error(`OpenList search failed: HTTP ${res.status}`);
    }

    const json = await res.json();
    if (json.code !== 200 || !json.data) {
      return [];
    }

    const rawList = Array.isArray(json.data.content)
      ? json.data.content
      : Array.isArray(json.data)
      ? json.data
      : [];

    return rawList.map((item: Record<string, unknown>) => {
      const name = String(item.name || '');
      const isDir = Boolean(item.is_dir);
      const parent = String(item.parent || '/');
      const itemPath = parent.endsWith('/')
        ? `${parent}${name}`
        : `${parent}/${name}`;

      return {
        name,
        size: Number(item.size) || 0,
        isDir,
        modified: String(item.modified || ''),
        rawUrl: item.raw_url ? String(item.raw_url) : undefined,
        thumb: item.thumb ? String(item.thumb) : undefined,
        type: Number(item.type) || (isDir ? 1 : 2),
        path: itemPath,
      };
    });
  }
}
