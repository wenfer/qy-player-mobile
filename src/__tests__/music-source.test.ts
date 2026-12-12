import { SubsonicClient } from '../services/music-source/subsonic-client';
import { bufferFrom } from '../services/music-source/lx-crypto-utils';
import {
  clearLxRuntimeCache,
  fetchAndParseLxMusicSource,
  isNonApiDocUrl,
  normalizeLxImportUrl,
  parseKuwoSearchResponse,
  parseLxMusicSource,
  resolveLxTrackStreamUrl,
  resolveLxTrackStreamUrlDetailed,
  searchLxSourceTracks,
  verifyLxMusicSource,
} from '../services/music-source/lx-music-source';
import { lxWebViewBridge } from '../services/music-source/lx-webview-bridge';
import { useMusicSourceStore } from '../services/music-source/music-source-store';
import { storageService } from '../services/storage/storage-service';

describe('Music Sources (Subsonic & LX Music)', () => {
  beforeEach(() => {
    jest.restoreAllMocks();
    clearLxRuntimeCache();
    lxWebViewBridge.resetForTests();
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

    it('parses real-world nested Kuwo search objects and decodes HTML entities', () => {
      const raw = `{'TOTAL':'2','abslist':[{'AARTIST':'','ALBUM':'','DC_TARGETID':'474678847','DURATION':'210','MUSICRID':'MUSIC_474678847','SONGNAME':'花海&nbsp;(DJ&nbsp;阿若版)','ARTIST':'周杰伦&amp;朋友','SUBLIST':[],'audiobookpayinfo':{'download':'0','play':'0'},'mvpayinfo':{'down':'0','download':'0','play':'0','vid':'0'},'payInfo':{'cannotDownload':'0','feeType':{'album':'0','song':'0'},'paytagindex':{'H':1,'S':2}},'web_albumpic_short':''},{'ALBUM':'叶惠美','DC_TARGETID':'228908','DURATION':'269','SONGNAME':'晴天&#39;Live&#39;','ARTIST':'周杰伦','payInfo':{'feeType':{'song':'1'}},'web_albumpic_short':'120/5/6/7.jpg'}]}`;
      const list = parseKuwoSearchResponse(raw);
      expect(list).toHaveLength(2);
      expect(list[0]).toEqual({
        mid: '474678847',
        name: '花海 (DJ 阿若版)',
        singer: '周杰伦&朋友',
        album: undefined,
        durationSec: 210,
        artworkUrl: undefined,
      });
      expect(list[1]).toEqual({
        mid: '228908',
        name: "晴天'Live'",
        singer: '周杰伦',
        album: '叶惠美',
        durationSec: 269,
        artworkUrl: 'https://img1.kuwo.cn/star/albumcover/120/5/6/7.jpg',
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

    it('supports currentScriptInfo, globalThis helpers, buffer, md5, aesEncrypt, and form requests', async () => {
      const fetchMock = jest.fn().mockImplementation((_url: string, init?: RequestInit) => {
        return Promise.resolve({
          ok: true,
          status: 200,
          statusText: 'OK',
          headers: new Map([['content-type', 'application/json']]),
          text: async () =>
            JSON.stringify({
              url: 'https://cdn.example.com/signed.mp3',
              receivedBody: init?.body,
            }),
        });
      });
      globalThis.fetch = fetchMock as any;

      const script = `
        /**
         * @name 野花测试源
         * @version 2.0.0
         * @author TestAuthor
         */
        const { EVENT_NAMES, on, send, request, utils, currentScriptInfo } = globalThis.lx;
        if (currentScriptInfo.name !== '野花测试源') {
          throw new Error('missing currentScriptInfo');
        }
        on(EVENT_NAMES.request, ({ source, action, info }) => {
          return new globalThis.Promise((resolve, reject) => {
            const hash = utils.crypto.md5('abc');
            const b64 = utils.buffer.bufToString(utils.buffer.from('hello', 'utf8'), 'base64');
            const aesOut = utils.buffer.bufToString(
              utils.crypto.aesEncrypt(utils.buffer.from('hello', 'utf8'), 'aes-128-ecb', utils.buffer.from('1234567890123456', 'utf8')),
              'hex'
            );
            request('https://api.example.com/url', {
              method: 'POST',
              form: { sign: hash, b64, aesOut, id: info.musicInfo.songmid },
            }, (err, resp) => {
              if (err) return reject(err);
              if (resp.headers['content-type'] !== 'application/json') {
                return reject(new Error('missing resp.headers'));
              }
              resolve(resp.body.url);
            });
          });
        });
        send(EVENT_NAMES.inited, { sources: { kw: { type: 'music', qualitys: ['128k', '320k'] } } });
      `;

      const source = useMusicSourceStore.getState().addLxSource({
        name: '野花测试源',
        supportedPlatforms: ['kw'],
        rawScript: script,
      });

      const url = await resolveLxTrackStreamUrl(source, {
        Id: 'lx:src:kw:999',
        Name: '私奔',
        Type: 'Audio',
        ExternalSourceType: 'lx',
        ExternalPlatform: 'kw',
        ExternalSongMid: '999',
        ExternalLazyResolve: true,
      });

      expect(url).toBe('https://cdn.example.com/signed.mp3');
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const bodyStr = String(fetchMock.mock.calls[0][1]?.body || '');
      // RFC 1321 MD5('abc') = 900150983cd24fb0d6963f7d28e17f72
      expect(bodyStr).toContain('sign=900150983cd24fb0d6963f7d28e17f72');
      expect(bodyStr).toContain('b64=aGVsbG8%3D');
    });

    it('waits for async script initialization and falls back from 320k to 128k', async () => {
      const asyncScript = `
        /**
         * @name 异步源
         */
        (async () => {
          await globalThis.Promise.resolve();
          globalThis.lx.on(globalThis.lx.EVENT_NAMES.request, async ({ info }) => {
            if (info.type === '320k') {
              throw new Error('320k unavailable');
            }
            return { url: 'https://cdn.example.com/fallback-128k.mp3' };
          });
          globalThis.lx.send(globalThis.lx.EVENT_NAMES.inited, {
            sources: { tx: { type: 'music', qualitys: ['128k', '320k'] } },
          });
        })();
      `;

      const source = useMusicSourceStore.getState().addLxSource({
        name: '异步源',
        supportedPlatforms: ['wy'], // stale import-time platform
        rawScript: asyncScript,
      });

      const url = await resolveLxTrackStreamUrl(source, {
        Id: 'lx:src:tx:001',
        Name: '私奔',
        Type: 'Audio',
        ExternalSourceType: 'lx',
        ExternalPlatform: 'tx',
        ExternalSongMid: '001',
        ExternalLazyResolve: true,
      });

      expect(url).toBe('https://cdn.example.com/fallback-128k.mp3');
    });

    it('discovers live script platforms in searchLxSourceTracks even when stored supportedPlatforms are stale', async () => {
      const txOnlyScript = `
        /**
         * @name TX源
         */
        globalThis.lx.on(globalThis.lx.EVENT_NAMES.request, async () => 'https://cdn.example.com/tx.mp3');
        globalThis.lx.send(globalThis.lx.EVENT_NAMES.inited, {
          sources: { tx: { type: 'music', qualitys: ['128k'] } },
        });
      `;

      globalThis.fetch = jest.fn().mockImplementation((url: string) => {
        if (url.includes('c.y.qq.com/soso/fcgi-bin/client_search_cp')) {
          return Promise.resolve({
            ok: true,
            json: async () => ({
              data: {
                song: {
                  list: [
                    {
                      songmid: 'tx_mid_1',
                      songname: '私奔',
                      singer: [{ name: '郑钧' }],
                      albumname: '第三只眼',
                      albummid: 'alb_1',
                      interval: 300,
                    },
                  ],
                },
              },
            }),
          });
        }
        return Promise.resolve({ ok: false, status: 404, json: async () => ({}) });
      });

      const source = useMusicSourceStore.getState().addLxSource({
        name: 'TX源',
        supportedPlatforms: ['kw', 'wy'], // stale platforms
        rawScript: txOnlyScript,
      });

      const tracks = await searchLxSourceTracks(source, '私奔');
      expect(tracks).toHaveLength(1);
      expect(tracks[0].ExternalPlatform).toBe('tx');
      expect(tracks[0].ExternalSongMid).toBe('tx_mid_1');
    });

    it('keeps MusicScreen sourceStrip non-shrinking without maxHeight clipping', () => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const fs = require('fs') as { readFileSync: (p: string, enc: string) => string };
      const screenContent = fs.readFileSync('src/screens/music/MusicScreen.tsx', 'utf8');
      expect(screenContent).toContain('sourceStripWrap');
      expect(screenContent).toContain('flexGrow: 0');
      expect(screenContent).toContain('flexShrink: 0');
      expect(screenContent).not.toContain('maxHeight: 40');
    });

    it('treats version.json URLs as non-API URLs and routes through WebView bridge when hosted', async () => {
      expect(isNonApiDocUrl('https://m-api.ceseet.me/version.json')).toBe(true);
      expect(isNonApiDocUrl('https://api.example.com/music')).toBe(false);

      lxWebViewBridge.registerHost({
        ensureMountedAndReady: async () => true,
        sendPayload: (payload) => {
          if (payload.type === 'load_script') {
            lxWebViewBridge.handleWebViewMessage(
              JSON.stringify({
                type: 'script_loaded',
                callId: payload.callId,
                platforms: ['wy'],
                sources: { wy: { type: 'music', qualitys: ['128k', '320k'] } },
                hasHandler: true,
              })
            );
          } else if (payload.type === 'invoke_request') {
            lxWebViewBridge.handleWebViewMessage(
              JSON.stringify({
                type: 'invoke_result',
                callId: payload.callId,
                result: 'https://cdn.example.com/webview-resolved.mp3',
              })
            );
          }
        },
      });

      const source = useMusicSourceStore.getState().addLxSource({
        name: 'WebView桥接源',
        supportedPlatforms: ['kw'],
        rawScript: `/** @name WebView桥接源 */\nglobalThis.lx.on('request', async () => '');`,
      });

      const url = await resolveLxTrackStreamUrl(source, {
        Id: 'lx:src:wy:186513',
        Name: '私奔',
        Type: 'Audio',
        ExternalSourceType: 'lx',
        ExternalPlatform: 'wy',
        ExternalSongMid: '186513',
        ExternalLazyResolve: true,
      });

      expect(url).toBe('https://cdn.example.com/webview-resolved.mp3');
    });

    it('uses same-origin iframe isolation, onLoadEnd ping, and non-zero keepalive in LxScriptSandboxWebView', () => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const fs = require('fs') as { readFileSync: (p: string, enc: string) => string };
      const webviewContent = fs.readFileSync(
        'src/components/music/LxScriptSandboxWebView.tsx',
        'utf8'
      );

      expect(webviewContent).toContain("document.createElement('iframe')");
      expect(webviewContent).toContain('iframeWin.lx = lxApi');
      expect(webviewContent).toContain("baseUrl: 'https://localhost/'");
      expect(webviewContent).toContain('onLoadEnd={handleLoadEnd}');
      expect(webviewContent).toContain('opacity: 0.01');
      expect(webviewContent).not.toContain('Object.create(window)');
      expect(webviewContent).not.toContain('width: 0');
      expect(webviewContent).not.toContain('opacity: 0,');
      expect(webviewContent).not.toContain('if (inited || (registeredHandler && pendingInitReqs === 0))');
    });

    it('normalizes lxmusic:// links, GitHub/Gitee blob links, and pasted share text', () => {
      expect(
        normalizeLxImportUrl('lxmusic://script/import?url=https%3A%2F%2Fexample.com%2Flx.js')
      ).toBe('https://example.com/lx.js');
      expect(normalizeLxImportUrl('https://github.com/user/repo/blob/main/source.js')).toBe(
        'https://raw.githubusercontent.com/user/repo/main/source.js'
      );
      expect(normalizeLxImportUrl('https://gitee.com/user/repo/blob/master/source.js')).toBe(
        'https://gitee.com/user/repo/raw/master/source.js'
      );
      expect(normalizeLxImportUrl('洛雪音源链接：https://cdn.example.com/lx.js。')).toBe(
        'https://cdn.example.com/lx.js'
      );
    });

    it('rejects HTML pages and follows JSON manifest scriptUrl in fetchAndParseLxMusicSource', async () => {
      globalThis.fetch = jest.fn().mockImplementation((url: string) => {
        if (url.includes('html-page')) {
          return Promise.resolve({
            ok: true,
            status: 200,
            text: async () => '<!DOCTYPE html><html><body>404</body></html>',
          });
        }
        if (url.includes('manifest.json')) {
          return Promise.resolve({
            ok: true,
            status: 200,
            text: async () =>
              '\uFEFF' +
              JSON.stringify({
                name: '合集音乐源',
                version: '2.1.0',
                scriptUrl: 'https://cdn.example.com/actual-source.js',
              }),
          });
        }
        return Promise.resolve({
          ok: true,
          status: 200,
          text: async () =>
            '/** @name 内部源 */\nlx.on("request", async () => "https://cdn.example.com/a.mp3");',
        });
      });

      await expect(fetchAndParseLxMusicSource('https://example.com/html-page')).rejects.toThrow(
        '网页 HTML'
      );

      const parsed = await fetchAndParseLxMusicSource('https://example.com/manifest.json');
      expect(parsed.name).toBe('合集音乐源');
      expect(parsed.version).toBe('2.1.0');
      expect(parsed.scriptUrl).toBe('https://example.com/manifest.json');
      expect(parsed.rawScript).toContain('lx.on');

      const apiJsonParsed = parseLxMusicSource('\uFEFF{"name":"API源","apiUrl":"https://api.music.test"}');
      expect(apiJsonParsed.apiEndpoint).toBe('https://api.music.test');
    });

    it('supports Node-compatible Buffer .toString(encoding) on bufferFrom outputs', () => {
      const buf = bufferFrom('hello', 'utf8');
      expect(buf.toString('base64')).toBe('aGVsbG8=');
      expect(buf.toString('hex')).toBe('68656c6c6f');
      expect(buf.toString()).toBe('hello');
    });

    it('verifies LX script via WebView bridge and resolves stream URL with custom headers', async () => {
      lxWebViewBridge.registerHost({
        ensureMountedAndReady: async () => true,
        sendPayload: (payload) => {
          if (payload.type === 'load_script') {
            lxWebViewBridge.handleWebViewMessage(
              JSON.stringify({
                type: 'script_loaded',
                callId: payload.callId,
                platforms: ['tx', 'wy'],
                sources: { tx: { qualitys: ['128k', 'flac'] }, wy: { qualitys: ['128k'] } },
                hasHandler: true,
              })
            );
          } else if (payload.type === 'invoke_request') {
            lxWebViewBridge.handleWebViewMessage(
              JSON.stringify({
                type: 'invoke_result',
                callId: payload.callId,
                result: {
                  url: 'https://cdn.example.com/with-headers.flac',
                  headers: { Referer: 'https://y.qq.com/' },
                },
              })
            );
          }
        },
      });

      const source = useMusicSourceStore.getState().addLxSource({
        name: '校验测试源',
        supportedPlatforms: ['kw'],
        rawScript: `/** @name 校验测试源 */\nlx.on('request', async () => '');`,
        scriptUrl: 'https://example.com/lx.js',
      });

      const verifyOk = await verifyLxMusicSource(source);
      expect(verifyOk.ok).toBe(true);
      expect(verifyOk.platforms).toEqual(['tx', 'wy']);

      const resolved = await resolveLxTrackStreamUrlDetailed(source, {
        Id: 'lx:src:tx:001',
        Name: '晴天',
        Type: 'Audio',
        ExternalSourceType: 'lx',
        ExternalPlatform: 'tx',
        ExternalSongMid: '001',
        ExternalLazyResolve: true,
      });
      expect(resolved.url).toBe('https://cdn.example.com/with-headers.flac');
      expect(resolved.headers).toEqual({ Referer: 'https://y.qq.com/' });
    });

    it('searches preferredPlatform and supports QQ musicu.fcg CGI response', async () => {
      globalThis.fetch = jest.fn().mockImplementation((url: string) => {
        if (url.includes('u.y.qq.com/cgi-bin/musicu.fcg')) {
          return Promise.resolve({
            ok: true,
            json: async () => ({
              req: {
                data: {
                  body: {
                    song: {
                      list: [
                        {
                          mid: '0039MnYb0qxYhV',
                          name: '晴天',
                          singer: [{ name: '周杰伦' }],
                          album: { name: '叶惠美', mid: '000MkMni19ClKG' },
                          interval: 269,
                        },
                      ],
                    },
                  },
                },
              },
            }),
          });
        }
        return Promise.resolve({ ok: false, status: 404, json: async () => ({}) });
      });

      const source = useMusicSourceStore.getState().addLxSource({
        name: '多平台测试源',
        supportedPlatforms: ['wy', 'tx'],
        rawScript: `/** @name 多平台测试源 */\nglobalThis.lx.on('request', async () => 'https://cdn.example.com/ok.mp3');\nglobalThis.lx.send('inited', { sources: { wy: { type: 'music' }, tx: { type: 'music' } } });`,
      });

      const tracks = await searchLxSourceTracks(source, '晴天', 'tx');
      expect(tracks).toHaveLength(1);
      expect(tracks[0].ExternalPlatform).toBe('tx');
      expect(tracks[0].ExternalSongMid).toBe('0039MnYb0qxYhV');
    });

    it('surfaces descriptive reason from resolveLxTrackStreamUrlDetailed on script init failure', async () => {
      lxWebViewBridge.registerHost({
        ensureMountedAndReady: async () => true,
        sendPayload: (payload) => {
          if (payload.type === 'load_script') {
            lxWebViewBridge.handleWebViewMessage(
              JSON.stringify({
                type: 'script_loaded',
                callId: payload.callId,
                platforms: [],
                sources: {},
                hasHandler: false,
                error: 'Illegal invocation',
              })
            );
          }
        },
      });

      const source = useMusicSourceStore.getState().addLxSource({
        name: '异常源',
        supportedPlatforms: ['wy'],
        rawScript: `/** @name 异常源 */\nthrow new Error('Illegal invocation');`,
      });

      const res = await resolveLxTrackStreamUrlDetailed(source, {
        Id: 'lx:src:wy:123',
        Name: '私奔',
        Type: 'Audio',
        ExternalSourceType: 'lx',
        ExternalPlatform: 'wy',
        ExternalSongMid: '123',
        ExternalLazyResolve: true,
      });

      expect(res.url).toBeNull();
      expect(res.reason).toBe('Illegal invocation');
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
        scriptUrl: 'https://example.com/old.js',
      });
      expect(useMusicSourceStore.getState().sources).toHaveLength(2);
      expect(useMusicSourceStore.getState().activeSourceId).toBe(lx.id);

      useMusicSourceStore.getState().updateLxSource(lx.id, {
        scriptUrl: 'https://example.com/new.js',
        supportedPlatforms: ['wy', 'tx'],
        version: '2.0.0',
      });
      const updatedLx = useMusicSourceStore.getState().sources.find((s) => s.id === lx.id);
      expect(updatedLx?.type).toBe('lx');
      if (updatedLx?.type === 'lx') {
        expect(updatedLx.scriptUrl).toBe('https://example.com/new.js');
        expect(updatedLx.supportedPlatforms).toEqual(['wy', 'tx']);
        expect(updatedLx.version).toBe('2.0.0');
      }

      useMusicSourceStore.getState().removeSource(lx.id);
      expect(useMusicSourceStore.getState().activeSourceId).toBe('emby');
      expect(useMusicSourceStore.getState().sources).toHaveLength(1);
    });
  });
});
