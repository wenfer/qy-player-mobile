import axios from 'axios';
import { ServerType } from '../storage/types';
import { determineServerType } from '../api/server-detector';
import { normalizeServerUrl } from '../api/url-helper';
import { APP_CLIENT_ID, APP_VERSION } from '../../core/constants/version';

export interface DiscoveredServer {
  id: string;
  name: string;
  url: string;
  serverType: ServerType;
  version?: string;
}

/**
 * Service to discover Jellyfin/Emby servers on the local network
 */
export class LanDiscoveryService {
  /**
   * Probes standard local server endpoints and any user-specified target URL
   * Useful in emulators (10.0.2.2 for Android, localhost for iOS) and standard LAN IPs
   */
  static async probeLocalServers(
    priorityOrTypedUrl?: string,
    customSubnetPrefix?: string
  ): Promise<DiscoveredServer[]> {
    const candidateUrls: string[] = [
      'http://localhost:8096',
      'http://127.0.0.1:8096',
      'http://10.0.2.2:8096', // Android emulator host loopback
      'http://192.168.1.100:8096',
      'http://192.168.31.1:8096',
      'http://192.168.0.100:8096',
      'http://192.168.1.2:8096',
      'http://192.168.50.1:8096',
    ];

    if (priorityOrTypedUrl) {
      const normalized = normalizeServerUrl(priorityOrTypedUrl);
      if (normalized && !candidateUrls.includes(normalized)) {
        candidateUrls.unshift(normalized);
      }
    }

    if (customSubnetPrefix) {
      for (let i = 1; i <= 20; i++) {
        candidateUrls.push(`http://${customSubnetPrefix}.${i}:8096`);
      }
    }

    const discovered: DiscoveredServer[] = [];
    const seenUrls = new Set<string>();

    const checkCandidate = async (url: string) => {
      const endpoints = ['/system/info/public', '/emby/system/info/public'];
      for (const ep of endpoints) {
        try {
          const response = await axios.get(`${url}${ep}`, {
            timeout: 2000,
            headers: {
              Accept: 'application/json',
              'X-Emby-Authorization':
                `MediaBrowser Client="${APP_CLIENT_ID}", Device="Mobile", DeviceId="qy-player-mobile", Version="${APP_VERSION}"`,
            },
          });
          if (response.data && (response.data.Id || response.data.ServerName)) {
            const detectedType = determineServerType(response.data);
            if (!seenUrls.has(url)) {
              seenUrls.add(url);
              discovered.push({
                id: response.data.Id || url,
                name: response.data.ServerName || (detectedType === 'emby' ? 'Emby Server' : 'Jellyfin Server'),
                url,
                serverType: detectedType,
                version: response.data.Version,
              });
            }
            break;
          }
        } catch {
          // Not responding on this endpoint, try next
        }
      }
    };

    await Promise.allSettled(candidateUrls.map((u) => checkCandidate(u)));
    return discovered;
  }
}
