import axios from 'axios';
import {
  pingServer,
  getPingStatusInfo,
  pingAllServers,
} from '../services/network/server-ping';

jest.mock('axios');
const mockedAxios = axios as jest.Mocked<typeof axios>;

describe('Server Ping & Latency Status Service', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('getPingStatusInfo', () => {
    it('returns fast status for latency < 80ms', () => {
      const info = getPingStatusInfo(42, true);
      expect(info.status).toBe('fast');
      expect(info.label).toBe('42ms 极佳');
      expect(info.color).toBe('#10B981');
    });

    it('returns good status for latency between 80ms and 199ms', () => {
      const info = getPingStatusInfo(115, true);
      expect(info.status).toBe('good');
      expect(info.label).toBe('115ms 良好');
      expect(info.color).toBe('#3B82F6');
    });

    it('returns slow status for latency >= 200ms', () => {
      const info = getPingStatusInfo(280, true);
      expect(info.status).toBe('slow');
      expect(info.label).toBe('280ms 稍慢');
      expect(info.color).toBe('#F59E0B');
    });

    it('returns offline status when server is offline or latency is negative', () => {
      const offline1 = getPingStatusInfo(-1, false);
      expect(offline1.status).toBe('offline');
      expect(offline1.label).toBe('离线');
      expect(offline1.color).toBe('#EF4444');

      const offline2 = getPingStatusInfo(50, false);
      expect(offline2.status).toBe('offline');
      expect(offline2.label).toBe('离线');
    });
  });

  describe('pingServer', () => {
    it('returns offline for invalid/empty url', async () => {
      const res = await pingServer('');
      expect(res.online).toBe(false);
      expect(res.latencyMs).toBe(-1);
    });

    it('successfully pings server on primary endpoint', async () => {
      mockedAxios.get.mockResolvedValueOnce({
        status: 200,
        data: 'Emby Server',
      });

      const res = await pingServer('http://emby.lan:8096', 'test-token');
      expect(res.online).toBe(true);
      expect(res.latencyMs).toBeGreaterThanOrEqual(1);
      expect(mockedAxios.get).toHaveBeenCalledWith(
        'http://emby.lan:8096/System/Ping',
        expect.objectContaining({
          headers: expect.objectContaining({
            'X-Emby-Token': 'test-token',
          }),
        })
      );
    });

    it('falls back to secondary endpoints if primary fails', async () => {
      mockedAxios.get
        .mockRejectedValueOnce(new Error('404 Not Found'))
        .mockResolvedValueOnce({
          status: 200,
          data: { ServerName: 'Jellyfin' },
        });

      const res = await pingServer('http://jf.local:8096');
      expect(res.online).toBe(true);
      expect(mockedAxios.get).toHaveBeenCalledTimes(2);
    });

    it('returns offline if all endpoints fail', async () => {
      mockedAxios.get.mockRejectedValue(new Error('Network Error'));

      const res = await pingServer('http://unreachable.lan:8096');
      expect(res.online).toBe(false);
      expect(res.latencyMs).toBe(-1);
    });
  });

  describe('pingAllServers', () => {
    it('handles empty server list', async () => {
      const res = await pingAllServers([]);
      expect(res).toEqual({});
    });

    it('measures latency for multiple servers concurrently', async () => {
      mockedAxios.get.mockImplementation(async (url: string) => {
        if (url.includes('fast-server')) {
          return { status: 200, data: 'OK' };
        }
        throw new Error('Connection refused');
      });

      const servers = [
        { id: 'srv-1', url: 'http://fast-server.lan:8096', accessToken: 'tok-1' },
        { id: 'srv-2', url: 'http://offline-server.lan:8096' },
      ];

      const results = await pingAllServers(servers);
      expect(results['srv-1'].online).toBe(true);
      expect(results['srv-1'].latencyMs).toBeGreaterThanOrEqual(1);

      expect(results['srv-2'].online).toBe(false);
      expect(results['srv-2'].latencyMs).toBe(-1);
    });
  });
});
