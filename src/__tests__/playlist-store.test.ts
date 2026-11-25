import {
  usePlaylistStore,
  PlaylistStorageService,
  DEFAULT_WATCHLIST_ID,
  PLAYLISTS_STORAGE_KEY,
  PlaylistItem,
} from '../services/storage/playlist-store';
import { storageService } from '../services/storage/storage-service';

describe('Custom Playlists & Watchlist Architecture', () => {
  beforeEach(() => {
    storageService.preferences.delete(PLAYLISTS_STORAGE_KEY);
    // Re-initialize store with default watchlist
    const initial = PlaylistStorageService.getPlaylists();
    usePlaylistStore.setState({ playlists: initial });
  });

  it('initializes with default "我的想看清单" watchlist', () => {
    const playlists = usePlaylistStore.getState().playlists;
    expect(playlists.length).toBeGreaterThanOrEqual(1);

    const defaultWatchlist = playlists.find((p) => p.id === DEFAULT_WATCHLIST_ID);
    expect(defaultWatchlist).toBeDefined();
    expect(defaultWatchlist?.name).toBe('我的想看清单');
    expect(defaultWatchlist?.isDefault).toBe(true);
    expect(defaultWatchlist?.items).toEqual([]);
  });

  it('creates a custom playlist with unique ID and trimmed name', () => {
    const store = usePlaylistStore.getState();
    const created = store.createPlaylist(' 漫威电影宇宙宇宙 ', '按上映顺序排列');

    expect(created.id).toMatch(/^pl_\d+_/);
    expect(created.name).toBe('漫威电影宇宙宇宙');
    expect(created.description).toBe('按上映顺序排列');
    expect(created.items).toEqual([]);

    const currentList = usePlaylistStore.getState().playlists;
    expect(currentList.some((p) => p.id === created.id)).toBe(true);
  });

  it('adds items to playlist and sets coverUrl automatically', () => {
    const store = usePlaylistStore.getState();
    const created = store.createPlaylist('科幻精选');

    const item1: Omit<PlaylistItem, 'addedAt'> = {
      id: 'movie_001',
      title: '星际穿越',
      posterUrl: 'https://img.emby.test/001.jpg',
      type: 'Movie',
      year: 2014,
      rating: 9.3,
    };

    const added = store.addItemToPlaylist(created.id, item1);
    expect(added).toBe(true);

    const updated = usePlaylistStore.getState().getPlaylist(created.id);
    expect(updated?.items.length).toBe(1);
    expect(updated?.items[0].title).toBe('星际穿越');
    expect(updated?.coverUrl).toBe('https://img.emby.test/001.jpg');

    // Duplicate addition should be prevented
    const duplicateAdd = store.addItemToPlaylist(created.id, item1);
    expect(duplicateAdd).toBe(false);
    expect(usePlaylistStore.getState().getPlaylist(created.id)?.items.length).toBe(1);
  });

  it('removes item from playlist and updates coverUrl', () => {
    const store = usePlaylistStore.getState();
    const created = store.createPlaylist('动作大片');

    store.addItemToPlaylist(created.id, {
      id: 'm1',
      title: '速度与激情',
      posterUrl: 'https://img.test/m1.jpg',
      type: 'Movie',
    });
    store.addItemToPlaylist(created.id, {
      id: 'm2',
      title: '谍中谍',
      posterUrl: 'https://img.test/m2.jpg',
      type: 'Movie',
    });

    let current = usePlaylistStore.getState().getPlaylist(created.id);
    expect(current?.items.length).toBe(2);

    // Remove m2
    store.removeItemFromPlaylist(created.id, 'm2');
    current = usePlaylistStore.getState().getPlaylist(created.id);
    expect(current?.items.length).toBe(1);
    expect(current?.items[0].id).toBe('m1');

    // Remove m1
    store.removeItemFromPlaylist(created.id, 'm1');
    current = usePlaylistStore.getState().getPlaylist(created.id);
    expect(current?.items.length).toBe(0);
    expect(current?.coverUrl).toBeUndefined();
  });

  it('reorders playlist items', () => {
    const store = usePlaylistStore.getState();
    const created = store.createPlaylist('排序测试');

    store.addItemToPlaylist(created.id, { id: 'a', title: 'A', type: 'Movie' });
    store.addItemToPlaylist(created.id, { id: 'b', title: 'B', type: 'Movie' });
    store.addItemToPlaylist(created.id, { id: 'c', title: 'C', type: 'Movie' });

    // Initial order: c, b, a (new items prepended)
    let items = usePlaylistStore.getState().getPlaylist(created.id)!.items.map((it) => it.id);
    expect(items).toEqual(['c', 'b', 'a']);

    // Move index 0 ('c') to index 2
    store.reorderItems(created.id, 0, 2);
    items = usePlaylistStore.getState().getPlaylist(created.id)!.items.map((it) => it.id);
    expect(items).toEqual(['b', 'a', 'c']);

    // Invalid index should be safe
    store.reorderItems(created.id, -1, 5);
    items = usePlaylistStore.getState().getPlaylist(created.id)!.items.map((it) => it.id);
    expect(items).toEqual(['b', 'a', 'c']);
  });

  it('renames playlist and updates description', () => {
    const store = usePlaylistStore.getState();
    const created = store.createPlaylist('旧名字');

    store.renamePlaylist(created.id, '新名字', '更新后的描述');

    const updated = usePlaylistStore.getState().getPlaylist(created.id);
    expect(updated?.name).toBe('新名字');
    expect(updated?.description).toBe('更新后的描述');
  });

  it('prevents deleting default watchlist, allows deleting custom playlists', () => {
    const store = usePlaylistStore.getState();

    // Try deleting default watchlist
    const deleteDefault = store.deletePlaylist(DEFAULT_WATCHLIST_ID);
    expect(deleteDefault).toBe(false);
    expect(usePlaylistStore.getState().getPlaylist(DEFAULT_WATCHLIST_ID)).toBeDefined();

    // Create and delete custom playlist
    const custom = store.createPlaylist('可删除片单');
    const deleteCustom = store.deletePlaylist(custom.id);
    expect(deleteCustom).toBe(true);
    expect(usePlaylistStore.getState().getPlaylist(custom.id)).toBeUndefined();
  });

  it('clears all items in a playlist', () => {
    const store = usePlaylistStore.getState();
    store.addItemToPlaylist(DEFAULT_WATCHLIST_ID, { id: 'x1', title: 'X1', type: 'Movie' });
    store.addItemToPlaylist(DEFAULT_WATCHLIST_ID, { id: 'x2', title: 'X2', type: 'Movie' });

    expect(usePlaylistStore.getState().getPlaylist(DEFAULT_WATCHLIST_ID)?.items.length).toBe(2);

    store.clearPlaylist(DEFAULT_WATCHLIST_ID);
    expect(usePlaylistStore.getState().getPlaylist(DEFAULT_WATCHLIST_ID)?.items.length).toBe(0);
  });

  it('identifies which playlists contain a specific item', () => {
    const store = usePlaylistStore.getState();
    const pl1 = store.createPlaylist('片单1');
    const pl2 = store.createPlaylist('片单2');

    store.addItemToPlaylist(pl1.id, { id: 'shared_item', title: '共享影片', type: 'Movie' });
    store.addItemToPlaylist(DEFAULT_WATCHLIST_ID, { id: 'shared_item', title: '共享影片', type: 'Movie' });

    expect(store.isItemInPlaylist(pl1.id, 'shared_item')).toBe(true);
    expect(store.isItemInPlaylist(pl2.id, 'shared_item')).toBe(false);

    const containing = store.getPlaylistsContainingItem('shared_item');
    expect(containing).toContain(pl1.id);
    expect(containing).toContain(DEFAULT_WATCHLIST_ID);
    expect(containing).not.toContain(pl2.id);
  });

  it('persists changes to storageService preferences and restores across restarts', () => {
    const store = usePlaylistStore.getState();
    const created = store.createPlaylist('持久化测试片单', '测试数据');
    store.addItemToPlaylist(created.id, {
      id: 'p_movie',
      title: '阿凡达',
      type: 'Movie',
      year: 2009,
    });

    // Verify storage has raw json string
    const raw = storageService.preferences.getString(PLAYLISTS_STORAGE_KEY);
    expect(raw).toBeTruthy();
    const parsed = JSON.parse(raw!);
    expect(Array.isArray(parsed)).toBe(true);
    expect(parsed.some((p: any) => p.name === '持久化测试片单')).toBe(true);

    // Re-read via PlaylistStorageService
    const restored = PlaylistStorageService.getPlaylists();
    const found = restored.find((p) => p.id === created.id);
    expect(found).toBeDefined();
    expect(found?.items.length).toBe(1);
    expect(found?.items[0].title).toBe('阿凡达');
  });
});
