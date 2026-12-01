import { Pan115Client, Pan115File } from '../services/pan115/pan115-client';
import {
  extractPan115CookieMap,
  hasRequiredPan115Cookies,
  buildPan115CookieHeader,
  extractPan115CookiesFromWebView,
  WebCookieRecord,
} from '../services/pan115/pan115-cookie-helper';
import { usePan115Store } from '../stores/pan115-store';
import { pan115Storage } from '../services/storage/storage-service';

describe('115 Cloud Drive & NFO Integration Tests', () => {
  let client: Pan115Client;

  beforeEach(() => {
    pan115Storage.clearAll();
    client = Pan115Client.getInstance();
    client.logout();
  });

  describe('Pan115Client Authentication & Cookie Management', () => {
    it('detects logged in status from cookies correctly', () => {
      expect(client.isLoggedIn()).toBe(false);

      client.setCookies('UID=12345678; CID=abcde; SEID=xyz123;');
      expect(client.isLoggedIn()).toBe(true);
      expect(client.getCookies()).toBe('UID=12345678; CID=abcde; SEID=xyz123;');

      client.logout();
      expect(client.isLoggedIn()).toBe(false);
      expect(client.getCookies()).toBe('');
    });
  });

  describe('NFO Matching & Directory Enrichment', () => {
    it('accurately matches video with movie.nfo and poster.jpg in the same directory', async () => {
      const mockFiles: Pan115File[] = [
        {
          id: '1',
          name: 'Interstellar.2014.2160p.mkv',
          isFolder: false,
          size: 14000000000,
          pickcode: 'pick_video_1',
          isVideo: true,
          isNfo: false,
          isImage: false,
        },
        {
          id: '2',
          name: 'movie.nfo',
          isFolder: false,
          size: 3500,
          pickcode: 'pick_nfo_1',
          isVideo: false,
          isNfo: true,
          isImage: false,
        },
        {
          id: '3',
          name: 'poster.jpg',
          isFolder: false,
          size: 280000,
          pickcode: 'pick_poster_1',
          isVideo: false,
          isNfo: false,
          isImage: true,
          thumbUrl: 'https://thumb.115.com/poster.jpg',
        },
      ];

      // Mock fetchNfoContent to return movie NFO XML
      const mockNfoXml = `<?xml version="1.0" encoding="utf-8"?>
<movie>
  <title>星际穿越</title>
  <originaltitle>Interstellar</originaltitle>
  <year>2014</year>
  <plot>前NASA宇航员库珀穿越虫洞寻找人类新家园的故事。</plot>
  <genre>科幻</genre>
  <genre>冒险</genre>
</movie>`;

      jest.spyOn(client, 'fetchNfoContent').mockResolvedValue(mockNfoXml);

      const enriched = await client.enrichDirectoryMedia(mockFiles);
      expect(enriched).toHaveLength(1);

      const item = enriched[0];
      expect(item.videoFile.name).toBe('Interstellar.2014.2160p.mkv');
      expect(item.nfoFile?.name).toBe('movie.nfo');
      expect(item.nfoMetadata?.title).toBe('星际穿越');
      expect(item.nfoMetadata?.year).toBe(2014);
      expect(item.nfoMetadata?.plot).toBe('前NASA宇航员库珀穿越虫洞寻找人类新家园的故事。');
      expect(item.posterUrl).toBe('https://thumb.115.com/poster.jpg');
    });
  });

  describe('usePan115Store Navigation Stack', () => {
    it('manages breadcrumbs and folder stack accurately', async () => {
      const store = usePan115Store.getState();

      jest.spyOn(client, 'getFiles').mockResolvedValue([]);

      await store.openFolder('1001', '电影');
      expect(usePan115Store.getState().currentCid).toBe('1001');
      expect(usePan115Store.getState().directoryStack).toEqual([
        { cid: '0', name: '全部文件' },
        { cid: '1001', name: '电影' },
      ]);

      await store.openFolder('1002', '科幻');
      expect(usePan115Store.getState().currentCid).toBe('1002');
      expect(usePan115Store.getState().directoryStack).toHaveLength(3);

      await store.navigateBack();
      expect(usePan115Store.getState().currentCid).toBe('1001');
      expect(usePan115Store.getState().directoryStack).toHaveLength(2);

      await store.navigateToBreadcrumb(0);
      expect(usePan115Store.getState().currentCid).toBe('0');
      expect(usePan115Store.getState().directoryStack).toHaveLength(1);
    });
  });

  describe('Pan115 WebView Cookie Extraction Helper', () => {
    it('merges cookies across domains and validates required UID, CID, SEID keys', () => {
      const merged = extractPan115CookieMap([
        { UID: { name: 'UID', value: 'u_1' }, OTHER: { name: 'OTHER', value: 'foo' } },
        { cid: { name: 'cid', value: 'c_2' }, SEID: { name: 'SEID', value: 's_3' } },
      ]);

      expect(hasRequiredPan115Cookies(merged)).toBe(true);
      expect(buildPan115CookieHeader(merged)).toBe('UID=u_1; CID=c_2; SEID=s_3; OTHER=foo');
    });

    it('returns null when SEID or other required cookies are missing', async () => {
      const result = await extractPan115CookiesFromWebView(async (url): Promise<WebCookieRecord> => {
        if (url === 'https://115.com') {
          return { UID: { name: 'UID', value: 'u_1' }, CID: { name: 'CID', value: 'c_2' } };
        }
        return {};
      });

      expect(result).toBeNull();
    });

    it('extracts complete Cookie header across multiple 115 domains even if one lookup fails', async () => {
      const result = await extractPan115CookiesFromWebView(async (url): Promise<WebCookieRecord> => {
        if (url === 'https://115.com') {
          return { UID: { name: 'UID', value: '123' } };
        }
        if (url === 'https://webapi.115.com') {
          throw new Error('store unavailable');
        }
        if (url === 'https://my.115.com') {
          return { CID: { name: 'CID', value: '456' } };
        }
        return { SEID: { name: 'SEID', value: '789' }, KID: { name: 'KID', value: 'k0' } };
      });

      expect(result).toBe('UID=123; CID=456; SEID=789; KID=k0');
    });
  });
});
