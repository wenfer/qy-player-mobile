import axios from 'axios';
import { normalizeServerUrl } from '../api/url-helper';
import { APP_CLIENT_ID, APP_VERSION } from '../../core/constants/version';
import { isTimeoutError, withTimeout } from './timeout-helper';

export interface PingResult {
  latencyMs: number;
  online: boolean;
}

export type PingStatusCategory = 'fast' | 'good' | 'slow' | 'offline';

export interface PingStatusInfo {
  status: PingStatusCategory;
  label: string;
  color: string;
}

/**
 * Pings a server address to measure round-trip latency and availability.
 * Tries lightweight endpoints: /System/Ping, /system/info/public, /emby/system/info/public.
 */
export async function pingServer(
  url: string,
  token?: string,
  timeoutMs = 4000
): Promise<PingResult> {
  const normalized = normalizeServerUrl(url);
  if (!normalized) {
    return { latencyMs: -1, online: false };
  }

  const endpoints = [
    `${normalized}/System/Ping`,
    `${normalized}/system/info/public`,
    `${normalized}/emby/system/info/public`,
  ];

  const headers: Record<string, string> = {
    Accept: 'application/json, text/plain, */*',
    'X-Emby-Authorization': `MediaBrowser Client="${APP_CLIENT_ID}", Device="Mobile", DeviceId="qy-player-mobile", Version="${APP_VERSION}"`,
  };
  if (token) {
    headers['X-Emby-Token'] = token;
  }

  const start = Date.now();
  for (const endpoint of endpoints) {
    const controller = new AbortController();
    try {
      const response = await withTimeout(
        axios.get(endpoint, {
          timeout: timeoutMs,
          signal: controller.signal,
          validateStatus: (status) => status >= 200 && status < 400,
          headers,
        }),
        timeoutMs,
        {
          onTimeout: () => controller.abort(),
        }
      );
      if (response.status >= 200 && response.status < 400) {
        const latencyMs = Math.max(1, Date.now() - start);
        return { latencyMs, online: true };
      }
    } catch (err) {
      if (isTimeoutError(err)) {
        return { latencyMs: -1, online: false };
      }
      // Continue to next endpoint fallback
    }
  }

  return { latencyMs: -1, online: false };
}

/**
 * Maps latency and online state to human-readable UI status and colors.
 */
export function getPingStatusInfo(latencyMs: number, online: boolean): PingStatusInfo {
  if (!online || latencyMs < 0) {
    return {
      status: 'offline',
      label: '离线',
      color: '#EF4444',
    };
  }

  if (latencyMs < 80) {
    return {
      status: 'fast',
      label: `${latencyMs}ms 极佳`,
      color: '#10B981',
    };
  }

  if (latencyMs < 200) {
    return {
      status: 'good',
      label: `${latencyMs}ms 良好`,
      color: '#3B82F6',
    };
  }

  return {
    status: 'slow',
    label: `${latencyMs}ms 稍慢`,
    color: '#F59E0B',
  };
}

/**
 * Concurrently pings all provided servers and returns a map of server ID -> PingResult.
 */
export async function pingAllServers(
  servers: { id: string; url: string; accessToken?: string }[],
  timeoutMs = 4000
): Promise<Record<string, PingResult>> {
  const results: Record<string, PingResult> = {};
  if (!servers || servers.length === 0) return results;

  const pingPromises = servers.map(async (server) => {
    const res = await pingServer(server.url, server.accessToken, timeoutMs);
    results[server.id] = res;
  });

  await Promise.allSettled(pingPromises);
  return results;
}
