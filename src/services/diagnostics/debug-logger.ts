import { Dimensions, NativeModules, Platform, Share } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import { APP_SDK_INFO, APP_VERSION } from '../../core/constants/version';
import { playbackMetrics } from '../metrics/playback-metrics';
import { maskCredential, sanitizeLogData } from '../storage/credential-security';
import { storageService } from '../storage/storage-service';

export type DebugLogLevel = 'debug' | 'info' | 'warn' | 'error' | 'fatal';

export interface DebugLogEntry {
  timestamp: string;
  level: DebugLogLevel;
  tag: string;
  message: string;
}

export interface JsCrashRecord {
  timestamp: string;
  source: 'ErrorUtils' | 'ErrorBoundary';
  isFatal: boolean;
  name: string;
  message: string;
  stack?: string;
  componentStack?: string;
}

export interface NativeDiagnosticsPayload {
  nativeCrashLog?: string;
  processLogcat?: string;
  manufacturer?: string;
  model?: string;
  systemVersion?: string;
  sdkInt?: number;
  abis?: string;
}

export interface DebugDiagnosticsSummary {
  logCount: number;
  errorCount: number;
  hasJsCrash: boolean;
  hasNativeCrash: boolean;
  lastJsCrashAt?: string;
}

export interface DebugReportResult {
  report: string;
  lineCount: number;
  hasCrashLogs: boolean;
  jsCrashDetected: boolean;
  nativeCrashDetected: boolean;
}

export interface ExportDebugLogsResult extends DebugReportResult {
  shared: boolean;
  filePath: string | null;
}

export interface RuntimeDiagnosticsSnapshot {
  appVersion: string;
  sdkInfo: string;
  platform: string;
  osVersion: string;
  viewport: string;
  licenseTier?: string;
  activeServer?: string;
  customSourcesSummary?: string;
  musicSourcesSummary?: string;
  playbackSettings?: Record<string, unknown>;
}

const LOG_STORAGE_KEY = 'qy_debug_logs_v1';
const JS_CRASH_STORAGE_KEY = 'qy_debug_last_js_crash_v1';
const MAX_LOG_ENTRIES = 250;
const MAX_ENTRY_MESSAGE_CHARS = 2000;
const ANDROID_SHARE_MAX_CHARS = 100000;
const PERSIST_DEBOUNCE_MS = 1200;

interface QYDebugLogNativeModule {
  getDiagnostics?: () => Promise<NativeDiagnosticsPayload>;
  clearNativeLogs?: () => Promise<void>;
}

function getNativeModule(): QYDebugLogNativeModule | undefined {
  return (NativeModules as Record<string, unknown> | undefined)?.QYDebugLog as
    | QYDebugLogNativeModule
    | undefined;
}

/**
 * Redacts credentials, tokens, cookies, and query secrets from log strings.
 */
