/**
 * Stream URL Pre-Resolver
 * Resolves 302 redirects (common in public Emby/Alist/CloudDrive setups) before handing
 * the URL to the native video player, warming up the connection and stripping Emby auth
 * headers when redirected to a third-party CDN origin to avoid 403/retry stalls.
 */

export interface ResolvedStreamResult {
  url: string;
  redirected: boolean;
  stripEmbyAuthHeader: boolean;
}

interface CacheEntry {
  rawUrl: string;
  result: ResolvedStreamResult;
  expiresAt: number;
}

const CACHE_TTL_MS = 60 * 1000;
const resolveCache = new Map<string, CacheEntry>();

const CROSS_ORIGIN_STRIPPED_HEADERS = new Set([
  'x-emby-token',
  'x-mediabrowser-token',
  'authorization',
  'cookie',
]);

function getOrigin(url: string): string {
  try {
    return new URL(url).origin.toLowerCase();
  } catch {
    return '';
  }
}

function isPrivateOrLocalHostname(hostname: string): boolean {
  const host = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!host) return false;
  if (host === 'localhost' || host === '::1' || host.endsWith('.local')) {
    return true;
  }
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!ipv4Match) return false;
  const [, aStr, bStr] = ipv4Match;
  const a = Number(aStr);
  const b = Number(bStr);
  if (a === 127 || a === 10) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  return false;
}

function buildCacheKey(rawUrl: string, headers?: Record<string, string>): string {
  if (!headers) return rawUrl;
  const authEntries = Object.entries(headers)
    .filter(([k]) => CROSS_ORIGIN_STRIPPED_HEADERS.has(k.toLowerCase()))
    .sort(([a], [b]) => a.toLowerCase().localeCompare(b.toLowerCase()))
    .map(([k, v]) => `${k.toLowerCase()}=${v}`);
  if (authEntries.length === 0) return rawUrl;
  return `${rawUrl}|${authEntries.join('&')}`;
}

export function stripCrossOriginAuthHeaders(
  headers?: Record<string, string>
): Record<string, string> | undefined {
  if (!headers) return undefined;
  const filtered: Record<string, string> = {};
  let hasAny = false;
  for (const [key, value] of Object.entries(headers)) {
    if (!CROSS_ORIGIN_STRIPPED_HEADERS.has(key.toLowerCase())) {
      filtered[key] = value;
      hasAny = true;
    }
  }
  return hasAny ? filtered : undefined;
}

export function clearStreamUrlResolverCache(): void {
  resolveCache.clear();
}

export function invalidateStreamUrlCache(rawUrl: string): void {
  for (const [key, entry] of resolveCache.entries()) {
    if (entry.rawUrl === rawUrl) {
      resolveCache.delete(key);
    }
  }
}

export function shouldPreResolveStreamUrl(url: string): boolean {
  if (!url) return false;
  const lower = url.toLowerCase();
  if (!lower.startsWith('http://') && !lower.startsWith('https://')) {
    return false;
  }
  // Skip HLS playlists; players handle segment fetching natively
  if (lower.includes('.m3u8')) {
    return false;
  }
  try {
    const parsed = new URL(url);
    if (isPrivateOrLocalHostname(parsed.hostname)) {
      return false;
    }
  } catch {
    return false;
  }
  return true;
}

export async function resolveEffectiveStreamUrl(
  rawUrl: string,
  headers?: Record<string, string>,
  timeoutMs = 800
): Promise<ResolvedStreamResult> {
  const fallback: ResolvedStreamResult = {
    url: rawUrl,
    redirected: false,
    stripEmbyAuthHeader: false,
  };

  if (!shouldPreResolveStreamUrl(rawUrl)) {
    return fallback;
  }

  const cacheKey = buildCacheKey(rawUrl, headers);
  const cached = resolveCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.result;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const resp = await fetch(rawUrl, {
      method: 'GET',
      headers: {
        ...(headers || {}),
        Range: 'bytes=0-0',
      },
      redirect: 'follow',
      signal: controller.signal,
    });

    // Immediately abort body download after headers arrive
    controller.abort();

    if (typeof resp.status === 'number' && resp.status >= 400) {
      return fallback;
    }

    const finalUrl = resp.url || rawUrl;
    const redirected = finalUrl !== rawUrl;
    const originalOrigin = getOrigin(rawUrl);
    const finalOrigin = getOrigin(finalUrl);
    const isCrossOrigin = Boolean(redirected && originalOrigin && finalOrigin && originalOrigin !== finalOrigin);

    const result: ResolvedStreamResult = {
      url: finalUrl,
      redirected,
      stripEmbyAuthHeader: isCrossOrigin,
    };

    resolveCache.set(cacheKey, {
      rawUrl,
      result,
      expiresAt: Date.now() + CACHE_TTL_MS,
    });

    return result;
  } catch {
    return fallback;
  } finally {
    clearTimeout(timer);
  }
}
