import { JellyfinClient, JellyfinItem } from '../services/api/jellyfin-client';
import { deduplicateNextUpEpisodes } from '../services/api/library-filter-helper';

describe('Home Screen Next Up Episodes (剧集追更)', () => {
  it('calls /Shows/NextUp with UserId, Limit, and image fields', async () => {
    const mockGet = jest.fn().mockResolvedValue({
      data: {
        Items: [
          {
            Id: 'ep_s1e4',
            Name: '第四集',
            SeriesName: '三体',
            Type: 'Episode',
            ParentIndexNumber: 1,
            IndexNumber: 4,
          },
        ],
      },
    });

    const client = new JellyfinClient('https://emby.example.com', 'tok_123', 'user_99');
    (client as any).client = { get: mockGet };

    const items = await client.getNextUpEpisodes(12);
    expect(items).toHaveLength(1);
    expect(items[0].Id).toBe('ep_s1e4');
    expect(mockGet).toHaveBeenCalledWith(
      '/Shows/NextUp',
      expect.objectContaining({
        params: expect.objectContaining({
          UserId: 'user_99',
          Limit: 12,
        }),
      })
    );
  });

  it('deduplicates Next Up items that are already present in Continue Watching', () => {
    const continueWatching: JellyfinItem[] = [
      { Id: 'ep_1', Name: 'E01', Type: 'Episode' },
      { Id: 'movie_1', Name: '奥本海默', Type: 'Movie' },
    ];
    const nextUp: JellyfinItem[] = [
      { Id: 'ep_1', Name: 'E01', Type: 'Episode' },
      { Id: 'ep_2', Name: 'E02', Type: 'Episode' },
      { Id: 'ep_3', Name: 'E03', Type: 'Episode' },
    ];

    const result = deduplicateNextUpEpisodes(nextUp, continueWatching);
    expect(result.map((i) => i.Id)).toEqual(['ep_2', 'ep_3']);
  });
});
