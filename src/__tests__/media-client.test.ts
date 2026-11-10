import { JellyfinClient } from '../services/api/jellyfin-client';
import { EmbyClient } from '../services/api/emby-client';

describe('JellyfinClient & EmbyClient Media Queries (AC-MEDIA-01, AC-MEDIA-03)', () => {
  const baseUrl = 'http://192.168.1.100:8096';
  const token = 'test_token';
  const userId = 'user_123';

  describe('JellyfinClient methods', () => {
    it('initializes with correct base URL and auth headers', () => {
      const client = new JellyfinClient(baseUrl, token, userId);
      expect(client.baseUrl).toBe(baseUrl);
      expect(client.accessToken).toBe(token);
      expect(client.userId).toBe(userId);
    });

    it('generates correct image URL for posters and backdrops', () => {
      const client = new JellyfinClient(baseUrl, token, userId);
      const posterUrl = client.getImageUrl('item_1', 'Primary', 400);
      expect(posterUrl).toBe(
        'http://192.168.1.100:8096/Items/item_1/Images/Primary?maxHeight=400&quality=90'
      );

      const backdropUrl = client.getImageUrl('item_1', 'Backdrop', 720);
      expect(backdropUrl).toBe(
        'http://192.168.1.100:8096/Items/item_1/Images/Backdrop?maxHeight=720&quality=90'
      );
    });

    it('generates direct streaming URL with static parameter', () => {
      const client = new JellyfinClient(baseUrl, token, userId);
      const streamUrl = client.getStreamingUrl('item_1', 'source_1', 'direct');
      expect(streamUrl).toContain('http://192.168.1.100:8096/Videos/item_1/stream?');
      expect(streamUrl).toContain('MediaSourceId=source_1');
      expect(streamUrl).toContain('api_key=test_token');
      expect(streamUrl).toContain('Static=true');
    });

    it('generates transcoding HLS master playlist URL', () => {
      const client = new JellyfinClient(baseUrl, token, userId);
      const transcodeUrl = client.getStreamingUrl('item_1', 'source_1', 'transcode', 'session_abc');
      expect(transcodeUrl).toContain('http://192.168.1.100:8096/Videos/item_1/master.m3u8?');
      expect(transcodeUrl).toContain('SegmentContainer=ts');
      expect(transcodeUrl).toContain('PlaySessionId=session_abc');
    });
  });

  describe('EmbyClient methods', () => {
    it('generates image URL prefixed with /emby', () => {
      const embyClient = new EmbyClient(baseUrl, token, userId);
      const posterUrl = embyClient.getImageUrl('item_2', 'Primary', 400);
      expect(posterUrl).toBe(
        'http://192.168.1.100:8096/emby/Items/item_2/Images/Primary?maxHeight=400&quality=90'
      );
    });

    it('generates streaming URL prefixed with /emby', () => {
      const embyClient = new EmbyClient(baseUrl, token, userId);
      const streamUrl = embyClient.getStreamingUrl('item_2', 'source_2', 'direct');
      expect(streamUrl).toContain('http://192.168.1.100:8096/emby/Videos/item_2/stream?');
    });
  });
});
