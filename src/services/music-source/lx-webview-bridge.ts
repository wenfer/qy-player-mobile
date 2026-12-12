import { LxMusicSourceConfig } from './types';
import { bufferFrom, bufferToString } from './lx-crypto-utils';
import { AuthStorageService, CustomSourceStorageService } from '../storage/storage-service';

export const MAX_LX_HTTP_RESPONSE_BYTES = 2 * 1024 * 1024;

function isPrivateOrReservedIpv4(octets: number[]): boolean {
  const [a, b] = octets;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a >= 224) return true;
  return false;
}

function isBlockedIpOrHostname(hostname: string): string | null {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '');
  if (!host) return '目标主机名为空';

  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.lan')
  ) {
    return `禁止音源脚本访问本地域名: ${host}`;
  }

  // Block integer, hex, or octal IP obfuscations (e.g., 2130706433, 0x7f000001, 0177.0.0.1)
  if (/^\d+$/.test(host) || /^0x[0-9a-f]+$/i.test(host)) {
    return `禁止音源脚本访问数字/十六进制 IP 地址: ${host}`;
  }

  const ipv4Parts = host.split('.');
  if (ipv4Parts.length === 4 && ipv4Parts.every((p) => /^\d{1,3}$/.test(p))) {
    const octets = ipv4Parts.map((p) => {
      if (p.length > 1 && p.startsWith('0')) return -1; // octal/leading-zero form
      return Number(p);
    });
    if (octets.some((n) => n < 0 || n > 255)) {
      return `非法的 IPv4 地址: ${host}`;
    }
    if (isPrivateOrReservedIpv4(octets)) {
      return `禁止音源脚本访问内网或保留 IPv4 地址: ${host}`;
    }
  }

  if (host.includes(':')) {
    if (
      host === '::' ||
      host === '::1' ||
      host.startsWith('fe8') ||
      host.startsWith('fe9') ||
      host.startsWith('fea') ||
      host.startsWith('feb') ||
      host.startsWith('fc') ||
      host.startsWith('fd') ||
      host.startsWith('::ffff:')
    ) {
      return `禁止音源脚本访问内网或回环 IPv6 地址: ${host}`;
    }
  }

  return null;
}

export function validateLxHttpUrl(
  rawUrl: string,
  blockedHosts?: Set<string>
): { ok: true; url: string } | { ok: false; reason: string } {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    return { ok: false, reason: '请求地址不能为空' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, reason: '请求地址格式无效' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, reason: `不支持的请求协议: ${parsed.protocol}` };
  }

  const hostError = isBlockedIpOrHostname(parsed.hostname);
  if (hostError) {
    return { ok: false, reason: hostError };
  }

  const normalizedHost = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '');
  if (blockedHosts && blockedHosts.has(normalizedHost)) {
    return { ok: false, reason: `禁止音源脚本访问用户已配置的媒体服务器: ${normalizedHost}` };
  }

  return { ok: true, url: parsed.toString() };
}

function collectConfiguredServerHosts(): Set<string> {
  const hosts = new Set<string>();
  const addUrlHost = (raw?: string) => {
    if (!raw) return;
    try {
      const parsed = new URL(raw);
      const clean = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '');
      if (clean) hosts.add(clean);
    } catch {
      // Ignore malformed stored URL
    }
  };
  try {
    for (const srv of AuthStorageService.getServers()) {
      addUrlHost(srv.url);
    }
  } catch {
    // Ignore if storage unavailable
  }
  try {
    for (const src of CustomSourceStorageService.getCustomSources()) {
      addUrlHost(src.url);
    }
  } catch {
    // Ignore if storage unavailable
  }
  return hosts;
}

export interface LxSourceDeclaration {
  name?: string;
  type?: string;
  actions?: string[];
  qualitys?: string[];
}

export interface LxWebViewInitResult {
  platforms: string[];
  sources: Record<string, LxSourceDeclaration>;
  hasHandler: boolean;
  error?: string;
}

export interface LxWebViewHost {
  ensureMountedAndReady: () => Promise<boolean>;
  sendPayload: (payload: Record<string, unknown>) => void;
}

interface PendingCall<T> {
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
  timer?: ReturnType<typeof setTimeout>;
  startedAt?: number;
}

