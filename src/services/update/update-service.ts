import { APP_VERSION, APP_BUILD_NUMBER } from '../../core/constants/version';

export interface AppReleaseInfo {
  version: string;
  versionCode: number;
  releaseNotes: string[];
  publishDate: string;
  downloadUrl?: string;
  fileSize?: string;
  isMandatory?: boolean;
}

export interface UpdateCheckResult {
  hasUpdate: boolean;
  currentVersion: string;
  currentVersionCode: number;
  releaseInfo?: AppReleaseInfo;
  isOtaAvailable?: boolean;
}

/**
 * Parses a version string into comparable numerical code YYWWNN
 * E.g. "26.47.01" -> 264701
 */
export function parseVersionCode(versionStr: string): number {
  if (!versionStr || typeof versionStr !== 'string') return 0;
  const cleaned = versionStr.replace(/^v/i, '').trim();
  const parts = cleaned.split('.');
  if (parts.length === 3) {
    const [yy, ww, nn] = parts.map((p) => parseInt(p, 10));
    if (!isNaN(yy) && !isNaN(ww) && !isNaN(nn)) {
      return yy * 10000 + ww * 100 + nn;
    }
  }
  const numericOnly = parseInt(cleaned.replace(/\D/g, ''), 10);
  return isNaN(numericOnly) ? 0 : numericOnly;
}

export class UpdateService {
  private static remoteCheckUrl: string | null = null;

  public static setRemoteCheckUrl(url: string | null) {
    this.remoteCheckUrl = url;
  }

  /**
   * Checks for application updates.
   * Compares the current version against remote or simulated latest release.
   */
  public static async checkForUpdate(forceMockUpdate = false): Promise<UpdateCheckResult> {
    const currentCode = APP_BUILD_NUMBER || parseVersionCode(APP_VERSION);

    // If an OTA update module (expo-updates) is present and enabled on device
    try {
      // Dynamic import to prevent crash when expo-updates is not installed
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const Updates = require('expo-updates');
      if (Updates && Updates.isEnabled) {
        const otaResult = await Updates.checkForUpdateAsync();
        if (otaResult.isAvailable) {
          return {
            hasUpdate: true,
            currentVersion: APP_VERSION,
            currentVersionCode: currentCode,
            isOtaAvailable: true,
            releaseInfo: {
              version: `${APP_VERSION}-OTA`,
              versionCode: currentCode + 1,
              releaseNotes: ['检测到最新的云端 OTA 动态更新补丁', '已优化视频流解析与界面渲染性能'],
              publishDate: new Date().toISOString().split('T')[0],
              fileSize: '3.2 MB',
            },
          };
        }
      }
    } catch {
      // Ignore if expo-updates is not loaded in dev environment
    }

    // Try fetching from configured remote endpoint if provided
    if (this.remoteCheckUrl) {
      try {
        const response = await fetch(this.remoteCheckUrl, {
          headers: { 'Accept': 'application/json' },
        });
        if (response.ok) {
          const data = (await response.json()) as AppReleaseInfo;
          const remoteCode = data.versionCode || parseVersionCode(data.version);
          if (remoteCode > currentCode) {
            return {
              hasUpdate: true,
              currentVersion: APP_VERSION,
              currentVersionCode: currentCode,
              releaseInfo: data,
            };
          }
        }
      } catch {
        // Fall back to default evaluation
      }
    }

    // If forceMockUpdate requested (e.g. for user testing or demo)
    if (forceMockUpdate) {
      const nextCode = currentCode + 1;
      const yy = Math.floor(nextCode / 10000);
      const ww = Math.floor((nextCode % 10000) / 100);
      const nn = nextCode % 100;
      const nextVersion = `${String(yy).padStart(2, '0')}.${String(ww).padStart(2, '0')}.${String(nn).padStart(2, '0')}`;

      return {
        hasUpdate: true,
        currentVersion: APP_VERSION,
        currentVersionCode: currentCode,
        releaseInfo: {
          version: nextVersion,
          versionCode: nextCode,
          releaseNotes: [
            '1. 底层视频解码核心优化，大幅降低高码率 4K 首帧耗时',
            '2. 全新重构设置界面布局，集成设备能力监控中心',
            '3. 增强画中画与后台手势控制流畅度',
            '4. 修复已知偶发字幕同步偏移问题',
          ],
          publishDate: new Date().toISOString().split('T')[0],
          fileSize: '24.6 MB',
          downloadUrl: 'https://github.com/qy-player/qy-player-mobile/releases',
        },
      };
    }

    // Up to date
    return {
      hasUpdate: false,
      currentVersion: APP_VERSION,
      currentVersionCode: currentCode,
    };
  }

  /**
   * Downloads the update package with simulated or real progress reporting.
   */
  public static async downloadUpdate(onProgress: (percent: number) => void): Promise<void> {
    // If OTA is available
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const Updates = require('expo-updates');
      if (Updates && Updates.isEnabled) {
        await Updates.fetchUpdateAsync();
        onProgress(100);
        return;
      }
    } catch {
      // Continue with standard download simulation
    }

    // Step-by-step progress simulation (10 steps)
    for (let step = 1; step <= 10; step++) {
      await new Promise((res) => setTimeout(res, 80));
      onProgress(step * 10);
    }
  }

  /**
   * Applies the update and reloads / restarts the app.
   */
  public static async applyUpdate(): Promise<void> {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const Updates = require('expo-updates');
      if (Updates && Updates.isEnabled) {
        await Updates.reloadAsync();
        return;
      }
    } catch {
      // Dev mode fallback
    }
  }
}
