import { Platform } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { APP_VERSION } from '../../core/constants/version';
import { licenseStorage } from '../storage/storage-service';
import { IKeyValueStorage } from '../storage/types';
import { createLicenseServerClient, type LicenseServerClient } from './client';
import { resolveMachineId } from './machine-id';
import {
  LICENSE_MAX_DEVICES,
  LICENSE_PRODUCT_ID,
  LICENSE_SERVER_URL_CONFIG_KEY,
  LICENSE_SOFT_CHECK_INTERVAL_MS,
  errResult,
  formatMachineCode,
  getFeatureMeta,
  hasFeature as checkPlanFeature,
  okResult,
  type FeatureId,
  type LicenseActionResult,
  type LicenseActivationSource,
  type LicenseDiagnosticsInfo,
  type LicenseStatus,
} from './types';
import { verifyLicenseToken } from './verifier';

const TOKEN_KEY = 'license.token';
const SOURCE_KEY = 'license.source';
const LAST_CHECKED_AT_KEY = 'license.lastCheckedAt';
const LAST_CLOCK_SEEN_KEY = 'license.lastClockSeen';

export interface LicenseServiceStorage extends IKeyValueStorage {
  ensureReady?: () => Promise<void>;
}

export interface LicenseServiceOptions {
  storage?: LicenseServiceStorage;
  productId?: string;
  machineId?: string;
  publicKeyPem?: string;
  defaultServerUrl?: string;
  client?: LicenseServerClient;
  now?: () => number;
  appVersion?: string;
  deviceName?: string;
  platform?: string;
  onChange?: (status: LicenseStatus) => void;
}

const MAX_LICENSE_FILE_BYTES = 64 * 1024;

function isPrivateLanHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (lower === 'localhost' || lower === '127.0.0.1' || lower === '[::1]' || lower === '::1') {
    return true;
  }
  const match = lower.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!match) return false;
  const a = Number(match[1]);
  const b = Number(match[2]);
  const c = Number(match[3]);
  const d = Number(match[4]);
  if (a > 255 || b > 255 || c > 255 || d > 255) return false;
  if (a === 10) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  return false;
}

export function isAllowedLicenseServerUrl(raw: unknown): boolean {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') return true;
    if (parsed.protocol === 'http:') return isPrivateLanHost(parsed.hostname);
    return false;
  } catch {
    return false;
  }
}

function normalizeServerUrl(raw: unknown): string {
  if (!isAllowedLicenseServerUrl(raw)) return '';
  const trimmed = (raw as string).trim().replace(/\/+$/, '');
  try {
    const parsed = new URL(trimmed);
    return parsed.origin + (parsed.pathname === '/' ? '' : parsed.pathname);
  } catch {
    return '';
  }
}

function resolveDefaultDeviceName(): string {
  const os = Platform.OS;
  if (os === 'ios') return 'QY-PLAYER (iOS)';
  if (os === 'android') return 'QY-PLAYER (Android)';
  return `QY-PLAYER (${os})`;
}

export class LicenseService {
  private readonly storage: LicenseServiceStorage;
  private readonly productId: string;
  private readonly explicitMachineId?: string;
  private machineId: string;
  private machineCode: string;
  private readonly publicKeyPem?: string;
  private readonly defaultServerUrl: string;
  private readonly client: LicenseServerClient;
  private readonly now: () => number;
  private readonly appVersion: string;
  private readonly deviceName: string;
  private readonly platform: string;
  private readonly onChange?: (status: LicenseStatus) => void;

  private cachedStatus: LicenseStatus;
  private initialized = false;

  constructor(options: LicenseServiceOptions = {}) {
    this.storage = options.storage ?? licenseStorage;
    this.productId = options.productId ?? LICENSE_PRODUCT_ID;
    this.explicitMachineId = options.machineId;
    this.machineId = options.machineId ?? resolveMachineId(this.storage);
    this.machineCode = formatMachineCode(this.machineId);
    this.publicKeyPem = options.publicKeyPem;
    this.defaultServerUrl = normalizeServerUrl(
      options.defaultServerUrl ??
        process.env.EXPO_PUBLIC_LICENSE_SERVER_URL ??
        process.env.QY_LICENSE_SERVER_URL ??
        ''
    );
    this.client = options.client ?? createLicenseServerClient();
    this.now = options.now ?? (() => Date.now());
    this.appVersion = options.appVersion ?? APP_VERSION;
    this.deviceName = options.deviceName ?? resolveDefaultDeviceName();
    this.platform = options.platform ?? Platform.OS;
    this.onChange = options.onChange;
    this.cachedStatus = this.reloadFromStorage();
  }

