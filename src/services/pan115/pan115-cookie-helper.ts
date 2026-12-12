export const PAN115_LOGIN_URL = 'https://115.com/';

const PAN115_ALLOWED_HOST_RE = /^(?:[a-z0-9-]+\.)*115(?:cdn)?\.com$/i;

export function isAllowedPan115LoginUrl(rawUrl: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (trimmed === 'about:blank') return true;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    return PAN115_ALLOWED_HOST_RE.test(parsed.hostname);
  } catch {
    return false;
  }
}

export const PAN115_COOKIE_URLS = [
  'https://115.com',
  'https://webapi.115.com',
  'https://my.115.com',
  'https://passportapi.115.com',
] as const;

export const REQUIRED_PAN115_COOKIE_KEYS = ['UID', 'CID', 'SEID'] as const;
export const PAN115_KNOWN_COOKIE_KEYS = ['UID', 'CID', 'SEID', 'KID'] as const;

export interface WebCookieEntry {
  name?: string;
  value?: string;
}

export type WebCookieRecord = Record<string, WebCookieEntry | string>;

/**
 * Merges cookie records returned by one or more CookieManager.get() calls
 * into a flat name -> value dictionary.
 */
export function extractPan115CookieMap(
  cookieRecords: readonly (WebCookieRecord | null | undefined)[]
): Record<string, string> {
  const merged: Record<string, string> = {};

  for (const record of cookieRecords) {
    if (!record || typeof record !== 'object') continue;
    for (const [key, rawEntry] of Object.entries(record)) {
      let name = key.trim();
      let value = '';
      if (typeof rawEntry === 'string') {
        value = rawEntry.trim();
      } else if (rawEntry && typeof rawEntry === 'object') {
        if (typeof rawEntry.name === 'string' && rawEntry.name.trim()) {
          name = rawEntry.name.trim();
        }
        if (typeof rawEntry.value === 'string') {
          value = rawEntry.value.trim();
        }
      }

      if (!name || !value) continue;
      const upperName = name.toUpperCase();
      const canonicalName = (REQUIRED_PAN115_COOKIE_KEYS as readonly string[]).includes(upperName)
        ? upperName
        : name;
      merged[canonicalName] = value;
    }
  }

  return merged;
}

/**
 * Verifies that all required 115 session cookies (UID, CID, SEID) are present and non-empty.
 */
export function hasRequiredPan115Cookies(cookieMap: Record<string, string>): boolean {
  return REQUIRED_PAN115_COOKIE_KEYS.every(
    (key) => typeof cookieMap[key] === 'string' && cookieMap[key].trim().length > 0
  );
}

/**
 * Formats a cookie dictionary into a Cookie header string with UID, CID, SEID first.
 */
export function buildPan115CookieHeader(cookieMap: Record<string, string>): string {
  const orderedKeys: string[] = [];
  for (const key of REQUIRED_PAN115_COOKIE_KEYS) {
    if (cookieMap[key]) {
      orderedKeys.push(key);
    }
  }
  for (const key of Object.keys(cookieMap)) {
    if (!orderedKeys.includes(key) && cookieMap[key]) {
      orderedKeys.push(key);
    }
  }
  return orderedKeys.map((key) => `${key}=${cookieMap[key]}`).join('; ');
}

/**
 * Queries all 115 domains via the provided getter and returns a complete Cookie header
 * string once UID, CID, and SEID are available, or null otherwise.
 */
export async function extractPan115CookiesFromWebView(
  getCookiesForUrl: (url: string) => Promise<WebCookieRecord>
): Promise<string | null> {
  const settled = await Promise.allSettled(
    PAN115_COOKIE_URLS.map((url) => getCookiesForUrl(url))
  );
  const records: WebCookieRecord[] = [];
  for (const result of settled) {
    if (result.status === 'fulfilled' && result.value) {
      records.push(result.value);
    }
  }

  const cookieMap = extractPan115CookieMap(records);
  if (!hasRequiredPan115Cookies(cookieMap)) {
    return null;
  }
  return buildPan115CookieHeader(cookieMap);
}
