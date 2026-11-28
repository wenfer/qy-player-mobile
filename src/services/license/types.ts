/**
 * QY Player Mobile License Contract & Feature Gate
 *
 * - Token format: `lic1.<base64url(JSON payload)>.<base64url(Ed25519 signature)>`
 * - Multi-product isolation via `pid` (`qy-player`)
 * - Up to 6 devices per license key (`LICENSE_MAX_DEVICES = 6`)
 * - Offline-first startup verification with 7-day silent online soft-check
 */

export const LICENSE_TOKEN_PREFIX = 'lic1';
export const LICENSE_PRODUCT_ID = 'qy-player';
export const LICENSE_SCHEMA_VERSION = 1;
export const LICENSE_MAX_DEVICES = 6;
export const FREE_MAX_SERVERS = 1;
export const LICENSE_SOFT_CHECK_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000;
export const LICENSE_CLOCK_ROLLBACK_TOLERANCE_SEC = 3600;
export const LICENSE_SERVER_URL_CONFIG_KEY = 'license.serverUrl';

/** Protected license storage keys that must not be exposed via generic settings APIs. */
export const LICENSE_PROTECTED_CONFIG_KEYS = new Set([
  'license.token',
  'license.source',
  'license.installId',
  'license.lastCheckedAt',
  'license.lastClockSeen',
]);

export function isProtectedLicenseConfigKey(key: string): boolean {
  return LICENSE_PROTECTED_CONFIG_KEYS.has(key);
}

export type LicensePlan = 'free' | 'pro';
export type LicenseActivationSource = 'online' | 'offline' | 'none';

export type FeatureId =
  | 'unlimited-servers'
  | 'remote-mounts'
  | 'dual-subtitles'
  | 'online-subtitles'
  | 'danmaku'
  | 'audio-only'
  | 'quality-switch'
  | 'dlna-cast'
  | 'trakt-sync'
  | 'audio-fx'
  | 'music-spectrum'
  | 'subsonic-and-custom-music'
  | 'offline-downloads';

export interface FeatureMeta {
  id: FeatureId;
  name: string;
  description: string;
  category: 'video' | 'music' | 'library';
}

export const PRO_FEATURES: Record<FeatureId, FeatureMeta> = {
  'unlimited-servers': {
    id: 'unlimited-servers',
    name: '无限媒体服务器',
    description: '免费版支持添加 1 个 Jellyfin / Emby 服务器，Pro 不限数量。',
    category: 'library',
  },
  'remote-mounts': {
    id: 'remote-mounts',
    name: '远程网盘与 WebDAV 挂载',
    description: '解锁 WebDAV、OpenList、115 网盘直览与远程媒体库扫描。',
    category: 'library',
  },
  'dual-subtitles': {
    id: 'dual-subtitles',
    name: '双语副字幕',
    description: '支持同时加载主/副双语字幕与独立延迟微调。',
    category: 'video',
  },
  'online-subtitles': {
    id: 'online-subtitles',
    name: '在线字幕搜索与挂载',
    description: '在播放器中一键检索并挂载远程在线字幕。',
    category: 'video',
  },
  danmaku: {
    id: 'danmaku',
    name: '实时弹幕',
    description: '支持匹配在线弹幕与导入本地 XML/JSON 弹幕渲染。',
    category: 'video',
  },
  'audio-only': {
    id: 'audio-only',
    name: '纯听剧省电模式',
    description: '关闭视频渲染仅保留音频，适合后台听剧或长时挂机。',
    category: 'video',
  },
  'quality-switch': {
    id: 'quality-switch',
    name: '动态清晰度切换',
    description: '播放过程中无缝切换直连原画与多档转码清晰度。',
    category: 'video',
  },
  'dlna-cast': {
    id: 'dlna-cast',
    name: '投屏与流转发',
    description: '发现并投送媒体到电视/盒子等设备。',
    category: 'video',
  },
  'trakt-sync': {
    id: 'trakt-sync',
    name: 'Trakt 观影同步',
    description: '自动同步播放状态与已看记录到 Trakt 账号。',
    category: 'video',
  },
  'audio-fx': {
    id: 'audio-fx',
    name: '参量均衡器与声场音效',
    description: '解锁低音增强、空间音频与音频直通等高级音效。',
    category: 'music',
  },
  'music-spectrum': {
    id: 'music-spectrum',
    name: '高帧率音频频谱',
    description: '解锁完整拾音器动效与频谱可视化体验。',
    category: 'music',
  },
  'subsonic-and-custom-music': {
    id: 'subsonic-and-custom-music',
    name: 'Subsonic 与自定义音源',
    description: '连接 Navidrome / Subsonic 服务器及自定义扩展音源。',
    category: 'music',
  },
  'offline-downloads': {
    id: 'offline-downloads',
    name: '离线缓存下载中心',
    description: '将服务器或远程挂载媒体批量下载到本地离线观看。',
    category: 'library',
  },
};