  async init(): Promise<LicenseStatus> {
    if (typeof this.storage.ensureReady === 'function') {
      await this.storage.ensureReady();
    }
    this.machineId = this.explicitMachineId ?? resolveMachineId(this.storage);
    this.machineCode = formatMachineCode(this.machineId);
    this.initialized = true;
    const status = this.reloadFromStorage();
    this.emitChange();
    return status;
  }

  isInitialized(): boolean {
    return this.initialized;
  }

  private readStringConfig(key: string): string {
    const val = this.storage.getString(key);
    return typeof val === 'string' ? val : '';
  }

  private readNumberConfig(key: string): number | undefined {
    const val = this.storage.getNumber(key);
    return typeof val === 'number' && Number.isFinite(val) ? val : undefined;
  }

  private getConfiguredServerUrl(): string {
    const saved = normalizeServerUrl(this.readStringConfig(LICENSE_SERVER_URL_CONFIG_KEY));
    return saved || this.defaultServerUrl;
  }

  private buildFreeStatus(warning?: string): LicenseStatus {
    return {
      plan: 'free',
      isPro: false,
      source: 'none',
      machineId: this.machineId,
      machineCode: this.machineCode,
      maxDevices: LICENSE_MAX_DEVICES,
      serverUrl: this.getConfiguredServerUrl(),
      ...(warning ? { warning } : {}),
    };
  }

  private updateLastClockSeen(nowSec: number): number | undefined {
    const prev = this.readNumberConfig(LAST_CLOCK_SEEN_KEY);
    if (prev === undefined || nowSec > prev) {
      this.storage.setNumber(LAST_CLOCK_SEEN_KEY, nowSec);
    }
    return prev;
  }

  private emitChange(): void {
    this.onChange?.(this.getStatus());
  }

  reloadFromStorage(warningOverride?: string): LicenseStatus {
    const nowSec = Math.floor(this.now() / 1000);
    const prevClockSec = this.updateLastClockSeen(nowSec);
    const token = this.readStringConfig(TOKEN_KEY).trim();
    const rawSource = this.readStringConfig(SOURCE_KEY);
    const source: LicenseActivationSource =
      rawSource === 'online' || rawSource === 'offline' ? rawSource : 'offline';

    if (!token) {
      this.cachedStatus = this.buildFreeStatus(warningOverride);
      return this.cachedStatus;
    }

    const verified = verifyLicenseToken(token, {
      machineId: this.machineId,
      productId: this.productId,
      publicKeyPem: this.publicKeyPem,
      nowSec,
      lastClockSeenSec: prevClockSec,
    });

    if (!verified.valid) {
      this.cachedStatus = this.buildFreeStatus(warningOverride ?? verified.message);
      return this.cachedStatus;
    }

    const { payload } = verified;
    const isPro = payload.plan === 'pro';
    this.cachedStatus = {
      plan: isPro ? 'pro' : 'free',
      isPro,
      source,
      machineId: this.machineId,
      machineCode: this.machineCode,
      maxDevices: payload.maxDevices ?? LICENSE_MAX_DEVICES,
      ...(payload.features && payload.features.length > 0 ? { features: payload.features } : {}),
      licenseId: payload.lid,
      keyHint: payload.keyHint,
      activatedAt: payload.iat,
      expiresAt: payload.exp,
      serverUrl: this.getConfiguredServerUrl(),
      ...(warningOverride ? { warning: warningOverride } : {}),
    };
    return this.cachedStatus;
  }

  getStatus(): LicenseStatus {
    return { ...this.cachedStatus };
  }

  getPortalUrl(): string {
    const serverUrl = this.getConfiguredServerUrl();
    return serverUrl ? `${serverUrl}/portal` : '';
  }

