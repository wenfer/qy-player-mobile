import { JellyfinClient, RemoteSubtitleInfo } from '../services/api/jellyfin-client';

describe('Jellyfin Remote Subtitle & Collections API', () => {
  let client: JellyfinClient;

  beforeEach(() => {
    client = new JellyfinClient('http://test-emby.local:8096', 'mock_token', 'user_123');
  });

  describe('searchRemoteSubtitles', () => {
    it('should search remote subtitles for media item by language', async () => {
      const mockSubtitles: RemoteSubtitleInfo[] = [
        {
          Id: 'sub_1',
          Name: 'Dune.Part.Two.2024.1080p.WEBRip.x264.CHS.srt',
          Format: 'srt',
          Language: 'chi',
          ProviderName: 'OpenSubtitles',
          DownloadCount: 1542,
        },
        {
          Id: 'sub_2',
          Name: 'Dune.Part.Two.2024.1080p.WEBRip.x264.CHT.ass',
          Format: 'ass',
          Language: 'chi',
          ProviderName: 'SubDB',
        },
      ];

      const getSpy = jest.spyOn((client as any).client, 'get').mockResolvedValue({
        data: mockSubtitles,
      });

      const results = await client.searchRemoteSubtitles('item_movie_1', 'chi');

      expect(getSpy).toHaveBeenCalledWith('/Items/item_movie_1/RemoteSearch/Subtitles/chi');
      expect(results).toHaveLength(2);
      expect(results[0].Name).toContain('CHS');
      expect(results[1].Format).toBe('ass');
    });

    it('should return empty array if request fails', async () => {
      jest.spyOn((client as any).client, 'get').mockRejectedValue(new Error('Network error'));

      const results = await client.searchRemoteSubtitles('item_movie_1', 'chi');
      expect(results).toEqual([]);
    });
  });

  describe('downloadRemoteSubtitle', () => {
    it('should post request to download remote subtitle into Emby item', async () => {
      const postSpy = jest.spyOn((client as any).client, 'post').mockResolvedValue({
        data: {},
      });

      await client.downloadRemoteSubtitle('item_movie_1', 'sub_1');

      expect(postSpy).toHaveBeenCalledWith('/Items/item_movie_1/RemoteSearch/Subtitles/sub_1');
    });

    it('should propagate errors instead of swallowing failures', async () => {
      jest.spyOn((client as any).client, 'post').mockRejectedValue(new Error('Subtitle provider error'));

      await expect(client.downloadRemoteSubtitle('item_movie_1', 'sub_1')).rejects.toThrow(
        'Subtitle provider error'
      );
    });
  });

  describe('getCollections (BoxSets)', () => {
    it('should query BoxSet items from library', async () => {
      const getItemsSpy = jest.spyOn(client, 'getItems').mockResolvedValue([
        {
          Id: 'boxset_1',
          Name: '哈利·波特全集',
          Type: 'BoxSet',
        },
      ]);

      const collections = await client.getCollections();

      expect(getItemsSpy).toHaveBeenCalledWith(undefined, {
        includeItemTypes: 'BoxSet',
        recursive: true,
        sortBy: 'SortName',
        sortOrder: 'Ascending',
      });
      expect(collections).toHaveLength(1);
      expect(collections[0].Name).toBe('哈利·波特全集');
    });
  });
});
