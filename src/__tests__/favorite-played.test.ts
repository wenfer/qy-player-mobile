import { JellyfinClient } from '../services/api/jellyfin-client';

describe('Jellyfin Favorite and Played Status API', () => {
  let client: JellyfinClient;

  beforeEach(() => {
    client = new JellyfinClient('http://test-emby.local:8096', 'mock_token', 'user_abc');
  });

  it('should call POST /Users/user_abc/FavoriteItems/item_1 when markFavorite is called', async () => {
    const postSpy = jest.spyOn((client as any).client, 'post').mockResolvedValue({ data: {} });

    await client.markFavorite('item_1');

    expect(postSpy).toHaveBeenCalledWith('/Users/user_abc/FavoriteItems/item_1');
  });

  it('should call DELETE /Users/user_abc/FavoriteItems/item_1 when unmarkFavorite is called', async () => {
    const deleteSpy = jest.spyOn((client as any).client, 'delete').mockResolvedValue({ data: {} });

    await client.unmarkFavorite('item_1');

    expect(deleteSpy).toHaveBeenCalledWith('/Users/user_abc/FavoriteItems/item_1');
  });

  it('should call POST /Users/user_abc/PlayedItems/item_1 when markPlayed is called', async () => {
    const postSpy = jest.spyOn((client as any).client, 'post').mockResolvedValue({ data: {} });

    await client.markPlayed('item_1');

    expect(postSpy).toHaveBeenCalledWith('/Users/user_abc/PlayedItems/item_1');
  });

  it('should call DELETE /Users/user_abc/PlayedItems/item_1 when unmarkPlayed is called', async () => {
    const deleteSpy = jest.spyOn((client as any).client, 'delete').mockResolvedValue({ data: {} });

    await client.unmarkPlayed('item_1');

    expect(deleteSpy).toHaveBeenCalledWith('/Users/user_abc/PlayedItems/item_1');
  });

  it('should call DELETE /Users/user_abc/PlayingItems/item_1 when clearPlaybackProgress is called', async () => {
    const deleteSpy = jest.spyOn((client as any).client, 'delete').mockResolvedValue({ data: {} });

    await client.clearPlaybackProgress('item_1');

    expect(deleteSpy).toHaveBeenCalledWith('/Users/user_abc/PlayingItems/item_1');
  });

  it('should fallback to POST /UserData with position 0 if PlayingItems delete fails', async () => {
    jest.spyOn((client as any).client, 'delete').mockRejectedValue(new Error('404 Not Found'));
    const postSpy = jest.spyOn((client as any).client, 'post').mockResolvedValue({ data: {} });

    await client.clearPlaybackProgress('item_1');

    expect(postSpy).toHaveBeenCalledWith('/Users/user_abc/Items/item_1/UserData', {
      PlaybackPositionTicks: 0,
    });
  });
});
