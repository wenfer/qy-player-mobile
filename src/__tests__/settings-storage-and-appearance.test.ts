import {
  useSubtitleSettingsStore,
} from '../services/storage/subtitle-settings';
import { useDownloadStore, formatBytes } from '../services/storage/download-store';
import { useLocalMediaStore } from '../services/storage/local-media-store';
import { formatFileSize } from '../services/playback/local-video-helper';
import { useWatchHistoryStore } from '../services/storage/watch-history-store';
import { usePlaylistStore } from '../services/storage/playlist-store';

describe('Settings Storage Dashboard & Subtitle Appearance', () => {
  beforeEach(() => {
    useSubtitleSettingsStore.getState().resetAppearance();
    useDownloadStore.setState({ items: [] });
    useLocalMediaStore.setState({ items: [] });
    useWatchHistoryStore.getState().clearAll();
    usePlaylistStore.setState({ playlists: [] });
  });

  describe('Subtitle Appearance Settings Store', () => {
    it('initializes with cinema standard defaults', () => {
      const state = useSubtitleSettingsStore.getState();
      expect(state.fontSize).toBe(18);
      expect(state.bottomPadding).toBe(24);
      expect(state.opacity).toBe(1.0);
      expect(state.subtitlesFollowVideo).toBe(true);
    });

    it('updates font size, bottom padding, opacity and scaling flag', () => {
      const store = useSubtitleSettingsStore.getState();

      store.setFontSize(26);
      expect(useSubtitleSettingsStore.getState().fontSize).toBe(26);

      store.setBottomPadding(44);
      expect(useSubtitleSettingsStore.getState().bottomPadding).toBe(44);

      store.setOpacity(0.7);
      expect(useSubtitleSettingsStore.getState().opacity).toBe(0.7);

      store.setSubtitlesFollowVideo(false);
      expect(useSubtitleSettingsStore.getState().subtitlesFollowVideo).toBe(false);
    });

    it('resets appearance to defaults when resetAppearance is called', () => {
      const store = useSubtitleSettingsStore.getState();
      store.setFontSize(14);
      store.setBottomPadding(12);
      store.setOpacity(0.85);
      store.setSubtitlesFollowVideo(false);

      expect(useSubtitleSettingsStore.getState().fontSize).toBe(14);

      store.resetAppearance();

      const resetState = useSubtitleSettingsStore.getState();
      expect(resetState.fontSize).toBe(18);
      expect(resetState.bottomPadding).toBe(24);
      expect(resetState.opacity).toBe(1.0);
      expect(resetState.subtitlesFollowVideo).toBe(true);
    });
  });

  describe('Storage Dashboard Aggregation', () => {
    it('aggregates downloaded bytes and formatBytes properly', () => {
      useDownloadStore.setState({
        items: [
          {
            id: 'dl-1',
            title: 'Interstellar',
            status: 'completed',
            progress: 1,
            totalBytes: 1024 * 1024 * 500, // 500 MB
            downloadedBytes: 1024 * 1024 * 500,
            videoUrl: 'https://emby.example.com/stream/1',
            localUri: 'file:///var/mobile/dl-1.mp4',
            createdAt: Date.now(),
          },
          {
            id: 'dl-2',
            title: 'Oppenheimer',
            status: 'downloading',
            progress: 0.5,
            totalBytes: 1024 * 1024 * 1024 * 2, // 2 GB
            downloadedBytes: 1024 * 1024 * 1024, // 1 GB
            videoUrl: 'https://emby.example.com/stream/2',
            localUri: 'file:///var/mobile/dl-2.mp4',
            createdAt: Date.now(),
          },
        ],
      });

      const totalDownloaded = useDownloadStore.getState().getTotalDownloadedBytes();
      // Completed item has 500MB, downloading item has 1GB downloaded
      expect(totalDownloaded).toBe(1024 * 1024 * 500 + 1024 * 1024 * 1024);
      expect(formatBytes(totalDownloaded)).toBe('1.5 GB');
    });

    it('aggregates local media items and formats file sizes', () => {
      useLocalMediaStore.getState().addLocalMedia({
        id: 'local-1',
        uri: 'file:///path/to/movie.mkv',
        name: 'Dune Part Two 2024.mkv',
        title: 'Dune Part Two',
        year: 2024,
        size: 1024 * 1024 * 800, // 800 MB
        mimeType: 'video/x-matroska',
        extension: 'mkv',
        importedAt: Date.now(),
      });

      const localVideos = useLocalMediaStore.getState().items;
      expect(localVideos).toHaveLength(1);
      expect(formatFileSize(localVideos[0].size)).toBe('800.0 MB');
    });

    it('tracks watch history records and custom playlists counts accurately', () => {
      useWatchHistoryStore.getState().addOrUpdateRecord({
        itemId: 'm-101',
        title: 'Blade Runner 2049',
        positionSeconds: 3600,
        durationSeconds: 9800,
        isFinished: false,
      });

      expect(useWatchHistoryStore.getState().records).toHaveLength(1);

      const playlistStore = usePlaylistStore.getState();
      playlistStore.createPlaylist('科幻必看榜', '精选影史经典');
      expect(usePlaylistStore.getState().playlists).toHaveLength(1);
    });
  });
});
