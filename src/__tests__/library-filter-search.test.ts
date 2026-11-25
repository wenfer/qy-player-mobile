import { JellyfinClient, JellyfinItem } from '../services/api/jellyfin-client';
import {
  SORT_OPTIONS,
  GENRE_TAGS,
  STATUS_FILTER_OPTIONS,
  YEAR_FILTER_OPTIONS,
  RATING_FILTER_OPTIONS,
  buildLibraryFilterParams,
  filterLibraryItemsClientSide,
  countActiveLibraryFilters,
} from '../services/api/library-filter-helper';

describe('Library Filter, Search & Pagination Engine', () => {
  let client: JellyfinClient;
  let mockGet: jest.Mock;

  beforeEach(() => {
    mockGet = jest.fn().mockResolvedValue({
      data: {
        Items: [
          { Id: 'item_1', Name: '流浪地球 2', ProductionYear: 2023, CommunityRating: 8.2 },
          { Id: 'item_2', Name: '星际穿越', ProductionYear: 2014, CommunityRating: 9.4 },
        ],
        TotalRecordCount: 2,
      },
    });

    client = new JellyfinClient('https://emby.example.com', 'test-token', 'user-123');
    // Replace internal axios client with mock
    (client as any).client = { get: mockGet };
  });

  describe('Sort & Filter Configuration', () => {
    it('defines standard sorting criteria matching Emby API', () => {
      const keys = SORT_OPTIONS.map((o: { key: string }) => o.key);
      expect(keys).toContain('SortName');
      expect(keys).toContain('DateCreated');
      expect(keys).toContain('CommunityRating');
      expect(keys).toContain('PremiereDate');
    });

    it('defines standard Chinese genre tags', () => {
      expect(GENRE_TAGS).toContain('全部');
      expect(GENRE_TAGS).toContain('动作');
      expect(GENRE_TAGS).toContain('科幻');
      expect(GENRE_TAGS).toContain('剧情');
    });

    it('defines playback status filter options', () => {
      const keys = STATUS_FILTER_OPTIONS.map((o) => o.key);
      expect(keys).toEqual(['all', 'unplayed', 'played', 'favorite']);

      const unplayed = STATUS_FILTER_OPTIONS.find((s) => s.key === 'unplayed');
      expect(unplayed?.filters).toBe('IsUnplayed');

      const played = STATUS_FILTER_OPTIONS.find((s) => s.key === 'played');
      expect(played?.filters).toBe('IsPlayed');

      const favorite = STATUS_FILTER_OPTIONS.find((s) => s.key === 'favorite');
      expect(favorite?.filters).toBe('IsFavorite');
    });
  });

  describe('Search and Filter API Query Construction', () => {
    it('passes search term and recursive options correctly', async () => {
      await client.getItems(undefined, {
        searchTerm: '流浪地球',
        recursive: true,
        includeItemTypes: 'Movie,Series',
        limit: 30,
      });

      expect(mockGet).toHaveBeenCalledWith(
        '/Users/user-123/Items',
        expect.objectContaining({
          params: expect.objectContaining({
            UserId: 'user-123',
            searchTerm: '流浪地球',
            recursive: true,
            includeItemTypes: 'Movie,Series',
            limit: 30,
          }),
        })
      );
    });

    it('passes status filters correctly to backend query params', async () => {
      await client.getItems('lib_series', {
        recursive: true,
        filters: 'IsUnplayed',
        limit: 20,
      });

      expect(mockGet).toHaveBeenCalledWith(
        '/Users/user-123/Items',
        expect.objectContaining({
          params: expect.objectContaining({
            Filters: 'IsUnplayed',
          }),
        })
      );
    });

    it('passes sorting and genre filtering criteria with pagination', async () => {
      await client.getItems('lib_movies', {
        recursive: true,
        includeItemTypes: 'Movie',
        sortBy: 'CommunityRating',
        sortOrder: 'Descending',
        genres: '科幻',
        startIndex: 40,
        limit: 20,
      });

      expect(mockGet).toHaveBeenCalledWith(
        '/Users/user-123/Items',
        expect.objectContaining({
          params: expect.objectContaining({
            ParentId: 'lib_movies',
            sortBy: 'CommunityRating',
            sortOrder: 'Descending',
            genres: '科幻',
            startIndex: 40,
            limit: 20,
          }),
        })
      );
    });

    it('passes multi-dimensional decade and minCommunityRating params to backend', async () => {
      const params = buildLibraryFilterParams({
        selectedGenre: '科幻',
        selectedStatus: 'unplayed',
        selectedYearRange: '2010s',
        selectedMinRating: '8.5',
      });

      await client.getItems('lib_movies', {
        recursive: true,
        ...params,
      });

      expect(mockGet).toHaveBeenCalledWith(
        '/Users/user-123/Items',
        expect.objectContaining({
          params: expect.objectContaining({
            genres: '科幻',
            Filters: 'IsUnplayed',
            MinPremiereDate: '2010-01-01T00:00:00Z',
            MaxPremiereDate: '2019-12-31T23:59:59Z',
            MinCommunityRating: 8.5,
          }),
        })
      );
    });
  });

  describe('Multi-Dimensional Decade & Rating Client Filter Engine', () => {
    it('defines decade and rating presets cleanly', () => {
      expect(YEAR_FILTER_OPTIONS.map((y) => y.key)).toEqual([
        'all',
        '2020s',
        '2010s',
        '2000s',
        '1990s',
        'classic',
      ]);
      expect(RATING_FILTER_OPTIONS.map((r) => r.key)).toEqual([
        'all',
        '7',
        '8',
        '8.5',
        '9',
      ]);
    });

    it('counts active filters across all 4 dimensions', () => {
      expect(
        countActiveLibraryFilters({
          selectedGenre: '全部',
          selectedStatus: 'all',
          selectedYearRange: 'all',
          selectedMinRating: 'all',
        })
      ).toBe(0);

      expect(
        countActiveLibraryFilters({
          selectedGenre: '科幻',
          selectedStatus: 'unplayed',
          selectedYearRange: '2010s',
          selectedMinRating: '8',
        })
      ).toBe(4);
    });

    it('filters items accurately by decade and minimum community rating', () => {
      const sample: JellyfinItem[] = [
        { Id: '1', Name: '奥本海默', Type: 'Movie', ProductionYear: 2023, CommunityRating: 8.8 },
        { Id: '2', Name: '星际穿越', Type: 'Movie', ProductionYear: 2014, CommunityRating: 9.4 },
        { Id: '3', Name: '教父', Type: 'Movie', ProductionYear: 1972, CommunityRating: 9.3 },
        { Id: '4', Name: '普通片', Type: 'Movie', ProductionYear: 2018, CommunityRating: 6.5 },
      ];

      const only2010sHigh = filterLibraryItemsClientSide(sample, {
        selectedYearRange: '2010s',
        selectedMinRating: '8.5',
      });
      expect(only2010sHigh.map((i) => i.Id)).toEqual(['2']);

      const classics = filterLibraryItemsClientSide(sample, {
        selectedYearRange: 'classic',
        selectedMinRating: '9',
      });
      expect(classics.map((i) => i.Id)).toEqual(['3']);
    });
  });
});
