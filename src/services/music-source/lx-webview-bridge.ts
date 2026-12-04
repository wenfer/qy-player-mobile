import { LxMusicSourceConfig } from './types';
import { bufferFrom, bufferToString } from './lx-crypto-utils';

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

  public registerHost(host: LxWebViewHost | null): void {
    this.host = host;
    if (!host) {
      this.isSandboxReady = false;
      this.loadedScripts.clear();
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

    return new Promise<unknown>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pendingInvokeCalls.delete(callId);
        reject(new Error('解析洛雪音乐播放地址超时'));
      }, timeoutMs);

      this.pendingInvokeCalls.set(callId, { resolve, reject, timer });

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
          pending.reject(new Error(String(msg.error)));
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
    const url = String(msg.url || '');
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
