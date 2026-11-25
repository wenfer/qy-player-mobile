import {
  useBookmarkStore,
  formatBookmarkTime,
} from '../services/storage/bookmark-store';

describe('Playback Bookmarks Engine and Formatting', () => {
  beforeEach(() => {
    useBookmarkStore.getState().clearItemBookmarks('movie-101');
    useBookmarkStore.getState().clearItemBookmarks('movie-202');
  });

  describe('formatBookmarkTime', () => {
    it('formats MM:SS correctly', () => {
      expect(formatBookmarkTime(0)).toBe('00:00');
      expect(formatBookmarkTime(9)).toBe('00:09');
      expect(formatBookmarkTime(59)).toBe('00:59');
      expect(formatBookmarkTime(60)).toBe('01:00');
      expect(formatBookmarkTime(125)).toBe('02:05');
      expect(formatBookmarkTime(599)).toBe('09:59');
    });

    it('formats HH:MM:SS correctly', () => {
      expect(formatBookmarkTime(3600)).toBe('01:00:00');
      expect(formatBookmarkTime(3665)).toBe('01:01:05');
      expect(formatBookmarkTime(7325)).toBe('02:02:05');
    });

    it('handles negative or invalid values gracefully', () => {
      expect(formatBookmarkTime(-10)).toBe('00:00');
    });
  });

  describe('useBookmarkStore', () => {
    it('adds and retrieves bookmarks sorted by time', () => {
      const store = useBookmarkStore.getState();

      store.addBookmark('movie-101', '流浪地球2', 120.5, '太空电梯长镜头');
      store.addBookmark('movie-101', '流浪地球2', 45.0, '开场核爆测试');
      store.addBookmark('movie-101', '流浪地球2', 3600.0, '点火相撞');

      const items = useBookmarkStore.getState().getBookmarks('movie-101');
      expect(items.length).toBe(3);
      // Verify chronological sort
      expect(items[0].timeSeconds).toBe(45.0);
      expect(items[0].note).toBe('开场核爆测试');
      expect(items[1].timeSeconds).toBe(120.5);
      expect(items[1].note).toBe('太空电梯长镜头');
      expect(items[2].timeSeconds).toBe(3600.0);
      expect(items[2].note).toBe('点火相撞');
    });

    it('generates a default note when note is omitted', () => {
      const store = useBookmarkStore.getState();
      const bm = store.addBookmark('movie-101', '阿凡达', 90.0);

      expect(bm.note).toBe('精彩片段 (01:30)');
      expect(bm.timeSeconds).toBe(90.0);
      expect(bm.itemId).toBe('movie-101');
    });

    it('updates bookmark if another is added at virtually the same timestamp (< 0.8s)', () => {
      const store = useBookmarkStore.getState();
      store.addBookmark('movie-101', '黑客帝国', 50.0, '躲子弹');
      store.addBookmark('movie-101', '黑客帝国', 50.3, '躲子弹微调');

      const items = useBookmarkStore.getState().getBookmarks('movie-101');
      expect(items.length).toBe(1);
      expect(items[0].note).toBe('躲子弹微调');
      expect(items[0].timeSeconds).toBe(50.3);
    });

    it('removes a single bookmark by id', () => {
      const store = useBookmarkStore.getState();
      const b1 = store.addBookmark('movie-101', '星际穿越', 100, '穿越虫洞');
      const b2 = store.addBookmark('movie-101', '星际穿越', 200, '巨浪星球');

      expect(useBookmarkStore.getState().getBookmarks('movie-101').length).toBe(2);

      useBookmarkStore.getState().removeBookmark('movie-101', b1.id);

      const remaining = useBookmarkStore.getState().getBookmarks('movie-101');
      expect(remaining.length).toBe(1);
      expect(remaining[0].id).toBe(b2.id);
    });

    it('clears all bookmarks for a specific item', () => {
      const store = useBookmarkStore.getState();
      store.addBookmark('movie-101', '教父', 10);
      store.addBookmark('movie-202', '肖申克的救赎', 20);

      useBookmarkStore.getState().clearItemBookmarks('movie-101');

      expect(useBookmarkStore.getState().getBookmarks('movie-101').length).toBe(0);
      expect(useBookmarkStore.getState().getBookmarks('movie-202').length).toBe(1);
    });
  });
});
