import axios from 'axios';
import { Linking } from 'react-native';
import {
  SyncSettingsStorageService,
  useSyncSettingsStore,
} from '../services/storage/sync-settings';
import { traktService } from '../services/sync/trakt-service';
import { doubanService } from '../services/sync/douban-service';
import { JellyfinItem } from '../services/api/jellyfin-client';

jest.mock('axios');
const mockedAxios = axios as jest.Mocked<typeof axios>;

describe('Multi-Platform Sync: Trakt & Douban', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useSyncSettingsStore.getState().resetSettings();
  });

  describe('SyncSettings Store & Persistence', () => {
    it('initializes with default settings', () => {
      const settings = useSyncSettingsStore.getState();
      expect(settings.trakt.enabled).toBe(false);
      expect(settings.trakt.autoScrobble).toBe(true);
      expect(settings.trakt.scrobbleThresholdPercent).toBe(80);
      expect(settings.douban.showDoubanRating).toBe(true);
      expect(settings.douban.showDoubanReviews).toBe(true);
      expect(settings.douban.autoSyncWatched).toBe(false);
    });

    it('updates Trakt config and persists', () => {
      useSyncSettingsStore.getState().updateTraktConfig({
        enabled: true,
        clientId: 'my_client_id_123',
        accessToken: 'my_access_token_abc',
      });

      const updated = useSyncSettingsStore.getState().trakt;
      expect(updated.enabled).toBe(true);
      expect(updated.clientId).toBe('my_client_id_123');
      expect(updated.accessToken).toBe('my_access_token_abc');

      const saved = SyncSettingsStorageService.getSettings();
      expect(saved.trakt.clientId).toBe('my_client_id_123');
    });

    it('updates Douban config and persists', () => {
      useSyncSettingsStore.getState().updateDoubanConfig({
        cookie: 'db_cookie_val',
        autoSyncWatched: true,
      });

      const updated = useSyncSettingsStore.getState().douban;
      expect(updated.cookie).toBe('db_cookie_val');
      expect(updated.autoSyncWatched).toBe(true);

      const saved = SyncSettingsStorageService.getSettings();
      expect(saved.douban.cookie).toBe('db_cookie_val');
    });

    it('resets settings to defaults', () => {
      useSyncSettingsStore.getState().updateTraktConfig({ clientId: 'temp' });
      useSyncSettingsStore.getState().resetSettings();

      const current = useSyncSettingsStore.getState();
      expect(current.trakt.clientId).toBe('');
      expect(current.trakt.enabled).toBe(false);
    });
  });

  describe('TraktService', () => {
    const mockMovieItem: JellyfinItem = {
      Id: 'movie_1',
      Name: 'Interstellar',
      Type: 'Movie',
      ProductionYear: 2014,
      ProviderIds: {
        Imdb: 'tt0816692',
        Tmdb: '157336',
      },
    };

    const mockEpisodeItem: JellyfinItem = {
      Id: 'ep_1',
      Name: 'Ozymandias',
      Type: 'Episode',
      SeriesName: 'Breaking Bad',
      ParentIndexNumber: 5,
      IndexNumber: 14,
      ProductionYear: 2013,
    };

    it('detects if Trakt is configured', () => {
      expect(traktService.isConfigured()).toBe(false);

      useSyncSettingsStore.getState().updateTraktConfig({
        enabled: true,
        clientId: 'cid',
        accessToken: 'token',
      });

      expect(traktService.isConfigured()).toBe(true);
    });

    it('builds valid movie scrobble payload', () => {
      const payload = traktService.buildScrobblePayload(mockMovieItem, 85.6);
      expect(payload).toEqual({
        movie: {
          title: 'Interstellar',
          year: 2014,
          ids: {
            imdb: 'tt0816692',
            tmdb: 157336,
          },
        },
        progress: 86,
      });
    });

    it('builds valid episode scrobble payload', () => {
      const payload = traktService.buildScrobblePayload(mockEpisodeItem, 42.1);
      expect(payload).toEqual({
        show: {
          title: 'Breaking Bad',
        },
        episode: {
          season: 5,
          number: 14,
        },
        progress: 42,
      });
    });

    it('verifies Trakt account credentials', async () => {
      const mockPost = jest.fn();
      const mockGet = jest.fn().mockResolvedValue({
        data: {
          user: {
            username: 'moviebuff',
            name: 'Cinema Lover',
            vip: true,
          },
        },
      });
      (traktService as any).client = { get: mockGet, post: mockPost };

      const user = await traktService.verifyAccount('cid', 'token');
      expect(user).toEqual({
        username: 'moviebuff',
        name: 'Cinema Lover',
        vip: true,
      });
      expect(mockGet).toHaveBeenCalledWith('/users/settings', expect.any(Object));
    });

    it('handles scrobble start, pause, and stop', async () => {
      useSyncSettingsStore.getState().updateTraktConfig({
        enabled: true,
        clientId: 'cid',
        accessToken: 'token',
      });

      const mockPost = jest.fn().mockResolvedValue({ data: { id: 123 } });
      (traktService as any).client = { post: mockPost };

      const startOk = await traktService.scrobbleStart(mockMovieItem, 10);
      expect(startOk).toBe(true);
      expect(mockPost).toHaveBeenCalledWith('/scrobble/start', expect.any(Object), expect.any(Object));

      const pauseOk = await traktService.scrobblePause(mockMovieItem, 50);
      expect(pauseOk).toBe(true);
      expect(mockPost).toHaveBeenCalledWith('/scrobble/pause', expect.any(Object), expect.any(Object));

      const stopOk = await traktService.scrobbleStop(mockMovieItem, 95);
      expect(stopOk).toBe(true);
      expect(mockPost).toHaveBeenCalledWith('/scrobble/stop', expect.any(Object), expect.any(Object));
    });

    it('syncs watched item to Trakt history', async () => {
      useSyncSettingsStore.getState().updateTraktConfig({
        enabled: true,
        clientId: 'cid',
        accessToken: 'token',
      });

      const mockPost = jest.fn().mockResolvedValue({ data: { added: { movies: 1 } } });
      (traktService as any).client = { post: mockPost };

      const syncOk = await traktService.syncWatchedToTrakt(mockMovieItem);
      expect(syncOk).toBe(true);
      expect(mockPost).toHaveBeenCalledWith('/sync/history', expect.any(Object), expect.any(Object));
      expect(useSyncSettingsStore.getState().trakt.lastSyncAt).toBeDefined();
    });
  });

  describe('DoubanService', () => {
    it('cleans release tags and technical specs from titles', () => {
      expect(doubanService.cleanTitle('奥本海默 Oppenheimer (2023) 4K HDR BluRay')).toBe('奥本海默 Oppenheimer');
      expect(doubanService.cleanTitle('流浪地球2 [4k HEVC 1080p]')).toBe('流浪地球2');
      expect(doubanService.cleanTitle('盗梦空间（双语字幕版）')).toBe('盗梦空间');
    });

    it('fetches Douban subject info and returns structured data', async () => {
      mockedAxios.get.mockResolvedValueOnce({
        data: {
          subject: {
            title: '星际穿越',
            rate: '9.4',
            star: '95',
            year: '2014',
            short_comment: {
              content: '爱是穿越时空的唯一力量。',
              rating: 99,
            },
          },
        },
      });

      const item: JellyfinItem = {
        Id: 'test_item',
        Name: '星际穿越',
        Type: 'Movie',
        ProviderIds: { Douban: '1889243' },
      };

      const info = await doubanService.fetchDoubanSubject('1889243', item);
      expect(info).not.toBeNull();
      expect(info?.title).toBe('星际穿越');
      expect(info?.rating).toBe(9.4);
      expect(info?.quote).toBe('爱是穿越时空的唯一力量。');
      expect(info?.comments.length).toBeGreaterThan(0);
    });

    it('opens Douban in app when available, or web browser as fallback', async () => {
      const canOpenMock = jest.fn().mockResolvedValue(true);
      const openUrlMock = jest.fn().mockResolvedValue(undefined);
      Linking.canOpenURL = canOpenMock;
      Linking.openURL = openUrlMock;

      await doubanService.openInDouban('1889243');
      expect(canOpenMock).toHaveBeenCalledWith('douban://douban.com/movie/1889243');
      expect(openUrlMock).toHaveBeenCalledWith('douban://douban.com/movie/1889243');
    });

    it('syncs watched status to Douban when cookie is configured', async () => {
      useSyncSettingsStore.getState().updateDoubanConfig({
        enabled: true,
        cookie: 'bid=xyz; dbcl2="12345:abc"',
      });

      mockedAxios.post.mockResolvedValueOnce({ data: { success: true } });

      const ok = await doubanService.syncWatchedToDouban('1889243', 5, '超棒的电影！');
      expect(ok).toBe(true);
      expect(mockedAxios.post).toHaveBeenCalledWith(
        'https://movie.douban.com/j/subject/1889243/interest',
        expect.objectContaining({
          status: 'done',
          rating: 5,
          comment: '超棒的电影！',
        }),
        expect.any(Object)
      );
      expect(useSyncSettingsStore.getState().douban.lastSyncAt).toBeDefined();
    });
  });
});
