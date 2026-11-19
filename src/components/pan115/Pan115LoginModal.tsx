import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
} from 'react-native';
import { Image } from 'expo-image';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { pan115Client, QrCodeToken } from '../../services/pan115/pan115-client';
import { usePan115Store } from '../../stores/pan115-store';
import { useToast } from '../common/Toast';
import { colors } from '../../theme';

interface Pan115LoginModalProps {
  visible: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export const Pan115LoginModal: React.FC<Pan115LoginModalProps> = ({
  visible,
  onClose,
  onSuccess,
}) => {
  const { showSuccess, showError, showInfo } = useToast();
  const { loginWithCookies, setLoggedInUser } = usePan115Store();

  const [activeTab, setActiveTab] = useState<'qrcode' | 'cookie'>('qrcode');
  const [cookieInput, setCookieInput] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // QR Code State
  const [qrToken, setQrToken] = useState<QrCodeToken | null>(null);
  const [qrStatusText, setQrStatusText] = useState('正在生成二维码...');
  const [isLoadingQr, setIsLoadingQr] = useState(false);
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const fetchQrCode = useCallback(async () => {
    stopPolling();
    setIsLoadingQr(true);
    setQrStatusText('正在获取 115 授权二维码...');
    try {
      const token = await pan115Client.getQrCodeToken();
      setQrToken(token);
      setIsLoadingQr(false);
      setQrStatusText('请打开 115 App 扫一扫登录');

      // Start polling
      pollTimerRef.current = setInterval(async () => {
        try {
          const result = await pan115Client.checkQrCodeStatus(
            token.uid,
            token.sign,
            token.time
          );

          if (result.status === 'scanned') {
            setQrStatusText('已扫描，请在手机上点击确认');
          } else if (result.status === 'success' && result.user) {
            stopPolling();
            setQrStatusText('登录成功！');
            setLoggedInUser(result.user);
            showSuccess(`欢迎，${result.user.userName}`);
            onSuccess();
          } else if (result.status === 'expired') {
            stopPolling();
            setQrStatusText('二维码已失效，点击刷新');
          } else if (result.status === 'cancelled') {
            stopPolling();
            setQrStatusText('扫码已取消，点击重试');
          }
        } catch {
          // Silent retry
        }
      }, 2000);
    } catch (err: unknown) {
      setIsLoadingQr(false);
      const msg = err instanceof Error ? err.message : '获取二维码失败';
      setQrStatusText(msg);
      showError(msg);
    }
  }, [stopPolling, setLoggedInUser, showSuccess, onSuccess, showError]);

  useEffect(() => {
    let isMounted = true;
    if (visible && activeTab === 'qrcode') {
      Promise.resolve().then(() => {
        if (isMounted) {
          fetchQrCode();
        }
      });
    } else {
      stopPolling();
    }
    return () => {
      isMounted = false;
      stopPolling();
    };
  }, [visible, activeTab, fetchQrCode, stopPolling]);

  const handleCookieSubmit = async () => {
    const trimmed = cookieInput.trim();
    if (!trimmed) {
      showInfo('请输入 115 Cookie 字符串');
      return;
    }

    setIsSubmitting(true);
    const success = await loginWithCookies(trimmed);
    setIsSubmitting(false);

    if (success) {
      showSuccess('115 网盘登录成功');
      onSuccess();
    } else {
      showError('Cookie 校验失败，请检查是否完整包含 UID / CID / SEID');
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <View style={styles.dialog}>
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <MaterialCommunityIcons name="cloud-outline" size={22} color="#8a90a0" />
              <Text style={styles.title}>连接 115 网盘</Text>
            </View>
            <TouchableOpacity onPress={onClose} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <MaterialCommunityIcons name="close" size={20} color="#8a90a0" />
            </TouchableOpacity>
          </View>

          {/* Tab Selector */}
          <View style={styles.tabsRow}>
            <TouchableOpacity
              style={[styles.tabBtn, activeTab === 'qrcode' && styles.tabBtnActive]}
              onPress={() => setActiveTab('qrcode')}
            >
              <MaterialCommunityIcons
                name="qrcode-scan"
                size={15}
                color={activeTab === 'qrcode' ? '#eef0f5' : '#8a90a0'}
              />
              <Text
                style={[
                  styles.tabBtnText,
                  activeTab === 'qrcode' && styles.tabBtnTextActive,
                ]}
              >
                115 App 扫码登录
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.tabBtn, activeTab === 'cookie' && styles.tabBtnActive]}
              onPress={() => setActiveTab('cookie')}
            >
              <MaterialCommunityIcons
                name="key-outline"
                size={15}
                color={activeTab === 'cookie' ? '#eef0f5' : '#8a90a0'}
              />
              <Text
                style={[
                  styles.tabBtnText,
                  activeTab === 'cookie' && styles.tabBtnTextActive,
                ]}
              >
                粘贴 Cookie
              </Text>
            </TouchableOpacity>
          </View>

          {/* Content Area */}
          {activeTab === 'qrcode' ? (
            <View style={styles.qrContainer}>
              {isLoadingQr ? (
                <View style={styles.qrLoadingBox}>
                  <ActivityIndicator size="small" color="#eef0f5" />
                  <Text style={styles.loadingText}>生成二维码中...</Text>
                </View>
              ) : qrToken ? (
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={fetchQrCode}
                  style={styles.qrImageWrapper}
                >
                  <Image
                    source={{ uri: qrToken.qrcodeUrl }}
                    style={styles.qrImage}
                    contentFit="contain"
                  />
                </TouchableOpacity>
              ) : (
                <TouchableOpacity style={styles.qrRetryBox} onPress={fetchQrCode}>
                  <MaterialCommunityIcons name="refresh" size={28} color="#8a90a0" />
                  <Text style={styles.retryText}>点击重试</Text>
                </TouchableOpacity>
              )}

              <Text style={styles.qrStatus}>{qrStatusText}</Text>
              <Text style={styles.qrTip}>
                打开 115 手机 App 首页扫一扫，确认后自动同步目录与刮削 NFO
              </Text>
            </View>
          ) : (
            <View style={styles.cookieContainer}>
              <Text style={styles.cookieLabel}>
                请输入从浏览器抓取的 115 Cookie（包含 UID、CID、SEID）：
              </Text>
              <TextInput
                style={styles.cookieInput}
                multiline
                numberOfLines={4}
                value={cookieInput}
                onChangeText={setCookieInput}
                placeholder="UID=...; CID=...; SEID=...;"
                placeholderTextColor={colors.textMuted}
                autoCapitalize="none"
                autoCorrect={false}
              />
              <TouchableOpacity
                style={[styles.submitBtn, isSubmitting && styles.submitBtnDisabled]}
                onPress={handleCookieSubmit}
                disabled={isSubmitting}
                activeOpacity={0.85}
              >
                {isSubmitting ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.submitBtnText}>验证并登录</Text>
                )}
              </TouchableOpacity>
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  dialog: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 20,
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 10,
    elevation: 8,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    color: colors.textPrimary,
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  tabsRow: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceSub,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    padding: 2,
    marginBottom: 18,
  },
  tabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 7,
    borderRadius: 6,
    gap: 6,
  },
  tabBtnActive: {
    backgroundColor: colors.surface,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 2,
    elevation: 1,
  },
  tabBtnText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '500',
  },
  tabBtnTextActive: {
    color: colors.primary,
    fontWeight: '600',
  },
  qrContainer: {
    alignItems: 'center',
    paddingVertical: 8,
  },
  qrLoadingBox: {
    width: 190,
    height: 190,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.surfaceSub,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
  },
  loadingText: {
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 10,
  },
  qrImageWrapper: {
    padding: 8,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
  },
  qrImage: {
    width: 174,
    height: 174,
  },
  qrRetryBox: {
    width: 190,
    height: 190,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.surfaceSub,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
  },
  retryText: {
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 8,
  },
  qrStatus: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: '600',
    marginTop: 14,
    textAlign: 'center',
  },
  qrTip: {
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 6,
    textAlign: 'center',
    lineHeight: 17,
  },
  cookieContainer: {
    paddingVertical: 4,
  },
  cookieLabel: {
    color: colors.textSecondary,
    fontSize: 12,
    lineHeight: 18,
    marginBottom: 10,
  },
  cookieInput: {
    backgroundColor: colors.surfaceSub,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    padding: 12,
    color: colors.textPrimary,
    fontSize: 12,
    fontFamily: 'monospace',
    textAlignVertical: 'top',
    height: 96,
    marginBottom: 14,
  },
  submitBtn: {
    backgroundColor: colors.primary,
    paddingVertical: 11,
    borderRadius: 8,
    alignItems: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
    elevation: 2,
  },
  submitBtnDisabled: {
    opacity: 0.5,
  },
  submitBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
});
