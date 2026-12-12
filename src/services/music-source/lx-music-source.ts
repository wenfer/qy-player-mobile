import { LxMusicSourceConfig, MusicTrackItem } from './types';
import { fetchWithTimeout, withTimeout } from '../network/timeout-helper';
import {
  aesEncrypt,
  bufferFrom,
  bufferToString,
  md5Hex,
  randomBytes,
} from './lx-crypto-utils';
import {
  LxSourceDeclaration,
  lxWebViewBridge,
  serializeFormUrlEncoded,
} from './lx-webview-bridge';

function isHermesEngine(): boolean {
  return typeof (globalThis as { HermesInternal?: unknown }).HermesInternal !== 'undefined';
}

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
  resp: {
    statusCode: number;
    statusMessage?: string;
    body: unknown;
    headers: Record<string, string>;
    raw?: string;
  },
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
      strMediaMid?: string;
      copyrightId?: string;
      name?: string;
      singer?: string;
      albumName?: string;
      interval?: string;
      types?: { type: string; size: string }[];
      _types?: Record<string, { size: string }>;
      meta?: Record<string, unknown>;
    };
  };
}) => Promise<unknown> | unknown;

const DEFAULT_PLATFORMS = ['kw', 'kg', 'tx', 'wy', 'mg'];

function extractJsDocTag(script: string, tag: string): string | undefined {
  const regex = new RegExp(`@${tag}\\s+([^\\r\\n]+)`, 'i');
  const match = script.match(regex);
  return match?.[1]?.trim();
}

