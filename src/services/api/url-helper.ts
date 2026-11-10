/**
 * URL normalization, validation and desensitization helpers
 * Complies with AC-AUTH-01 and CODING_STANDARDS.md
 */

/**
 * Normalizes user-input server URLs
 * Handles:
 * - Missing protocol -> prepends http://
 * - Trailing slashes -> removes trailing slashes
 * - Subpaths like /emby or /jellyfin -> preserved cleanly
 * - Trims whitespaces
 */
export function normalizeServerUrl(raw: string): string {
  let url = raw.trim();
  if (!url) return '';

  // Auto-prepend http:// if protocol is omitted
  if (!/^https?:\/\//i.test(url)) {
    url = `http://${url}`;
  }

  // Remove trailing slashes
  url = url.replace(/\/+$/, '');

  try {
    const parsed = new URL(url);
    // Return normalized href without trailing slash
    return parsed.href.replace(/\/+$/, '');
  } catch {
    // If URL constructor fails, return sanitized string
    return url;
  }
}

/**
 * Validates whether the given string is a plausible server address
 */
export function isValidServerUrl(raw: string): boolean {
  const normalized = normalizeServerUrl(raw);
  if (!normalized) return false;

  try {
    const parsed = new URL(normalized);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Masks IP addresses in URLs or hostnames according to CODING_STANDARDS.md
 * (e.g., "192.168.1.100" -> "192.168.***.***")
 */
export function maskIpAddress(input: string): string {
  if (!input) return '';

  // Mask IPv4: keep first two segments, mask the rest
  const ipv4Regex = /\b(\d{1,3}\.\d{1,3})\.\d{1,3}\.\d{1,3}\b/g;
  return input.replace(ipv4Regex, '$1.***.***');
}

/**
 * Masks sensitive auth fields (Password, Tokens) for safe diagnostic logging
 */
export function maskSensitiveData(data: unknown): unknown {
  if (!data || typeof data !== 'object') {
    return data;
  }

  if (Array.isArray(data)) {
    return data.map(maskSensitiveData);
  }

  const sensitiveKeys = ['pw', 'password', 'accesstoken', 'x-emby-token', 'token', 'authorization', 'x-emby-authorization'];
  const masked: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
    if (sensitiveKeys.includes(key.toLowerCase())) {
      masked[key] = '***';
    } else if (typeof value === 'object' && value !== null) {
      masked[key] = maskSensitiveData(value);
    } else {
      masked[key] = value;
    }
  }

  return masked;
}
