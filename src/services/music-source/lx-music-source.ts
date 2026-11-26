import { LxMusicSourceConfig, MusicTrackItem } from './types';

export interface ParsedLxSourceMetadata {
  name: string;
  version?: string;
  author?: string;
  description?: string;
  supportedPlatforms: string[];
  apiEndpoint?: string;
  rawScript?: string;
  scriptUrl?: string;
}

type LxRequestCallback = (
  err: Error | null,
  resp: { statusCode: number; body: unknown; headers?: Record<string, string> },
  body?: unknown
) => void;

type LxEventHandler = (payload: {
  source: string;
  action: string;
  info: {
    type?: string;
    musicInfo?: {
      songmid?: string;
      hash?: string;
      id?: string;
      name?: string;
      singer?: string;
    };
  };
}) => Promise<string> | string;

const DEFAULT_PLATFORMS = ['kw', 'kg', 'tx', 'wy', 'mg'];

function extractJsDocTag(script: string, tag: string): string | undefined {
  const regex = new RegExp(`@${tag}\\s+([^\\r\\n]+)`, 'i');
  const match = script.match(regex);
  return match?.[1]?.trim();
}

function extractApiEndpoint(script: string): string | undefined {
  const urlMatch = script.match(/https?:\/\/[a-zA-Z0-9.-]+(?::\d+)?(?:\/[^\s'"`)]*)?/);
  return urlMatch?.[0];
}

function createLxRequestBridge() {
  return (
    url: string,
    optionsOrCb?:
      | { method?: string; headers?: Record<string, string>; body?: unknown; timeout?: number }
      | LxRequestCallback,
    maybeCb?: LxRequestCallback
  ) => {
    const callback = typeof optionsOrCb === 'function' ? optionsOrCb : maybeCb;
    const opts = typeof optionsOrCb === 'object' && optionsOrCb !== null ? optionsOrCb : {};
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), opts.timeout || 15000);

    fetch(url, {
      method: opts.method || 'GET',
      headers: opts.headers,
      body:
        opts.body !== undefined
          ? typeof opts.body === 'string'
            ? opts.body
            : JSON.stringify(opts.body)
          : undefined,
      signal: controller.signal,
    })
      .then(async (res) => {
        const text = await res.text();
        let parsed: unknown = text;
        try {
          parsed = JSON.parse(text);
        } catch {
          // keep text body
        }
        callback?.(null, { statusCode: res.status, body: parsed }, parsed);
      })
      .catch((err: unknown) => {
        const error = err instanceof Error ? err : new Error(String(err));
        callback?.(error, { statusCode: 0, body: null }, null);
      })
      .finally(() => clearTimeout(timer));

    return () => controller.abort();
  };
}

interface LxRuntimeResult {
  handler: LxEventHandler | null;
  platforms: string[];
}

export function runLxScriptRuntime(rawScript: string): LxRuntimeResult {
  let registeredHandler: LxEventHandler | null = null;
  let declaredPlatforms: string[] = [];

  const lxApi = {
    EVENT_NAMES: {
      request: 'request',
      inited: 'inited',
      updateAlert: 'updateAlert',
    },
    version: '2.0.0',
    env: 'mobile',
    request: createLxRequestBridge(),
    on: (eventName: string, handler: LxEventHandler) => {
      if (eventName === 'request' && typeof handler === 'function') {
        registeredHandler = handler;
      }
    },
    send: (eventName: string, data?: { sources?: Record<string, unknown> }) => {
      if (eventName === 'inited' && data?.sources && typeof data.sources === 'object') {
        declaredPlatforms = Object.keys(data.sources);
      }
      return Promise.resolve();
    },
    utils: {
      buffer: {
        from: (input: string) => input,
        bufToString: (input: unknown) => String(input ?? ''),
      },
    },
  };

  try {
    const runner = new Function('lx', 'globalThis', rawScript);
    const fakeGlobal = { lx: lxApi };
    runner(lxApi, fakeGlobal);
  } catch {
    // Fallback to static metadata extraction when script uses unsupported Node globals
  }

  return {
    handler: registeredHandler,
    platforms: declaredPlatforms,
  };
}

export function parseLxMusicSource(
  rawContent: string,
  scriptUrl?: string
): ParsedLxSourceMetadata {
  const trimmed = rawContent.trim();
  if (!trimmed) {
    throw new Error('音乐源内容为空');
  }

  // Try JSON format first
  if (trimmed.startsWith('{')) {
    const parsed = JSON.parse(trimmed) as {
      name?: string;
      version?: string;
      author?: string;
      description?: string;
      apiEndpoint?: string;
      url?: string;
      sources?: Record<string, unknown> | string[];
    };
    const platforms = Array.isArray(parsed.sources)
      ? parsed.sources.map(String)
      : parsed.sources && typeof parsed.sources === 'object'
        ? Object.keys(parsed.sources)
        : DEFAULT_PLATFORMS;

    return {
      name: parsed.name?.trim() || '自定义洛雪源',
      version: parsed.version,
      author: parsed.author,
      description: parsed.description,
      supportedPlatforms: platforms.length > 0 ? platforms : DEFAULT_PLATFORMS,
      apiEndpoint: parsed.apiEndpoint || parsed.url,
      rawScript: trimmed,
      scriptUrl,
    };
  }

  // Parse LX JS custom source script
  const name = extractJsDocTag(trimmed, 'name');
  const version = extractJsDocTag(trimmed, 'version');
  const author = extractJsDocTag(trimmed, 'author');
  const description = extractJsDocTag(trimmed, 'description');

  const runtime = runLxScriptRuntime(trimmed);
  const hasLxMarkers =
    Boolean(name) ||
    trimmed.includes('EVENT_NAMES') ||
    trimmed.includes('globalThis.lx') ||
    runtime.handler !== null ||
    runtime.platforms.length > 0;

  if (!hasLxMarkers) {
    throw new Error('未识别到有效的洛雪音乐源脚本或 JSON 配置');
  }

  return {
    name: name || '洛雪自定义源',
    version,
    author,
    description,
    supportedPlatforms:
      runtime.platforms.length > 0 ? runtime.platforms : DEFAULT_PLATFORMS,
    apiEndpoint: extractApiEndpoint(trimmed),
    rawScript: trimmed,
    scriptUrl,
  };
}

export async function fetchAndParseLxMusicSource(
  scriptUrl: string
): Promise<ParsedLxSourceMetadata> {
  const cleanUrl = scriptUrl.trim();
  if (!/^https?:\/\//i.test(cleanUrl)) {
    throw new Error('请输入有效的 http/https 脚本链接');
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(cleanUrl, { signal: controller.signal });
    if (!res.ok) {
      throw new Error(`拉取失败 (HTTP ${res.status})`);
    }
    const text = await res.text();
    return parseLxMusicSource(text, cleanUrl);
  } finally {
    clearTimeout(timer);
  }
}

export async function resolveLxTrackStreamUrl(
  source: LxMusicSourceConfig,
  track: MusicTrackItem,
  quality = '320k'
): Promise<string | null> {
  if (track.ExternalAudioStreamUrl && !track.ExternalLazyResolve) {
    return track.ExternalAudioStreamUrl;
  }

  const platform = track.ExternalPlatform || source.supportedPlatforms[0] || 'kw';
  const songId = track.ExternalSongMid || track.Id.replace(/^lx:[^:]+:/, '');
  const artist = track.Artists?.join(', ') || track.AlbumArtist || '';

  if (source.rawScript && !source.rawScript.trim().startsWith('{')) {
    const runtime = runLxScriptRuntime(source.rawScript);
    if (runtime.handler) {
      const resolved = await runtime.handler({
        source: platform,
        action: 'musicUrl',
        info: {
          type: quality,
          musicInfo: {
            songmid: songId,
            hash: songId,
            id: songId,
            name: track.Name,
            singer: artist,
          },
        },
      });
      if (typeof resolved === 'string' && /^https?:\/\//i.test(resolved)) {
        return resolved;
      }
    }
  }

  if (source.apiEndpoint) {
    const base = source.apiEndpoint.replace(/\/+$/, '');
    const url = `${base}/url/${platform}/${encodeURIComponent(songId)}/${encodeURIComponent(quality)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const res = await fetch(url, { signal: controller.signal });
      if (res.ok) {
        const json = (await res.json()) as { url?: string; data?: string | { url?: string } };
        if (typeof json.url === 'string') return json.url;
        if (typeof json.data === 'string' && /^https?:\/\//i.test(json.data)) return json.data;
        if (typeof json.data === 'object' && json.data?.url) return json.data.url;
      }
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  return null;
}

export async function searchLxSourceTracks(
  source: LxMusicSourceConfig,
  query: string
): Promise<MusicTrackItem[]> {
  const trimmed = query.trim();
  if (!trimmed || !source.apiEndpoint) return [];

  const base = source.apiEndpoint.replace(/\/+$/, '');
  const platform = source.supportedPlatforms[0] || 'kw';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);

  try {
    const res = await fetch(
      `${base}/search?source=${encodeURIComponent(platform)}&keyword=${encodeURIComponent(trimmed)}`,
      { signal: controller.signal }
    );
    if (!res.ok) return [];
    const data = (await res.json()) as {
      list?: {
        id?: string;
        songmid?: string;
        name?: string;
        singer?: string;
        albumName?: string;
        interval?: number;
        img?: string;
        url?: string;
      }[];
    };
    const items = Array.isArray(data?.list) ? data.list : [];
    return items.map((entry, idx) => {
      const mid = String(entry.songmid || entry.id || idx);
      return {
        Id: `lx:${source.id}:${mid}`,
        Name: entry.name || '未知曲目',
        Type: 'Audio',
        Artists: entry.singer ? [entry.singer] : undefined,
        AlbumArtist: entry.singer,
        Album: entry.albumName,
        RunTimeTicks: entry.interval ? entry.interval * 10000000 : undefined,
        ExternalAudioStreamUrl: entry.url,
        ExternalArtworkUrl: entry.img,
        ExternalSourceType: 'lx',
        ExternalSourceId: source.id,
        ExternalPlatform: platform,
        ExternalSongMid: mid,
        ExternalLazyResolve: !entry.url,
      };
    });
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}
