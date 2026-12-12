import TrackPlayer from 'react-native-track-player';
import { buildLxSandboxHtml } from '../components/music/LxScriptSandboxWebView';
import {
  clearLxRuntimeCache,
  fetchAndParseLxMusicSource,
  resolveLxTrackStreamUrlDetailed,
  searchLxSourceTracks,
  verifyLxMusicSource,
} from '../services/music-source/lx-music-source';
import { md5Hex } from '../services/music-source/lx-crypto-utils';
import {
  encodePayloadToBase64Chunks,
  lxWebViewBridge,
} from '../services/music-source/lx-webview-bridge';
import { useLocalMusicStore } from '../services/music-source/local-music-store';
import { useMusicSourceStore } from '../services/music-source/music-source-store';
import { MusicTrackItem } from '../services/music-source/types';
import { storageService } from '../services/storage/storage-service';
import { useMusicStore } from '../stores/music-player-store';
import { useLicenseStore } from '../stores/license-store';

const GRASS_SOURCE_URL =
  'https://raw.githubusercontent.com/pdone/lx-music-source/main/grass/latest.js';

const runtimeEnv = (
  globalThis as { process?: { env?: Record<string, string | undefined> } }
).process?.env;
const describeLive = runtimeEnv?.RUN_LIVE_LX_TEST === '1' ? describe : describe.skip;

interface VmModule {
  createContext: (sandbox?: Record<string, unknown>) => Record<string, unknown>;
  runInContext: (code: string, contextifiedObject: Record<string, unknown>) => unknown;
}

interface SandboxBridgeGlobal {
  ping?: () => void;
  receiveChunk?: (msgId: string, idx: number, total: number, chunk: string) => void;
}

function mountRealLxWebViewSandbox(): { teardown: () => void } {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const vm = require('vm') as VmModule;

  const html = buildLxSandboxHtml();
  const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);
  if (!scriptMatch || !scriptMatch[1]) {
    throw new Error('Failed to extract sandbox <script> from buildLxSandboxHtml()');
  }

  const activeTimers = new Set<ReturnType<typeof setTimeout>>();
  const trackedSetTimeout = (
    fn: (...args: unknown[]) => void,
    ms?: number,
    ...args: unknown[]
  ) => {
    const id = setTimeout(() => {
      activeTimers.delete(id);
      fn(...args);
    }, ms);
    activeTimers.add(id);
    return id;
  };
  const trackedClearTimeout = (id: ReturnType<typeof setTimeout> | undefined) => {
    if (id !== undefined) {
      activeTimers.delete(id);
      clearTimeout(id);
    }
  };

  const iframeNodes: { contentWindow: Record<string, unknown>; parentNode: unknown }[] = [];

  const createIframeElement = () => {
    const iframeCtxObj: Record<string, unknown> = {
      setTimeout: trackedSetTimeout,
      clearTimeout: trackedClearTimeout,
      console,
      TextDecoder: globalThis.TextDecoder,
      crypto: globalThis.crypto,
      // Provide globals that buildLxSandboxHtml() explicitly blocks to verify isolation works
      fetch: globalThis.fetch,
      XMLHttpRequest: function FakeXHR() {},
      WebSocket: function FakeWS() {},
      EventSource: function FakeES() {},
      localStorage: {},
      sessionStorage: {},
      indexedDB: {},
    };
    const iframeCtx = vm.createContext(iframeCtxObj);
    vm.runInContext(
      'this.window = this; this.self = this; this.globalThis = this; this.Function = Function;',
      iframeCtx
    );
    const node = {
      style: {} as Record<string, string>,
      contentWindow: iframeCtx,
      parentNode: null as unknown,
    };
    iframeNodes.push(node);
    return node;
  };

  const sandboxCtxObj: Record<string, unknown> = {
    setTimeout: trackedSetTimeout,
    clearTimeout: trackedClearTimeout,
    console,
    TextDecoder: globalThis.TextDecoder,
    crypto: globalThis.crypto,
    ReactNativeWebView: {
      postMessage: (raw: string) => {
        lxWebViewBridge.handleWebViewMessage(raw);
      },
    },
    document: {
      createElement: (tag: string) => {
        if (tag.toLowerCase() === 'iframe') {
          return createIframeElement();
        }
        return { style: {}, parentNode: null };
      },
      body: {
        appendChild: (el: { parentNode: unknown }) => {
          el.parentNode = true;
          return el;
        },
        removeChild: (el: { parentNode: unknown }) => {
          el.parentNode = null;
          return el;
        },
      },
    },
  };

  const sandboxCtx = vm.createContext(sandboxCtxObj);
  vm.runInContext(
    'this.window = this; this.self = this; this.globalThis = this;',
    sandboxCtx
  );

  let msgSeq = 0;
  let scriptEvaluated = false;

  const ensureScriptLoadedInVm = () => {
    if (!scriptEvaluated) {
      scriptEvaluated = true;
      vm.runInContext(scriptMatch[1], sandboxCtx);
    }
  };

  lxWebViewBridge.registerHost({
    ensureMountedAndReady: async () => {
      ensureScriptLoadedInVm();
      const bridge = sandboxCtx.__lxBridge as SandboxBridgeGlobal | undefined;
      bridge?.ping?.();
      return lxWebViewBridge.waitForSandboxReady(10000);
    },
    sendPayload: (payload: Record<string, unknown>) => {
      ensureScriptLoadedInVm();
      const bridge = sandboxCtx.__lxBridge as SandboxBridgeGlobal | undefined;
      const msgId = `vm_${++msgSeq}`;
      const chunks = encodePayloadToBase64Chunks(payload, 32 * 1024);
      const total = chunks.length;
      for (let i = 0; i < total; i++) {
        bridge?.receiveChunk?.(msgId, i, total, chunks[i]);
      }
    },
  });

  ensureScriptLoadedInVm();

  return {
    teardown: () => {
      for (const timer of activeTimers) {
        clearTimeout(timer);
      }
      activeTimers.clear();
      lxWebViewBridge.resetForTests();
    },
  };
}

