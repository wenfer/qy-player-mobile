import {
  useDownloadStore,
  DownloadStorageService,
  buildSafeDownloadFilename,
  formatBytes,
  DownloadItem,
} from '../services/storage/download-store';
import { JellyfinItem } from '../services/api/jellyfin-client';
import * as FileSystem from 'expo-file-system/legacy';

describe('Offline Download & Cache Manager', () => {
  const sampleMovie: JellyfinItem = {
    Id: 'movie_oppenheimer',
    Name: '奥本海默',
    Type: 'Movie',
    RunTimeTicks: 108000000000,
  };

  const sampleEpisode: JellyfinItem = {
    Id: 'episode_shogun_e1',
    Name: '第1集：异乡之客',
    SeriesName: '幕府将军',
    Type: 'Episode',
    ParentIndexNumber: 1,
    IndexNumber: 1,
  };

  beforeEach(async () => {
    // Clear storage before each test
    DownloadStorageService.saveDownloads([]);
    useDownloadStore.setState({ items: [] });
    jest.clearAllMocks();
  });

  describe('formatBytes helper', () => {
    it('formats various byte sizes accurately', () => {
      expect(formatBytes(0)).toBe('0 B');
      expect(formatBytes(1024)).toBe('1 KB');
      expect(formatBytes(1048576)).toBe('1 MB');
      expect(formatBytes(1073741824)).toBe('1 GB');
      expect(formatBytes(5368709120)).toBe('5 GB');
    });

    it('handles negative or invalid values gracefully', () => {
      expect(formatBytes(-100)).toBe('0 B');
      expect(formatBytes(NaN)).toBe('0 B');
    });
  });

  describe('DownloadStorageService persistence', () => {
    it('saves and restores download items correctly', () => {
      const mockList: DownloadItem[] = [
        {
          id: 'test_1',
          title: '测试电影',
          videoUrl: 'https://example.com/video.mp4',
          localUri: 'file:///mock/documents/offline_media/test_1.mp4',
          totalBytes: 500000000,
          downloadedBytes: 500000000,
          progress: 1,
          status: 'completed',
          createdAt: Date.now(),
        },
      ];

      DownloadStorageService.saveDownloads(mockList);
      const restored = DownloadStorageService.getDownloads();
      expect(restored).toHaveLength(1);
      expect(restored[0].id).toBe('test_1');
      expect(restored[0].status).toBe('completed');
    });
  });

  describe('useDownloadStore operations', () => {
    it('adds and executes a download task to completion', async () => {
      const store = useDownloadStore.getState();

      await store.addDownload(sampleMovie, 'https://example.com/stream/oppenheimer.mp4');

      const items = useDownloadStore.getState().items;
      expect(items).toHaveLength(1);
      expect(items[0].id).toBe('movie_oppenheimer');
      expect(items[0].title).toBe('奥本海默');
      expect(items[0].status).toBe('completed');
      expect(items[0].progress).toBe(1);
      expect(items[0].localUri).toBeDefined();

      expect(useDownloadStore.getState().isItemDownloaded('movie_oppenheimer')).toBe(true);
    });

    it('formats series episode titles and season numbers properly', async () => {
      const store = useDownloadStore.getState();

      await store.addDownload(sampleEpisode, 'https://example.com/stream/shogun.mp4');

      const item = useDownloadStore.getState().getItemDownload('episode_shogun_e1');
      expect(item).toBeDefined();
      expect(item?.seriesName).toBe('幕府将军');
      expect(item?.seasonEpisode).toBe('S1 E1 · 第1集：异乡之客');
    });

    it('supports pausing and resuming downloads', async () => {
      const store = useDownloadStore.getState();

      // Seed an active downloading item
      const downloadingItem: DownloadItem = {
        id: 'downloading_item',
        title: '下载中电影',
        videoUrl: 'https://example.com/video.mp4',
        localUri: 'file:///mock/documents/offline_media/downloading_item.mp4',
        totalBytes: 100000000,
        downloadedBytes: 30000000,
        progress: 0.3,
        status: 'downloading',
        createdAt: Date.now(),
      };
      useDownloadStore.setState({ items: [downloadingItem] });

      await store.pauseDownload('downloading_item');
      expect(useDownloadStore.getState().items[0].status).toBe('paused');

      await store.resumeDownload('downloading_item');
      expect(useDownloadStore.getState().items[0].status).toBe('completed');
    });

    it('removes download and deletes local file on disk', async () => {
      const store = useDownloadStore.getState();

      await store.addDownload(sampleMovie, 'https://example.com/stream/oppenheimer.mp4');
      expect(useDownloadStore.getState().items).toHaveLength(1);

      await store.removeDownload('movie_oppenheimer');
      expect(useDownloadStore.getState().items).toHaveLength(0);
      expect(FileSystem.deleteAsync).toHaveBeenCalled();
    });

    it('clears all completed downloads while preserving pending ones', async () => {
      const store = useDownloadStore.getState();

      const items: DownloadItem[] = [
        {
          id: 'comp_1',
          title: '已完成1',
          videoUrl: 'https://example.com/1.mp4',
          localUri: 'file:///mock/1.mp4',
          totalBytes: 1000,
          downloadedBytes: 1000,
          progress: 1,
          status: 'completed',
          createdAt: Date.now(),
        },
        {
          id: 'pause_1',
          title: '暂停中1',
          videoUrl: 'https://example.com/2.mp4',
          totalBytes: 2000,
          downloadedBytes: 500,
          progress: 0.25,
          status: 'paused',
          createdAt: Date.now(),
        },
      ];
      useDownloadStore.setState({ items });

      await store.clearAllCompleted();

      const remaining = useDownloadStore.getState().items;
      expect(remaining).toHaveLength(1);
      expect(remaining[0].id).toBe('pause_1');
    });

    it('calculates total downloaded storage bytes', () => {
      const items: DownloadItem[] = [
        {
          id: 'item_1',
          title: '电影1',
          videoUrl: 'https://example.com/1.mp4',
          totalBytes: 500000000, // 500MB
          downloadedBytes: 500000000,
          progress: 1,
          status: 'completed',
          createdAt: Date.now(),
        },
        {
          id: 'item_2',
          title: '电影2',
          videoUrl: 'https://example.com/2.mp4',
          totalBytes: 300000000, // 300MB
          downloadedBytes: 300000000,
          progress: 1,
          status: 'completed',
          createdAt: Date.now(),
        },
      ];
      useDownloadStore.setState({ items });

      const total = useDownloadStore.getState().getTotalDownloadedBytes();
      expect(total).toBe(800000000);
    });

    it('pauses all active downloading tasks via pauseAll', async () => {
      const store = useDownloadStore.getState();
      const items: DownloadItem[] = [
        {
          id: 'dl_1',
          title: '任务1',
          videoUrl: 'https://example.com/1.mp4',
          totalBytes: 1000,
          downloadedBytes: 200,
          progress: 0.2,
          status: 'downloading',
          createdAt: Date.now(),
        },
        {
          id: 'dl_2',
          title: '任务2',
          videoUrl: 'https://example.com/2.mp4',
          totalBytes: 2000,
          downloadedBytes: 400,
          progress: 0.2,
          status: 'downloading',
          createdAt: Date.now(),
        },
      ];
      useDownloadStore.setState({ items });

      await store.pauseAll();

      const updated = useDownloadStore.getState().items;
      expect(updated[0].status).toBe('paused');
      expect(updated[1].status).toBe('paused');
    });

    it('reorders queue priority using moveQueueItem up and down', () => {
      const store = useDownloadStore.getState();
      const items: DownloadItem[] = [
        {
          id: 'task_a',
          title: '第一顺位',
          videoUrl: 'https://example.com/a.mp4',
          totalBytes: 1000,
          downloadedBytes: 0,
          progress: 0,
          status: 'paused',
          createdAt: Date.now(),
        },
        {
          id: 'task_b',
          title: '第二顺位',
          videoUrl: 'https://example.com/b.mp4',
          totalBytes: 1000,
          downloadedBytes: 0,
          progress: 0,
          status: 'paused',
          createdAt: Date.now(),
        },
        {
          id: 'task_c',
          title: '第三顺位',
          videoUrl: 'https://example.com/c.mp4',
          totalBytes: 1000,
          downloadedBytes: 0,
          progress: 0,
          status: 'paused',
          createdAt: Date.now(),
        },
      ];
      useDownloadStore.setState({ items });

      // Move task_b up to first place
      store.moveQueueItem('task_b', 'up');
      expect(useDownloadStore.getState().items.map((i) => i.id)).toEqual([
        'task_b',
        'task_a',
        'task_c',
      ]);

      // Move task_b down back to second place
      store.moveQueueItem('task_b', 'down');
      expect(useDownloadStore.getState().items.map((i) => i.id)).toEqual([
        'task_a',
        'task_b',
        'task_c',
      ]);
    });

    it('generates collision-free filenames for Chinese WebDAV/OpenList paths while preserving ASCII IDs', () => {
      expect(buildSafeDownloadFilename('movie_oppenheimer')).toBe('movie_oppenheimer.mp4');

      const name1 = buildSafeDownloadFilename('wd_1:/电影/流浪地球.mkv');
      const name2 = buildSafeDownloadFilename('wd_1:/电影/满江红.mkv');
      expect(name1).not.toBe(name2);
      expect(name1.endsWith('.mp4')).toBe(true);
      expect(name2.endsWith('.mp4')).toBe(true);
    });

    it('throttles DownloadStorageService.saveDownloads writes during rapid progress ticks', async () => {
      const saveSpy = jest.spyOn(DownloadStorageService, 'saveDownloads');
      let capturedCallback: ((data: { totalBytesExpectedToWrite: number; totalBytesWritten: number }) => void) | undefined;
      jest.spyOn(FileSystem, 'createDownloadResumable').mockImplementationOnce(
        ((_url: string, _uri: string, _opts: unknown, cb: typeof capturedCallback) => {
          capturedCallback = cb;
          return {
            downloadAsync: async () => {
              for (let i = 1; i <= 10; i++) {
                capturedCallback?.({
                  totalBytesExpectedToWrite: 1000,
                  totalBytesWritten: i * 100,
                });
              }
              return { uri: 'file:///mock/documents/offline_media/throttle_test.mp4' };
            },
            pauseAsync: async () => {},
            resumeAsync: async () => ({ uri: 'file:///mock/documents/offline_media/throttle_test.mp4' }),
          };
        }) as unknown as typeof FileSystem.createDownloadResumable
      );

      await useDownloadStore.getState().addDownload(
        { Id: 'throttle_test', Name: 'Throttle Test', Type: 'Movie' },
        'https://example.com/stream/throttle.mp4'
      );

      // Initial downloading persist + at most 1 throttled progress persist + final completed persist
      expect(saveSpy.mock.calls.length).toBeLessThanOrEqual(3);
      saveSpy.mockRestore();
    });
  });
});
