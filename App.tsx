import React, { Component, ReactNode, ErrorInfo, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Platform, Dimensions } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ToastProvider } from './src/components/common/Toast';
import { RootNavigator } from './src/navigation';
import { getCurrentThemeColors, useAppTheme } from './src/theme';
import { debugLogger, installDebugLogger } from './src/services/diagnostics/debug-logger';
import { APP_SDK_INFO, APP_VERSION } from './src/core/constants/version';
import { useAuthStore } from './src/stores/auth-store';
import { useLicenseStore } from './src/stores/license-store';
import { usePlaybackSettingsStore } from './src/services/storage/playback-settings';
import { CustomSourceStorageService } from './src/services/storage/storage-service';
import { useMusicSourceStore } from './src/services/music-source/music-source-store';
import { LxScriptSandboxWebView } from './src/components/music/LxScriptSandboxWebView';

installDebugLogger();

function extractSafeHost(rawUrl?: string): string {
  if (!rawUrl) return 'none';
  try {
    const parsed = new URL(rawUrl);
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return 'invalid-url';
  }
}

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    debugLogger.recordReactError(error, errorInfo?.componentStack ?? undefined);
    console.error('App ErrorBoundary caught an error:', error, errorInfo);
  }

  handleRetry = () => {
    this.setState({ hasError: false, error: null });
  };

  handleExportCrashLog = () => {
    void debugLogger.exportDebugLogs();
  };

  render() {
    if (this.state.hasError) {
      const themeColors = getCurrentThemeColors();
      return (
        <View style={[styles.errorContainer, { backgroundColor: themeColors.background }]}>
          <Text style={[styles.errorTitle, { color: themeColors.textPrimary }]}>
            应用加载遇到问题
          </Text>
          <Text style={[styles.errorMessage, { color: themeColors.textSecondary }]}>
            {this.state.error?.message || '发生未知异常'}
          </Text>
          <View style={styles.errorActionsRow}>
            <TouchableOpacity
              style={[styles.retryButton, { backgroundColor: themeColors.primary }]}
              onPress={this.handleRetry}
              accessibilityRole="button"
              accessibilityLabel="重试加载"
            >
              <Text style={styles.retryText}>重试加载</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.exportCrashButton, { backgroundColor: themeColors.surfaceSub }]}
              onPress={this.handleExportCrashLog}
              accessibilityRole="button"
              accessibilityLabel="导出崩溃日志"
            >
              <Text style={[styles.exportCrashText, { color: themeColors.textPrimary }]}>
                导出崩溃日志
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const { isDark } = useAppTheme();

  useEffect(() => {
    debugLogger.setRuntimeSnapshotProvider(() => {
      const { activeServer, servers } = useAuthStore.getState();
      const licenseStatus = useLicenseStore.getState().status;
      const playback = usePlaybackSettingsStore.getState();
      const customSources = CustomSourceStorageService.getCustomSources();
      const musicSources = useMusicSourceStore.getState().sources;
      const { width, height } = Dimensions.get('window');

      return {
        appVersion: APP_VERSION,
        sdkInfo: APP_SDK_INFO,
        platform: Platform.OS,
        osVersion: String(Platform.Version),
        viewport: `${Math.round(width)}x${Math.round(height)}`,
        licenseTier: licenseStatus.isPro ? 'pro' : 'free',
        activeServer: activeServer
          ? `${activeServer.serverType || 'unknown'} (${extractSafeHost(activeServer.url)}), saved=${servers.length}`
          : `none, saved=${servers.length}`,
        customSourcesSummary: `count=${customSources.length} (${customSources.map((s) => s.type).join(',') || 'none'})`,
        musicSourcesSummary: `count=${musicSources.length} (${musicSources.map((s) => s.type).join(',') || 'none'})`,
        playbackSettings: {
          smartVersionPreference: playback.smartVersionPreference,
          defaultQualityPreset: playback.defaultQualityPreset,
          defaultSpeed: playback.defaultSpeed,
        },
      };
    });
    return () => {
      debugLogger.setRuntimeSnapshotProvider(null);
    };
  }, []);

  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <ErrorBoundary>
          <ToastProvider>
            <StatusBar style={isDark ? 'light' : 'dark'} />
            <RootNavigator />
            <LxScriptSandboxWebView />
          </ToastProvider>
        </ErrorBoundary>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  errorContainer: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  errorTitle: {
    color: '#0F172A',
    fontSize: 18,
    fontWeight: '600',
    marginBottom: 8,
  },
  errorMessage: {
    color: '#475569',
    fontSize: 14,
    textAlign: 'center',
    marginBottom: 24,
    lineHeight: 20,
  },
  errorActionsRow: {
    flexDirection: 'row',
    gap: 12,
  },
  retryButton: {
    backgroundColor: '#2563EB',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 8,
  },
  retryText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '500',
  },
  exportCrashButton: {
    backgroundColor: '#E2E8F0',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 8,
  },
  exportCrashText: {
    color: '#0F172A',
    fontSize: 14,
    fontWeight: '500',
  },
});
