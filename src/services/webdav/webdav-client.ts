/**
 * WebDAV Client for Media Streaming & Directory Browsing (RFC 4918)
 * Pure TypeScript implementation without native dependency overhead.
 */

import { DEFAULT_CONNECT_TIMEOUT_MS, fetchWithTimeout } from '../network/timeout-helper';

export interface WebDavConfig {
  url: string;
  username?: string;
  password?: string;
  rootPath?: string;
  timeoutMs?: number;
}

export interface WebDavItem {
  href: string;
  name: string;
  isDirectory: boolean;
  sizeBytes: number;
  lastModified?: string;
  contentType?: string;
  mediaCategory: 'video' | 'audio' | 'image' | 'nfo' | 'other';
  streamUrl: string;
}

const VIDEO_EXTENSIONS = new Set(['mp4', 'mkv', 'm4v', 'mov', 'avi', 'wmv', 'flv', 'webm', 'ts', 'iso']);
const AUDIO_EXTENSIONS = new Set(['mp3', 'flac', 'wav', 'aac', 'm4a', 'ogg', 'opus', 'ape']);
const IMAGE_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp', 'bmp', 'gif']);

function toBase64(input: string): string {
  const utf8Binary = encodeURIComponent(input).replace(/%([0-9A-F]{2})/g, (_, hex) =>
    String.fromCharCode(parseInt(hex, 16))
  );
  if (typeof btoa === 'function') {
    return btoa(utf8Binary);
  }
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=';
  let output = '';
  let block = 0;
  let charCode: number;
  let map = chars;

  for (
    let i = 0;
    utf8Binary.charAt(i | 0) || ((map = '='), i % 1);
    output += map.charAt(63 & (block >> (8 - (i % 1) * 8)))
  ) {
    charCode = utf8Binary.charCodeAt((i += 3 / 4));
    block = (block << 8) | charCode;
  }
  return output;
}

export class WebDavClient {
  private baseUrl: string;
  private username?: string;
  private password?: string;
  private authHeader?: string;
  private timeoutMs: number;

  constructor(config: WebDavConfig) {
    this.baseUrl = config.url.replace(/\/+$/, '');
    this.username = config.username;
    this.password = config.password;
    this.timeoutMs = config.timeoutMs ?? DEFAULT_CONNECT_TIMEOUT_MS;

    if (this.username && this.password) {
      // Basic Auth header
      const credentials = `${this.username}:${this.password}`;
      const encoded = toBase64(credentials);
      this.authHeader = `Basic ${encoded}`;
    }
  }

  public getAuthHeaders(): Record<string, string> {
    const headers: Record<string, string> = {};
    if (this.authHeader) {
      headers.Authorization = this.authHeader;
    }
    return headers;
  }