function hashScript(input: string): string {
  let hash = 5381;
  for (let i = 0; i < input.length; i++) {
    hash = ((hash << 5) + hash + input.charCodeAt(i)) >>> 0;
  }
  return hash.toString(36);
}

export function encodePayloadToBase64Chunks(
  payload: Record<string, unknown>,
  chunkSize = 48 * 1024
): string[] {
  const json = JSON.stringify(payload);
  const b64 = bufferToString(bufferFrom(json, 'utf8'), 'base64');
  const chunks: string[] = [];
  for (let i = 0; i < b64.length; i += chunkSize) {
    chunks.push(b64.slice(i, i + chunkSize));
  }
  return chunks.length > 0 ? chunks : [''];
}

export function serializeFormUrlEncoded(form: Record<string, unknown>): string {
  const parts: string[] = [];
  for (const [key, value] of Object.entries(form)) {
    if (value !== undefined && value !== null) {
      parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`);
    }
  }
  return parts.join('&');
}

class LxWebViewBridge {
  private host: LxWebViewHost | null = null;
  private isSandboxReady = false;
  private readyWaiters: ((ready: boolean) => void)[] = [];
  private loadedScripts = new Map<string, LxWebViewInitResult>();
  private inFlightInits = new Map<string, Promise<LxWebViewInitResult>>();
  private pendingInitCalls = new Map<string, PendingCall<LxWebViewInitResult>>();
  private pendingInvokeCalls = new Map<string, PendingCall<unknown>>();
  private callCounter = 0;
  private lastHttpFailure: { statusCode: number; host: string; error?: string; at: number } | null = null;

  private rejectAllPending(reason: string): void {
    const err = new Error(reason);
    for (const p of this.pendingInitCalls.values()) {
      if (p.timer) clearTimeout(p.timer);
      p.reject(err);
    }
    this.pendingInitCalls.clear();
    for (const p of this.pendingInvokeCalls.values()) {
      if (p.timer) clearTimeout(p.timer);
      p.reject(err);
    }
    this.pendingInvokeCalls.clear();
  }

  public registerHost(host: LxWebViewHost | null): void {
    this.host = host;
    if (!host) {
      this.isSandboxReady = false;
      this.loadedScripts.clear();
      this.inFlightInits.clear();
      this.lastHttpFailure = null;
      this.rejectAllPending('音源沙箱宿主已卸载');
    }
  }

  public isAvailable(): boolean {
    return this.host !== null;
  }

  public notifySandboxReady(): void {
    this.isSandboxReady = true;
    const waiters = this.readyWaiters.splice(0, this.readyWaiters.length);
    for (const resolve of waiters) {
      resolve(true);
    }
  }

  public notifySandboxReset(): void {
    this.isSandboxReady = false;
    this.loadedScripts.clear();
    this.inFlightInits.clear();
    this.lastHttpFailure = null;
    this.rejectAllPending('音源沙箱已重置');
  }

  public waitForSandboxReady(timeoutMs = 10000): Promise<boolean> {
    if (this.isSandboxReady) return Promise.resolve(true);
    return new Promise((resolve) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const done = (ok: boolean) => {
        if (timer) clearTimeout(timer);
        resolve(ok);
      };
      this.readyWaiters.push(done);
      timer = setTimeout(() => {
        const idx = this.readyWaiters.indexOf(done);
        if (idx >= 0) this.readyWaiters.splice(idx, 1);
        resolve(false);
      }, timeoutMs);
    });
  }

  public getScriptKey(source: LxMusicSourceConfig): string {
    return `${source.id}:${hashScript(source.rawScript || '')}`;
  }

  public async initScript(source: LxMusicSourceConfig): Promise<LxWebViewInitResult> {
    if (!this.host || !source.rawScript) {
      return {
        platforms: source.supportedPlatforms,
        sources: {},
        hasHandler: false,
        error: 'WebView sandbox unavailable',
      };
    }

    const scriptKey = this.getScriptKey(source);
    const cached = this.loadedScripts.get(scriptKey);
    if (cached && cached.hasHandler) {
      return cached;
    }

    const inFlight = this.inFlightInits.get(scriptKey);
    if (inFlight) {
      return inFlight;
    }

    const runInit = (async (): Promise<LxWebViewInitResult> => {
      const mounted = await this.host!.ensureMountedAndReady();
      if (!mounted) {
        return {
          platforms: source.supportedPlatforms,
          sources: {},
          hasHandler: false,
          error: 'WebView sandbox failed to initialize',
        };
      }

      const callId = `init_${++this.callCounter}`;
      return new Promise<LxWebViewInitResult>((resolve) => {
        const timer = setTimeout(() => {
          this.pendingInitCalls.delete(callId);
          resolve({
            platforms: source.supportedPlatforms,
            sources: {},
            hasHandler: false,
            error: 'Script initialization timed out',
          });
        }, 15000);

        this.pendingInitCalls.set(callId, {
          resolve: (res) => {
            if (res.hasHandler) {
              this.loadedScripts.set(scriptKey, res);
            }
            resolve(res);
          },
          reject: () => {
            resolve({
              platforms: source.supportedPlatforms,
              sources: {},
              hasHandler: false,
              error: 'Script initialization failed',
            });
          },
          timer,
        });

        this.host!.sendPayload({
          type: 'load_script',
          callId,
          scriptKey,
          rawScript: source.rawScript,
          meta: {
            name: source.name,
            description: source.description || '',
            version: source.version || '',
            author: source.author || '',
            homepage: '',
          },
        });
      });
    })();

    this.inFlightInits.set(scriptKey, runInit);
    try {
      return await runInit;
    } finally {
      this.inFlightInits.delete(scriptKey);
    }
  }

  public clearScriptCache(sourceId?: string): void {
    if (!sourceId) {
      this.loadedScripts.clear();
      return;
    }
    for (const key of this.loadedScripts.keys()) {
      if (key.startsWith(`${sourceId}:`)) {
        this.loadedScripts.delete(key);
      }
    }
  }

  public async invokeMusicUrl(
    source: LxMusicSourceConfig,
    payload: { source: string; action: string; info: unknown },
    timeoutMs = 25000
  ): Promise<unknown> {
    if (!this.host || !source.rawScript) {
      throw new Error('WebView sandbox unavailable');
    }

    const initRes = await this.initScript(source);
    if (!initRes.hasHandler) {
      throw new Error(initRes.error || 'LX script did not register a request handler');
    }

    const scriptKey = this.getScriptKey(source);
    const callId = `invoke_${++this.callCounter}`;
    const startedAt = Date.now();

    return new Promise<unknown>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pendingInvokeCalls.delete(callId);
        reject(new Error('解析洛雪音乐播放地址超时'));
      }, timeoutMs);

      this.pendingInvokeCalls.set(callId, { resolve, reject, timer, startedAt });

      this.host!.sendPayload({
        type: 'invoke_request',
        callId,
        scriptKey,
        payload,
      });
    });
  }

  public handleWebViewMessage(rawJson: string): void {
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(rawJson) as Record<string, unknown>;
    } catch {
      return;
    }

    const type = String(msg.type || '');
    if (type === 'sandbox_ready') {
      this.notifySandboxReady();
      return;
    }

    if (type === 'sandbox_error') {
      console.warn('[LxWebViewSandbox] error:', msg.error);
      return;
    }

    if (type === 'script_loaded') {
      const callId = String(msg.callId || '');
      const pending = this.pendingInitCalls.get(callId);
      if (pending) {
        if (pending.timer) clearTimeout(pending.timer);
        this.pendingInitCalls.delete(callId);
        pending.resolve({
          platforms: Array.isArray(msg.platforms) ? msg.platforms.map(String) : [],
          sources:
            msg.sources && typeof msg.sources === 'object'
              ? (msg.sources as Record<string, LxSourceDeclaration>)
              : {},
          hasHandler: Boolean(msg.hasHandler),
          error: typeof msg.error === 'string' ? msg.error : undefined,
        });
      }
      return;
    }

    if (type === 'invoke_result') {
      const callId = String(msg.callId || '');
      const pending = this.pendingInvokeCalls.get(callId);
      if (pending) {
        if (pending.timer) clearTimeout(pending.timer);
        this.pendingInvokeCalls.delete(callId);
        if (msg.error) {
          const rawErr = String(msg.error).trim();
          const isGenericError =
            !rawErr || /^(error|failed|undefined|null|unknown)$/i.test(rawErr);
          let finalMsg = rawErr || '音源脚本执行失败';
          if (
            isGenericError &&
            this.lastHttpFailure &&
            (!pending.startedAt || this.lastHttpFailure.at >= pending.startedAt)
          ) {
            if (this.lastHttpFailure.statusCode >= 400) {
              finalMsg = `音源接口返回 HTTP ${this.lastHttpFailure.statusCode}${
                this.lastHttpFailure.host ? ` (${this.lastHttpFailure.host})` : ''
              }`;
            } else if (this.lastHttpFailure.error) {
              finalMsg = `音源接口请求失败: ${this.lastHttpFailure.error}`;
            }
          }
          pending.reject(new Error(finalMsg));
        } else {
          pending.resolve(msg.result);
        }
      }
      return;
    }

    if (type === 'lx_http_request') {
      void this.executeNativeHttpRequest(msg);
    }
  }

  private async executeNativeHttpRequest(msg: Record<string, unknown>): Promise<void> {
    const requestId = String(msg.requestId || '');
    const rawUrl = String(msg.url || '');
    let requestHost = '';
    try {
      requestHost = new URL(rawUrl).hostname;
    } catch {
      // ignore invalid URL before validation
    }
    const validation = validateLxHttpUrl(rawUrl, collectConfiguredServerHosts());
    if (!validation.ok) {
      this.lastHttpFailure = {
        statusCode: 0,
        host: requestHost || rawUrl,
        error: validation.reason,
        at: Date.now(),
      };
      this.host?.sendPayload({
        type: 'lx_http_response',
        requestId,
        error: validation.reason,
        resp: { statusCode: 0, headers: {}, body: null },
        body: null,
      });
      return;
    }
    const url = validation.url;
    const opts =
      msg.options && typeof msg.options === 'object'
        ? (msg.options as {
            method?: string;
            headers?: Record<string, unknown>;
            body?: unknown;
            json?: unknown;
            form?: Record<string, unknown>;
            timeout?: number;
          })
        : {};

    const timeoutMs =
      typeof opts.timeout === 'number' && opts.timeout > 0
        ? Math.min(opts.timeout, 12000)
        : 8000;
    const controller = new AbortController();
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

    try {
      const res = await fetch(url, {
        method,
        headers,
        body: finalBody,
        signal: controller.signal,
      });
      if (res.status >= 400) {
        this.lastHttpFailure = {
          statusCode: res.status,
          host: requestHost,
          error: res.statusText || undefined,
          at: Date.now(),
        };
      }
      const contentLengthHeader = res.headers?.get?.('content-length');
      if (contentLengthHeader) {
        const declaredSize = Number(contentLengthHeader);
        if (!Number.isNaN(declaredSize) && declaredSize > MAX_LX_HTTP_RESPONSE_BYTES) {
          throw new Error(`响应体超出限制 (${declaredSize} > ${MAX_LX_HTTP_RESPONSE_BYTES} bytes)`);
        }
      }
      const text = await res.text();
      if (text.length > MAX_LX_HTTP_RESPONSE_BYTES) {
        throw new Error(`响应体超出 ${MAX_LX_HTTP_RESPONSE_BYTES} 字节安全上限`);
      }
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

      this.host?.sendPayload({
        type: 'lx_http_response',
        requestId,
        error: null,
        resp: {
          statusCode: res.status,
          statusMessage: res.statusText || '',
          headers: respHeaders,
          body: parsed,
          raw: text,
        },
        body: parsed,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      this.lastHttpFailure = {
        statusCode: 0,
        host: requestHost,
        error: message,
        at: Date.now(),
      };
      this.host?.sendPayload({
        type: 'lx_http_response',
        requestId,
        error: message,
        resp: { statusCode: 0, headers: {}, body: null },
        body: null,
      });
    } finally {
      clearTimeout(timer);
    }
  }

  public resetForTests(): void {
    this.host = null;
    this.isSandboxReady = false;
    this.readyWaiters = [];
    this.loadedScripts.clear();
    this.inFlightInits.clear();
    this.lastHttpFailure = null;
    for (const p of this.pendingInitCalls.values()) {
      if (p.timer) clearTimeout(p.timer);
    }
    this.pendingInitCalls.clear();
    for (const p of this.pendingInvokeCalls.values()) {
      if (p.timer) clearTimeout(p.timer);
    }
    this.pendingInvokeCalls.clear();
  }
}

export const lxWebViewBridge = new LxWebViewBridge();
