import { LxMusicSourceConfig, MusicTrackItem } from './types';
import { fetchWithTimeout, withTimeout } from '../network/timeout-helper';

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

function isNonApiDocUrl(url: string): boolean {
  const lower = url.toLowerCase();
  return (
    lower.includes('github.com') ||
    lower.includes('gitee.com') ||
    lower.includes('raw.githubusercontent.com') ||
    lower.includes('greasyfork.org') ||
    lower.includes('jsdelivr.net')
  );
}

function extractApiEndpoint(script: string): string | undefined {
  // Strip block and line comments so @homepage / documentation URLs are ignored
  const stripped = script
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|\s)\/\/[^\r\n]*/g, ' ');
  const matches = stripped.match(/https?:\/\/[a-zA-Z0-9.-]+(?::\d+)?(?:\/[^\s'"`)]*)?/g);
  if (!matches) return undefined;
  return matches.find((url) => !isNonApiDocUrl(url));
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
    const runner = new Function('lx', 'globalThis', 'window', 'self', rawScript);
    const fakeGlobal = { lx: lxApi };
    runner(lxApi, fakeGlobal, fakeGlobal, fakeGlobal);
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
  scriptUrl: string,
  signal?: AbortSignal
): Promise<ParsedLxSourceMetadata> {
  const cleanUrl = scriptUrl.trim();
  if (!/^https?:\/\//i.test(cleanUrl)) {
    throw new Error('请输入有效的 http/https 脚本链接');
  }
  const res = await fetchWithTimeout(
    cleanUrl,
    signal ? { signal } : undefined,
    12000,
    '连接洛雪音乐源超时，请检查链接或网络状态'
  );
  if (!res.ok) {
    throw new Error(`拉取失败 (HTTP ${res.status})`);
  }
  const text = await withTimeout(res.text(), 12000, {
    message: '读取洛雪音乐源内容超时，请检查网络连接',
  });
  if (signal?.aborted) {
    const abortErr = new Error('已取消导入');
    abortErr.name = 'AbortError';
    throw abortErr;
  }
  return parseLxMusicSource(text, cleanUrl);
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
      const resolved = (await runtime.handler({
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
      })) as unknown;
      if (typeof resolved === 'string' && /^https?:\/\//i.test(resolved)) {
        return resolved;
      }
      if (resolved && typeof resolved === 'object') {
        const obj = resolved as { url?: unknown; data?: unknown };
        if (typeof obj.url === 'string' && /^https?:\/\//i.test(obj.url)) {
          return obj.url;
        }
        if (typeof obj.data === 'string' && /^https?:\/\//i.test(obj.data)) {
          return obj.data;
        }
      }
    }
  }

  if (source.apiEndpoint) {
    const base = source.apiEndpoint.replace(/\/+$/, '');
    const url = `${base}/url/${platform}/${encodeURIComponent(songId)}/${encodeURIComponent(quality)}`;
    try {
      const res = await fetchWithTimeout(
        url,
        undefined,
        12000,
        '连接洛雪音乐源超时，请检查链接或网络状态'
      );
      if (res.ok) {
        const json = (await res.json()) as { url?: string; data?: string | { url?: string } };
        if (typeof json.url === 'string') return json.url;
        if (typeof json.data === 'string' && /^https?:\/\//i.test(json.data)) return json.data;
        if (typeof json.data === 'object' && json.data?.url) return json.data.url;
      }
    } catch {
      return null;
    }
  }

  return null;
}

function buildLxTrackItem(
  sourceId: string,
  platform: string,
  entry: {
    mid: string;
    name: string;
    singer?: string;
    album?: string;
    durationSec?: number;
    artworkUrl?: string;
    streamUrl?: string;
  }
): MusicTrackItem {
  return {
    Id: `lx:${sourceId}:${platform}:${entry.mid}`,
    Name: entry.name || '未知曲目',
    Type: 'Audio',
    Artists: entry.singer ? [entry.singer] : undefined,
    AlbumArtist: entry.singer,
    Album: entry.album,
    RunTimeTicks: entry.durationSec ? Math.round(entry.durationSec) * 10000000 : undefined,
    ExternalAudioStreamUrl: entry.streamUrl,
    ExternalArtworkUrl: entry.artworkUrl,
    ExternalSourceType: 'lx',
    ExternalSourceId: sourceId,
    ExternalPlatform: platform,
    ExternalSongMid: entry.mid,
    ExternalLazyResolve: !entry.streamUrl,
  };
}

async function searchCustomEndpoint(
  source: LxMusicSourceConfig,
  keyword: string
): Promise<MusicTrackItem[]> {
  if (!source.apiEndpoint || isNonApiDocUrl(source.apiEndpoint)) return [];
  const base = source.apiEndpoint.replace(/\/+$/, '');
  const platform = source.supportedPlatforms[0] || 'kw';
  try {
    const res = await fetchWithTimeout(
      `${base}/search?source=${encodeURIComponent(platform)}&keyword=${encodeURIComponent(keyword)}`,
      undefined,
      4500,
      '连接洛雪音乐源超时'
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
    return items.map((entry, idx) =>
      buildLxTrackItem(source.id, platform, {
        mid: String(entry.songmid || entry.id || idx),
        name: entry.name || '未知曲目',
        singer: entry.singer,
        album: entry.albumName,
        durationSec: entry.interval,
        artworkUrl: entry.img,
        streamUrl: entry.url,
      })
    );
  } catch {
    return [];
  }
}

async function searchNeteaseTracks(sourceId: string, keyword: string): Promise<MusicTrackItem[]> {
  try {
    const res = await fetchWithTimeout(
      `https://music.163.com/api/search/get/web?csrf_token=&s=${encodeURIComponent(keyword)}&type=1&offset=0&total=true&limit=25`,
      { headers: { 'User-Agent': 'Mozilla/5.0' } },
      8000,
      '搜索网易云曲库超时'
    );
    if (!res.ok) return [];
    const json = (await res.json()) as {
      result?: {
        songs?: {
          id?: number | string;
          name?: string;
          duration?: number;
          artists?: { name?: string }[];
          album?: { name?: string };
        }[];
      };
    };
    const songs = Array.isArray(json?.result?.songs) ? json.result.songs : [];
    return songs
      .filter((s) => s.id !== undefined && s.name)
      .map((s) =>
        buildLxTrackItem(sourceId, 'wy', {
          mid: String(s.id),
          name: s.name || '未知曲目',
          singer: s.artists?.map((a) => a.name).filter(Boolean).join(', '),
          album: s.album?.name,
          durationSec: typeof s.duration === 'number' ? s.duration / 1000 : undefined,
        })
      );
  } catch {
    return [];
  }
}

async function searchKugouTracks(sourceId: string, keyword: string): Promise<MusicTrackItem[]> {
  try {
    const res = await fetchWithTimeout(
      `https://songsearch.kugou.com/song_search_v2?keyword=${encodeURIComponent(keyword)}&platform=WebFilter&format=json&page=1&pagesize=25`,
      { headers: { 'User-Agent': 'Mozilla/5.0' } },
      8000,
      '搜索酷狗曲库超时'
    );
    if (!res.ok) return [];
    const json = (await res.json()) as {
      data?: {
        lists?: {
          FileHash?: string;
          HQFileHash?: string;
          SQFileHash?: string;
          OriSongName?: string;
          SongName?: string;
          SingerName?: string;
          AlbumName?: string;
          Duration?: number;
          Image?: string;
        }[];
      };
    };
    const lists = Array.isArray(json?.data?.lists) ? json.data.lists : [];
    return lists
      .map((entry) => {
        const hash = entry.FileHash || entry.HQFileHash || entry.SQFileHash;
        if (!hash) return null;
        return buildLxTrackItem(sourceId, 'kg', {
          mid: hash,
          name: entry.OriSongName || entry.SongName || '未知曲目',
          singer: entry.SingerName,
          album: entry.AlbumName,
          durationSec: entry.Duration,
          artworkUrl: entry.Image
            ? entry.Image.replace('{size}', '400').replace(/^http:\/\//i, 'https://')
            : undefined,
        });
      })
      .filter((x): x is MusicTrackItem => x !== null);
  } catch {
    return [];
  }
}

export function parseKuwoSearchResponse(raw: string): {
  mid: string;
  name: string;
  singer?: string;
  album?: string;
  durationSec?: number;
  artworkUrl?: string;
}[] {
  const absMatch = raw.match(/'abslist'\s*:\s*\[([\s\S]*)\]/);
  if (!absMatch) return [];
  const results: {
    mid: string;
    name: string;
    singer?: string;
    album?: string;
    durationSec?: number;
    artworkUrl?: string;
  }[] = [];
  const objRegex = /\{([^{}]*)\}/g;
  let objMatch: RegExpExecArray | null;
  while ((objMatch = objRegex.exec(absMatch[1])) !== null) {
    const record: Record<string, string> = {};
    const kvRegex = /'([^']+)'\s*:\s*'((?:\\.|[^'\\])*)'/g;
    let kvMatch: RegExpExecArray | null;
    while ((kvMatch = kvRegex.exec(objMatch[1])) !== null) {
      record[kvMatch[1]] = kvMatch[2];
    }
    const rawId = record.DC_TARGETID || (record.MUSICRID || '').replace(/^MUSIC_/, '');
    if (!rawId) continue;
    const durationNum = record.DURATION ? parseInt(record.DURATION, 10) : NaN;
    const picShort = record.web_albumpic_short;
    results.push({
      mid: rawId,
      name: record.SONGNAME || '未知曲目',
      singer: record.ARTIST,
      album: record.ALBUM,
      durationSec: !isNaN(durationNum) && durationNum > 0 ? durationNum : undefined,
      artworkUrl: picShort ? `https://img1.kuwo.cn/star/albumcover/${picShort}` : undefined,
    });
  }
  return results;
}

async function searchKuwoTracks(sourceId: string, keyword: string): Promise<MusicTrackItem[]> {
  try {
    const res = await fetchWithTimeout(
      `https://search.kuwo.cn/r.s?all=${encodeURIComponent(keyword)}&ft=music&itemset=web_2013&client=kt&pn=0&rn=25&rformat=json&encoding=utf8`,
      { headers: { 'User-Agent': 'Mozilla/5.0' } },
      8000,
      '搜索酷我曲库超时'
    );
    if (!res.ok) return [];
    const raw = await res.text();
    return parseKuwoSearchResponse(raw).map((entry) => buildLxTrackItem(sourceId, 'kw', entry));
  } catch {
    return [];
  }
}

export async function searchLxSourceTracks(
  source: LxMusicSourceConfig,
  query: string
): Promise<MusicTrackItem[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  // 1. Custom JSON/REST API source search if provided
  const customTracks = await searchCustomEndpoint(source, trimmed);
  if (customTracks.length > 0) {
    return customTracks;
  }

  // 2. Standard LX custom scripts only resolve URLs (musicUrl), so search public platform catalogs
  //    matching the source's declared platforms and lazily resolve playback URLs via the LX script.
  const searchOrder: ('wy' | 'kg' | 'kw')[] = [];
  for (const plat of source.supportedPlatforms) {
    if ((plat === 'wy' || plat === 'kg' || plat === 'kw') && !searchOrder.includes(plat)) {
      searchOrder.push(plat);
    }
  }
  for (const fallback of ['wy', 'kg', 'kw'] as const) {
    if (!searchOrder.includes(fallback)) {
      searchOrder.push(fallback);
    }
  }

  for (const plat of searchOrder) {
    const tracks =
      plat === 'wy'
        ? await searchNeteaseTracks(source.id, trimmed)
        : plat === 'kg'
          ? await searchKugouTracks(source.id, trimmed)
          : await searchKuwoTracks(source.id, trimmed);
    if (tracks.length > 0) {
      return tracks;
    }
  }

  return [];
}
