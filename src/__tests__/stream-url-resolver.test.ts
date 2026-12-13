import {
  resolveEffectiveStreamUrl,
  shouldPreResolveStreamUrl,
  clearStreamUrlResolverCache,
  invalidateStreamUrlCache,
  stripCrossOriginAuthHeaders,
} from '../services/playback/stream-url-resolver';

describe('Stream URL Pre-Resolver (302 & CDN Auth Stripping)', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    clearStreamUrlResolverCache();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('skips non-http, HLS m3u8, and LAN/private host URLs', () => {
    expect(shouldPreResolveStreamUrl('file:///storage/emulated/0/video.mp4')).toBe(false);
    expect(shouldPreResolveStreamUrl('https://emby.example.com/Videos/1/master.m3u8?api_key=1')).toBe(false);
    expect(shouldPreResolveStreamUrl('http://localhost:8096/Videos/1/stream?Static=true')).toBe(false);
    expect(shouldPreResolveStreamUrl('http://127.0.0.1:8096/Videos/1/stream?Static=true')).toBe(false);
    expect(shouldPreResolveStreamUrl('http://192.168.1.10:8096/Videos/1/stream?Static=true')).toBe(false);
    expect(shouldPreResolveStreamUrl('http://10.0.0.5:8096/Videos/1/stream?Static=true')).toBe(false);
    expect(shouldPreResolveStreamUrl('http://172.16.0.1:8096/Videos/1/stream?Static=true')).toBe(false);
    expect(shouldPreResolveStreamUrl('http://nas.local:8096/Videos/1/stream?Static=true')).toBe(false);
    expect(shouldPreResolveStreamUrl('https://emby.example.com/Videos/1/stream?Static=true')).toBe(true);
  });

  it('strips X-Emby-Token when 302 redirects to a different origin CDN', async () => {
    const cdnUrl = 'https://cdn-drive.example.net/file.mkv?sig=xyz';
    globalThis.fetch = jest.fn().mockResolvedValue({
      url: cdnUrl,
    } as Response);

    const res = await resolveEffectiveStreamUrl(
      'https://emby.example.com/Videos/1/stream?Static=true',
      { 'X-Emby-Token': 'secret-token' }
    );

    expect(res).toEqual({
      url: cdnUrl,
      redirected: true,
      stripEmbyAuthHeader: true,
    });
  });

  it('keeps auth header when redirected within the same origin and caches result', async () => {
    const sameOriginUrl = 'https://emby.example.com/Videos/1/direct.mkv';
    const mockFetch = jest.fn().mockResolvedValue({
      url: sameOriginUrl,
    } as Response);
    globalThis.fetch = mockFetch;

    const raw = 'https://emby.example.com/Videos/1/stream?Static=true';
    const first = await resolveEffectiveStreamUrl(raw);
    const second = await resolveEffectiveStreamUrl(raw);

    expect(first).toEqual({
      url: sameOriginUrl,
      redirected: true,
      stripEmbyAuthHeader: false,
    });
    expect(second).toEqual(first);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('falls back cleanly when fetch fails or times out', async () => {
    globalThis.fetch = jest.fn().mockRejectedValue(new Error('Network timeout'));

    const raw = 'https://emby.example.com/Videos/1/stream?Static=true';
    const res = await resolveEffectiveStreamUrl(raw);

    expect(res).toEqual({
      url: raw,
      redirected: false,
      stripEmbyAuthHeader: false,
    });
  });

  it('does not cache HTTP 403/500 responses and supports cache invalidation', async () => {
    const raw = 'https://emby.example.com/Videos/2/stream?Static=true';
    const mockFetch = jest
      .fn()
      .mockResolvedValueOnce({ status: 403, url: raw } as Response)
      .mockResolvedValueOnce({
        status: 206,
        url: 'https://cdn.example.net/video.mkv',
      } as Response)
      .mockResolvedValueOnce({
        status: 206,
        url: 'https://cdn2.example.net/video.mkv',
      } as Response);
    globalThis.fetch = mockFetch;

    const first = await resolveEffectiveStreamUrl(raw);
    expect(first.redirected).toBe(false);

    const second = await resolveEffectiveStreamUrl(raw);
    expect(second.url).toBe('https://cdn.example.net/video.mkv');
    expect(second.stripEmbyAuthHeader).toBe(true);

    invalidateStreamUrlCache(raw);
    const third = await resolveEffectiveStreamUrl(raw);
    expect(third.url).toBe('https://cdn2.example.net/video.mkv');
    expect(mockFetch).toHaveBeenCalledTimes(3);
  });

  it('strips sensitive auth headers case-insensitively while keeping benign headers', () => {
    const cleaned = stripCrossOriginAuthHeaders({
      'X-Emby-Token': 'secret1',
      'x-mediabrowser-token': 'secret2',
      Authorization: 'Bearer abc',
      Cookie: 'session=xyz',
      'User-Agent': 'QYPlayer/1.0',
      Referer: 'https://emby.example.com/',
    });

    expect(cleaned).toEqual({
      'User-Agent': 'QYPlayer/1.0',
      Referer: 'https://emby.example.com/',
    });
    expect(stripCrossOriginAuthHeaders({ 'X-Emby-Token': 'only' })).toBeUndefined();
  });
});