describe('LX WebView HTML/JS sandbox & playback E2E', () => {
  const originalFetch = globalThis.fetch;
  let teardownSandbox: (() => void) | null = null;

  beforeEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
    clearLxRuntimeCache();
    lxWebViewBridge.resetForTests();
    storageService.preferences.clearAll();
    useMusicSourceStore.setState({
      sources: [],
      activeSourceId: 'emby',
    });
    useMusicStore.setState({
      currentTrack: null,
      playlist: [],
      currentIndex: -1,
      isPlaying: false,
      isBuffering: false,
      currentTime: 0,
      duration: 0,
      lyrics: null,
      currentLyricIndex: -1,
      isPlayerModalVisible: false,
    });
    useLicenseStore.setState((s) => ({
      status: { ...s.status, plan: 'pro', isPro: true },
      modalOpen: false,
      pendingFeature: null,
    }));
    jest
      .spyOn(useLocalMusicStore.getState(), 'getUsableLocalUri')
      .mockResolvedValue(null);
    jest
      .spyOn(useLocalMusicStore.getState(), 'recordAndCacheTrack')
      .mockResolvedValue();
  });

  afterEach(() => {
    teardownSandbox?.();
    teardownSandbox = null;
    globalThis.fetch = originalFetch;
  });

  it('executes real buildLxSandboxHtml() iframe sandbox and drives useMusicStore.playSong offline', async () => {
    const fakeScript = `
/**
 * @name 野草离线模拟源
 * @version 1
 */
const { EVENT_NAMES, request, on, send, currentScriptInfo, utils } = globalThis.lx;
const scriptMd5 = utils.crypto.md5(currentScriptInfo.rawScript.trim());
request('https://registry.npmmirror.com/grass-source-info/latest', { method: 'GET' }, (err, resp) => {
  if (err || !resp || !resp.body) {
    return;
  }
  const info = resp.body.vinfo[currentScriptInfo.version];
  if (info.m && scriptMd5 !== info.m) {
    throw new Error('MD5 mismatch');
  }
  on(EVENT_NAMES.request, ({ source, action, info: reqInfo }) => {
    if (action !== 'musicUrl') throw new Error('unsupported action');
    const path = '/url/' + source + '/' + reqInfo.musicInfo.songmid + '/' + reqInfo.type;
    const tag = utils.buffer.bufToString(utils.buffer.from(JSON.stringify(path.match(/(?:\\d\\w)+/g))), 'hex');
    return new Promise((resolve, reject) => {
      request('http://97.64.37.235/grass-source' + path, { method: 'GET', headers: { tag } }, (rErr, rResp) => {
        if (rErr) return reject(rErr);
        if (rResp.body.code !== 200) return reject(new Error(rResp.body.msg || 'upstream error'));
        resolve(rResp.body.data);
      });
    });
  });
  send(EVENT_NAMES.inited, {
    sources: {
      kw: { type: 'music', actions: ['musicUrl'], qualitys: ['kw', '128k'] },
    },
  });
});
`.trim();

    const expectedMd5 = md5Hex(fakeScript);

    globalThis.fetch = jest.fn().mockImplementation((url: string) => {
      if (url.includes('grass-source-info/latest')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          statusText: 'OK',
          headers: new Map([['content-type', 'application/json']]),
          text: async () =>
            JSON.stringify({
              vinfo: {
                '1': { s: 'kw|128k', m: expectedMd5 },
              },
              lv: '1',
            }),
        });
      }
      if (url.includes('97.64.37.235/grass-source/url/kw/228908/128k')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          statusText: 'OK',
          headers: new Map([['content-type', 'application/json']]),
          text: async () =>
            JSON.stringify({
              code: 200,
              data: 'https://cdn.example.com/grass-228908-128k.mp3',
            }),
        });
      }
      return Promise.resolve({
        ok: false,
        status: 404,
        statusText: 'Not Found',
        headers: new Map(),
        text: async () => JSON.stringify({ code: 404, msg: 'not found' }),
      });
    }) as unknown as typeof fetch;

    teardownSandbox = mountRealLxWebViewSandbox().teardown;

    const source = useMusicSourceStore.getState().addLxSource({
      name: '野草离线模拟源',
      version: '1',
      supportedPlatforms: ['kw', 'kg', 'tx', 'wy', 'mg'],
      rawScript: fakeScript,
    });

    const verify = await verifyLxMusicSource(source);
    expect(verify.ok).toBe(true);
    expect(verify.platforms).toEqual(['kw']);

    const track: MusicTrackItem = {
      Id: `lx:${source.id}:kw:228908`,
      Name: '晴天',
      Type: 'Audio',
      Artists: ['周杰伦'],
      Album: '叶惠美',
      RunTimeTicks: 2690000000,
      ExternalSourceType: 'lx',
      ExternalSourceId: source.id,
      ExternalPlatform: 'kw',
      ExternalSongMid: '228908',
      ExternalLazyResolve: true,
    };

    await useMusicStore.getState().playSong(track, [track]);

    expect(TrackPlayer.add).toHaveBeenCalledTimes(1);
    expect(TrackPlayer.play).toHaveBeenCalledTimes(1);
    expect(useMusicStore.getState().currentTrack?.ExternalAudioStreamUrl).toBe(
      'https://cdn.example.com/grass-228908-128k.mp3'
    );

    // Without Pro license, LX lazy-stream resolution should be gated
    useLicenseStore.setState((s) => ({
      status: { ...s.status, plan: 'free', isPro: false },
      modalOpen: false,
      pendingFeature: null,
    }));
    await useMusicStore.getState().playSong(track, [track]);
    expect(useLicenseStore.getState().modalOpen).toBe(true);
    expect(useLicenseStore.getState().pendingFeature).toBe('lx-music-source');
  });

  it('enriches empty Error rejections with upstream HTTP 403 status and host', async () => {
    const fakeScript = `
/**
 * @name 野草403诊断源
 * @version 1
 */
const { EVENT_NAMES, request, on, send } = globalThis.lx;
on(EVENT_NAMES.request, ({ source, info: reqInfo }) => {
  return new Promise((resolve, reject) => {
    request('http://97.64.37.235/grass-source/url/' + source + '/' + reqInfo.musicInfo.songmid + '/' + reqInfo.type, { method: 'GET' }, (err, resp) => {
      if (err) return reject(err);
      if (!resp || !resp.body || resp.body.code !== 200) {
        return reject(new Error(resp && resp.body && resp.body.msg));
      }
      resolve(resp.body.data);
    });
  });
});
send(EVENT_NAMES.inited, {
  sources: {
    kw: { type: 'music', actions: ['musicUrl'], qualitys: ['128k'] },
  },
});
`.trim();

    globalThis.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 403,
      statusText: 'Forbidden',
      headers: new Map([['content-type', 'text/html']]),
      text: async () => '<html><head><title>403 Forbidden</title></head><body>403</body></html>',
    }) as unknown as typeof fetch;

    teardownSandbox = mountRealLxWebViewSandbox().teardown;

    const source = useMusicSourceStore.getState().addLxSource({
      name: '野草403诊断源',
      version: '1',
      supportedPlatforms: ['kw'],
      rawScript: fakeScript,
    });

    const resolved = await resolveLxTrackStreamUrlDetailed(source, {
      Id: `lx:${source.id}:kw:228908`,
      Name: '晴天',
      Type: 'Audio',
      ExternalSourceType: 'lx',
      ExternalSourceId: source.id,
      ExternalPlatform: 'kw',
      ExternalSongMid: '228908',
      ExternalLazyResolve: true,
    });

    expect(resolved.url).toBeNull();
    expect(resolved.reason).toContain('HTTP 403');
    expect(resolved.reason).toContain('97.64.37.235');
  });

  describeLive('LIVE grass/latest.js end-to-end verification', () => {
    it('imports grass/latest.js, initializes sandbox, searches, resolves stream URL, and triggers TrackPlayer.play', async () => {
      globalThis.fetch = originalFetch;
      teardownSandbox = mountRealLxWebViewSandbox().teardown;

      // Stage 1: Import & parse
      const liveUrl = runtimeEnv?.LIVE_LX_SOURCE_URL || GRASS_SOURCE_URL;
      const parsed = await fetchAndParseLxMusicSource(liveUrl);
      const rawTrimmedMd5 = parsed.rawScript ? md5Hex(parsed.rawScript.trim()) : '';
      console.log('[LIVE_GRASS][Stage1:Import]', {
        url: liveUrl,
        name: parsed.name,
        version: parsed.version,
        supportedPlatforms: parsed.supportedPlatforms,
        apiEndpoint: parsed.apiEndpoint,
        rawScriptLength: parsed.rawScript?.length ?? 0,
        rawTrimmedMd5,
      });

      const source = useMusicSourceStore.getState().addLxSource(parsed);

      // Stage 2: Verify / initialize script inside real buildLxSandboxHtml() iframe VM
      const verify = await verifyLxMusicSource(source);
      console.log('[LIVE_GRASS][Stage2:VerifySandbox]', verify);

      // Stage 3: Search tracks across live discovered platforms
      const tracks = await searchLxSourceTracks(source, '周杰伦');
      console.log('[LIVE_GRASS][Stage3:Search]', {
        totalTracks: tracks.length,
        platforms: Array.from(new Set(tracks.map((t) => t.ExternalPlatform))),
        sampleTracks: tracks.slice(0, 3).map((t) => ({
          Id: t.Id,
          Name: t.Name,
          Artists: t.Artists,
          ExternalPlatform: t.ExternalPlatform,
          ExternalSongMid: t.ExternalSongMid,
        })),
      });

      const targetTrack: MusicTrackItem =
        tracks[0] || {
          Id: `lx:${source.id}:kw:228908`,
          Name: '晴天',
          Type: 'Audio',
          Artists: ['周杰伦'],
          ExternalSourceType: 'lx',
          ExternalSourceId: source.id,
          ExternalPlatform: verify.platforms[0] || 'kw',
          ExternalSongMid: '228908',
          ExternalLazyResolve: true,
        };

      // Stage 4: Resolve stream URL & probe reachability
      const resolved = await resolveLxTrackStreamUrlDetailed(source, targetTrack);
      console.log('[LIVE_GRASS][Stage4:ResolveUrl]', resolved);

      if (resolved.url) {
        try {
          const probe = await originalFetch(resolved.url, {
            method: 'GET',
            headers: {
              Range: 'bytes=0-1023',
              ...(resolved.headers || {}),
            },
          });
          console.log('[LIVE_GRASS][Stage4b:StreamProbe]', {
            status: probe.status,
            ok: probe.ok,
            contentType: probe.headers.get('content-type'),
            contentLength: probe.headers.get('content-length'),
          });
        } catch (probeErr) {
          console.warn(
            '[LIVE_GRASS][Stage4b:StreamProbeError]',
            probeErr instanceof Error ? probeErr.message : String(probeErr)
          );
        }
      }

      // Stage 5: Full store playback flow
      let playError: string | null = null;
      try {
        await useMusicStore
          .getState()
          .playSong(targetTrack, tracks.length > 0 ? tracks : [targetTrack]);
      } catch (err) {
        playError = err instanceof Error ? err.message : String(err);
        console.error('[LIVE_GRASS][Stage5:PlaySongError]', playError);
      }

      console.log('[LIVE_GRASS][Stage5:PlayResult]', {
        playError,
        trackPlayerAddCalls: (TrackPlayer.add as jest.Mock).mock.calls.length,
        trackPlayerPlayCalls: (TrackPlayer.play as jest.Mock).mock.calls.length,
        playedUrl: useMusicStore.getState().currentTrack?.ExternalAudioStreamUrl ?? null,
      });

      expect(verify.ok).toBe(true);
      expect(resolved.url).toMatch(/^https?:\/\//i);
      expect(playError).toBeNull();
      expect(TrackPlayer.play).toHaveBeenCalledTimes(1);
    }, 60000);
  });
});
