import { NetInfoStateType } from '@react-native-community/netinfo';
import { trimRawMediaItem } from '../services/storage/storage-trim-helper';
import { WatchHistoryStorageService } from '../services/storage/watch-history-store';
import {
  MAX_ITEMS_PER_PLAYLIST,
  PlaylistStorageService,
  createDefaultWatchlist,
} from '../services/storage/playlist-store';
import {
  DEFAULT_PLAYBACK_SETTINGS,
  PlaybackSettingsStorageService,
  pickPlaybackSettings,
} from '../services/storage/playback-settings';
import {
  DownloadItem,
  DownloadStorageService,
  sanitizeDownloadForStorage,
} from '../services/storage/download-store';
import { networkService } from '../services/network/network-service';
import { buildEpisodeRanges } from '../core/utils/media-navigation-helpers';
import { JellyfinItem } from '../services/api/jellyfin-client';
import { storageService } from '../services/storage/storage-service';

jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true,
  NetInfoStateType: {
    unknown: 'unknown',
    none: 'none',
    cellular: 'cellular',
    wifi: 'wifi',
  },
  default: {
    addEventListener: jest.fn(() => jest.fn()),
    fetch: jest.fn().mockResolvedValue({
      isConnected: true,
      isInternetReachable: true,
      type: 'wifi',
    }),
  },
}));

