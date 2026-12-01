import { mediaSourceManager } from '../services/media-source/media-source-manager';
import { IMediaSourceProvider, UnifiedMediaItem } from '../services/media-source/types';
import { WebDavSourceProvider } from '../services/media-source/providers/webdav-provider';
import { OpenListClient } from '../services/openlist/openlist-client';
import { useGestureSettingsStore, DEFAULT_GESTURE_SETTINGS } from '../services/storage/gesture-settings';

describe('Multi-Source Unified Search & Playback Speed Controls', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mediaSourceManager.clear();
    const store = useGestureSettingsStore.getState();
    store.setLongPressRate(DEFAULT_GESTURE_SETTINGS.longPressRate);
  });

  describe('MediaSourceManager Multi-Source Search', () => {
    const mockProvider1: IMediaSourceProvider = {
      type: 'emby',
      id: 'emby_server_1',
      name: '主力 Emby',
      authenticate: jest.fn().mockResolvedValue(true),
      getDirectory: jest.fn(),
      getStreamInfo: jest.fn(),
      search: jest.fn().mockResolvedValue([
        {
          id: 'item_1',
          sourceType: 'emby',
          sourceId: 'emby_server_1',
          title: '盗梦空间 Inception',
          type: 'movie',
          year: 2010,
        } as UnifiedMediaItem,
      ]),
    };

    const mockProvider2: IMediaSourceProvider = {
      type: 'webdav',
      id: 'webdav_nas',
      name: '家用 NAS',
      authenticate: jest.fn().mockResolvedValue(true),
      getDirectory: jest.fn(),
      getStreamInfo: jest.fn(),
      search: jest.fn().mockResolvedValue([
        {
          id: 'item_nas_1',
          sourceType: 'webdav',
          sourceId: 'webdav_nas',
          title: '星际穿越 Interstellar',
          type: 'movie',
          year: 2014,
        } as UnifiedMediaItem,
        {
          id: 'item_nas_2',
          sourceType: 'webdav',
          sourceId: 'webdav_nas',
          title: '盗梦空间 4K REMUX',
          type: 'movie',
          year: 2010,
        } as UnifiedMediaItem,
      ]),
    };

    it('searches across all registered providers when filter is "all" or omitted', async () => {
      mediaSourceManager.registerProvider(mockProvider1);
      mediaSourceManager.registerProvider(mockProvider2);

      const grouped = await mediaSourceManager.searchAll('盗梦空间');
      expect(grouped.length).toBe(2);
      expect(mockProvider1.search).toHaveBeenCalledWith('盗梦空间');
      expect(mockProvider2.search).toHaveBeenCalledWith('盗梦空间');

      const unified = await mediaSourceManager.searchUnified('盗梦空间');
      expect(unified.length).toBe(3);
      expect(unified.map((u) => u.title)).toEqual([
        '盗梦空间 Inception',
        '星际穿越 Interstellar',
        '盗梦空间 4K REMUX',
      ]);
    });

    it('filters search to a specific provider when providerId is supplied', async () => {
      mediaSourceManager.registerProvider(mockProvider1);
      mediaSourceManager.registerProvider(mockProvider2);

      const webdavResults = await mediaSourceManager.searchUnified('盗梦空间', 'webdav_nas');
      expect(webdavResults.length).toBe(2);
      expect(webdavResults[0].sourceId).toBe('webdav_nas');
      expect(webdavResults[1].sourceId).toBe('webdav_nas');
    });

    it('gracefully handles empty query without executing provider searches', async () => {
      mediaSourceManager.registerProvider(mockProvider1);
      const res = await mediaSourceManager.searchUnified('   ');
      expect(res).toEqual([]);
      expect(mockProvider1.search).not.toHaveBeenCalled();
    });

    it('resiliently survives failing providers without aborting entire search', async () => {
      const failingProvider: IMediaSourceProvider = {
        type: 'openlist',
        id: 'failing_openlist',
        name: '故障 OpenList',
        authenticate: jest.fn().mockResolvedValue(false),
        getDirectory: jest.fn(),
        getStreamInfo: jest.fn(),
        search: jest.fn().mockRejectedValue(new Error('Network timeout')),
      };

      mediaSourceManager.registerProvider(mockProvider1);
      mediaSourceManager.registerProvider(failingProvider);

      const unified = await mediaSourceManager.searchUnified('盗梦空间');
      expect(unified.length).toBe(1);
      expect(unified[0].id).toBe('item_1');
    });
  });

  describe('WebDavSourceProvider Search', () => {
    it('filters directory items by case-insensitive title keyword match', async () => {
      const provider = new WebDavSourceProvider('webdav_nas', 'NAS WebDAV', {
        url: 'https://nas.local/dav',
      });

      jest.spyOn(provider, 'getDirectory').mockResolvedValue({
        currentPath: '/',
        totalCount: 3,
        items: [
          {
            id: '1',
            sourceType: 'webdav',
            sourceId: 'webdav_nas',
            title: 'Avatar.2009.2160p.mkv',
            type: 'video',
          },
          {
            id: '2',
            sourceType: 'webdav',
            sourceId: 'webdav_nas',
            title: 'Oppenheimer.2023.mkv',
            type: 'video',
          },
          {
            id: '3',
            sourceType: 'webdav',
            sourceId: 'webdav_nas',
            title: 'Avatar.The.Way.of.Water.2022.mkv',
            type: 'video',
          },
        ],
      });

      const results = await provider.search('avatar');
      expect(results.length).toBe(2);
      expect(results[0].title).toBe('Avatar.2009.2160p.mkv');
      expect(results[1].title).toBe('Avatar.The.Way.of.Water.2022.mkv');
    });
  });

  describe('OpenListClient Search API', () => {
    it('parses search API responses correctly into OpenListFileItems', async () => {
      const client = new OpenListClient({
        url: 'https://alist.example.com',
        token: 'test_token',
      });

      globalThis.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          code: 200,
          data: {
            content: [
              {
                name: 'The Matrix.mp4',
                size: 2147483648,
                is_dir: false,
                parent: '/CloudDrive/Movies',
                raw_url: 'https://direct.link/The Matrix.mp4',
                thumb: 'https://thumb.link/matrix.jpg',
                type: 2,
              },
            ],
            total: 1,
          },
        }),
      } as any);

      const items = await client.search('Matrix');
      expect(items.length).toBe(1);
      expect(items[0].name).toBe('The Matrix.mp4');
      expect(items[0].path).toBe('/CloudDrive/Movies/The Matrix.mp4');
      expect(items[0].rawUrl).toBe('https://direct.link/The Matrix.mp4');
    });

    it('returns empty array when search fails or returns non-200 code', async () => {
      const client = new OpenListClient({
        url: 'https://alist.example.com',
      });

      globalThis.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          code: 404,
          message: 'Search index disabled',
        }),
      } as any);

      const items = await client.search('NonExistent');
      expect(items).toEqual([]);
    });
  });

  describe('Fine-Pitch Playback Speed Logic & Settings', () => {
    function stepPlaybackRate(current: number, delta: number): number {
      const next = current + delta;
      const clamped = Math.max(0.2, Math.min(4.0, next));
      return Math.round(clamped * 10) / 10;
    }

    it('correctly increments and decrements speed in 0.1x steps with float precision fix', () => {
      expect(stepPlaybackRate(1.0, 0.1)).toBe(1.1);
      expect(stepPlaybackRate(1.0, -0.1)).toBe(0.9);
      expect(stepPlaybackRate(1.2, 0.1)).toBe(1.3);
      expect(stepPlaybackRate(1.3, -0.1)).toBe(1.2);
    });

    it('clamps fine-pitch speed between 0.2x and 4.0x', () => {
      expect(stepPlaybackRate(0.2, -0.1)).toBe(0.2);
      expect(stepPlaybackRate(0.1, -0.1)).toBe(0.2);
      expect(stepPlaybackRate(4.0, 0.1)).toBe(4.0);
      expect(stepPlaybackRate(4.5, 0.1)).toBe(4.0);
    });

    it('supports 4.0x long press speed rate in gesture settings store', () => {
      const store = useGestureSettingsStore.getState();
      store.setLongPressRate(4.0);
      expect(useGestureSettingsStore.getState().longPressRate).toBe(4.0);
    });
  });
});
