import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import { WebView } from 'react-native-webview';
import CookieManager from '@preeternal/react-native-cookie-manager';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { pan115Client } from '../../services/pan115/pan115-client';
import {
  PAN115_COOKIE_URLS,
  PAN115_KNOWN_COOKIE_KEYS,
  PAN115_LOGIN_URL,
  extractPan115CookiesFromWebView,
  isAllowedPan115LoginUrl,
} from '../../services/pan115/pan115-cookie-helper';
import { usePan115Store } from '../../stores/pan115-store';
import { useToast } from '../common/Toast';
import { ThemeColors, useAppTheme } from '../../theme';

export { isAllowedPan115LoginUrl };

interface Pan115WebLoginViewProps {
  active: boolean;
  onSuccess: () => void;
}

async function clearPan115WebCookies(): Promise<void> {
  const tasks: Promise<boolean>[] = [];
  for (const url of PAN115_COOKIE_URLS) {
    for (const key of PAN115_KNOWN_COOKIE_KEYS) {
      tasks.push(CookieManager.clearByName(url, key, { iosCookieStore: 'webKit' }));
    }
  }
  await Promise.allSettled(tasks);
}

export const Pan115WebLoginView: React.FC<Pan115WebLoginViewProps> = ({
  active,
  onSuccess,
}) => {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { showSuccess, showError, showInfo } = useToast();
  const { loginWithCookies } = usePan115Store();

  const webViewRef = useRef<WebView<object> | null>(null);
  const isBindingRef = useRef(false);
  const hasBoundRef = useRef(false);
  const lastFailedCookieRef = useRef<string | null>(null);

  const [isReady, setIsReady] = useState(false);
  const [isPageLoading, setIsPageLoading] = useState(true);
  const [isBinding, setIsBinding] = useState(false);
  const [statusMessage, setStatusMessage] = useState(
    '请在下方网页中登录 115 账号（支持手机号验证码）'
  );

  useEffect(() => {
    let isMounted = true;
    if (!active) return;

    hasBoundRef.current = false;
    lastFailedCookieRef.current = null;

    const prepareSession = async () => {
      if (!pan115Client.isLoggedIn()) {
        await clearPan115WebCookies().catch(() => {});
      }
      if (isMounted) {
        setIsReady(true);
      }
    };

    prepareSession();

    return () => {
      isMounted = false;
    };
  }, [active]);

  const tryExtractAndLogin = useCallback(
    async (manualTrigger: boolean) => {
      if (!active || hasBoundRef.current || isBindingRef.current) return;

      try {
        const cookieStr = await extractPan115CookiesFromWebView((url) =>
          CookieManager.get(url, { iosCookieStore: 'webKit' })
        );

        if (!cookieStr) {
          if (manualTrigger) {
            showInfo('尚未检测到完整的 115 登录凭证，请先在网页中完成登录');
          }
          return;
        }

        if (!manualTrigger && lastFailedCookieRef.current === cookieStr) {
          return;
        }

        isBindingRef.current = true;
        setIsBinding(true);
        setStatusMessage('检测到登录凭证，正在自动绑定...');

        const ok = await loginWithCookies(cookieStr);
        if (ok) {
          hasBoundRef.current = true;
          showSuccess('115 网盘绑定成功');
          onSuccess();
        } else {
          lastFailedCookieRef.current = cookieStr;
          setStatusMessage('登录凭证未生效，请完成验证后重试');
          if (manualTrigger) {
            showError('凭证校验未通过，请确认网页已成功登录');
          }
        }
      } catch {
        if (manualTrigger) {
          showError('读取登录凭证失败，请重试');
        }
      } finally {
        isBindingRef.current = false;
        setIsBinding(false);
      }
    },
    [active, loginWithCookies, onSuccess, showError, showInfo, showSuccess]
  );

  // Poll silently while WebView is active in case 115 completes login via XHR without navigation
  useEffect(() => {
    if (!active || !isReady) return;
    const timer = setInterval(() => {
      tryExtractAndLogin(false);
    }, 1500);
    return () => clearInterval(timer);
  }, [active, isReady, tryExtractAndLogin]);

  const handleResetAccount = async () => {
    lastFailedCookieRef.current = null;
    hasBoundRef.current = false;
    await clearPan115WebCookies().catch(() => {});
    setStatusMessage('已清除旧会话，请重新登录 115 账号');
    webViewRef.current?.reload();
  };

  return (
    <View style={styles.container}>
      {/* Compact Toolbar */}
      <View style={styles.toolbar}>
        <Text style={styles.statusText} numberOfLines={1}>
          {statusMessage}
        </Text>
        <View style={styles.toolbarActions}>
          <TouchableOpacity
            style={styles.iconBtn}
            onPress={() => webViewRef.current?.reload()}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            accessibilityLabel="刷新页面"
          >
            <MaterialCommunityIcons name="refresh" size={16} color={colors.textSecondary} />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.iconBtn}
            onPress={handleResetAccount}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            accessibilityLabel="重置登录会话"
          >
            <MaterialCommunityIcons
              name="account-switch-outline"
              size={16}
              color={colors.textSecondary}
            />
          </TouchableOpacity>
        </View>
      </View>

      {/* Embedded WebView */}
      <View style={styles.webViewFrame}>
        {isReady ? (
          <WebView<object>
            ref={webViewRef}
            source={{ uri: PAN115_LOGIN_URL }}
            style={styles.webView}
            originWhitelist={['https://*.115.com*', 'https://115.com*', 'https://*.115cdn.com*', 'about:blank']}
            onShouldStartLoadWithRequest={(req) => isAllowedPan115LoginUrl(req.url)}
            sharedCookiesEnabled={true}
            thirdPartyCookiesEnabled={true}
            javaScriptEnabled={true}
            domStorageEnabled={true}
            onLoadStart={() => setIsPageLoading(true)}
            onLoadEnd={() => {
              setIsPageLoading(false);
              tryExtractAndLogin(false);
            }}
            onNavigationStateChange={() => {
              tryExtractAndLogin(false);
            }}
          />
        ) : (
          <View style={styles.loadingOverlay}>
            <ActivityIndicator size="small" color={colors.primary} />
            <Text style={styles.loadingText}>正在准备登录环境...</Text>
          </View>
        )}

        {(isPageLoading || isBinding) && isReady && (
          <View style={styles.loadingBadge}>
            <ActivityIndicator size="small" color={colors.primary} />
            <Text style={styles.loadingBadgeText}>
              {isBinding ? '正在自动绑定...' : '页面加载中...'}
            </Text>
          </View>
        )}
      </View>

      {/* Manual Extract Fallback Button */}
      <TouchableOpacity
        style={[styles.extractBtn, isBinding && styles.extractBtnDisabled]}
        onPress={() => tryExtractAndLogin(true)}
        disabled={isBinding}
        activeOpacity={0.85}
      >
        {isBinding ? (
          <ActivityIndicator size="small" color="#FFFFFF" />
        ) : (
          <>
            <MaterialCommunityIcons name="check-decagram-outline" size={16} color="#FFFFFF" />
            <Text style={styles.extractBtnText}>已完成登录，立即自动绑定</Text>
          </>
        )}
      </TouchableOpacity>
    </View>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: {
      flex: 1,
      minHeight: 380,
    },
    toolbar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: colors.surfaceSub,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: 10,
      paddingVertical: 7,
      marginBottom: 10,
      gap: 8,
    },
    statusText: {
      flex: 1,
      color: colors.textSecondary,
      fontSize: 11.5,
      fontWeight: '500',
    },
    toolbarActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    iconBtn: {
      padding: 2,
    },
    webViewFrame: {
      flex: 1,
      borderRadius: 10,
      overflow: 'hidden',
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: '#FFFFFF',
      marginBottom: 10,
      position: 'relative',
    },
    webView: {
      flex: 1,
    },
    loadingOverlay: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      backgroundColor: colors.surfaceSub,
      gap: 8,
    },
    loadingText: {
      color: colors.textSecondary,
      fontSize: 12,
    },
    loadingBadge: {
      position: 'absolute',
      top: 8,
      right: 8,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 14,
      shadowColor: '#000',
      shadowOpacity: 0.08,
      shadowRadius: 4,
      elevation: 3,
    },
    loadingBadgeText: {
      color: colors.textPrimary,
      fontSize: 11,
      fontWeight: '600',
    },
    extractBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      backgroundColor: colors.primary,
      paddingVertical: 11,
      borderRadius: 8,
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.08,
      shadowRadius: 3,
      elevation: 2,
    },
    extractBtnDisabled: {
      opacity: 0.55,
    },
    extractBtnText: {
      color: '#FFFFFF',
      fontSize: 13.5,
      fontWeight: '600',
    },
  });