export function isNonApiDocUrl(url: string): boolean {
  const lower = url.toLowerCase();
  const pathPart = lower.split('?')[0].split('#')[0];
  return (
    lower.includes('github.com') ||
    lower.includes('gitee.com') ||
    lower.includes('raw.githubusercontent.com') ||
    lower.includes('greasyfork.org') ||
    lower.includes('jsdelivr.net') ||
    /\.(json|js|md|txt)$/i.test(pathPart)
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

function createLxRequestBridge(onPendingChange?: (delta: number) => void) {
  return (
    url: string,
    optionsOrCb?:
      | {
          method?: string;
          headers?: Record<string, unknown>;
          body?: unknown;
          json?: unknown;
          form?: Record<string, unknown>;
          timeout?: number;
        }
      | LxRequestCallback,
    maybeCb?: LxRequestCallback
  ) => {
    const callback = typeof optionsOrCb === 'function' ? optionsOrCb : maybeCb;
    const opts = typeof optionsOrCb === 'object' && optionsOrCb !== null ? optionsOrCb : {};
    const controller = new AbortController();
    const timeoutMs =
      typeof opts.timeout === 'number' && opts.timeout > 0
        ? Math.min(opts.timeout, 12000)
        : 8000;
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    const headers: Record<string, string> = {};
    if (opts.headers && typeof opts.headers === 'object') {
      for (const [k, v] of Object.entries(opts.headers)) {
        if (v !== undefined && v !== null) {
          headers[k] = String(v);
        }
      }
    }
    if (!Object.keys(headers).some((k) => k.toLowerCase() === 'user-agent')) {
      headers['User-Agent'] = 'lx-music-mobile/2.0.0';
    }

    const method = (opts.method || 'GET').toUpperCase();
    let requestBody: string | undefined;
    if (opts.form && typeof opts.form === 'object') {
      requestBody = serializeFormUrlEncoded(opts.form);
      if (!Object.keys(headers).some((k) => k.toLowerCase() === 'content-type')) {
        headers['Content-Type'] = 'application/x-www-form-urlencoded';
      }
    } else if (opts.json !== undefined) {
      requestBody = JSON.stringify(opts.json);
      if (!Object.keys(headers).some((k) => k.toLowerCase() === 'content-type')) {
        headers['Content-Type'] = 'application/json';
      }
    } else if (opts.body !== undefined) {
      if (typeof opts.body === 'string') {
        requestBody = opts.body;
      } else {
        requestBody = JSON.stringify(opts.body);
        if (!Object.keys(headers).some((k) => k.toLowerCase() === 'content-type')) {
          headers['Content-Type'] = 'application/json';
        }
      }
    }
    const finalBody = method === 'GET' || method === 'HEAD' ? undefined : requestBody;

    onPendingChange?.(1);

    fetch(url, {
      method,
      headers,
      body: finalBody,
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
        const respHeaders: Record<string, string> = {};
        res.headers?.forEach?.((value, key) => {
          respHeaders[key.toLowerCase()] = value;
        });
        callback?.(
          null,
          {
            statusCode: res.status,
            statusMessage: res.statusText || '',
            headers: respHeaders,
            body: parsed,
            raw: text,
          },
          parsed
        );
      })
      .catch((err: unknown) => {
        const error = err instanceof Error ? err : new Error(String(err));
        callback?.(error, { statusCode: 0, headers: {}, body: null }, null);
      })
      .finally(() => {
        clearTimeout(timer);
        onPendingChange?.(-1);
      });

    return () => controller.abort();
  };
}

export interface LxRuntimeResult {
  handler: LxEventHandler | null;
  platforms: string[];
  sources: Record<string, LxSourceDeclaration>;
  inited: boolean;
  initedPromise: Promise<void>;
  hasPendingInitRequests: () => boolean;
  error?: string;
}

const lxRuntimeCache = new Map<string, LxRuntimeResult>();

export function clearLxRuntimeCache(): void {
  lxRuntimeCache.clear();
}

export function runLxScriptRuntime(
  rawScript: string,
  scriptMeta?: Partial<Pick<ParsedLxSourceMetadata, 'name' | 'description' | 'version' | 'author'>>
): LxRuntimeResult {
  let registeredHandler: LxEventHandler | null = null;
  let declaredPlatforms: string[] = [];
  let declaredSources: Record<string, LxSourceDeclaration> = {};
  let inited = false;
  let pendingRequests = 0;
  let resolveInited!: () => void;
  const initedPromise = new Promise<void>((resolve) => {
    resolveInited = resolve;
  });

  const currentScriptInfo = {
    name: extractJsDocTag(rawScript, 'name') || scriptMeta?.name || '',
    description: extractJsDocTag(rawScript, 'description') || scriptMeta?.description || '',
    version: extractJsDocTag(rawScript, 'version') || scriptMeta?.version || '',
    author: extractJsDocTag(rawScript, 'author') || scriptMeta?.author || '',
    homepage: extractJsDocTag(rawScript, 'homepage') || '',
    rawScript,
  };

  const lxApi = {
    EVENT_NAMES: {
      request: 'request',
      inited: 'inited',
      updateAlert: 'updateAlert',
    },
    version: '2.0.0',
    env: 'mobile',
    currentScriptInfo,
    request: createLxRequestBridge((delta) => {
      pendingRequests = Math.max(0, pendingRequests + delta);
    }),
    on: (eventName: string, handler: LxEventHandler) => {
      if (eventName === 'request' && typeof handler === 'function') {
        registeredHandler = handler;
      }
    },
    send: (
      eventName: string,
      data?: { sources?: Record<string, LxSourceDeclaration> }
    ) => {
      if (eventName === 'inited') {
        if (data?.sources && typeof data.sources === 'object') {
          declaredSources = data.sources;
          declaredPlatforms = Object.keys(data.sources);
        }
        inited = true;
        resolveInited();
      }
      return Promise.resolve();
    },
    utils: {
      buffer: {
        from: (input: unknown, encoding?: string) => bufferFrom(input, encoding),
        bufToString: (input: unknown, format?: string) => bufferToString(input, format),
      },
      crypto: {
        md5: (input: string | Uint8Array) => md5Hex(input),
        randomBytes: (size: number) => randomBytes(size),
        aesEncrypt: (buffer: unknown, mode: string, key: unknown, iv?: unknown) =>
          aesEncrypt(buffer, mode, key, iv),
      },
      zlib: {
        inflate: async (input: unknown) => bufferFrom(input),
        deflate: async (input: unknown) => bufferFrom(input),
      },
    },
  };

  let runtimeError: string | undefined;
  const isJestTestEnv =
    typeof process !== 'undefined' &&
    Boolean(process.env?.JEST_WORKER_ID || process.env?.NODE_ENV === 'test');
  if (!isJestTestEnv) {
    runtimeError = '出于安全限制，非沙箱主线程禁止直接执行第三方音源脚本';
  } else {
    try {
      const runner = new Function('lx', 'globalThis', 'window', 'self', rawScript);
      const fakeGlobal = Object.create(globalThis) as Record<string, unknown>;
      fakeGlobal.lx = lxApi;
      fakeGlobal.globalThis = fakeGlobal;
      fakeGlobal.window = fakeGlobal;
      fakeGlobal.self = fakeGlobal;
      fakeGlobal.setTimeout = setTimeout;
      fakeGlobal.clearTimeout = clearTimeout;
      fakeGlobal.setInterval = setInterval;
      fakeGlobal.clearInterval = clearInterval;
      runner(lxApi, fakeGlobal, fakeGlobal, fakeGlobal);
    } catch (err) {
      runtimeError = err instanceof Error ? err.message : String(err);
      console.warn('[LxMusicSource] script runtime error:', runtimeError);
    }
  }

  return {
    get handler() {
      return registeredHandler;
    },
    get platforms() {
      return declaredPlatforms;
    },
    get sources() {
      return declaredSources;
    },
    get inited() {
      return inited;
    },
    initedPromise,
    hasPendingInitRequests: () => pendingRequests > 0,
    error: runtimeError,
  };
}

export async function ensureLxScriptRuntime(
  source: LxMusicSourceConfig
): Promise<LxRuntimeResult | null> {
  if (!source.rawScript || source.rawScript.trim().startsWith('{')) {
    return null;
  }
  const cacheKey = `${source.id}:${source.rawScript}`;
  const cached = lxRuntimeCache.get(cacheKey);
  if (cached && cached.handler) {
    return cached;
  }

  const runtime = runLxScriptRuntime(source.rawScript, {
    name: source.name,
    description: source.description,
    version: source.version,
    author: source.author,
  });

  if (!runtime.inited) {
    await Promise.resolve();
    if (!runtime.inited && (!runtime.handler || runtime.hasPendingInitRequests())) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([
          runtime.initedPromise,
          new Promise<void>((resolve) => {
            timer = setTimeout(resolve, 5000);
          }),
        ]);
      } finally {
        if (timer) clearTimeout(timer);
      }
    }
  }

  if (runtime.handler) {
    lxRuntimeCache.set(cacheKey, runtime);
  }
  return runtime;
}

