import { OpenListClient } from '../services/openlist/openlist-client';

describe('OpenListClient', () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  it('handles token configuration and stream URL building', async () => {
    const client = new OpenListClient({
      url: 'https://alist.test',
      token: 'test_token_123',
    });

    expect(client.getToken()).toBe('test_token_123');

    // Mock getFileDetail failure to test fallback to /d direct URL without leaking JWT as ?sign=
    (globalThis as any).fetch = jest.fn().mockRejectedValue(new Error('Network error'));

    const streamUrl = await client.getStreamUrl('/movies/Inception.mp4');
    expect(streamUrl).toBe('https://alist.test/d/movies/Inception.mp4');

    const encodedUrl = await client.getStreamUrl('/电影/肖申克 #1.mkv');
    expect(encodedUrl).toBe('https://alist.test/d/%E7%94%B5%E5%BD%B1/%E8%82%96%E7%94%B3%E5%85%8B%20%231.mkv');
  });

  it('lists directory files and converts to OpenListFileItem', async () => {
    const mockListResponse = {
      code: 200,
      message: 'success',
      data: {
        content: [
          {
            name: 'Avatar',
            size: 0,
            is_dir: true,
            modified: '2024-01-01T00:00:00Z',
            type: 1,
          },
          {
            name: 'Interstellar.2014.mp4',
            size: 4294967296,
            is_dir: false,
            modified: '2024-01-02T00:00:00Z',
            raw_url: 'https://cdn.example.com/Interstellar.mp4',
            thumb: 'https://cdn.example.com/poster.jpg',
            type: 2,
          },
        ],
        total: 2,
      },
    };

    (globalThis as any).fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: jest.fn().mockResolvedValue(mockListResponse),
    });

    const client = new OpenListClient({
      url: 'https://alist.test',
      token: 'jwt_token',
    });

    const result = await client.listFiles('/movies');
    expect(result.total).toBe(2);
    expect(result.items.length).toBe(2);

    const folder = result.items[0];
    expect(folder.name).toBe('Avatar');
    expect(folder.isDir).toBe(true);
    expect(folder.path).toBe('/movies/Avatar');

    const movie = result.items[1];
    expect(movie.name).toBe('Interstellar.2014.mp4');
    expect(movie.isDir).toBe(false);
    expect(movie.rawUrl).toBe('https://cdn.example.com/Interstellar.mp4');
    expect(movie.thumb).toBe('https://cdn.example.com/poster.jpg');
    expect(movie.type).toBe(2);
  });
});
