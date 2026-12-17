export interface PlaybackErrorDisplay {
  message: string;
  httpStatusCode?: number;
}

const HTTP_STATUS_STRING_PATTERNS = [
  /(?:http(?:\s+error|\s+status(?:\s+code)?)?|server\s+returned|response\s+code|status(?:\s+code)?)\s*[:=]?\s*([45]\d{2})\b/i,
  /\bhttp\/\d(?:\.\d)?\s+([45]\d{2})\b/i,
  /\(\s*http\s+([45]\d{2})\s*\)/i,
];

const NON_RETRYABLE_HTTP_STATUS_CODES = new Set([401, 403, 404, 410, 429]);

const HTTP_STATUS_MESSAGES: Record<number, string> = {
  400: '服务端拒绝播放请求（HTTP 400），请检查片源',
  401: '登录凭证已失效（HTTP 401），请重新登录',
  403: '无权访问或链接已过期（HTTP 403），请重试或刷新媒体源',
  404: '视频文件不存在或已移除（HTTP 404），请刷新媒体库',
  410: '播放链接已失效（HTTP 410），请重新进入播放',
  416: '服务端不支持断点续播（HTTP 416），请尝试从头播放',
  429: '请求过于频繁已被限流（HTTP 429），请稍后再试',
  451: '该资源因服务端策略受限无法访问（HTTP 451）',
  500: '媒体服务器内部错误（HTTP 500），请检查服务端状态',
  502: '媒体服务器网关异常（HTTP 502），请检查反代或后端',
  503: '媒体服务器暂不可用（HTTP 503），请稍后重试',
  504: '媒体服务器响应超时（HTTP 504），请检查网络或服务端',
};

function parseValidHttpStatus(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isInteger(value) && value >= 400 && value <= 599) {
    return value;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (/^[45]\d{2}$/.test(trimmed)) {
      return Number(trimmed);
    }
  }
  return undefined;
}

function collectErrorStrings(error: unknown): string[] {
  if (typeof error === 'string') {
    return error.trim() ? [error.trim()] : [];
  }
  if (!error || typeof error !== 'object') {
    return [];
  }

  const record = error as Record<string, unknown>;
  const nested =
    record.error && typeof record.error === 'object'
      ? (record.error as Record<string, unknown>)
      : undefined;

  const candidates: unknown[] = [
    nested?.errorString,
    nested?.localizedDescription,
    nested?.localizedFailureReason,
    nested?.errorException,
    nested?.message,
    record.errorString,
    record.localizedDescription,
    record.localizedFailureReason,
    record.message,
  ];

  const out: string[] = [];
  for (const item of candidates) {
    if (typeof item === 'string' && item.trim()) {
      out.push(item.trim());
    }
  }
  return out;
}

export function extractHttpStatusCode(error: unknown): number | undefined {
  if (error && typeof error === 'object') {
    const record = error as Record<string, unknown>;
    const nested =
      record.error && typeof record.error === 'object'
        ? (record.error as Record<string, unknown>)
        : undefined;

    const structuredCandidates: unknown[] = [
      nested?.httpStatusCode,
      nested?.statusCode,
      nested?.responseCode,
      nested?.status,
      nested?.errorCode,
      record.httpStatusCode,
      record.statusCode,
      record.responseCode,
      record.status,
      record.errorCode,
    ];

    for (const candidate of structuredCandidates) {
      const code = parseValidHttpStatus(candidate);
      if (code !== undefined) {
        return code;
      }
    }
  }

  const messages = collectErrorStrings(error);
  for (const msg of messages) {
    for (const pattern of HTTP_STATUS_STRING_PATTERNS) {
      const match = msg.match(pattern);
      if (match?.[1]) {
        const code = Number(match[1]);
        if (code >= 400 && code <= 599) {
          return code;
        }
      }
    }
  }

  return undefined;
}

export function isNonRetryableHttpStatus(statusCode?: number): boolean {
  return statusCode !== undefined && NON_RETRYABLE_HTTP_STATUS_CODES.has(statusCode);
}

export function formatPlaybackErrorMessage(error: unknown): PlaybackErrorDisplay {
  const httpStatusCode = extractHttpStatusCode(error);
  if (httpStatusCode !== undefined) {
    const known = HTTP_STATUS_MESSAGES[httpStatusCode];
    if (known) {
      return { message: known, httpStatusCode };
    }
    if (httpStatusCode >= 400 && httpStatusCode < 500) {
      return {
        message: `服务端拒绝播放请求（HTTP ${httpStatusCode}），请检查权限或链接`,
        httpStatusCode,
      };
    }
    return {
      message: `媒体服务器返回异常（HTTP ${httpStatusCode}），请稍后重试`,
      httpStatusCode,
    };
  }

  const combined = collectErrorStrings(error).join(' | ').toLowerCase();

  if (
    combined.includes('timed out') ||
    combined.includes('timeout') ||
    combined.includes('-1001')
  ) {
    return { message: '连接媒体服务器超时，请检查网络状态' };
  }

  if (
    combined.includes('unable to resolve') ||
    combined.includes('could not resolve') ||
    combined.includes('name or service not known') ||
    combined.includes('network is unreachable') ||
    combined.includes('connection refused') ||
    combined.includes('-1003') ||
    combined.includes('-1004') ||
    combined.includes('-1009')
  ) {
    return { message: '无法连接媒体服务器，请检查网络或服务器地址' };
  }

  if (
    combined.includes('ssl') ||
    combined.includes('tls') ||
    combined.includes('certificate') ||
    combined.includes('-1200')
  ) {
    return { message: '安全连接失败（SSL/TLS），请检查服务器证书' };
  }

  return { message: '视频暂时无法播放，请稍后重试' };
}
