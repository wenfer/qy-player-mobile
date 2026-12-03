export const DEFAULT_CONNECT_TIMEOUT_MS = 10000;

export class RequestTimeoutError extends Error {
  public readonly code = 'TIMEOUT' as const;
  public readonly timeoutMs: number;

  constructor(timeoutMs = DEFAULT_CONNECT_TIMEOUT_MS, message?: string) {
    const seconds = Math.max(1, Math.round(timeoutMs / 1000));
    super(message || `连接超时（${seconds}秒），请检查服务器地址、端口或网络状态`);
    this.name = 'RequestTimeoutError';
    this.timeoutMs = timeoutMs;
  }
}

export function isTimeoutError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  if (err instanceof RequestTimeoutError) return true;
  const candidate = err as { code?: unknown; name?: unknown; message?: unknown };
  if (candidate.code === 'TIMEOUT' || candidate.code === 'ECONNABORTED') {
    return true;
  }
  if (candidate.name === 'AbortError') {
    return true;
  }
  if (typeof candidate.message === 'string') {
    const msg = candidate.message.toLowerCase();
    return msg.includes('timeout') || msg.includes('timed out') || msg.includes('超时');
  }
  return false;
}

export function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs = DEFAULT_CONNECT_TIMEOUT_MS,
  options?: { onTimeout?: () => void; message?: string }
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let settled = false;

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        options?.onTimeout?.();
      } catch {
        // ignore abort callback errors
      }
      reject(new RequestTimeoutError(timeoutMs, options?.message));
    }, timeoutMs);

    promise.then(
      (value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

export async function fetchWithTimeout(
  input: string,
  init?: RequestInit,
  timeoutMs = DEFAULT_CONNECT_TIMEOUT_MS,
  timeoutMessage?: string
): Promise<Response> {
  const controller = new AbortController();
  const externalSignal = init?.signal;
  let didTimeout = false;

  const onExternalAbort = () => {
    controller.abort();
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  try {
    return await withTimeout(
      fetch(input, {
        ...init,
        signal: controller.signal,
      }),
      timeoutMs,
      {
        onTimeout: () => {
          didTimeout = true;
          controller.abort();
        },
        message: timeoutMessage,
      }
    );
  } catch (err) {
    if (didTimeout || err instanceof RequestTimeoutError) {
      throw err instanceof RequestTimeoutError
        ? err
        : new RequestTimeoutError(timeoutMs, timeoutMessage);
    }
    throw err;
  } finally {
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}
