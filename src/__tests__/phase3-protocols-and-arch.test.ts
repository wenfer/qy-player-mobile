import { WebDavClient } from '../services/webdav/webdav-client';
import { WebDavSourceProvider } from '../services/media-source/providers/webdav-provider';
import { OpenListClient } from '../services/openlist/openlist-client';
import { OpenListSourceProvider } from '../services/media-source/providers/openlist-provider';
import { pan115Client, Pan115File } from '../services/pan115/pan115-client';
import { Pan115SourceProvider } from '../services/media-source/providers/pan115-provider';
import { EmbyClient } from '../services/api/emby-client';
import { JellyfinClient } from '../services/api/jellyfin-client';
import {
  buildLocalVideoPlaybackPayload,
  buildOfflinePlaybackPayload,
  buildPan115PlaybackPayload,
} from '../services/playback/playable-media';
import { VideoPlaybackService } from '../services/playback/video-playback-service';
import { NfoSettingsStorageService } from '../services/storage/nfo-settings';

jest.mock('expo-keep-awake', () => ({
  activateKeepAwakeAsync: jest.fn().mockResolvedValue(undefined),
  deactivateKeepAwake: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('expo-screen-orientation', () => ({
  lockAsync: jest.fn().mockResolvedValue(undefined),
  unlockAsync: jest.fn().mockResolvedValue(undefined),
  OrientationLock: {
    LANDSCAPE: 'LANDSCAPE',
    PORTRAIT_UP: 'PORTRAIT_UP',
  },
}));

jest.mock('expo-brightness', () => ({
  getBrightnessAsync: jest.fn().mockResolvedValue(0.7),
  setBrightnessAsync: jest.fn().mockResolvedValue(undefined),
}));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const bumpVersionModule = require('../../scripts/bump-version.js');

describe('Phase 3: Multi-Source Protocols, Architecture & CI Guards', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  describe('WebDAV subpath dedup, encoding, XML namespaces & pagination', () => {
    it('deduplicates subpath /dav, encodes CJK/#/?, supports arbitrary XML namespaces & skips root', () => {
      const client = new WebDavClient({
        url: 'https://nas.local:5005/dav',
        username: '管理员',
        password: '密码#123',
      });

      expect(client.getAuthHeaders().Authorization).toMatch(/^Basic /);
      expect(client.buildStreamUrl('/dav/movies/肖申克 #1?.mkv')).toBe(
        'https://nas.local:5005/dav/movies/%E8%82%96%E7%94%B3%E5%85%8B%20%231%3F.mkv'
      );

      const nsXml = `<?xml version="1.0" encoding="utf-8"?>
<ns0:multistatus xmlns:ns0="DAV:">
  <ns0:response>
    <ns0:href>https://nas.local:5005/dav/</ns0:href>
    <ns0:propstat><ns0:prop><ns0:resourcetype><ns0:collection/></ns0:resourcetype></ns0:prop></ns0:propstat>
  </ns0:response>
  <ns0:response>
    <ns0:href>/dav/movies/</ns0:href>
    <ns0:propstat><ns0:prop><ns0:displayname>movies</ns0:displayname><ns0:resourcetype><ns0:collection/></ns0:resourcetype></ns0:prop></ns0:propstat>
  </ns0:response>
  <ns0:response>
    <ns0:href>/dav/%E7%94%B5%E5%BD%B1%20%231.mkv</ns0:href>
    <ns0:propstat><ns0:prop><ns0:displayname>电影 #1.mkv</ns0:displayname><ns0:getcontentlength>1024</ns0:getcontentlength></ns0:prop></ns0:propstat>
  </ns0:response>
</ns0:multistatus>`;

      const items = client.parseMultiStatus(nsXml, '/');
      expect(items).toHaveLength(2);
      expect(items[0].name).toBe('movies');
      expect(items[0].isDirectory).toBe(true);
      expect(items[1].streamUrl).toBe('https://nas.local:5005/dav/%E7%94%B5%E5%BD%B1%20%231.mkv');
    });

    it('paginates WebDavSourceProvider results cleanly', async () => {
      const provider = new WebDavSourceProvider('wd_1', 'WebDAV', {
        url: 'http://192.168.1.50:5005',
      });
      jest.spyOn(WebDavClient.prototype, 'listDirectory').mockResolvedValue([
        { href: '/a.mkv', name: 'a.mkv', isDirectory: false, sizeBytes: 10, mediaCategory: 'video', streamUrl: 'http://192.168.1.50:5005/a.mkv' },
        { href: '/b.mkv', name: 'b.mkv', isDirectory: false, sizeBytes: 20, mediaCategory: 'video', streamUrl: 'http://192.168.1.50:5005/b.mkv' },
        { href: '/c.mp3', name: 'c.mp3', isDirectory: false, sizeBytes: 30, mediaCategory: 'audio', streamUrl: 'http://192.168.1.50:5005/c.mp3' },
        { href: '/poster.jpg', name: 'poster.jpg', isDirectory: false, sizeBytes: 5, mediaCategory: 'image', streamUrl: 'http://192.168.1.50:5005/poster.jpg' },
      ]);
      jest.spyOn(NfoSettingsStorageService, 'getSettings').mockReturnValue({
        enableNfoScraping: false,
        preferNfoTitle: true,
        preferNfoPoster: true,
      });

      const page1 = await provider.getDirectory('/', { page: 1, limit: 2 });
      expect(page1.items).toHaveLength(2);
      expect(page1.totalCount).toBe(3);
      expect(page1.hasMore).toBe(true);
      expect(page1.page).toBe(1);

      const page2 = await provider.getDirectory('/', { page: 2, limit: 2 });
      expect(page2.items).toHaveLength(1);
      expect(page2.items[0].type).toBe('audio');
      expect(page2.hasMore).toBe(false);
    });
  });

  describe('OpenList sign preservation, media filtering & pagination', () => {
    it('preserves file sign from getFileDetail and does not leak login JWT into /d/ fallback', async () => {
      const client = new OpenListClient({
        url: 'https://alist.example.com',
        token: 'jwt_secret_login_token',
      });

      (globalThis as any).fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: jest.fn().mockResolvedValue({
          code: 200,
          data: {
            name: 'Movie #1.mkv',
            size: 1000,
            is_dir: false,
            sign: 'file_sign_abc',
            type: 2,
          },
        }),
      });

      const detail = await client.getFileDetail('/电影/Movie #1.mkv');
      expect(detail.sign).toBe('file_sign_abc');
      expect(detail.rawUrl).toBe(
        'https://alist.example.com/d/%E7%94%B5%E5%BD%B1/Movie%20%231.mkv?sign=file_sign_abc'
      );

      (globalThis as any).fetch = jest.fn().mockRejectedValue(new Error('timeout'));
      const fallbackUrl = await client.getStreamUrl('/电影/Movie #1.mkv');
      expect(fallbackUrl).toBe('https://alist.example.com/d/%E7%94%B5%E5%BD%B1/Movie%20%231.mkv');
      expect(fallbackUrl).not.toContain('jwt_secret_login_token');
    });

    it('filters non-media files and computes hasMore in OpenListSourceProvider', async () => {
      const provider = new OpenListSourceProvider('ol_1', 'OpenList', {
        url: 'https://alist.example.com',
      });
      jest.spyOn(OpenListClient.prototype, 'listFiles').mockResolvedValue({
        total: 5,
        items: [
          { name: 'Folder', size: 0, isDir: true, modified: '', type: 1, path: '/Folder' },
          { name: 'Song.flac', size: 100, isDir: false, modified: '', type: 3, path: '/Song.flac' },
          { name: 'readme.txt', size: 10, isDir: false, modified: '', type: 4, path: '/readme.txt' },
          { name: 'poster.jpg', size: 20, isDir: false, modified: '', type: 5, path: '/poster.jpg' },
        ],
      });
      jest.spyOn(NfoSettingsStorageService, 'getSettings').mockReturnValue({
        enableNfoScraping: false,
        preferNfoTitle: true,
        preferNfoPoster: true,
      });

      const res = await provider.getDirectory('/', { page: 1, limit: 2 });
      expect(res.items.map((i) => [i.title, i.type])).toEqual([
        ['Folder', 'folder'],
        ['Song.flac', 'audio'],
      ]);
      expect(res.hasMore).toBe(true);
      expect(res.totalCount).toBe(5);
    });
  });

  describe('Pan115 session check, UA alignment, NFO dedup & provider typing', () => {
    it('rejects checkLoginStatus when state is false even with empty data array', async () => {
      pan115Client.setCookies('UID=1; CID=2; SEID=3');
      const getSpy = jest.spyOn((pan115Client as any).axiosClient, 'get').mockResolvedValue({
        data: { state: false, data: [] },
      });

      await expect(pan115Client.checkLoginStatus()).resolves.toBe(false);
      expect(getSpy).toHaveBeenCalledTimes(1);
      pan115Client.logout();
    });

    it('uses matching browser User-Agent in getFileDownloadUrl and deduplicates shared NFO fetches', async () => {
      pan115Client.setCookies('UID=1; CID=2; SEID=3');
      jest.spyOn((pan115Client as any).axiosClient, 'get').mockResolvedValue({
        data: { file_url: 'https://cdn.115.com/video.mp4' },
      });

      const dl = await pan115Client.getFileDownloadUrl('pc_1');
      expect(dl.headers['User-Agent']).toContain('Mozilla/5.0');
      expect(dl.headers.Cookie).toBe('UID=1; CID=2; SEID=3');

      jest.spyOn(NfoSettingsStorageService, 'getSettings').mockReturnValue({
        enableNfoScraping: true,
        preferNfoTitle: true,
        preferNfoPoster: true,
      });
      const nfoSpy = jest
        .spyOn(pan115Client, 'fetchNfoContent')
        .mockResolvedValue('<tvshow><title>剧集标题</title></tvshow>');

      const files: Pan115File[] = [
        { id: '1', name: 'E01.mkv', isFolder: false, size: 100, pickcode: 'p1', isVideo: true, isNfo: false, isImage: false },
        { id: '2', name: 'E02.mkv', isFolder: false, size: 100, pickcode: 'p2', isVideo: true, isNfo: false, isImage: false },
        { id: '3', name: 'tvshow.nfo', isFolder: false, size: 50, pickcode: 'p_nfo', isVideo: false, isNfo: true, isImage: false },
      ];

      const enriched = await pan115Client.enrichDirectoryMedia(files);
      expect(enriched).toHaveLength(2);
      expect(nfoSpy).toHaveBeenCalledTimes(1);
      pan115Client.logout();
    });

    it('classifies audio files as audio (never folder) and supports pagination in Pan115SourceProvider', async () => {
      const provider = new Pan115SourceProvider();
      jest.spyOn(pan115Client, 'getFiles').mockResolvedValue([
        { id: '1', name: 'Movies', isFolder: true, size: 0, pickcode: '', isVideo: false, isNfo: false, isImage: false },
        { id: '2', name: 'Track.flac', isFolder: false, size: 500, pickcode: 'pc_a', isVideo: false, isNfo: false, isImage: false },
        { id: '3', name: 'notes.txt', isFolder: false, size: 10, pickcode: 'pc_t', isVideo: false, isNfo: false, isImage: false },
      ]);

      const dir = await provider.getDirectory('0', { page: 2, limit: 3 });
      expect(pan115Client.getFiles).toHaveBeenCalledWith('0', 3, 3);
      expect(dir.hasMore).toBe(true);
      expect(dir.items).toHaveLength(2);
      expect(dir.items[1].type).toBe('audio');
    });
  });

  describe('EmbyClient consolidation & JellyfinClient 401 guard', () => {
    it('routes all inherited EmbyClient methods with a single /emby prefix', async () => {
      const emby = new EmbyClient('https://emby.local:8096/emby', 'tok', 'u_1');
      const mockGet = jest.fn().mockResolvedValue({ data: { Items: [] } });
      const mockPost = jest.fn().mockResolvedValue({ data: {} });
      (emby as any).client = { get: mockGet, post: mockPost };

      await emby.getNextUpEpisodes(10);
      expect(mockGet).toHaveBeenCalledWith('/emby/Shows/NextUp', expect.anything());

      await emby.markFavorite('item_1');
      expect(mockPost).toHaveBeenCalledWith('/emby/Users/u_1/FavoriteItems/item_1');

      expect(emby.getSubtitleStreamUrl('item_1', 'ms_1', 2, 'srt')).toBe(
        'https://emby.local:8096/emby/Videos/item_1/ms_1/Subtitles/2/0/Stream.srt?api_key=tok'
      );
      expect(emby.getImageUrl('item_1')).toBe(
        'https://emby.local:8096/emby/Items/item_1/Images/Primary?maxHeight=500&quality=90'
      );
    });

    it('skips onUnauthorized on AuthenticateByName 401 and debounces repeated 401s', async () => {
      const onUnauthorized = jest.fn();
      const client = new JellyfinClient('https://jf.local', 'tok', 'u1', { onUnauthorized });
      const rejected = (client as any).client.interceptors.response.handlers[0].rejected;

      await expect(
        rejected({ response: { status: 401 }, config: { url: '/Users/AuthenticateByName' } })
      ).rejects.toThrow();
      expect(onUnauthorized).not.toHaveBeenCalled();

      let nowMs = 10000;
      jest.spyOn(Date, 'now').mockImplementation(() => nowMs);

      await expect(
        rejected({ response: { status: 401 }, config: { url: '/Users/u1/Views' } })
      ).rejects.toThrow();
      await expect(
        rejected({ response: { status: 401 }, config: { url: '/Users/u1/Items' } })
      ).rejects.toThrow();
      expect(onUnauthorized).toHaveBeenCalledTimes(1);

      nowMs += 2500;
      await expect(
        rejected({ response: { status: 401 }, config: { url: '/Users/u1/Views' } })
      ).rejects.toThrow();
      expect(onUnauthorized).toHaveBeenCalledTimes(2);
    });
  });

  describe('Playable descriptors & VideoPlaybackService lifecycle', () => {
    it('builds UnifiedMediaItem payloads without synthetic JellyfinItem ImageTags', () => {
      const offline = buildOfflinePlaybackPayload({
        id: 'dl_1',
        title: '第 1 集',
        seriesName: '三体',
        videoUrl: 'https://srv/v.mp4',
        localUri: 'file:///dl.mp4',
        posterUrl: 'https://srv/poster.jpg',
        status: 'completed',
        progress: 1,
        totalBytes: 100,
        downloadedBytes: 100,
        createdAt: 1,
      });
      expect(offline?.customStreamUrl).toBe('file:///dl.mp4');
      expect('sourceType' in offline!.item && offline!.item.sourceType).toBe('offline');
      expect('posterUrl' in offline!.item && offline!.item.posterUrl).toBe('https://srv/poster.jpg');

      const local = buildLocalVideoPlaybackPayload({
        id: 'loc_1',
        name: 'movie.mkv',
        title: 'Local Movie',
        uri: 'file:///movie.mkv',
        size: 1024 * 1024,
        year: 2024,
        mimeType: 'video/x-matroska',
        extension: 'mkv',
        importedAt: 1700000000000,
      });
      expect('sourceType' in local!.item && local!.item.sourceType).toBe('local');

      const pan = buildPan115PlaybackPayload({
        name: '115 Video',
        streamUrl: 'https://cdn.115.com/stream',
        headers: { Cookie: 'UID=1' },
        pickcode: 'pc99',
        posterUrl: 'https://cdn.115.com/thumb.jpg',
      });
      expect(pan.customHeaders?.Cookie).toBe('UID=1');
      expect('sourceType' in pan.item && pan.item.sourceType).toBe('pan115');
    });

    it('prevents ghost heartbeat interval when destroy() is called while initialize() is awaiting', async () => {
      jest.useFakeTimers();
      let resolveStart!: () => void;
      const mockClient = {
        getStreamingUrl: jest.fn().mockReturnValue('http://srv/stream'),
        reportPlayingStart: jest.fn(
          () =>
            new Promise<void>((resolve) => {
              resolveStart = resolve;
            })
        ),
        reportProgress: jest.fn().mockResolvedValue(undefined),
      } as unknown as JellyfinClient;

      const service = new VideoPlaybackService({
        client: mockClient,
        item: { Id: 'm1', Name: 'Movie', Type: 'Movie' },
        mediaSourceId: 'm1',
      });

      const initPromise = service.initialize();
      await Promise.resolve();
      await service.destroy();
      resolveStart?.();
      await initPromise;

      const callsAfterDestroy = (mockClient.reportProgress as jest.Mock).mock.calls.length;
      jest.advanceTimersByTime(30000);
      expect((mockClient.reportProgress as jest.Mock).mock.calls.length).toBe(callsAfterDestroy);
    });
  });

  describe('scripts/bump-version.js bounds and SDK detection', () => {
    it('throws when weekly sequence exceeds 99 or is below 1, and resolves Expo SDK info dynamically', () => {
      expect(() => bumpVersionModule.calculateNextVersion('26.49.10', 100)).toThrow(
        /Invalid weekly release sequence/
      );
      expect(() => bumpVersionModule.calculateNextVersion('26.49.10', 0)).toThrow(
        /Invalid weekly release sequence/
      );
      expect(
        bumpVersionModule.resolveExpoSdkInfo({ dependencies: { expo: '~59.0.1' } })
      ).toBe('Expo SDK 59');
    });
  });
});
