import {
  useWatchHistoryStore,
  WatchHistoryStorageService,
  formatRelativeWatchTime,
  calculateWatchHistoryAnalytics,
  WatchHistoryRecord,
} from '../services/storage/watch-history-store';

describe('Watch History Store & Service', () => {
  beforeEach(() => {
    useWatchHistoryStore.getState().clearAll();
  });

  describe('formatRelativeWatchTime helper', () => {
    it('returns 刚刚 for less than 60 seconds ago', () => {
      const now = Date.now();
      expect(formatRelativeWatchTime(now - 10000)).toBe('刚刚');
      expect(formatRelativeWatchTime(now)).toBe('刚刚');
    });

    it('returns X分钟前 for minutes ago', () => {
      const now = Date.now();
      expect(formatRelativeWatchTime(now - 5 * 60 * 1000)).toBe('5分钟前');
      expect(formatRelativeWatchTime(now - 45 * 60 * 1000)).toBe('45分钟前');
    });

    it('returns X小时前 for hours ago', () => {
      const now = Date.now();
      expect(formatRelativeWatchTime(now - 3 * 3600 * 1000)).toBe('3小时前');
    });
  });

  describe('Store Operations', () => {
    it('starts with an empty history list', () => {
      expect(useWatchHistoryStore.getState().records).toEqual([]);
    });

    it('adds a new watch record with accurate progress percentage', () => {
      const store = useWatchHistoryStore.getState();

      store.addOrUpdateRecord({
        itemId: 'movie_1',
        title: '奥本海默',
        positionSeconds: 5400, // 90 min
        durationSeconds: 10800, // 180 min
        isFinished: false,
      });

      const records = useWatchHistoryStore.getState().records;
      expect(records.length).toBe(1);
      expect(records[0].itemId).toBe('movie_1');
      expect(records[0].title).toBe('奥本海默');
      expect(records[0].progressPercent).toBe(50);
      expect(records[0].isFinished).toBe(false);
      expect(records[0].updatedAt).toBeGreaterThan(0);
    });

    it('deduplicates by itemId and moves latest watched item to top', () => {
      const store = useWatchHistoryStore.getState();

      store.addOrUpdateRecord({
        itemId: 'movie_1',
        title: '奥本海默',
        positionSeconds: 1000,
        durationSeconds: 10000,
        isFinished: false,
      });

      store.addOrUpdateRecord({
        itemId: 'movie_2',
        title: '星际穿越',
        positionSeconds: 2000,
        durationSeconds: 10000,
        isFinished: false,
      });

      let records = useWatchHistoryStore.getState().records;
      expect(records.length).toBe(2);
      expect(records[0].itemId).toBe('movie_2');
      expect(records[1].itemId).toBe('movie_1');

      // Update movie_1 again
      store.addOrUpdateRecord({
        itemId: 'movie_1',
        title: '奥本海默',
        positionSeconds: 5000,
        durationSeconds: 10000,
        isFinished: false,
      });

      records = useWatchHistoryStore.getState().records;
      expect(records.length).toBe(2);
      expect(records[0].itemId).toBe('movie_1'); // Now on top!
      expect(records[0].progressPercent).toBe(50);
      expect(records[1].itemId).toBe('movie_2');
    });

    it('removes a record by itemId', () => {
      const store = useWatchHistoryStore.getState();

      store.addOrUpdateRecord({
        itemId: 'movie_1',
        title: '奥本海默',
        positionSeconds: 1000,
        durationSeconds: 10000,
        isFinished: false,
      });

      store.removeRecord('movie_1');
      expect(useWatchHistoryStore.getState().records).toEqual([]);
      expect(WatchHistoryStorageService.getRecords()).toEqual([]);
    });

    it('clears all history records', () => {
      const store = useWatchHistoryStore.getState();

      store.addOrUpdateRecord({
        itemId: 'movie_1',
        title: '奥本海默',
        positionSeconds: 1000,
        durationSeconds: 10000,
        isFinished: false,
      });

      store.addOrUpdateRecord({
        itemId: 'movie_2',
        title: '星际穿越',
        positionSeconds: 2000,
        durationSeconds: 10000,
        isFinished: false,
      });

      expect(useWatchHistoryStore.getState().records.length).toBe(2);

      store.clearAll();
      expect(useWatchHistoryStore.getState().records).toEqual([]);
      expect(WatchHistoryStorageService.getRecords()).toEqual([]);
    });
  });

  describe('calculateWatchHistoryAnalytics helper', () => {
    it('returns zeroes for empty records array', () => {
      const stats = calculateWatchHistoryAnalytics([]);
      expect(stats.totalRecordsCount).toBe(0);
      expect(stats.totalSecondsWatched).toBe(0);
      expect(stats.totalHoursWatched).toBe('0.0');
      expect(stats.completedCount).toBe(0);
      expect(stats.uncompletedCount).toBe(0);
      expect(stats.moviesCount).toBe(0);
      expect(stats.seriesCount).toBe(0);
      expect(stats.completionRatePercent).toBe(0);
    });

    it('calculates accurate aggregate watch statistics for mixed media', () => {
      const records: WatchHistoryRecord[] = [
        {
          id: '1',
          itemId: '1',
          title: '盗梦空间',
          type: 'Movie',
          positionSeconds: 7200, // 2 hours
          durationSeconds: 7200,
          progressPercent: 100,
          isFinished: true,
          updatedAt: Date.now(),
        },
        {
          id: '2',
          itemId: '2',
          title: '星际穿越',
          type: 'Movie',
          positionSeconds: 5400, // 1.5 hours
          durationSeconds: 10800,
          progressPercent: 50,
          isFinished: false,
          updatedAt: Date.now(),
        },
        {
          id: '3',
          itemId: '3',
          title: '绝命毒师 S1E1',
          type: 'Episode',
          positionSeconds: 3000,
          durationSeconds: 3000,
          progressPercent: 100,
          isFinished: true,
          updatedAt: Date.now(),
        },
        {
          id: '4',
          itemId: '4',
          title: '绝命毒师 S1E2',
          type: 'Episode',
          positionSeconds: 1800,
          durationSeconds: 3000,
          progressPercent: 60,
          isFinished: false,
          updatedAt: Date.now(),
        },
      ];

      const stats = calculateWatchHistoryAnalytics(records);
      expect(stats.totalRecordsCount).toBe(4);
      expect(stats.totalSecondsWatched).toBe(7200 + 5400 + 3000 + 1800); // 17400 seconds = 4.833 hours -> 4.8
      expect(stats.totalHoursWatched).toBe('4.8');
      expect(stats.completedCount).toBe(2);
      expect(stats.uncompletedCount).toBe(2);
      expect(stats.moviesCount).toBe(2);
      expect(stats.seriesCount).toBe(2);
      expect(stats.completionRatePercent).toBe(50); // 2/4 = 50%
    });

    it('treats progressPercent >= 90 as completed', () => {
      const records: WatchHistoryRecord[] = [
        {
          id: '1',
          itemId: '1',
          title: '泰坦尼克号',
          type: 'Movie',
          positionSeconds: 10000,
          durationSeconds: 10500,
          progressPercent: 95,
          isFinished: false, // not flagged isFinished, but >= 90%
          updatedAt: Date.now(),
        },
      ];

      const stats = calculateWatchHistoryAnalytics(records);
      expect(stats.completedCount).toBe(1);
      expect(stats.uncompletedCount).toBe(0);
      expect(stats.completionRatePercent).toBe(100);
    });
  });
});
