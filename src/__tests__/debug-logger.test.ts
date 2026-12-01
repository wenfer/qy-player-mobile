import { NativeModules, Platform, Share } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import appJson from '../../app.json';
import { debugLogger, sanitizeLogString } from '../services/diagnostics/debug-logger';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const withNativeCrashLogger = require('../../plugins/withNativeCrashLogger');

describe('Debug Logger & Native Crash Diagnostics', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    delete (NativeModules as Record<string, unknown>).QYDebugLog;
    await debugLogger.clearAllLogs();
    debugLogger.setRuntimeSnapshotProvider(null);
  });

  it('redacts sensitive tokens, passwords, headers, and query params', () => {
    const raw =
      'GET https://emby.example.com/Videos/1/stream?api_key=secret123456&token=abcd9876\n' +
      'X-Emby-Token: supersecretembytoken\n' +
      '{"password":"mypassword123","accessToken":"tok_abcdef999"}';

    const sanitized = sanitizeLogString(raw);
    expect(sanitized).not.toContain('secret123456');
    expect(sanitized).not.toContain('abcd9876');
    expect(sanitized).not.toContain('supersecretembytoken');
    expect(sanitized).not.toContain('mypassword123');
    expect(sanitized).not.toContain('tok_abcdef999');
    expect(sanitized).toContain('emby.example.com');
  });

  it('records logs, JS crashes, and native diagnostics into report', async () => {
    debugLogger.info('player', 'Enter playback', { itemId: 'movie-1', token: 'verysecrettok' });
    debugLogger.recordReactError(new Error('Render failed at Player'), '\n    at VideoPlayerScreen');

    (NativeModules as Record<string, unknown>).QYDebugLog = {
      getDiagnostics: jest.fn().mockResolvedValue({
        nativeCrashLog: '=== NATIVE FATAL CRASH ===\nClassCastException\napi_key=rawsecretkey',
        processLogcat: '12-01 17:00 E ReactNative: sample log',
        manufacturer: 'Google',
        model: 'Pixel',
        systemVersion: '15',
        sdkInt: 35,
        abis: 'arm64-v8a',
      }),
      clearNativeLogs: jest.fn().mockResolvedValue(undefined),
    };

    const summary = await debugLogger.getDiagnosticsSummary();
    expect(summary.logCount).toBeGreaterThanOrEqual(2);
    expect(summary.errorCount).toBeGreaterThanOrEqual(1);
    expect(summary.hasJsCrash).toBe(true);
    expect(summary.hasNativeCrash).toBe(true);

    const built = await debugLogger.buildDebugReport();
    expect(built.hasCrashLogs).toBe(true);
    expect(built.report).toContain('QY-PLAYER 调试诊断报告');
    expect(built.report).toContain('Render failed at Player');
    expect(built.report).toContain('ClassCastException');
    expect(built.report).not.toContain('verysecrettok');
    expect(built.report).not.toContain('rawsecretkey');
  });

  it('writes log file and shares via Share API on Android and iOS', async () => {
    debugLogger.info('test', 'Sample log line');

    (Platform as { OS: string }).OS = 'android';
    const androidRes = await debugLogger.exportDebugLogs();
    expect(androidRes.shared).toBe(true);
    expect(androidRes.filePath).toContain('qy-player-debug-');
    expect(FileSystem.writeAsStringAsync).toHaveBeenCalledTimes(1);
    expect(Share.share).toHaveBeenCalledWith(
      expect.objectContaining({
        title: expect.stringContaining('QY-PLAYER 调试日志'),
        message: expect.stringContaining('Sample log line'),
      })
    );

    jest.clearAllMocks();
    (Platform as { OS: string }).OS = 'ios';
    const iosRes = await debugLogger.exportDebugLogs();
    expect(iosRes.shared).toBe(true);
    expect(Share.share).toHaveBeenCalledWith(
      expect.objectContaining({
        title: expect.stringContaining('QY-PLAYER 调试日志'),
        url: iosRes.filePath,
      })
    );

    (Platform as { OS: string }).OS = 'android';
  });

  it('registers withNativeCrashLogger plugin in app.json and modifies MainApplication idempotently', async () => {
    expect(appJson.expo.plugins).toContain('./plugins/withNativeCrashLogger');

    const sampleMainApplication = `package com.qyplayer.mobile

import android.app.Application
import com.facebook.react.PackageList

class MainApplication : Application() {
  override val reactHost by lazy {
    PackageList(this).packages.apply {
      // autolinked packages
    }
  }

  override fun onCreate() {
    super.onCreate()
  }
}
`;

    const modded = withNativeCrashLogger({ name: 'test', slug: 'test', android: { package: 'com.qyplayer.mobile' } });
    const mainAppMod = modded.mods.android.mainApplication;
    const out1 = await mainAppMod({
      ...modded,
      modRequest: {} as never,
      modResults: { path: 'MainApplication.kt', contents: sampleMainApplication, language: 'kt' },
    });
    const out2 = await mainAppMod({
      ...modded,
      modRequest: {} as never,
      modResults: { path: 'MainApplication.kt', contents: out1.modResults.contents, language: 'kt' },
    });

    expect(out2.modResults.contents).toContain('NativeCrashRecorder.install(this)');
    expect(out2.modResults.contents).toContain('add(DebugLogPackage())');
    expect(out2.modResults.contents.match(/NativeCrashRecorder\.install\(this\)/g)).toHaveLength(1);
    expect(out2.modResults.contents.match(/add\(DebugLogPackage\(\)\)/g)).toHaveLength(1);
  });
});