export function normalizeLxImportUrl(rawInput: string): string {
  let candidate = (rawInput || '').trim();
  if (!candidate) {
    throw new Error('请输入有效的音乐源链接（支持 http/https 或 lxmusic:// 链接）');
  }

  // Extract from lxmusic:// URL scheme (e.g., lxmusic://script/import?url=...)
  const schemeMatch = candidate.match(/lxmusic:\/\/[^\s"'<>]+/i);
  if (schemeMatch) {
    const schemeUrl = schemeMatch[0];
    const qIdx = schemeUrl.indexOf('?');
    if (qIdx >= 0) {
      const queryStr = schemeUrl.slice(qIdx + 1);
      for (const pair of queryStr.split('&')) {
        const eqIdx = pair.indexOf('=');
        const key = (eqIdx >= 0 ? pair.slice(0, eqIdx) : pair).trim().toLowerCase();
        const rawVal = eqIdx >= 0 ? pair.slice(eqIdx + 1) : '';
        if ((key === 'url' || key === 'src' || key === 'scripturl') && rawVal) {
          try {
            candidate = decodeURIComponent(rawVal.trim());
          } catch {
            candidate = rawVal.trim();
          }
          break;
        }
      }
    }
  }

  // Extract first http(s) URL from pasted share text and trim trailing punctuation
  const httpMatch = candidate.match(/https?:\/\/[^\s"'<>]+/i);
  if (httpMatch) {
    candidate = httpMatch[0].replace(/[.,;!?，。；！？」）】\]'"]+$/g, '');
  }

  // Auto-convert GitHub & Gitee blob web pages to raw file URLs
  const githubBlobMatch = candidate.match(
    /^https?:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\/([^/]+)\/(.+)$/i
  );
  if (githubBlobMatch) {
    candidate = `https://raw.githubusercontent.com/${githubBlobMatch[1]}/${githubBlobMatch[2]}/${githubBlobMatch[3]}/${githubBlobMatch[4]}`;
  } else {
    const giteeBlobMatch = candidate.match(
      /^https?:\/\/gitee\.com\/([^/]+)\/([^/]+)\/blob\/([^/]+)\/(.+)$/i
    );
    if (giteeBlobMatch) {
      candidate = `https://gitee.com/${giteeBlobMatch[1]}/${giteeBlobMatch[2]}/raw/${giteeBlobMatch[3]}/${giteeBlobMatch[4]}`;
    }
  }

  if (!/^https?:\/\//i.test(candidate)) {
    throw new Error('请输入有效的音乐源链接（支持 http/https 或 lxmusic:// 链接）');
  }

  return candidate;
}

interface ParsedLxJsonEntry {
  name?: string;
  version?: string;
  author?: string;
  description?: string;
  apiEndpoint?: string;
  apiUrl?: string;
  serverUrl?: string;
  baseUrl?: string;
  url?: string;
  scriptUrl?: string;
  script?: string;
  rawScript?: string;
  sources?: Record<string, unknown> | string[];
}

function selectJsonManifestEntry(parsed: unknown): ParsedLxJsonEntry {
  if (Array.isArray(parsed)) {
    const first = parsed.find(
      (item): item is ParsedLxJsonEntry =>
        Boolean(item) &&
        typeof item === 'object' &&
        Boolean(
          (item as ParsedLxJsonEntry).scriptUrl ||
            (item as ParsedLxJsonEntry).url ||
            (item as ParsedLxJsonEntry).apiEndpoint ||
            (item as ParsedLxJsonEntry).apiUrl ||
            (item as ParsedLxJsonEntry).rawScript ||
            (item as ParsedLxJsonEntry).script
        )
    );
    if (!first) {
      throw new Error('JSON 配置数组中未包含有效的音乐源字段');
    }
    return first;
  }
  if (parsed && typeof parsed === 'object') {
    return parsed as ParsedLxJsonEntry;
  }
  throw new Error('未识别到有效的洛雪音乐源脚本或 JSON 配置');
}

export function parseLxMusicSource(
  rawContent: string,
  scriptUrl?: string
): ParsedLxSourceMetadata {
  const trimmed = rawContent.replace(/^\uFEFF/, '').trim();
  if (!trimmed) {
    throw new Error('音乐源内容为空');
  }

  // Try JSON format first (object or array manifest)
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    const parsedRaw = JSON.parse(trimmed) as unknown;
    const parsed = selectJsonManifestEntry(parsedRaw);
    const platforms = Array.isArray(parsed.sources)
      ? parsed.sources.map(String)
      : parsed.sources && typeof parsed.sources === 'object'
        ? Object.keys(parsed.sources)
        : DEFAULT_PLATFORMS;

    const inlineScript =
      typeof parsed.rawScript === 'string' && parsed.rawScript.trim()
        ? parsed.rawScript.trim()
        : typeof parsed.script === 'string' && !/^https?:\/\//i.test(parsed.script.trim())
          ? parsed.script.trim()
          : undefined;

    if (inlineScript) {
      const innerMeta = parseLxMusicSource(
        inlineScript,
        parsed.scriptUrl || scriptUrl
      );
      return {
        ...innerMeta,
        name: parsed.name?.trim() || innerMeta.name,
        version: parsed.version || innerMeta.version,
        author: parsed.author || innerMeta.author,
        description: parsed.description || innerMeta.description,
        supportedPlatforms:
          innerMeta.supportedPlatforms.length > 0
            ? innerMeta.supportedPlatforms
            : platforms,
      };
    }

    const endpointCandidates = [
      parsed.apiEndpoint,
      parsed.apiUrl,
      parsed.serverUrl,
      parsed.baseUrl,
      parsed.url,
    ];
    const resolvedEndpoint = endpointCandidates.find(
      (u) => typeof u === 'string' && /^https?:\/\//i.test(u.trim()) && !isNonApiDocUrl(u.trim())
    )?.trim();

    return {
      name: parsed.name?.trim() || '自定义洛雪源',
      version: parsed.version,
      author: parsed.author,
      description: parsed.description,
      supportedPlatforms: platforms.length > 0 ? platforms : DEFAULT_PLATFORMS,
      apiEndpoint: resolvedEndpoint,
      rawScript: JSON.stringify(parsed),
      scriptUrl:
        (typeof parsed.scriptUrl === 'string' && parsed.scriptUrl.trim()) ||
        (typeof parsed.script === 'string' && /^https?:\/\//i.test(parsed.script.trim())
          ? parsed.script.trim()
          : undefined) ||
        scriptUrl,
    };
  }

  // Parse LX JS custom source script
  const name = extractJsDocTag(trimmed, 'name');
  const version = extractJsDocTag(trimmed, 'version');
  const author = extractJsDocTag(trimmed, 'author');
  const description = extractJsDocTag(trimmed, 'description');

  // On Hermes, skip synchronous JS execution during import so obfuscated selfDefending scripts
  // never block the UI thread; WebView V8 sandbox will execute and discover platforms on demand.
  const runtime = isHermesEngine() ? null : runLxScriptRuntime(trimmed);
  const hasLxMarkers =
    Boolean(name) ||
    trimmed.includes('EVENT_NAMES') ||
    trimmed.includes('globalThis.lx') ||
    trimmed.includes('musicUrl') ||
    /\blx\.(?:on|send|request)\b/.test(trimmed) ||
    Boolean(runtime && (runtime.handler !== null || runtime.platforms.length > 0));

  if (!hasLxMarkers) {
    throw new Error('未识别到有效的洛雪音乐源脚本或 JSON 配置');
  }

  return {
    name: name || '洛雪自定义源',
    version,
    author,
    description,
    supportedPlatforms:
      runtime && runtime.platforms.length > 0 ? runtime.platforms : DEFAULT_PLATFORMS,
    apiEndpoint: extractApiEndpoint(trimmed),
    rawScript: trimmed,
    scriptUrl,
  };
}

export async function fetchAndParseLxMusicSource(
  scriptUrl: string,
  signal?: AbortSignal,
  depth = 0
): Promise<ParsedLxSourceMetadata> {
  const cleanUrl = normalizeLxImportUrl(scriptUrl);
  const res = await fetchWithTimeout(
    cleanUrl,
    {
      headers: {
        Accept: '*/*',
        'User-Agent':
          'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36',
      },
      ...(signal ? { signal } : {}),
    },
    12000,
    '连接洛雪音乐源超时，请检查链接或网络状态'
  );
  if (!res.ok) {
    throw new Error(`拉取失败 (HTTP ${res.status})`);
  }
  const text = (
    await withTimeout(res.text(), 12000, {
      message: '读取洛雪音乐源内容超时，请检查网络连接',
    })
  ).replace(/^\uFEFF/, '');

  if (signal?.aborted) {
    const abortErr = new Error('已取消导入');
    abortErr.name = 'AbortError';
    throw abortErr;
  }

  const trimmed = text.trim();
  if (/^<!doctype\s+html\b|^<html\b/i.test(trimmed)) {
    throw new Error('该链接返回的是网页 HTML 而非音乐源脚本，请使用 Raw 直链或正确的脚本地址');
  }

  // Follow JSON manifest remote scriptUrl one level deep if it delegates to a JS file
  if ((trimmed.startsWith('{') || trimmed.startsWith('[')) && depth < 1) {
    try {
      const entry = selectJsonManifestEntry(JSON.parse(trimmed));
      const remoteScript =
        (typeof entry.scriptUrl === 'string' && entry.scriptUrl.trim()) ||
        (typeof entry.script === 'string' && /^https?:\/\//i.test(entry.script.trim())
          ? entry.script.trim()
          : undefined);
      const hasInlineScript =
        typeof entry.rawScript === 'string' && entry.rawScript.trim().length > 0;
      if (remoteScript && !hasInlineScript) {
        const inner = await fetchAndParseLxMusicSource(remoteScript, signal, depth + 1);
        return {
          ...inner,
          name: entry.name?.trim() || inner.name,
          version: entry.version || inner.version,
          author: entry.author || inner.author,
          description: entry.description || inner.description,
          scriptUrl: cleanUrl,
        };
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw err;
      }
      // Fall through to normal parseLxMusicSource handling
    }
  }

  return parseLxMusicSource(trimmed, cleanUrl);
}

export interface LxVerifyResult {
  ok: boolean;
  platforms: string[];
  sources: Record<string, LxSourceDeclaration>;
  error?: string;
}

export async function verifyLxMusicSource(
  source: LxMusicSourceConfig
): Promise<LxVerifyResult> {
  const isJsScript = Boolean(source.rawScript && !source.rawScript.trim().startsWith('{'));
  if (isJsScript) {
    if (lxWebViewBridge.isAvailable()) {
      const initRes = await lxWebViewBridge.initScript(source);
      const platforms =
        initRes.platforms.length > 0 ? initRes.platforms : source.supportedPlatforms;
      return {
        ok: initRes.hasHandler,
        platforms,
        sources: initRes.sources,
        error: initRes.hasHandler
          ? undefined
          : initRes.error || '脚本未注册播放解析器（lx.on request）',
      };
    }

    if (!isHermesEngine()) {
      const runtime = await ensureLxScriptRuntime(source);
      const platforms =
        runtime && runtime.platforms.length > 0
          ? runtime.platforms
          : source.supportedPlatforms;
      const ok = Boolean(runtime?.handler);
      return {
        ok,
        platforms,
        sources: runtime?.sources || {},
        error: ok
          ? undefined
          : runtime?.error || '脚本未注册播放解析器（lx.on request）',
      };
    }

    return {
      ok: true,
      platforms: source.supportedPlatforms,
      sources: {},
    };
  }

  const hasValidEndpoint = Boolean(
    source.apiEndpoint && !isNonApiDocUrl(source.apiEndpoint)
  );
  return {
    ok: hasValidEndpoint,
    platforms: source.supportedPlatforms,
    sources: {},
    error: hasValidEndpoint ? undefined : '音乐源缺少有效的脚本执行器或 API 接口地址',
  };
}

function normalizeHeaderRecord(raw: unknown): Record<string, string> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (v !== undefined && v !== null && String(v).trim().length > 0) {
      out[k] = String(v);
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function extractStreamResult(resolved: unknown): {
  url: string | null;
  headers?: Record<string, string>;
} {
  if (typeof resolved === 'string' && /^https?:\/\//i.test(resolved)) {
    return { url: resolved };
  }
  if (resolved && typeof resolved === 'object') {
    const obj = resolved as {
      url?: unknown;
      musicUrl?: unknown;
      headers?: unknown;
      data?: unknown;
    };
    const topHeaders = normalizeHeaderRecord(obj.headers);
    if (typeof obj.url === 'string' && /^https?:\/\//i.test(obj.url)) {
      return { url: obj.url, headers: topHeaders };
    }
    if (typeof obj.musicUrl === 'string' && /^https?:\/\//i.test(obj.musicUrl)) {
      return { url: obj.musicUrl, headers: topHeaders };
    }
    if (typeof obj.data === 'string' && /^https?:\/\//i.test(obj.data)) {
      return { url: obj.data, headers: topHeaders };
    }
    if (obj.data && typeof obj.data === 'object') {
      const nested = obj.data as { url?: unknown; headers?: unknown };
      if (typeof nested.url === 'string' && /^https?:\/\//i.test(nested.url)) {
        return {
          url: nested.url,
          headers: normalizeHeaderRecord(nested.headers) || topHeaders,
        };
      }
    }
  }
  return { url: null };
}

export interface LxResolveResult {
  url: string | null;
  headers?: Record<string, string>;
  reason?: string;
}

export async function resolveLxTrackStreamUrlDetailed(
  source: LxMusicSourceConfig,
  track: MusicTrackItem,
  quality = '320k'
): Promise<LxResolveResult> {
  if (track.ExternalAudioStreamUrl && !track.ExternalLazyResolve) {
    return { url: track.ExternalAudioStreamUrl };
  }

  const isJsScript = Boolean(source.rawScript && !source.rawScript.trim().startsWith('{'));
  const useWebView = isJsScript && lxWebViewBridge.isAvailable();

  const webViewInit = useWebView ? await lxWebViewBridge.initScript(source) : null;
  const runtime =
    isJsScript && !useWebView && !isHermesEngine()
      ? await ensureLxScriptRuntime(source)
      : null;

  const discoveredPlatforms =
    webViewInit?.platforms && webViewInit.platforms.length > 0
      ? webViewInit.platforms
      : runtime?.platforms && runtime.platforms.length > 0
        ? runtime.platforms
        : source.supportedPlatforms;
  const discoveredSources = webViewInit?.sources || runtime?.sources || {};

  const platform =
    track.ExternalPlatform ||
    discoveredPlatforms[0] ||
    'kw';
  const songId = track.ExternalSongMid || track.Id.replace(/^lx:[^:]+:(?:[^:]+:)?/, '');
  const artist = track.Artists?.join(', ') || track.AlbumArtist || '';

  const declaredQualitys = discoveredSources?.[platform]?.qualitys;
  const preferredOrder = [quality, '320k', '128k', 'flac', ...(declaredQualitys || [])];
  const uniqueOrder = preferredOrder.filter((q, idx) => Boolean(q) && preferredOrder.indexOf(q) === idx);
  let candidateQualities =
    declaredQualitys && declaredQualitys.length > 0
      ? uniqueOrder.filter((q) => declaredQualitys.includes(q))
      : uniqueOrder;
  if (candidateQualities.length === 0) {
    candidateQualities = [quality, '128k'].filter((q, idx, arr) => arr.indexOf(q) === idx);
  }

  const durationSec = track.RunTimeTicks ? Math.round(track.RunTimeTicks / 10000000) : 0;
  const intervalStr =
    durationSec > 0
      ? `${String(Math.floor(durationSec / 60)).padStart(2, '0')}:${String(durationSec % 60).padStart(2, '0')}`
      : '';
  const musicInfo = {
    songmid: songId,
    hash: songId,
    id: songId,
    strMediaMid: songId,
    copyrightId: songId,
    name: track.Name,
    singer: artist,
    albumName: track.Album || '',
    interval: intervalStr,
    types: candidateQualities.map((q) => ({ type: q, size: '' })),
    _types: Object.fromEntries(candidateQualities.map((q) => [q, { size: '' }])),
    meta: {
      songId,
      hash: songId,
      strMediaMid: songId,
      copyrightId: songId,
      albumName: track.Album || '',
    },
  };

  let lastReason: string | undefined;

  if (useWebView && webViewInit?.hasHandler) {
    for (const q of candidateQualities) {
      try {
        const resolved = await lxWebViewBridge.invokeMusicUrl(
          source,
          {
            source: platform,
            action: 'musicUrl',
            info: {
              type: q,
              musicInfo,
            },
          },
          25000
        );
        const extracted = extractStreamResult(resolved);
        if (extracted.url) {
          return { url: extracted.url, headers: extracted.headers };
        }
        lastReason = `${platform}/${q} 返回空链接`;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        lastReason = `${platform}/${q}: ${msg}`;
        console.warn(`[LxMusicSource] WebView musicUrl failed (${source.name}/${platform}/${q}):`, msg);
      }
    }
  } else if (runtime?.handler) {
    for (const q of candidateQualities) {
      try {
        const resolved = await withTimeout(
          Promise.resolve(
            runtime.handler({
              source: platform,
              action: 'musicUrl',
              info: {
                type: q,
                musicInfo,
              },
            })
          ),
          25000,
          { message: '解析洛雪音乐播放地址超时' }
        );
        const extracted = extractStreamResult(resolved);
        if (extracted.url) {
          return { url: extracted.url, headers: extracted.headers };
        }
        lastReason = `${platform}/${q} 返回空链接`;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        lastReason = `${platform}/${q}: ${msg}`;
        console.warn(`[LxMusicSource] musicUrl failed (${source.name}/${platform}/${q}):`, msg);
      }
    }
  } else if (webViewInit?.error || runtime?.error) {
    lastReason = webViewInit?.error || runtime?.error;
    console.warn(`[LxMusicSource] no handler registered for ${source.name}:`, lastReason);
  } else if (isJsScript && isHermesEngine() && !useWebView) {
    lastReason = '脚本运行沙箱未就绪';
  }

  if (source.apiEndpoint && !isNonApiDocUrl(source.apiEndpoint)) {
    const base = source.apiEndpoint.replace(/\/+$/, '');
    for (const q of candidateQualities) {
      const url = `${base}/url/${platform}/${encodeURIComponent(songId)}/${encodeURIComponent(q)}`;
      try {
        const res = await fetchWithTimeout(
          url,
          undefined,
          12000,
          '连接洛雪音乐源超时，请检查链接或网络状态'
        );
        if (res.ok) {
          const json = (await res.json()) as unknown;
          const extracted = extractStreamResult(json);
          if (extracted.url) return { url: extracted.url, headers: extracted.headers };
        }
      } catch {
        // try next quality
      }
    }
  }

  console.warn(
    `[LxMusicSource] unable to resolve stream URL for "${track.Name}" (${platform}:${songId}): ${lastReason || 'unknown'}`
  );
  return { url: null, reason: lastReason };
}

export async function resolveLxTrackStreamUrl(
  source: LxMusicSourceConfig,
  track: MusicTrackItem,
  quality = '320k'
): Promise<string | null> {
  const result = await resolveLxTrackStreamUrlDetailed(source, track, quality);
  return result.url;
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
  const headers = {
    'User-Agent': 'Mozilla/5.0',
    Referer: 'https://music.163.com/',
  };
  const endpoints = [
    `https://music.163.com/api/search/get/web?csrf_token=&s=${encodeURIComponent(keyword)}&type=1&offset=0&total=true&limit=25`,
    `https://music.163.com/api/cloudsearch/pc?s=${encodeURIComponent(keyword)}&type=1&offset=0&total=true&limit=25`,
  ];

  for (const endpoint of endpoints) {
    try {
      const res = await fetchWithTimeout(endpoint, { headers }, 8000, '搜索网易云曲库超时');
      if (!res.ok) continue;
      const json = (await res.json()) as {
        result?: {
          songs?: {
            id?: number | string;
            name?: string;
            duration?: number;
            dt?: number;
            artists?: { name?: string }[];
            ar?: { name?: string }[];
            album?: { name?: string };
            al?: { name?: string; picUrl?: string };
          }[];
        };
      };
      const songs = Array.isArray(json?.result?.songs) ? json.result.songs : [];
      if (songs.length === 0) continue;
      return songs
        .filter((s) => s.id !== undefined && s.name)
        .map((s) => {
          const durationMs = typeof s.duration === 'number' ? s.duration : s.dt;
          const artists = s.artists || s.ar;
          const album = s.album || s.al;
          return buildLxTrackItem(sourceId, 'wy', {
            mid: String(s.id),
            name: s.name || '未知曲目',
            singer: artists?.map((a) => a.name).filter(Boolean).join(', '),
            album: album?.name,
            durationSec: typeof durationMs === 'number' ? durationMs / 1000 : undefined,
            artworkUrl: s.al?.picUrl ? s.al.picUrl.replace(/^http:\/\//i, 'https://') : undefined,
          });
        });
    } catch {
      // Try next endpoint
    }
  }
  return [];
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

function decodeKuwoHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .trim();
}

function readKuwoQuotedString(
  source: string,
  startIdx: number
): { value: string; nextIdx: number } {
  const quote = source[startIdx];
  let out = '';
  let i = startIdx + 1;
  while (i < source.length) {
    const ch = source[i];
    if (ch === '\\' && i + 1 < source.length) {
      out += source[i + 1];
      i += 2;
      continue;
    }
    if (ch === quote) {
      return { value: out, nextIdx: i + 1 };
    }
    out += ch;
    i += 1;
  }
  return { value: out, nextIdx: source.length };
}

function extractTopLevelKuwoFields(objBody: string): Record<string, string> {
  const record: Record<string, string> = {};
  let i = 0;
  let braceDepth = 0;
  let bracketDepth = 0;

  while (i < objBody.length) {
    const ch = objBody[i];
    if (braceDepth === 0 && bracketDepth === 0 && (ch === "'" || ch === '"')) {
      const keyToken = readKuwoQuotedString(objBody, i);
      let j = keyToken.nextIdx;
      while (j < objBody.length && /\s/.test(objBody[j])) {
        j += 1;
      }
      if (objBody[j] === ':') {
        let k = j + 1;
        while (k < objBody.length && /\s/.test(objBody[k])) {
          k += 1;
        }
        if (k < objBody.length && (objBody[k] === "'" || objBody[k] === '"')) {
          const valToken = readKuwoQuotedString(objBody, k);
          record[keyToken.value] = valToken.value;
          i = valToken.nextIdx;
          continue;
        }
        i = k;
        continue;
      }
      i = j;
      continue;
    }

    if (ch === "'" || ch === '"') {
      i = readKuwoQuotedString(objBody, i).nextIdx;
      continue;
    }

    if (ch === '{') braceDepth += 1;
    else if (ch === '}') braceDepth = Math.max(0, braceDepth - 1);
    else if (ch === '[') bracketDepth += 1;
    else if (ch === ']') bracketDepth = Math.max(0, bracketDepth - 1);
    i += 1;
  }

  return record;
}

export function parseKuwoSearchResponse(raw: string): {
  mid: string;
  name: string;
  singer?: string;
  album?: string;
  durationSec?: number;
  artworkUrl?: string;
}[] {
  const listStartMatch = raw.match(/['"]abslist['"]\s*:\s*\[/);
  if (!listStartMatch || listStartMatch.index === undefined) return [];

  const listStart = listStartMatch.index + listStartMatch[0].length;
  const results: {
    mid: string;
    name: string;
    singer?: string;
    album?: string;
    durationSec?: number;
    artworkUrl?: string;
  }[] = [];

  let i = listStart;
  let bracketDepth = 1;
  let braceDepth = 0;
  let objStart = -1;

  while (i < raw.length && bracketDepth > 0) {
    const ch = raw[i];
    if (ch === "'" || ch === '"') {
      i = readKuwoQuotedString(raw, i).nextIdx;
      continue;
    }
    if (ch === '[') {
      bracketDepth += 1;
    } else if (ch === ']') {
      bracketDepth -= 1;
    } else if (ch === '{') {
      if (braceDepth === 0 && bracketDepth === 1) {
        objStart = i;
      }
      braceDepth += 1;
    } else if (ch === '}') {
      braceDepth = Math.max(0, braceDepth - 1);
      if (braceDepth === 0 && bracketDepth === 1 && objStart >= 0) {
        const record = extractTopLevelKuwoFields(raw.slice(objStart + 1, i));
        objStart = -1;
        const rawId = record.DC_TARGETID || (record.MUSICRID || '').replace(/^MUSIC_/, '');
        if (rawId) {
          const durationNum = record.DURATION ? parseInt(record.DURATION, 10) : NaN;
          const picShort = record.web_albumpic_short;
          const rawName = record.SONGNAME || record.NAME || '';
          const decodedName = rawName ? decodeKuwoHtmlEntities(rawName) : '';
          const decodedSinger = record.ARTIST ? decodeKuwoHtmlEntities(record.ARTIST) : '';
          const decodedAlbum = record.ALBUM ? decodeKuwoHtmlEntities(record.ALBUM) : '';
          results.push({
            mid: rawId,
            name: decodedName || '未知曲目',
            singer: decodedSinger || undefined,
            album: decodedAlbum || undefined,
            durationSec: !isNaN(durationNum) && durationNum > 0 ? durationNum : undefined,
            artworkUrl: picShort ? `https://img1.kuwo.cn/star/albumcover/${picShort}` : undefined,
          });
        }
      }
    }
    i += 1;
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

async function searchQqTracks(sourceId: string, keyword: string): Promise<MusicTrackItem[]> {
  // Primary: QQ Music modern musicu.fcg search CGI
  try {
    const res = await fetchWithTimeout(
      'https://u.y.qq.com/cgi-bin/musicu.fcg',
      {
        method: 'POST',
        headers: {
          'User-Agent': 'Mozilla/5.0',
          Referer: 'https://y.qq.com/',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          comm: { ct: '19', cv: '1859', uin: '0' },
          req: {
            method: 'DoSearchForQQMusicDesktop',
            module: 'music.search.SearchCgiService',
            param: {
              grp: 1,
              num_per_page: 25,
              page_num: 1,
              query: keyword,
              search_type: 0,
            },
          },
        }),
      },
      8000,
      '搜索 QQ 音乐曲库超时'
    );
    if (res.ok) {
      const json = (await res.json()) as {
        req?: {
          data?: {
            body?: {
              song?: {
                list?: {
                  mid?: string;
                  name?: string;
                  title?: string;
                  singer?: { name?: string }[];
                  album?: { name?: string; mid?: string };
                  interval?: number;
                }[];
              };
            };
          };
        };
      };
      const list = Array.isArray(json?.req?.data?.body?.song?.list)
        ? json.req.data.body.song.list
        : [];
      const mapped = list
        .filter((entry) => Boolean(entry.mid && (entry.name || entry.title)))
        .map((entry) =>
          buildLxTrackItem(sourceId, 'tx', {
            mid: String(entry.mid),
            name: entry.name || entry.title || '未知曲目',
            singer: entry.singer?.map((s) => s.name).filter(Boolean).join(', '),
            album: entry.album?.name,
            durationSec:
              typeof entry.interval === 'number' && entry.interval > 0 ? entry.interval : undefined,
            artworkUrl: entry.album?.mid
              ? `https://y.gtimg.cn/music/photo_new/T002R300x300M000${entry.album.mid}.jpg`
              : undefined,
          })
        );
      if (mapped.length > 0) {
        return mapped;
      }
    }
  } catch {
    // Fallback to legacy client_search_cp endpoint
  }

  // Fallback: legacy client_search_cp endpoint
  try {
    const res = await fetchWithTimeout(
      `https://c.y.qq.com/soso/fcgi-bin/client_search_cp?p=1&n=25&w=${encodeURIComponent(keyword)}&format=json`,
      { headers: { 'User-Agent': 'Mozilla/5.0', Referer: 'https://y.qq.com/' } },
      8000,
      '搜索 QQ 音乐曲库超时'
    );
    if (!res.ok) return [];
    const json = (await res.json()) as {
      data?: {
        song?: {
          list?: {
            songmid?: string;
            songname?: string;
            singer?: { name?: string }[];
            albumname?: string;
            albummid?: string;
            interval?: number;
          }[];
        };
      };
    };
    const list = Array.isArray(json?.data?.song?.list) ? json.data.song.list : [];
    return list
      .filter((entry) => Boolean(entry.songmid && entry.songname))
      .map((entry) =>
        buildLxTrackItem(sourceId, 'tx', {
          mid: String(entry.songmid),
          name: entry.songname || '未知曲目',
          singer: entry.singer?.map((s) => s.name).filter(Boolean).join(', '),
          album: entry.albumname,
          durationSec: typeof entry.interval === 'number' && entry.interval > 0 ? entry.interval : undefined,
          artworkUrl: entry.albummid
            ? `https://y.gtimg.cn/music/photo_new/T002R300x300M000${entry.albummid}.jpg`
            : undefined,
        })
      );
  } catch {
    return [];
  }
}

export async function searchLxSourceTracks(
  source: LxMusicSourceConfig,
  query: string,
  preferredPlatform?: string
): Promise<MusicTrackItem[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  // 1. Custom JSON/REST API source search if provided
  const customTracks = await searchCustomEndpoint(source, trimmed);
  if (customTracks.length > 0) {
    return customTracks;
  }

  // 2. Discover live platforms from WebView sandbox or JS runtime (avoiding stale defaults)
  const isJsScript = Boolean(source.rawScript && !source.rawScript.trim().startsWith('{'));
  let livePlatforms = source.supportedPlatforms;
  if (isJsScript && lxWebViewBridge.isAvailable()) {
    const initRes = await lxWebViewBridge.initScript(source);
    if (initRes.platforms.length > 0) {
      livePlatforms = initRes.platforms;
    }
  } else if (isJsScript && !isHermesEngine()) {
    const runtime = await ensureLxScriptRuntime(source);
    if (runtime && runtime.platforms.length > 0) {
      livePlatforms = runtime.platforms;
    }
  }

  type SearchablePlatform = 'wy' | 'kg' | 'kw' | 'tx';
  const isSearchable = (p: string): p is SearchablePlatform =>
    p === 'wy' || p === 'kg' || p === 'kw' || p === 'tx';

  let searchOrder: SearchablePlatform[] = [];
  if (preferredPlatform && isSearchable(preferredPlatform)) {
    searchOrder = [preferredPlatform];
  } else {
    for (const plat of livePlatforms) {
      if (isSearchable(plat) && !searchOrder.includes(plat)) {
        searchOrder.push(plat);
      }
    }
    if (searchOrder.length === 0) {
      searchOrder = ['wy', 'kg', 'kw', 'tx'];
    }
  }

  const runPlatformSearch = (plat: SearchablePlatform) =>
    plat === 'wy'
      ? searchNeteaseTracks(source.id, trimmed)
      : plat === 'kg'
        ? searchKugouTracks(source.id, trimmed)
        : plat === 'tx'
          ? searchQqTracks(source.id, trimmed)
          : searchKuwoTracks(source.id, trimmed);

  if (searchOrder.length === 1) {
    return runPlatformSearch(searchOrder[0]);
  }

  const settled = await Promise.allSettled(searchOrder.map((plat) => runPlatformSearch(plat)));
  const buckets = settled
    .filter((r): r is PromiseFulfilledResult<MusicTrackItem[]> => r.status === 'fulfilled')
    .map((r) => r.value)
    .filter((arr) => arr.length > 0);

  if (buckets.length === 0) {
    return [];
  }

  // Round-robin interleave tracks across supported platforms
  const interleaved: MusicTrackItem[] = [];
  const maxLen = Math.max(...buckets.map((b) => b.length));
  for (let idx = 0; idx < maxLen; idx++) {
    for (const bucket of buckets) {
      if (idx < bucket.length) {
        interleaved.push(bucket[idx]);
      }
    }
  }

  return interleaved;
}
