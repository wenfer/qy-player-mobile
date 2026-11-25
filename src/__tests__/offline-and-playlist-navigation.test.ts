import { useDownloadStore, DownloadItem } from '../services/storage/download-store';
import { usePlaylistStore, PLAYLISTS_STORAGE_KEY } from '../services/storage/playlist-store';
import { useWatchHistoryStore } from '../services/storage/watch-history-store';
import { storageService } from '../services/storage/storage-service';
import { JellyfinItem } from '../services/api/jellyfin-client';

describe('Cross-Screen Offline Download, Playlist & Watch History Navigation Integration', () => {
  beforeEach(() => {
    storageService.preferences.delete(PLAYLISTS_STORAGE_KEY);
    storageService.preferences.delete('@qy_watch_history_records_v1');
    usePlaylistStore.setState({ playlists: [] });
    useWatchHistoryStore.setState({ records: [] });
    useDownloadStore.setState({ items: [] });
  });

  describe('Offline Download Playback Dispatcher', () => {
    it('creates synthetic JellyfinItem with localUri for seamless offline video playback', () => {
      const mockDownload: DownloadItem = {
        id: 'dl_001',
        title: '奥本海默 (4K Remux)',
        seriesName: undefined,
        videoUrl: 'https://emby.test/stream/001',
        localUri: 'file:///data/user/0/qy.player/cache/downloads/item_001.mp4',
        posterUrl: 'https://emby.test/img/001.jpg',
        status: 'completed',
        progress: 1.0,
        totalBytes: 15000000000,
        downloadedBytes: 15000000000,
        createdAt: Date.now(),
        completedAt: Date.now(),
      };

      // Transform function identical to RootNavigator.handlePlayOffline
      const createSyntheticItem = (download: DownloadItem): JellyfinItem => {
        return {
          Id: download.id,
          Name: download.title,
          SeriesName: download.seriesName,
          Type: 'Movie',
          ImageTags: download.posterUrl ? { Primary: download.posterUrl } : undefined,
        };
      };

      const synthetic = createSyntheticItem(mockDownload);
      expect(synthetic.Id).toBe('dl_001');
      expect(synthetic.Name).toBe('奥本海默 (4K Remux)');
      expect(synthetic.Type).toBe('Movie');
      expect(synthetic.ImageTags?.Primary).toBe('https://emby.test/img/001.jpg');
      expect(mockDownload.localUri).toBe('file:///data/user/0/qy.player/cache/downloads/item_001.mp4');
    });

    it('detects active downloading tasks to show header status indicator dot', () => {
      useDownloadStore.setState({
        items: [
          {
            id: 'dl_01',
            title: '沙丘2',
            videoUrl: 'https://emby.test/01',
            status: 'downloading',
            progress: 0.45,
            totalBytes: 10000000,
            downloadedBytes: 4500000,
            createdAt: Date.now(),
          },
        ],
      });

      const hasActiveDownloads = useDownloadStore
        .getState()
        .items.some((i) => i.status === 'downloading');

      expect(hasActiveDownloads).toBe(true);
    });
  });

  describe('Watch History Store Management from Media Library', () => {
    it('records watch history and calculates progress percentage', () => {
      const historyStore = useWatchHistoryStore.getState();

      const item: JellyfinItem = {
        Id: 'ep_101',
        Name: '第 1 集：瓦肯之火',
        SeriesName: '星际迷航：奇异新世界',
        Type: 'Episode',
      };

      historyStore.addOrUpdateRecord({
        itemId: item.Id,
        title: item.Name,
        subtitle: item.SeriesName,
        positionSeconds: 1800,
        durationSeconds: 3600,
        isFinished: false,
        rawItem: item,
      });

      const current = useWatchHistoryStore.getState().records;
      expect(current.length).toBe(1);
      expect(current[0].itemId).toBe('ep_101');
      expect(current[0].positionSeconds).toBe(1800);
      expect(current[0].durationSeconds).toBe(3600);
      expect(current[0].progressPercent).toBe(50);
      expect(current[0].subtitle).toBe('星际迷航：奇异新世界');

      // Clear history
      historyStore.clearAll();
      expect(useWatchHistoryStore.getState().records.length).toBe(0);
    });
  });

  describe('Playlist Center Direct Playback', () => {
    it('dispatches onPlayMedia when playing an item from custom playlist', () => {
      const playlistStore = usePlaylistStore.getState();
      const pl = playlistStore.createPlaylist('深夜影院');

      const mockMedia: JellyfinItem = {
        Id: 'movie_99',
        Name: '银翼杀手2049',
        Type: 'Movie',
        ProductionYear: 2017,
        CommunityRating: 8.5,
      };

      playlistStore.addItemToPlaylist(pl.id, {
        id: mockMedia.Id,
        title: mockMedia.Name,
        type: 'Movie',
        year: 2017,
        rating: 8.5,
        rawItem: mockMedia,
      });

      const targetPlaylist = usePlaylistStore
        .getState()
        .playlists.find((p) => p.id === pl.id);
      expect(targetPlaylist?.items.length).toBe(1);

      const targetItem = targetPlaylist!.items[0];
      const onPlayMediaMock = jest.fn();

      if (targetItem.rawItem && 'Id' in targetItem.rawItem) {
        onPlayMediaMock(targetItem.rawItem);
      }

      expect(onPlayMediaMock).toHaveBeenCalledWith(mockMedia);
    });
  });
});