  private getBasePath(): string {
    const match = this.baseUrl.match(/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\/[^/?#]+(\/[^?#]*)/);
    return (match?.[1] || '').replace(/\/+$/, '');
  }

  private encodePathSegments(path: string): string {
    const hasTrailingSlash = path.length > 1 && path.endsWith('/');
    const encoded = path
      .split('/')
      .filter((seg) => seg.length > 0)
      .map((seg) => {
        let decoded = seg;
        try {
          decoded = decodeURIComponent(seg);
        } catch {
          // Keep raw segment if malformed percent encoding
        }
        return encodeURIComponent(decoded);
      })
      .join('/');
    if (!encoded) return '/';
    return `/${encoded}${hasTrailingSlash ? '/' : ''}`;
  }

  public buildStreamUrl(path: string): string {
    const normalizedPath = path.startsWith('/') ? path : `/${path}`;
    const basePath = this.getBasePath();
    let relativePath = normalizedPath;
    if (basePath) {
      if (normalizedPath === basePath || normalizedPath === `${basePath}/`) {
        relativePath = '/';
      } else if (normalizedPath.startsWith(`${basePath}/`)) {
        relativePath = normalizedPath.slice(basePath.length);
      }
    }
    return `${this.baseUrl}${this.encodePathSegments(relativePath)}`;
  }

  /**
   * Tests WebDAV server accessibility using PROPFIND Depth: 0 and throws on timeout or error
   */
  public async testConnection(path = '/'): Promise<void> {
    const url = this.buildStreamUrl(path);
    const res = await fetchWithTimeout(
      url,
      {
        method: 'PROPFIND',
        headers: {
          ...this.getAuthHeaders(),
          Depth: '0',
          'Content-Type': 'application/xml; charset=utf-8',
        },
      },
      this.timeoutMs,
      '连接 WebDAV 超时，请检查服务器地址、端口或网络状态'
    );

    if (res.status === 401 || res.status === 403) {
      throw new Error('WebDAV 认证失败，请检查账号或密码');
    }
    if (!((res.status >= 200 && res.status < 300) || res.status === 207)) {
      throw new Error(`WebDAV 无法访问 (HTTP ${res.status})`);
    }
  }

  /**
   * Probes WebDAV server accessibility using PROPFIND Depth: 0
   */
  public async probe(path = '/'): Promise<boolean> {
    try {
      await this.testConnection(path);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Retrieves text contents of a file (e.g. .nfo / .xml / .txt)
   */
  public async getFileText(path: string): Promise<string> {
    const url = this.buildStreamUrl(path);
    const res = await fetchWithTimeout(
      url,
      {
        method: 'GET',
        headers: {
          ...this.getAuthHeaders(),
        },
      },
      this.timeoutMs,
      '连接 WebDAV 超时，请检查服务器地址、端口或网络状态'
    );
    if (!res.ok) {
      throw new Error(`WebDAV GET file failed: HTTP ${res.status}`);
    }
    return res.text();
  }

  /**
   * Retrieves directory contents using PROPFIND Depth: 1
   */
  public async listDirectory(path = '/'): Promise<WebDavItem[]> {
    const targetUrl = this.buildStreamUrl(path);

    const propfindXml = `<?xml version="1.0" encoding="utf-8" ?>
<D:propfind xmlns:D="DAV:">
  <D:prop>
    <D:displayname/>
    <D:getcontentlength/>
    <D:resourcetype/>
    <D:getlastmodified/>
    <D:getcontenttype/>
  </D:prop>
</D:propfind>`;

    const response = await fetchWithTimeout(
      targetUrl,
      {
        method: 'PROPFIND',
        headers: {
          ...this.getAuthHeaders(),
          Depth: '1',
          'Content-Type': 'application/xml; charset=utf-8',
        },
        body: propfindXml,
      },
      this.timeoutMs,
      '连接 WebDAV 超时，请检查服务器地址、端口或网络状态'
    );

    if (!response.ok && response.status !== 207) {
      throw new Error(`WebDAV PROPFIND failed: HTTP ${response.status} ${response.statusText}`);
    }

    const xmlText = await response.text();
    return this.parseMultiStatus(xmlText, path);
  }

  /**
   * Pure TS XML multistatus parser for WebDAV RFC 4918 responses
   */
  public parseMultiStatus(xml: string, requestedPath: string): WebDavItem[] {
    const items: WebDavItem[] = [];
    const responseBlocks = xml.split(/<\/?(?:[a-zA-Z0-9_-]+:)?response[\s>]/i);

    const basePath = this.getBasePath();
    const reqPathClean = (requestedPath.startsWith('/') ? requestedPath : `/${requestedPath}`)
      .replace(/\/+$/, '')
      .toLowerCase();
    const baseLower = basePath.toLowerCase();
    const fullReqClean = baseLower
      ? reqPathClean === baseLower || reqPathClean.startsWith(`${baseLower}/`)
        ? reqPathClean
        : `${baseLower}${reqPathClean}`
      : reqPathClean;

    for (const block of responseBlocks) {
      if (!block.includes('propstat') && !block.includes('href')) continue;

      const hrefMatch = block.match(/<(?:[a-zA-Z0-9_-]+:)?href[^>]*>([^<]+)<\/(?:[a-zA-Z0-9_-]+:)?href>/i);
      if (!hrefMatch) continue;

      let rawHrefText = hrefMatch[1].trim();
      const absMatch = rawHrefText.match(/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\/[^/?#]+(\/[^?#]*)?/);
      if (absMatch) {
        rawHrefText = absMatch[1] || '/';
      }
      let rawHref = rawHrefText;
      try {
        rawHref = decodeURIComponent(rawHrefText);
      } catch {
        rawHref = rawHrefText;
      }

      // Skip the requested directory itself (supports root '/' and subpaths)
      const checkPath = rawHref.replace(/\/+$/, '').toLowerCase();
      if ((checkPath === reqPathClean || checkPath === fullReqClean) && responseBlocks.length > 2) {
        continue;
      }

      const isDirectory = /<(?:[a-zA-Z0-9_-]+:)?resourcetype[^>]*>[\s\S]*?<(?:[a-zA-Z0-9_-]+:)?collection[\s\/>]/i.test(
        block
      );

      const lengthMatch = block.match(
        /<(?:[a-zA-Z0-9_-]+:)?getcontentlength[^>]*>([^<]+)<\/(?:[a-zA-Z0-9_-]+:)?getcontentlength>/i
      );
      const sizeBytes = lengthMatch ? parseInt(lengthMatch[1], 10) : 0;

      const lastModMatch = block.match(
        /<(?:[a-zA-Z0-9_-]+:)?getlastmodified[^>]*>([^<]+)<\/(?:[a-zA-Z0-9_-]+:)?getlastmodified>/i
      );
      const lastModified = lastModMatch ? lastModMatch[1].trim() : undefined;

      const mimeMatch = block.match(
        /<(?:[a-zA-Z0-9_-]+:)?getcontenttype[^>]*>([^<]+)<\/(?:[a-zA-Z0-9_-]+:)?getcontenttype>/i
      );
      const contentType = mimeMatch ? mimeMatch[1].trim() : undefined;

      // Extract file name from href or displayname
      const nameMatch = block.match(
        /<(?:[a-zA-Z0-9_-]+:)?displayname[^>]*>([^<]+)<\/(?:[a-zA-Z0-9_-]+:)?displayname>/i
      );
      let name = nameMatch ? nameMatch[1].trim() : '';

      if (!name) {
        const segments = rawHref.replace(/\/+$/, '').split('/');
        name = segments[segments.length - 1] || 'root';
      }

      // Determine category
      const extMatch = name.match(/\.([a-zA-Z0-9]+)$/);
      const ext = extMatch ? extMatch[1].toLowerCase() : '';

      let mediaCategory: WebDavItem['mediaCategory'] = 'other';
      if (isDirectory) {
        mediaCategory = 'other';
      } else if (ext === 'nfo') {
        mediaCategory = 'nfo';
      } else if (VIDEO_EXTENSIONS.has(ext)) {
        mediaCategory = 'video';
      } else if (AUDIO_EXTENSIONS.has(ext)) {
        mediaCategory = 'audio';
      } else if (IMAGE_EXTENSIONS.has(ext)) {
        mediaCategory = 'image';
      }

      items.push({
        href: rawHref,
        name,
        isDirectory,
        sizeBytes: isNaN(sizeBytes) ? 0 : sizeBytes,
        lastModified,
        contentType,
        mediaCategory,
        streamUrl: this.buildStreamUrl(rawHref),
      });
    }

    return items;
  }
}