describe('Phase 5: Storage Trimming, Network Recovery & Tablet/Large-Series UX', () => {
  beforeEach(() => {
    storageService.preferences.clearAll();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('Storage bloat trimming & token stripping', () => {
    it('strips bloated fields from JellyfinItem and UnifiedMediaItem in trimRawMediaItem', () => {
      const bloatedJellyfin = {
        Id: 'jf_1',
        Name: 'Dune',
        Type: 'Movie',
        ProductionYear: 2021,
        Overview: 'Very long plot...',
        People: [{ Name: 'Actor', Role: 'Paul' }],
        MediaSources: [{ Id: 'ms_1', Path: '/movies/dune.mkv' }],
        MediaStreams: [{ Type: 'Video', Codec: 'hevc' }],
        Chapters: [{ StartPositionTicks: 0, Name: 'Intro' }],
        Trickplay: { '320': {} },
        Genres: ['Sci-Fi'],
        Studios: [{ Name: 'Legendary' }],
        ProviderIds: { Imdb: 'tt1160419' },
      } as unknown as JellyfinItem;

      const slimJf = trimRawMediaItem(bloatedJellyfin) as unknown as Record<string, unknown>;
      expect(slimJf.Id).toBe('jf_1');
      expect(slimJf.Name).toBe('Dune');
      expect(slimJf.ProductionYear).toBe(2021);
      expect(slimJf.Overview).toBeUndefined();
      expect(slimJf.People).toBeUndefined();
      expect(slimJf.MediaSources).toBeUndefined();
      expect(slimJf.MediaStreams).toBeUndefined();
      expect(slimJf.Chapters).toBeUndefined();
      expect(slimJf.Trickplay).toBeUndefined();

      const slimUnified = trimRawMediaItem({
        id: 'u_1',
        sourceType: 'webdav',
        sourceId: 'wd_1',
        title: 'Sample.mkv',
        type: 'video',
        overview: 'long',
        streamInfo: {
          url: 'https://nas.local/a.mkv',
          headers: { Authorization: 'Basic secret' },
          isDirect: true,
        },
      }) as unknown as Record<string, unknown>;
      expect(slimUnified.id).toBe('u_1');
      expect(slimUnified.overview).toBeUndefined();
      expect(slimUnified.streamInfo).toBeUndefined();

      WatchHistoryStorageService.saveRecords([
        {
          id: 'jf_1',
          itemId: 'jf_1',
          title: 'Dune',
          positionSeconds: 100,
          durationSeconds: 1000,
          progressPercent: 10,
          updatedAt: 1,
          isFinished: false,
          rawItem: bloatedJellyfin,
        },
      ]);
      const restoredHistory = WatchHistoryStorageService.getRecords();
      expect(
        (restoredHistory[0].rawItem as unknown as Record<string, unknown>)?.People
      ).toBeUndefined();

      const bigList = createDefaultWatchlist();
      bigList.items = Array.from({ length: MAX_ITEMS_PER_PLAYLIST + 25 }, (_, i) => ({
        id: `it_${i}`,
        title: `Movie ${i}`,
        type: 'Movie',
        addedAt: i,
        rawItem: bloatedJellyfin,
      }));
      PlaylistStorageService.savePlaylists([bigList]);
      const restoredPlaylists = PlaylistStorageService.getPlaylists();
      expect(restoredPlaylists[0].items).toHaveLength(MAX_ITEMS_PER_PLAYLIST);
      expect(
        (restoredPlaylists[0].items[0].rawItem as unknown as Record<string, unknown>)?.Chapters
      ).toBeUndefined();
    });

    it('serializes only plain PlaybackSettings keys and omits Zustand actions', () => {
      const storeLike = {
        ...DEFAULT_PLAYBACK_SETTINGS,
        lastSpeed: 1.5,
        setLastSpeed: jest.fn(),
        extraTransient: 'ignore-me',
      };
      const picked = pickPlaybackSettings(storeLike);
      expect(picked).toEqual({
        ...DEFAULT_PLAYBACK_SETTINGS,
        lastSpeed: 1.5,
      });

      PlaybackSettingsStorageService.saveSettings(storeLike);
      const raw = storageService.preferences.getString('playback_preferences_settings')!;
      expect(raw).not.toContain('extraTransient');
      expect(raw).not.toContain('setLastSpeed');
    });

    it('strips sensitive query parameters on completed downloads while keeping active download URLs intact', () => {
      const completed: DownloadItem = {
        id: 'dl_1',
        title: 'Completed',
        videoUrl: 'https://emby.local/Videos/1/stream?Static=true&api_key=secret_tok&sign=abc',
        localUri: 'file:///docs/offline_media/1.mp4',
        totalBytes: 100,
        downloadedBytes: 100,
        progress: 1,
        status: 'completed',
        createdAt: 1,
      };
      const sanitized = sanitizeDownloadForStorage(completed);
      expect(sanitized.videoUrl).toBe('https://emby.local/Videos/1/stream?Static=true');
      expect(sanitized.videoUrl).not.toContain('secret_tok');

      const paused: DownloadItem = {
        ...completed,
        id: 'dl_2',
        status: 'paused',
        progress: 0.5,
      };
      expect(sanitizeDownloadForStorage(paused).videoUrl).toContain('api_key=secret_tok');

      DownloadStorageService.saveDownloads([completed, paused]);
      const restored = DownloadStorageService.getDownloads();
      expect(restored[0].videoUrl).not.toContain('secret_tok');
      expect(restored[1].videoUrl).toContain('secret_tok');
    });
  });

  describe('Network offline->online reconnect subscription', () => {
    it('fires onReconnect listeners only when transitioning back from offline', () => {
      const onReconnectSpy = jest.fn();
      const unsub = networkService.onReconnect(onReconnectSpy);

      networkService.handleNetInfoState({
        isConnected: true,
        isInternetReachable: true,
        type: NetInfoStateType.wifi,
      } as never);
      expect(onReconnectSpy).toHaveBeenCalledTimes(0);

      networkService.handleNetInfoState({
        isConnected: false,
        isInternetReachable: false,
        type: NetInfoStateType.none,
      } as never);
      expect(onReconnectSpy).toHaveBeenCalledTimes(0);

      networkService.handleNetInfoState({
        isConnected: true,
        isInternetReachable: true,
        type: NetInfoStateType.cellular,
      } as never);
      expect(onReconnectSpy).toHaveBeenCalledTimes(1);

      networkService.handleNetInfoState({
        isConnected: true,
        isInternetReachable: true,
        type: NetInfoStateType.wifi,
      } as never);
      expect(onReconnectSpy).toHaveBeenCalledTimes(1);

      unsub();
    });
  });

  describe('Large series episode range paging', () => {
    it('returns empty array for <= 60 episodes and 50-item chunks for larger series', () => {
      const makeEps = (count: number, desc = false): JellyfinItem[] => {
        const list = Array.from({ length: count }, (_, i) => ({
          Id: `ep_${i + 1}`,
          Name: `第 ${i + 1} 集`,
          Type: 'Episode',
          IndexNumber: i + 1,
        }));
        return desc ? list.reverse() : list;
      };

      expect(buildEpisodeRanges(makeEps(60))).toEqual([]);

      const ascRanges = buildEpisodeRanges(makeEps(125), 50, 60);
      expect(ascRanges).toEqual([
        { label: '1-50', startIndex: 0, endIndex: 50 },
        { label: '51-100', startIndex: 50, endIndex: 100 },
        { label: '101-125', startIndex: 100, endIndex: 125 },
      ]);

      const descRanges = buildEpisodeRanges(makeEps(125, true), 50, 60);
      expect(descRanges).toEqual([
        { label: '125-76', startIndex: 0, endIndex: 50 },
        { label: '75-26', startIndex: 50, endIndex: 100 },
        { label: '25-1', startIndex: 100, endIndex: 125 },
      ]);
    });
  });
});