export function sanitizeLogString(input: string): string {
  if (!input) return '';
  let out = input;

  // Embedded user:pass@ credentials in URLs
  out = out.replace(
    /(https?:\/\/)([^:@\s]+):([^@\s]+)@/gi,
    (_m, scheme: string, user: string, pass: string) =>
      `${scheme}${maskCredential(user)}:${maskCredential(pass)}@`
  );

  // Query or whitespace-delimited parameters like ?api_key=xxx, &token=xxx, &p=xxx, or api_key=xxx
  out = out.replace(
    /(^|[?&\s,])((?:api_key|apiKey|X-Emby-Token|token|access_token|accessToken|password|pwd|secret|cookie|sign|p|t)=)([^&\s'"`,;]+)/gi,
    (_m, lead: string, keyEq: string, val: string) =>
      `${lead}${keyEq}${maskCredential(val)}`
  );

  // Raw 115 cookie pairs (UID=, CID=, SEID=, KID=)
  out = out.replace(
    /\b(UID|CID|SEID|KID)=([^;\s'"`,&]+)/g,
    (_m, key: string, val: string) => `${key}=${maskCredential(val)}`
  );

  // Header-like lines: Authorization / X-Emby-Authorization / X-Emby-Token / Cookie / Set-Cookie
  out = out.replace(
    /\b(Authorization|X-Emby-Authorization|X-Emby-Token|Cookie|Set-Cookie)\s*[:=]\s*([^\r\n;]+)/gi,
    (_m, key: string, val: string) => `${key}: ${maskCredential(val.trim())}`
  );

  // JSON-like secret fields
  out = out.replace(
    /("(?:password|token|accessToken|apiKey|cookie|cookies|secret|privateKey)"\s*:\s*")([^"]*)(")/gi,
    (_m, prefix: string, val: string, suffix: string) =>
      `${prefix}${maskCredential(val)}${suffix}`
  );

  return out;
}

function safeSerializeArg(arg: unknown): string {
  if (typeof arg === 'string') {
    return sanitizeLogString(arg);
  }
  if (arg instanceof Error) {
    const stack = arg.stack ? `\n${sanitizeLogString(arg.stack)}` : '';
    return `${arg.name}: ${sanitizeLogString(arg.message)}${stack}`;
  }
  if (arg === null || arg === undefined || typeof arg === 'number' || typeof arg === 'boolean') {
    return String(arg);
  }
  if (typeof arg === 'object') {
    try {
      const data = Array.isArray(arg)
        ? arg.map((item) =>
            item && typeof item === 'object' && !Array.isArray(item)
              ? sanitizeLogData(item as Record<string, unknown>)
              : item
          )
        : sanitizeLogData(arg as Record<string, unknown>);
      return sanitizeLogString(JSON.stringify(data));
    } catch {
      return '[Unserializable Object]';
    }
  }
  return String(arg);
}

function formatArgs(args: unknown[]): string {
  const joined = args.map(safeSerializeArg).join(' ');
  if (joined.length <= MAX_ENTRY_MESSAGE_CHARS) return joined;
  return `${joined.slice(0, MAX_ENTRY_MESSAGE_CHARS)}... [truncated ${joined.length - MAX_ENTRY_MESSAGE_CHARS} chars]`;
}

function buildCompactShareText(report: string, maxChars: number): string {
  if (report.length <= maxChars) return report;
  const headSize = Math.floor(maxChars * 0.45);
  const tailSize = maxChars - headSize - 120;
  const head = report.slice(0, headSize);
  const tail = report.slice(-tailSize);
  const omitted = report.length - headSize - tailSize;
  return `${head}\n\n... [中间省略 ${omitted} 字符，完整内容已保存至本地日志文件] ...\n\n${tail}`;
}

class DebugLoggerService {
  private entries: DebugLogEntry[] = [];
  private loadedFromStorage = false;
  private installed = false;
  private isRecording = false;
  private persistTimer: ReturnType<typeof setTimeout> | null = null;
  private originalConsole: Partial<Record<'log' | 'info' | 'warn' | 'error', (...args: unknown[]) => void>> = {};
  private runtimeSnapshotProvider: (() => Partial<RuntimeDiagnosticsSnapshot>) | null = null;
  private exportedLogFiles: Set<string> = new Set();

  private ensureLoaded(): void {
    if (this.loadedFromStorage) return;
    this.loadedFromStorage = true;
    try {
      const raw = storageService.preferences.getString(LOG_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          this.entries = parsed.slice(-MAX_LOG_ENTRIES);
        }
      }
    } catch {
      this.entries = [];
    }
  }

  private flushToStorage(): void {
    if (this.persistTimer) {
      clearTimeout(this.persistTimer);
      this.persistTimer = null;
    }
    try {
      storageService.preferences.setString(LOG_STORAGE_KEY, JSON.stringify(this.entries));
    } catch {
      // Ignore storage write errors
    }
  }

  private schedulePersist(immediate: boolean): void {
    if (immediate) {
      this.flushToStorage();
      return;
    }
    if (this.persistTimer) return;
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      this.flushToStorage();
    }, PERSIST_DEBOUNCE_MS);
  }

  public setRuntimeSnapshotProvider(provider: (() => Partial<RuntimeDiagnosticsSnapshot>) | null): void {
    this.runtimeSnapshotProvider = provider;
  }

  public install(): void {
    if (this.installed) return;
    this.installed = true;
    this.ensureLoaded();

    const levels: { method: 'log' | 'info' | 'warn' | 'error'; level: DebugLogLevel }[] = [
      { method: 'log', level: 'info' },
      { method: 'info', level: 'info' },
      { method: 'warn', level: 'warn' },
      { method: 'error', level: 'error' },
    ];

    for (const { method, level } of levels) {
      const orig = console[method].bind(console);
      this.originalConsole[method] = orig;
      console[method] = (...args: unknown[]) => {
        orig(...args);
        if (!this.isRecording) {
          this.isRecording = true;
          try {
            this.appendEntry(level, `console.${method}`, formatArgs(args));
          } finally {
            this.isRecording = false;
          }
        }
      };
    }

    const globalObj = globalThis as unknown as {
      ErrorUtils?: {
        getGlobalHandler?: () => ((error: Error, isFatal?: boolean) => void) | undefined;
        setGlobalHandler?: (handler: (error: Error, isFatal?: boolean) => void) => void;
      };
    };

    const errorUtils = globalObj.ErrorUtils;
    if (errorUtils?.setGlobalHandler) {
      const previousHandler = errorUtils.getGlobalHandler?.();
      errorUtils.setGlobalHandler((error: Error, isFatal?: boolean) => {
        try {
          this.recordJsCrash({
            source: 'ErrorUtils',
            isFatal: Boolean(isFatal),
            error,
          });
        } catch {
          // Never block global handler chaining
        }
        if (previousHandler) {
          previousHandler(error, isFatal);
        }
      });
    }

    this.info('app', `Debug logger ready (v${APP_VERSION}, ${Platform.OS} ${String(Platform.Version)})`);
  }

  private appendEntry(level: DebugLogLevel, tag: string, rawMessage: string): void {
    this.ensureLoaded();
    const entry: DebugLogEntry = {
      timestamp: new Date().toISOString(),
      level,
      tag,
      message: sanitizeLogString(rawMessage),
    };
    this.entries.push(entry);
    if (this.entries.length > MAX_LOG_ENTRIES) {
      this.entries = this.entries.slice(-MAX_LOG_ENTRIES);
    }
    this.schedulePersist(level === 'error' || level === 'fatal' || level === 'warn');
  }

  public info(tag: string, message: string, meta?: unknown): void {
    const suffix = meta !== undefined ? ` ${safeSerializeArg(meta)}` : '';
    this.appendEntry('info', tag, `${message}${suffix}`);
  }

  public warn(tag: string, message: string, meta?: unknown): void {
    const suffix = meta !== undefined ? ` ${safeSerializeArg(meta)}` : '';
    this.appendEntry('warn', tag, `${message}${suffix}`);
  }

  public error(tag: string, message: string, errOrMeta?: unknown): void {
    const suffix = errOrMeta !== undefined ? ` ${safeSerializeArg(errOrMeta)}` : '';
    this.appendEntry('error', tag, `${message}${suffix}`);
  }

  public recordJsCrash(params: {
    source: 'ErrorUtils' | 'ErrorBoundary';
    isFatal: boolean;
    error: Error;
    componentStack?: string;
  }): void {
    this.ensureLoaded();
    const record: JsCrashRecord = {
      timestamp: new Date().toISOString(),
      source: params.source,
      isFatal: params.isFatal,
      name: params.error?.name || 'Error',
      message: sanitizeLogString(params.error?.message || 'Unknown error'),
      stack: params.error?.stack ? sanitizeLogString(params.error.stack) : undefined,
      componentStack: params.componentStack
        ? sanitizeLogString(params.componentStack)
        : undefined,
    };

    try {
      storageService.preferences.setString(JS_CRASH_STORAGE_KEY, JSON.stringify(record));
    } catch {
      // Ignore storage failures during crash
    }

    this.appendEntry(
      'fatal',
      params.source,
      `${record.name}: ${record.message}${record.stack ? `\n${record.stack}` : ''}`
    );
  }

  public recordReactError(error: Error, componentStack?: string): void {
    this.recordJsCrash({
      source: 'ErrorBoundary',
      isFatal: true,
      error,
      componentStack,
    });
  }

  public getLastJsCrash(): JsCrashRecord | null {
    try {
      const raw = storageService.preferences.getString(JS_CRASH_STORAGE_KEY);
      if (!raw) return null;
      return JSON.parse(raw) as JsCrashRecord;
    } catch {
      return null;
    }
  }

  public getEntries(): DebugLogEntry[] {
    this.ensureLoaded();
    return [...this.entries];
  }

  public async getNativeDiagnostics(): Promise<NativeDiagnosticsPayload | null> {
    const mod = getNativeModule();
    if (!mod?.getDiagnostics) return null;
    try {
      const data = await mod.getDiagnostics();
      return {
        ...data,
        nativeCrashLog: data?.nativeCrashLog ? sanitizeLogString(data.nativeCrashLog) : '',
        processLogcat: data?.processLogcat ? sanitizeLogString(data.processLogcat) : '',
      };
    } catch {
      return null;
    }
  }

  public async getDiagnosticsSummary(): Promise<DebugDiagnosticsSummary> {
    this.ensureLoaded();
    const lastJsCrash = this.getLastJsCrash();
    const nativeDiag = await this.getNativeDiagnostics();
    const errorCount = this.entries.filter(
      (e) => e.level === 'error' || e.level === 'fatal'
    ).length;

    return {
      logCount: this.entries.length,
      errorCount,
      hasJsCrash: Boolean(lastJsCrash),
      hasNativeCrash: Boolean(nativeDiag?.nativeCrashLog?.trim()),
      lastJsCrashAt: lastJsCrash?.timestamp,
    };
  }

  public async buildDebugReport(): Promise<DebugReportResult> {
    this.ensureLoaded();
    this.flushToStorage();

    const { width, height } = Dimensions.get('window');
    const runtimeExtra = this.runtimeSnapshotProvider ? this.runtimeSnapshotProvider() : {};
    const nativeDiag = await this.getNativeDiagnostics();
    const lastJsCrash = this.getLastJsCrash();
    const metricsDiag = playbackMetrics.getSanitizedDiagnostics();

    const lines: string[] = [
      '=== QY-PLAYER 调试诊断报告 ===',
      `GeneratedAt: ${new Date().toISOString()}`,
      `AppVersion: v${runtimeExtra.appVersion || APP_VERSION} (${runtimeExtra.sdkInfo || APP_SDK_INFO})`,
      `Platform: ${runtimeExtra.platform || Platform.OS} ${runtimeExtra.osVersion || String(Platform.Version)}`,
      `Viewport: ${runtimeExtra.viewport || `${Math.round(width)}x${Math.round(height)}`}`,
    ];

    if (nativeDiag?.model) {
      lines.push(
        `Device: ${nativeDiag.manufacturer || ''} ${nativeDiag.model} (SDK ${nativeDiag.sdkInt ?? '?'}, ABIs: ${nativeDiag.abis || '?'})`
      );
    }
    if (runtimeExtra.licenseTier) {
      lines.push(`LicenseTier: ${runtimeExtra.licenseTier}`);
    }
    if (runtimeExtra.activeServer) {
      lines.push(`ActiveServer: ${sanitizeLogString(runtimeExtra.activeServer)}`);
    }
    if (runtimeExtra.customSourcesSummary) {
      lines.push(`CustomSources: ${runtimeExtra.customSourcesSummary}`);
    }
    if (runtimeExtra.musicSourcesSummary) {
      lines.push(`MusicSources: ${runtimeExtra.musicSourcesSummary}`);
    }
    if (runtimeExtra.playbackSettings) {
      lines.push(
        `PlaybackSettings: ${JSON.stringify(sanitizeLogData(runtimeExtra.playbackSettings))}`
      );
    }

    lines.push('');
    lines.push('=== 播放 QoS 诊断 ===');
    lines.push(JSON.stringify(metricsDiag, null, 2));

    const jsCrashDetected = Boolean(lastJsCrash);
    lines.push('');
    lines.push('=== 上次 JS 异常记录 ===');
    if (lastJsCrash) {
      lines.push(`Time: ${lastJsCrash.timestamp} (${lastJsCrash.source}, fatal=${lastJsCrash.isFatal})`);
      lines.push(`${lastJsCrash.name}: ${lastJsCrash.message}`);
      if (lastJsCrash.stack) lines.push(lastJsCrash.stack);
      if (lastJsCrash.componentStack) lines.push(`ComponentStack:${lastJsCrash.componentStack}`);
    } else {
      lines.push('(无 JS 致命异常记录)');
    }

    const nativeCrashText = nativeDiag?.nativeCrashLog?.trim() || '';
    const nativeCrashDetected = Boolean(nativeCrashText);
    lines.push('');
    lines.push('=== Android 原生崩溃记录 ===');
    lines.push(nativeCrashText || '(无原生崩溃记录)');

    lines.push('');
    lines.push(`=== 应用运行日志 (${this.entries.length} 条) ===`);
    if (this.entries.length === 0) {
      lines.push('(暂无运行日志)');
    } else {
      for (const entry of this.entries) {
        lines.push(`[${entry.timestamp}] [${entry.level.toUpperCase()}] [${entry.tag}] ${entry.message}`);
      }
    }

    if (nativeDiag?.processLogcat?.trim()) {
      lines.push('');
      lines.push('=== Android 进程近期 Logcat ===');
      lines.push(nativeDiag.processLogcat.trim());
    }

    const report = sanitizeLogString(lines.join('\n'));
    return {
      report,
      lineCount: report.split('\n').length,
      hasCrashLogs: jsCrashDetected || nativeCrashDetected,
      jsCrashDetected,
      nativeCrashDetected,
    };
  }

  public async exportDebugLogs(): Promise<ExportDebugLogsResult> {
    const reportResult = await this.buildDebugReport();
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const baseDir = FileSystem.documentDirectory || FileSystem.cacheDirectory;
    let filePath: string | null = null;

    if (baseDir) {
      try {
        const candidatePath = `${baseDir}qy-player-debug-${stamp}.txt`;
        await FileSystem.writeAsStringAsync(candidatePath, reportResult.report);
        this.exportedLogFiles.add(candidatePath);
        filePath = candidatePath;
      } catch {
        filePath = null;
      }
    }

    let shared = false;
    try {
      const shareTitle = `QY-PLAYER 调试日志 v${APP_VERSION}`;
      if (Platform.OS === 'ios' && filePath) {
        await Share.share({
          title: shareTitle,
          url: filePath,
        });
      } else {
        await Share.share({
          title: shareTitle,
          message: buildCompactShareText(reportResult.report, ANDROID_SHARE_MAX_CHARS),
        });
      }
      shared = true;
    } catch {
      shared = false;
    }

    return {
      ...reportResult,
      shared,
      filePath,
    };
  }

  public async clearAllLogs(): Promise<void> {
    this.entries = [];
    if (this.persistTimer) {
      clearTimeout(this.persistTimer);
      this.persistTimer = null;
    }
    try {
      storageService.preferences.delete(LOG_STORAGE_KEY);
      storageService.preferences.delete(JS_CRASH_STORAGE_KEY);
    } catch {
      // ignore
    }
    const mod = getNativeModule();
    if (mod?.clearNativeLogs) {
      try {
        await mod.clearNativeLogs();
      } catch {
        // ignore
      }
    }

    const targets = new Set<string>(this.exportedLogFiles);
    this.exportedLogFiles.clear();

    const dirs = [FileSystem.documentDirectory, FileSystem.cacheDirectory].filter(
      (d): d is string => Boolean(d)
    );
    for (const dir of dirs) {
      try {
        if (typeof FileSystem.readDirectoryAsync === 'function') {
          const files = await FileSystem.readDirectoryAsync(dir);
          for (const name of files) {
            if (name.startsWith('qy-player-debug-') && name.endsWith('.txt')) {
              targets.add(`${dir}${name}`);
            }
          }
        }
      } catch {
        // ignore scan failures
      }
    }

    for (const fileUri of targets) {
      try {
        if (typeof FileSystem.deleteAsync === 'function') {
          await FileSystem.deleteAsync(fileUri, { idempotent: true });
        }
      } catch {
        // ignore delete failures
      }
    }
  }
}

export const debugLogger = new DebugLoggerService();

export function installDebugLogger(): void {
  debugLogger.install();
}
