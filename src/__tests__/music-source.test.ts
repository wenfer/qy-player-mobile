import { SubsonicClient } from '../services/music-source/subsonic-client';
import {
  fetchAndParseLxMusicSource,
  parseKuwoSearchResponse,
  parseLxMusicSource,
  resolveLxTrackStreamUrl,
  searchLxSourceTracks,
} from '../services/music-source/lx-music-source';
import { useMusicSourceStore } from '../services/music-source/music-source-store';
import { storageService } from '../services/storage/storage-service';

describe('Music Sources (Subsonic & LX Music)', () => {
  beforeEach(() => {
    jest.restoreAllMocks();
    storageService.preferences.clearAll();
    useMusicSourceStore.setState({
      sources: [],
      activeSourceId: 'emby',
    });
  });

  describe('SubsonicClient', () => {
    it('builds stream and cover art URLs with Subsonic REST params', () => {
      const client = new SubsonicClient({
        id: 'sub1',
        url: 'https://music.example.com/',
        username: 'alice',
        password: 'secret',
      });

      const streamUrl = client.getStreamUrl('song-42');
      expect(streamUrl).toContain('https://music.example.com/rest/stream.view?');
      expect(streamUrl).toContain('u=alice');
      expect(streamUrl).toContain('id=song-42');
      expect(streamUrl).toContain('f=json');

      const coverUrl = client.getCoverArtUrl('al-7', 300);
      expect(coverUrl).toContain('/rest/getCoverArt.view?');
      expect(coverUrl).toContain('id=al-7');
      expect(coverUrl).toContain('size=300');
    });

    it('pings server and maps search3 songs to MusicTrackItem', async () => {
      globalThis.fetch = jest.fn().mockImplementation((url: string) => {
        if (url.includes('ping.view')) {
          return Promise.resolve({
            ok: true,
            json: async () => ({
              'subsonic-response': { status: 'ok', version: '1.16.1' },
            }),
          });
        }
        return Promise.resolve({
          ok: true,
          json: async () => ({
            'subsonic-response': {
              status: 'ok',
              searchResult3: {
                song: [
                  {
                    id: 'tr-1',
                    title: 'Morning Breeze',
                    artist: 'Studio Band',
                    album: 'Acoustic Vol.1',
                    albumId: 'al-1',
                    duration: 215,
                    coverArt: 'cov-1',
                  },
                ],
              },
            },
          }),
        });
      });

      const client = new SubsonicClient({
        id: 'sub1',
        url: 'https://music.example.com',
        username: 'alice',
        password: 'secret',
      });

      await expect(client.ping()).resolves.toBe(true);
      const tracks = await client.search('Morning');
      expect(tracks).toHaveLength(1);
      expect(tracks[0].Name).toBe('Morning Breeze');
      expect(tracks[0].Artists).toEqual(['Studio Band']);
      expect(tracks[0].ExternalSourceType).toBe('subsonic');
      expect(tracks[0].ExternalAudioStreamUrl).toContain('id=tr-1');
    });
  });

  describe('LX Music Source Parser & Resolver', () => {
    it('parses JSDoc metadata and registered platforms from LX custom JS script', () => {
      const sampleScript = `
        /**
         * @name 测试洛雪源
         * @description 自定义音源示例
         * @version 1.2.0
         * @author QYTest
         */
        globalThis.lx.on(globalThis.lx.EVENT_NAMES.request, async ({ source, action, info }) => {
          return 'https://cdn.example.com/audio/' + info.musicInfo.songmid + '.mp3';
        });
        globalThis.lx.send(globalThis.lx.EVENT_NAMES.inited, {
          sources: {
            kw: { name: 'KW', type: 'music', qualitys: ['128k', '320k'] },
            tx: { name: 'TX', type: 'music', qualitys: ['128k', '320k', 'flac'] },
          },
        });
      `;

      const parsed = parseLxMusicSource(sampleScript, 'https://example.com/test.js');
      expect(parsed.name).toBe('测试洛雪源');
      expect(parsed.version).toBe('1.2.0');
      expect(parsed.author).toBe('QYTest');
      expect(parsed.supportedPlatforms).toEqual(['kw', 'tx']);
      expect(parsed.scriptUrl).toBe('https://example.com/test.js');
    });

    it('resolves stream URL via imported LX script handler', async () => {
      const sampleScript = `
        /**
         * @name 沙箱源
         */
        globalThis.lx.on(globalThis.lx.EVENT_NAMES.request, async ({ info }) => {
          return 'https://stream.example.com/' + info.musicInfo.songmid + '.flac';
        });
        globalThis.lx.send(globalThis.lx.EVENT_NAMES.inited, {
          sources: { wy: { type: 'music' } },
        });
      `;
      const source = useMusicSourceStore.getState().addLxSource({
        name: '沙箱源',
        supportedPlatforms: ['wy'],
        rawScript: sampleScript,
      });

      const url = await resolveLxTrackStreamUrl(source, {
        Id: 'lx:src:mid-99',
        Name: 'Track 99',
        Type: 'Audio',
        ExternalSourceType: 'lx',
        ExternalPlatform: 'wy',
        ExternalSongMid: 'mid-99',
        ExternalLazyResolve: true,
      });
      expect(url).toBe('https://stream.example.com/mid-99.flac');
    });

    it('ignores @homepage doc URLs when extracting API endpoint and searches platform catalogs', async () => {
      const scriptWithHomepage = `
        /**
         * @name 测试解析源
         * @homepage https://github.com/example/lx-source
         */
        globalThis.lx.on(globalThis.lx.EVENT_NAMES.request, async () => {
          return { url: 'https://cdn.example.com/resolved.mp3' };
        });
        globalThis.lx.send(globalThis.lx.EVENT_NAMES.inited, {
          sources: { wy: { type: 'music' } },
        });
      `;
      const parsed = parseLxMusicSource(scriptWithHomepage);
      expect(parsed.apiEndpoint).not.toContain('github.com');

      const source = useMusicSourceStore.getState().addLxSource({
        name: parsed.name,
        supportedPlatforms: parsed.supportedPlatforms,
        apiEndpoint: parsed.apiEndpoint,
        rawScript: parsed.rawScript,
      });

      globalThis.fetch = jest.fn().mockImplementation((url: string) => {
        if (url.includes('music.163.com/api/search/get/web')) {
          return Promise.resolve({
            ok: true,
            json: async () => ({
              result: {
                songs: [
                  {
                    id: 186016,
                    name: '晴天',
                    duration: 269000,
                    artists: [{ name: '周杰伦' }],
                    album: { name: '叶惠美' },
                  },
                ],
              },
            }),
          });
        }
        return Promise.resolve({ ok: false, status: 404, json: async () => ({}) });
      });

      const results = await searchLxSourceTracks(source, '晴天');
      expect(results).toHaveLength(1);
      expect(results[0].Name).toBe('晴天');
      expect(results[0].ExternalPlatform).toBe('wy');
      expect(results[0].ExternalSongMid).toBe('186016');
      expect(results[0].ExternalLazyResolve).toBe(true);

      const resolvedUrl = await resolveLxTrackStreamUrl(source, results[0]);
      expect(resolvedUrl).toBe('https://cdn.example.com/resolved.mp3');
    });

    it('parses Kuwo single-quoted search response safely', () => {
      const raw = `{'TOTAL':'1','abslist':[{'DC_TARGETID':'474678847','SONGNAME':'稻香','ARTIST':'周杰伦','ALBUM':'魔杰座','DURATION':'223','web_albumpic_short':'120/1/2/3.jpg'}]}`;
      const list = parseKuwoSearchResponse(raw);
      expect(list).toHaveLength(1);
      expect(list[0]).toEqual({
        mid: '474678847',
        name: '稻香',
        singer: '周杰伦',
        album: '魔杰座',
        durationSec: 223,
        artworkUrl: 'https://img1.kuwo.cn/star/albumcover/120/1/2/3.jpg',
      });
    });

    it('aborts fetchAndParseLxMusicSource when AbortSignal triggers', async () => {
      const controller = new AbortController();
      globalThis.fetch = jest.fn((_url: string, init?: RequestInit) => {
        return new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            const err = new Error('Aborted');
            err.name = 'AbortError';
            reject(err);
          });
        });
      }) as any;

      const promise = fetchAndParseLxMusicSource('https://example.com/source.js', controller.signal);
      controller.abort();
      await expect(promise).rejects.toThrow();
    });
  });

  describe('MusicSourceStore persistence', () => {
    it('adds, switches, and removes Subsonic and LX sources', () => {
      const sub = useMusicSourceStore.getState().addSubsonicSource({
        name: 'My Navidrome',
        url: 'https://nav.example.com',
        username: 'user1',
        password: 'pw',
      });
      expect(useMusicSourceStore.getState().activeSourceId).toBe(sub.id);

      const lx = useMusicSourceStore.getState().addLxSource({
        name: 'LX Source',
        supportedPlatforms: ['kw'],
      });
      expect(useMusicSourceStore.getState().sources).toHaveLength(2);
      expect(useMusicSourceStore.getState().activeSourceId).toBe(lx.id);

      useMusicSourceStore.getState().removeSource(lx.id);
      expect(useMusicSourceStore.getState().activeSourceId).toBe('emby');
      expect(useMusicSourceStore.getState().sources).toHaveLength(1);
    });
  });
});
