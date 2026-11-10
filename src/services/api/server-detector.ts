import axios from 'axios';
import { ServerType } from '../storage/types';
import { JellyfinServerInfo } from './jellyfin-client';
import { normalizeServerUrl } from './url-helper';
import { ApiError } from './errors';

export interface ServerDetectionResult {
  serverType: ServerType;
  serverInfo: JellyfinServerInfo;
  normalizedUrl: string;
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
  timeoutMs = 6000
): Promise<ServerDetectionResult> {
  const url = normalizeServerUrl(rawUrl);
  if (!url) {
    throw new ApiError('请输入有效的服务器地址', 'INVALID_URL');
  }

  // Helper to test an endpoint
  const testEndpoint = async (
    targetUrl: string,
    path: string
  ): Promise<JellyfinServerInfo | null> => {
    try {
      const response = await axios.get(`${targetUrl}${path}`, {
        timeout: timeoutMs,
        headers: {
          Accept: 'application/json',
          'X-Emby-Authorization':
            'MediaBrowser Client="QY-Player-Mobile", Device="Mobile", DeviceId="qy-player-mobile", Version="1.0.0"',
        },
      });
      if (response.data && (response.data.Id || response.data.ServerName)) {
        return response.data as JellyfinServerInfo;
      }
      return null;
    } catch {
      return null;
    }
  };

  // 1. If user explicitly specified or URL contains /emby
  const hasEmbyInPath = url.toLowerCase().includes('/emby');
  if (preferredType === 'emby' || hasEmbyInPath) {
    const embyInfo =
      (await testEndpoint(url, '/system/info/public')) ||
      (await testEndpoint(url, '/emby/system/info/public'));
    if (embyInfo) {
      return {
        serverType: 'emby',
        serverInfo: embyInfo,
        normalizedUrl: url,
      };
    }
  }

  // 2. Try Jellyfin standard /system/info/public
  const jellyfinInfo = await testEndpoint(url, '/system/info/public');
  if (jellyfinInfo) {
    const isEmbyProduct =
      jellyfinInfo.ProductName?.toLowerCase().includes('emby') ||
      jellyfinInfo.ServerName?.toLowerCase().includes('emby');
    return {
      serverType: isEmbyProduct ? 'emby' : 'jellyfin',
      serverInfo: jellyfinInfo,
      normalizedUrl: url,
    };
  }

  // 3. Try Emby standard /emby/system/info/public
  const embyInfo = await testEndpoint(url, '/emby/system/info/public');
  if (embyInfo) {
    return {
      serverType: 'emby',
      serverInfo: embyInfo,
      normalizedUrl: url.endsWith('/emby') ? url : `${url}/emby`,
    };
  }

  throw new ApiError('无法连接到服务器，未检测到 Jellyfin 或 Emby 服务', 'NETWORK_ERROR');
}