export interface LicensePayload {
  v: 1;
  pid: string;
  lid: string;
  keyHint: string;
  plan: string;
  /** Optional fine-grained feature list; falls back to `plan` when omitted or empty. */
  features?: string[];
  /** 16-char lowercase hex fingerprint; empty string means unbound demo/test ticket. */
  mid: string;
  /** Issued-at timestamp in Unix seconds. */
  iat: number;
  /** Expiration timestamp in Unix seconds; null means lifetime license. */
  exp: number | null;
  /** Max allowed devices; defaults to LICENSE_MAX_DEVICES (6). */
  maxDevices?: number;
}

export interface LicenseStatus {
  plan: LicensePlan;
  isPro: boolean;
  source: LicenseActivationSource;
  machineId: string;
  machineCode: string;
  maxDevices: number;
  features?: string[];
  licenseId?: string;
  keyHint?: string;
  activatedAt?: number;
  expiresAt?: number | null;
  serverUrl: string;
  warning?: string;
}

export interface LicenseDiagnosticsInfo {
  plan: LicensePlan;
  source: LicenseActivationSource;
  keyHint?: string;
  expiresAt?: number | null;
}

export type LicenseErrorCode =
  | 'INVALID_KEY'
  | 'PRODUCT_MISMATCH'
  | 'LICENSE_REVOKED'
  | 'LICENSE_EXPIRED'
  | 'MAX_DEVICES_REACHED'
  | 'RATE_LIMITED'
  | 'VALIDATION_FAILED'
  | 'NETWORK_ERROR'
  | 'TIMEOUT'
  | 'INVALID_RESPONSE'
  | 'UNAVAILABLE'
  | 'CANCELLED';

export interface LicenseActionError {
  code: LicenseErrorCode;
  message: string;
  retryable?: boolean;
  maxDevices?: number;
}

export type LicenseActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: LicenseActionError };

export function okResult<T>(data: T): LicenseActionResult<T> {
  return { ok: true, data };
}

export function errResult<T = never>(
  code: LicenseErrorCode,
  message: string,
  extra?: { retryable?: boolean; maxDevices?: number }
): LicenseActionResult<T> {
  return {
    ok: false,
    error: {
      code,
      message,
      ...(extra?.retryable !== undefined ? { retryable: extra.retryable } : {}),
      ...(extra?.maxDevices !== undefined ? { maxDevices: extra.maxDevices } : {}),
    },
  };
}

/**
 * Checks whether a given feature is enabled under the current license status.
 * If `features` is non-empty, checks membership first; otherwise falls back to `plan === 'pro'`.
 */
export function hasFeature(
  status: Pick<LicenseStatus, 'plan' | 'features'>,
  feature: FeatureId
): boolean {
  if (status.plan !== 'pro') return false;
  if (Array.isArray(status.features) && status.features.length > 0) {
    return status.features.includes(feature);
  }
  return true;
}

export function getFeatureMeta(feature: FeatureId): FeatureMeta {
  return PRO_FEATURES[feature];
}

/** Formats a 16-char hex machineId into `MID-XXXX-XXXX-XXXX-XXXX`. */
export function formatMachineCode(machineId: string): string {
  const clean = normalizeMachineCode(machineId);
  if (!clean) return 'MID-0000-0000-0000-0000';
  const upper = clean.toUpperCase();
  return `MID-${upper.slice(0, 4)}-${upper.slice(4, 8)}-${upper.slice(8, 12)}-${upper.slice(12, 16)}`;
}

/** Normalizes a machine code or 16-char hex fingerprint (returns empty string if invalid). */
export function normalizeMachineCode(input: string): string {
  if (typeof input !== 'string') return '';
  const stripped = input
    .trim()
    .toUpperCase()
    .replace(/^MID-?/, '')
    .replace(/[^A-F0-9]/g, '');
  if (!/^[A-F0-9]{16}$/.test(stripped)) return '';
  return stripped.toLowerCase();
}
