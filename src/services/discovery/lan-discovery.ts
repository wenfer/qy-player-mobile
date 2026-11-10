import axios from 'axios';
import { ServerType } from '../storage/types';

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
   * Probes standard local server endpoints
   * Useful in emulators (10.0.2.2 for Android, localhost for iOS) and standard LAN IPs
   */
  static async probeLocalServers(customSubnetPrefix?: string): Promise<DiscoveredServer[]> {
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

    if (customSubnetPrefix) {
      for (let i = 1; i <= 20; i++) {
        candidateUrls.push(`http://${customSubnetPrefix}.${i}:8096`);
      }
    }

    const discovered: DiscoveredServer[] = [];
    const checkCandidate = async (url: string) => {
      try {
        const response = await axios.get(`${url}/system/info/public`, {
          timeout: 1500,
          headers: {
            Accept: 'application/json',
            'X-Emby-Authorization':
              'MediaBrowser Client="QY-Player-Mobile", Device="Mobile", DeviceId="qy-player-mobile", Version="1.0.0"',
          },
        });
        if (response.data && (response.data.Id || response.data.ServerName)) {
          const isEmby =
            response.data.ProductName?.toLowerCase().includes('emby') ||
            response.data.ServerName?.toLowerCase().includes('emby');
          discovered.push({
            id: response.data.Id || url,
            name: response.data.ServerName || 'Media Server',
            url,
            serverType: isEmby ? 'emby' : 'jellyfin',
            version: response.data.Version,
          });
        }
      } catch {
        // Not responding, skip
      }
    };

    await Promise.allSettled(candidateUrls.map((u) => checkCandidate(u)));
    return discovered;
  }
}
