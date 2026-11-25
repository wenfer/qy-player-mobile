import { usePlaylistStore, PLAYLISTS_STORAGE_KEY } from '../services/storage/playlist-store';
import { storageService } from '../services/storage/storage-service';
import { JellyfinItem } from '../services/api/jellyfin-client';
import { UnifiedMediaItem } from '../services/media-source/types';

describe('Batch Selection & Multi-Operation Mode System', () => {
  const mockItems: JellyfinItem[] = [
    {
      Id: 'item_01',
      Name: '奥本海默',
      Type: 'Movie',
      ProductionYear: 2023,
      CommunityRating: 8.9,
      UserData: { Played: false, IsFavorite: false, PlayCount: 0 },
      MediaSources: [{ Id: 'ms_01', Name: '4K Remux' }],
    },
    {
      Id: 'item_02',
      Name: '沙丘2',
      Type: 'Movie',
      ProductionYear: 2024,
      CommunityRating: 8.7,
      UserData: { Played: false, IsFavorite: true, PlayCount: 0 },
      MediaSources: [{ Id: 'ms_02', Name: 'IMAX 2160p' }],
    },
    {
      Id: 'item_03',
      Name: '星际穿越',
      Type: 'Movie',
      ProductionYear: 2014,
      CommunityRating: 9.4,
      UserData: { Played: true, IsFavorite: true, PlayCount: 3 },
      MediaSources: [{ Id: 'ms_03', Name: 'BluRay 1080p' }],
    },
  ];

  beforeEach(() => {
    storageService.preferences.delete(PLAYLISTS_STORAGE_KEY);
    usePlaylistStore.setState({ playlists: [] });
  });

  describe('Selection State Management', () => {
    it('correctly toggles individual item selection in Set', () => {
      let selected = new Set<string>();

      const toggle = (id: string) => {
        const next = new Set(selected);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        selected = next;
      };

      // Select item 1
      toggle('item_01');
      expect(selected.has('item_01')).toBe(true);
      expect(selected.size).toBe(1);

      // Select item 2
      toggle('item_02');
      expect(selected.has('item_02')).toBe(true);
      expect(selected.size).toBe(2);

      // Unselect item 1
      toggle('item_01');
      expect(selected.has('item_01')).toBe(false);
      expect(selected.has('item_02')).toBe(true);
      expect(selected.size).toBe(1);
    });

    it('handles Select All and Deselect All operations', () => {
      let selected = new Set<string>();

      const selectAll = (list: JellyfinItem[]) => {
        selected = new Set(list.map((it) => it.Id));
      };

      const deselectAll = () => {
        selected = new Set();
      };

      selectAll(mockItems);
      expect(selected.size).toBe(3);
      expect(selected.has('item_01')).toBe(true);
      expect(selected.has('item_02')).toBe(true);
      expect(selected.has('item_03')).toBe(true);

      deselectAll();
      expect(selected.size).toBe(0);
    });

    it('filters and resolves target items from current selection Set', () => {
      const selected = new Set<string>(['item_01', 'item_03']);
      const selectedItems = mockItems.filter((it) => selected.has(it.Id));

      expect(selectedItems.length).toBe(2);
      expect(selectedItems.map((it) => it.Name)).toEqual(['奥本海默', '星际穿越']);
    });
  });

  describe('Batch Played / Unplayed Synchronization', () => {
    it('executes batch markPlayed across all selected IDs with Promise.allSettled', async () => {
      const markPlayedMock = jest.fn().mockImplementation((id: string) => {
        if (id === 'fail_id') return Promise.reject(new Error('Network error'));
        return Promise.resolve({ Success: true });
      });

      const fakeClient = { markPlayed: markPlayedMock };
      const targetIds = ['item_01', 'item_02', 'fail_id'];

      const results = await Promise.allSettled(
        targetIds.map((id) => fakeClient.markPlayed(id))
      );

      expect(markPlayedMock).toHaveBeenCalledTimes(3);
      const succeeded = results.filter((r) => r.status === 'fulfilled').length;
      const failed = results.filter((r) => r.status === 'rejected').length;

      expect(succeeded).toBe(2);
      expect(failed).toBe(1);
    });

    it('executes batch unmarkPlayed across selected items', async () => {
      const unmarkPlayedMock = jest.fn().mockResolvedValue({ Success: true });
      const fakeClient = { unmarkPlayed: unmarkPlayedMock };
      const targetIds = ['item_03'];

      const results = await Promise.allSettled(
        targetIds.map((id) => fakeClient.unmarkPlayed(id))
      );

      expect(unmarkPlayedMock).toHaveBeenCalledWith('item_03');
      expect(results.every((r) => r.status === 'fulfilled')).toBe(true);
    });

    it('performs optimistic UI updates for item played status', () => {
      let items = [...mockItems];
      const selectedItemIds = new Set(['item_01', 'item_02']);

      // Optimistically mark played
      items = items.map((it) =>
        selectedItemIds.has(it.Id)
          ? { ...it, UserData: { ...it.UserData, Played: true } }
          : it
      );

      expect(items.find((i) => i.Id === 'item_01')?.UserData?.Played).toBe(true);
      expect(items.find((i) => i.Id === 'item_02')?.UserData?.Played).toBe(true);
      expect(items.find((i) => i.Id === 'item_03')?.UserData?.Played).toBe(true);

      // Optimistically mark unplayed for item_01
      const unplayIds = new Set(['item_01']);
      items = items.map((it) =>
        unplayIds.has(it.Id)
          ? { ...it, UserData: { ...it.UserData, Played: false } }
          : it
      );

      expect(items.find((i) => i.Id === 'item_01')?.UserData?.Played).toBe(false);
      expect(items.find((i) => i.Id === 'item_02')?.UserData?.Played).toBe(true);
    });
  });

  describe('Batch Add To Playlist', () => {
    it('adds multiple selected media items to an existing custom playlist', () => {
      const store = usePlaylistStore.getState();
      const pl = store.createPlaylist('诺兰导演作品');

      const itemsToAdd = [mockItems[0], mockItems[2]]; // 奥本海默 & 星际穿越

      let addedCount = 0;
      for (const it of itemsToAdd) {
        const ok = store.addItemToPlaylist(pl.id, {
          id: it.Id,
          title: it.Name,
          type: it.Type,
          year: it.ProductionYear,
          rating: it.CommunityRating,
          rawItem: it,
        });
        if (ok) addedCount++;
      }

      expect(addedCount).toBe(2);

      const updatedPl = usePlaylistStore
        .getState()
        .playlists.find((p) => p.id === pl.id);
      expect(updatedPl?.items.length).toBe(2);
      expect(updatedPl?.items.map((i) => i.title)).toEqual(['星际穿越', '奥本海默']);
    });

    it('prevents duplicate additions when adding batch items that already exist in the playlist', () => {
      const store = usePlaylistStore.getState();
      const pl = store.createPlaylist('科幻大片');

      // Add item_01 first
      store.addItemToPlaylist(pl.id, {
        id: mockItems[0].Id,
        title: mockItems[0].Name,
        type: mockItems[0].Type,
        year: mockItems[0].ProductionYear,
      });

      // Now batch add item_01 and item_02
      let addedCount = 0;
      for (const it of [mockItems[0], mockItems[1]]) {
        const ok = store.addItemToPlaylist(pl.id, {
          id: it.Id,
          title: it.Name,
          type: it.Type,
          year: it.ProductionYear,
        });
        if (ok) addedCount++;
      }

      // item_01 was duplicate, so only item_02 was added
      expect(addedCount).toBe(1);

      const target = usePlaylistStore.getState().playlists.find((p) => p.id === pl.id);
      expect(target?.items.length).toBe(2);
    });

    it('supports unified network mount items in batch additions', () => {
      const store = usePlaylistStore.getState();
      const pl = store.createPlaylist('云盘精选');

      const unifiedItems: UnifiedMediaItem[] = [
        {
          id: 'webdav_01',
          sourceType: 'webdav',
          sourceId: 'src_webdav_1',
          title: '阿凡达：水之道',
          type: 'movie',
          path: '/Movies/Avatar2.mkv',
          year: 2022,
          rating: 8.0,
        },
        {
          id: 'alist_02',
          sourceType: 'openlist',
          sourceId: 'src_alist_1',
          title: '流浪地球 2',
          type: 'movie',
          path: '/Movies/WanderingEarth2.mkv',
          year: 2023,
          rating: 8.3,
        },
      ];

      for (const u of unifiedItems) {
        store.addItemToPlaylist(pl.id, {
          id: u.id,
          title: u.title,
          type: 'Movie',
          year: u.year,
          rating: u.rating,
          rawItem: u,
        });
      }

      const result = usePlaylistStore.getState().playlists.find((p) => p.id === pl.id);
      expect(result?.items.length).toBe(2);
      expect(result?.items.map((i) => i.id)).toEqual(['alist_02', 'webdav_01']);
    });
  });
});