  getDiagnostics(): LicenseDiagnosticsInfo {
    const st = this.cachedStatus;
    return {
      plan: st.plan,
      source: st.source,
      ...(st.keyHint ? { keyHint: st.keyHint } : {}),
      ...(st.expiresAt !== undefined ? { expiresAt: st.expiresAt } : {}),
    };
  }

  isPro(): boolean {
    return this.cachedStatus.isPro;
  }

  hasFeature(feature: FeatureId): boolean {
    return checkPlanFeature(this.cachedStatus, feature);
  }

  requireFeature(feature: FeatureId): LicenseActionResult<true> {
    if (this.hasFeature(feature)) return okResult(true);
    const meta = getFeatureMeta(feature);
    return errResult('UNAVAILABLE', `「${meta.name}」为 Pro 专属功能，请先激活解锁`);
  }

  activateOffline(rawToken: string): LicenseActionResult<LicenseStatus> {
    const trimmed = typeof rawToken === 'string' ? rawToken.replace(/\s+/g, '') : '';
    if (!trimmed) {
      return errResult('VALIDATION_FAILED', '请输入离线授权码');
    }

    const nowSec = Math.floor(this.now() / 1000);
    const prevClockSec = this.readNumberConfig(LAST_CLOCK_SEEN_KEY);
    const verified = verifyLicenseToken(trimmed, {
      machineId: this.machineId,
      productId: this.productId,
      publicKeyPem: this.publicKeyPem,
      nowSec,
      lastClockSeenSec: prevClockSec,
    });

    if (!verified.valid) {
      return errResult('VALIDATION_FAILED', verified.message);
    }

    this.storage.setString(TOKEN_KEY, trimmed);
    this.storage.setString(SOURCE_KEY, 'offline');
    this.reloadFromStorage();
    this.emitChange();
    return okResult(this.getStatus());
  }

