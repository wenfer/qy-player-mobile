import axios from 'axios';
import { ServerType } from '../storage/types';
import { JellyfinServerInfo } from './jellyfin-client';
import { normalizeServerUrl } from './url-helper';
import { ApiError } from './errors';
import { APP_CLIENT_ID, APP_VERSION } from '../../core/constants/version';
import { isTimeoutError, withTimeout } from '../network/timeout-helper';

export interface ServerDetectionResult {
  serverType: ServerType;
  serverInfo: JellyfinServerInfo;
  normalizedUrl: string;
}

/**
 * Determines whether a server is Emby or Jellyfin based on product name,
 * server name, version number, or response metadata.
 * - Jellyfin versions: 10.x.x+ (10.8, 10.9, 10.10...)
 * - Emby versions: 3.x.x, 4.x.x (e.g. 4.9.5.0)
 */
export function determineServerType(info: Partial<JellyfinServerInfo>): ServerType {
  const productName = (info.ProductName || '').toLowerCase();
  const serverName = (info.ServerName || '').toLowerCase();
  const version = info.Version || '';

  if (productName.includes('emby') || serverName.includes('emby')) {
    return 'emby';
  }
  if (productName.includes('jellyfin') || serverName.includes('jellyfin')) {
    return 'jellyfin';
  }

  // Version heuristic: Emby is 3.x / 4.x, Jellyfin is 10.x+
  const majorVersion = parseInt(version.split('.')[0], 10);
  if (!isNaN(majorVersion) && majorVersion > 0 && majorVersion < 10) {
    return 'emby';
  }

  return 'jellyfin';
}

/**
 * Pings a server address and auto-detects whether it's Jellyfin or Emby
 * Handles cases where:
 * - The server is Jellyfin at base (GET /system/info/public)
 * - The server is Emby at /emby (GET /emby/system/info/public)
 * - The server is Emby at root (GET /system/info/public with Emby headers/info)
 */
export async function detectServer(
  rawUrl: string,
  preferredType?: ServerType,
  timeoutMs = 8000
): Promise<ServerDetectionResult> {
  const url = normalizeServerUrl(rawUrl);
  if (!url) {
    throw new ApiError('请输入有效的服务器地址', 'INVALID_URL');
  }

  // Helper to test an endpoint with hard timeout + AbortController
  const testEndpoint = async (
    targetUrl: string,
    path: string
  ): Promise<JellyfinServerInfo | null> => {
    const controller = new AbortController();
    try {
      const response = await withTimeout(
        axios.get(`${targetUrl}${path}`, {
          timeout: timeoutMs,
          signal: controller.signal,
          headers: {
            Accept: 'application/json',
            'X-Emby-Authorization':
              `MediaBrowser Client="${APP_CLIENT_ID}", Device="Mobile", DeviceId="qy-player-mobile", Version="${APP_VERSION}"`,
          },
        }),
        timeoutMs,
        {
          onTimeout: () => controller.abort(),
        }
      );
      if (response.data && (response.data.Id || response.data.ServerName)) {
        return response.data as JellyfinServerInfo;
      }
      return null;
    } catch (err) {
      if (isTimeoutError(err)) {
        throw new ApiError('连接服务器超时，请检查服务器地址、端口或网络状态', 'TIMEOUT', undefined, err);
      }
      return null;
    }
  };

  const hasEmbyInPath = url.toLowerCase().includes('/emby');
  const candidatePaths: string[] =
    preferredType === 'emby' || hasEmbyInPath
      ? ['/emby/system/info/public', '/system/info/public']
      : ['/system/info/public', '/emby/system/info/public'];

  for (const path of candidatePaths) {
    const info = await testEndpoint(url, path);
    if (info) {
      const serverType = preferredType ?? determineServerType(info);
      const shouldAppendEmby =
        !preferredType &&
        path === '/emby/system/info/public' &&
        !url.toLowerCase().endsWith('/emby');
      return {
        serverType,
        serverInfo: info,
        normalizedUrl: shouldAppendEmby ? `${url}/emby` : url,
      };
    }
  }

  throw new ApiError('无法连接到服务器，未检测到 Jellyfin 或 Emby 服务', 'NETWORK_ERROR');
}
