import {
  SyncSettingsStorageService,
  useSyncSettingsStore,
} from '../services/storage/sync-settings';
import { traktService } from '../services/sync/trakt-service';
import { JellyfinItem } from '../services/api/jellyfin-client';

describe('Multi-Platform Sync: Trakt', () => {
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
});