  async importLicenseFile(): Promise<LicenseActionResult<LicenseStatus>> {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['*/*'],
        copyToCacheDirectory: true,
        multiple: false,
      });

      if (result.canceled || !result.assets || result.assets.length === 0) {
        return errResult('CANCELLED', '已取消导入授权文件');
      }

      const asset = result.assets[0];
      if (!asset?.uri) {
        return errResult('VALIDATION_FAILED', '无法读取所选授权文件');
      }

      if (typeof asset.size === 'number' && asset.size > MAX_LICENSE_FILE_BYTES) {
        return errResult('VALIDATION_FAILED', '授权文件过大，最大支持 64KB');
      }

      let content = '';
      try {
        content = await FileSystem.readAsStringAsync(asset.uri);
      } catch {
        const resp = await fetch(asset.uri);
        content = await resp.text();
      }

      if (content.length > MAX_LICENSE_FILE_BYTES) {
        return errResult('VALIDATION_FAILED', '授权文件过大，最大支持 64KB');
      }

      if (!content || !content.trim()) {
        return errResult('VALIDATION_FAILED', '授权文件内容为空');
      }

      return this.activateOffline(content);
    } catch (e) {
      return errResult(
        'VALIDATION_FAILED',
        e instanceof Error ? e.message : '读取授权文件失败'
      );
    }
  }

  async activateOnline(
    licenseKey: string,
    serverUrlOverride?: string
  ): Promise<LicenseActionResult<LicenseStatus>> {
    const cleanKey = typeof licenseKey === 'string' ? licenseKey.trim() : '';
    if (!cleanKey) {
      return errResult('VALIDATION_FAILED', '请输入激活码');
    }

    if (typeof serverUrlOverride === 'string' && serverUrlOverride.trim()) {
      const normalized = normalizeServerUrl(serverUrlOverride);
      if (!normalized) {
        return errResult(
          'VALIDATION_FAILED',
          '激活服务器地址无效：公网需使用 https://，仅局域网或本机允许 http://'
        );
      }
      this.storage.setString(LICENSE_SERVER_URL_CONFIG_KEY, normalized);
    }

    const serverUrl = this.getConfiguredServerUrl();
    if (!serverUrl) {
      return errResult(
        'UNAVAILABLE',
        '尚未配置在线激活服务器地址，请使用离线激活码或展开高级设置填写激活服务器地址'
      );
    }

    const res = await this.client.activate(serverUrl, {
      productId: this.productId,
      licenseKey: cleanKey,
      machineId: this.machineId,
      deviceName: this.deviceName,
      platform: this.platform,
      appVersion: this.appVersion,
    });
    if (!res.ok) return res;

    const nowSec = Math.floor(this.now() / 1000);
    const prevClock = this.storage.getNumber(LAST_CLOCK_SEEN_KEY);
    const verified = verifyLicenseToken(res.data.token, {
      machineId: this.machineId,
      productId: this.productId,
      publicKeyPem: this.publicKeyPem,
      nowSec,
      lastClockSeenSec: typeof prevClock === 'number' ? prevClock : undefined,
    });
    if (!verified.valid) {
      return errResult('INVALID_RESPONSE', `服务器签发的授权凭证验签失败：${verified.message}`);
    }

    this.storage.setNumber(
      LAST_CLOCK_SEEN_KEY,
      Math.max(nowSec, typeof prevClock === 'number' ? prevClock : 0)
    );
    this.storage.setString(TOKEN_KEY, res.data.token.replace(/\s+/g, ''));
    this.storage.setString(SOURCE_KEY, 'online');
    this.storage.setNumber(LAST_CHECKED_AT_KEY, this.now());
    this.reloadFromStorage();
    this.emitChange();
    return okResult(this.getStatus());
  }

  async deactivate(opts: { forceLocal?: boolean } = {}): Promise<LicenseActionResult<LicenseStatus>> {
    const current = this.cachedStatus;
    if (current.source === 'online' && current.licenseId && current.serverUrl) {
      const remote = await this.client.deactivate(current.serverUrl, {
        productId: this.productId,
        licenseId: current.licenseId,
        machineId: this.machineId,
      });
      if (!remote.ok && !opts.forceLocal) {
        return remote;
      }
    }

    this.storage.delete(TOKEN_KEY);
    this.storage.setString(SOURCE_KEY, 'none');
    this.storage.setNumber(LAST_CHECKED_AT_KEY, 0);
    this.reloadFromStorage();
    this.emitChange();
    return okResult(this.getStatus());
  }

  async checkOnlineStatus(opts: { force?: boolean } = {}): Promise<LicenseActionResult<LicenseStatus>> {
    const current = this.cachedStatus;
    if (!current.isPro || current.source !== 'online' || !current.licenseId || !current.serverUrl) {
      return okResult(this.getStatus());
    }

    if (!opts.force) {
      const lastCheckedAt = this.readNumberConfig(LAST_CHECKED_AT_KEY) ?? 0;
      if (this.now() - lastCheckedAt < LICENSE_SOFT_CHECK_INTERVAL_MS) {
        return okResult(this.getStatus());
      }
    }

    const res = await this.client.checkStatus(current.serverUrl, {
      productId: this.productId,
      licenseId: current.licenseId,
      machineId: this.machineId,
    });

    if (!res.ok) {
      // Never lock out licensed users on network error / timeout during background soft check
      return opts.force ? res : okResult(this.getStatus());
    }

    this.storage.setNumber(LAST_CHECKED_AT_KEY, this.now());

    if (res.data.status === 'revoked' || res.data.status === 'expired') {
      this.storage.delete(TOKEN_KEY);
      this.storage.setString(SOURCE_KEY, 'none');
      const warn =
        res.data.status === 'revoked'
          ? '该激活码已被停用或退款吊销，已恢复免费基础版'
          : '该授权已到期，已恢复免费基础版';
      this.reloadFromStorage(warn);
      this.emitChange();
      return okResult(this.getStatus());
    }

    if (res.data.token) {
      const nowSec = Math.floor(this.now() / 1000);
      const verified = verifyLicenseToken(res.data.token, {
        machineId: this.machineId,
        productId: this.productId,
        publicKeyPem: this.publicKeyPem,
        nowSec,
      });
      if (verified.valid) {
        this.storage.setString(TOKEN_KEY, res.data.token.replace(/\s+/g, ''));
        this.reloadFromStorage();
        this.emitChange();
      }
    }

    return okResult(this.getStatus());
  }
}

export const licenseService = new LicenseService();
