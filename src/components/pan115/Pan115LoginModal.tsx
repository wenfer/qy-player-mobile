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
              <MaterialCommunityIcons name="cloud" size={26} color="#3B82F6" />
              <Text style={styles.title}>连接 115 网盘</Text>
            </View>
            <TouchableOpacity onPress={onClose} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <MaterialCommunityIcons name="close" size={22} color="#9CA3AF" />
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
                size={16}
                color={activeTab === 'qrcode' ? '#3B82F6' : '#9CA3AF'}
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
                size={16}
                color={activeTab === 'cookie' ? '#3B82F6' : '#9CA3AF'}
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
                  <ActivityIndicator size="large" color="#3B82F6" />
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
                  <MaterialCommunityIcons name="refresh" size={36} color="#3B82F6" />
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
                请输入从浏览器抓取的 115 Cookie（必须包含 UID、CID、SEID）：
              </Text>
              <TextInput
                style={styles.cookieInput}
                multiline
                numberOfLines={4}
                value={cookieInput}
                onChangeText={setCookieInput}
                placeholder="UID=...; CID=...; SEID=...;"
                placeholderTextColor="#6B7280"
                autoCapitalize="none"
                autoCorrect={false}
              />
              <TouchableOpacity
                style={[styles.submitBtn, isSubmitting && styles.submitBtnDisabled]}
                onPress={handleCookieSubmit}
                disabled={isSubmitting}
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
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  dialog: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#151A22',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#263449',
    padding: 20,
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
    color: '#F9FAFB',
    fontSize: 18,
    fontWeight: '700',
  },
  tabsRow: {
    flexDirection: 'row',
    backgroundColor: '#0F131A',
    borderRadius: 12,
    padding: 4,
    marginBottom: 20,
  },
  tabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: 8,
    gap: 6,
  },
  tabBtnActive: {
    backgroundColor: '#1E293B',
  },
  tabBtnText: {
    color: '#9CA3AF',
    fontSize: 13,
    fontWeight: '500',
  },
  tabBtnTextActive: {
    color: '#3B82F6',
    fontWeight: '700',
  },
  qrContainer: {
    alignItems: 'center',
    paddingVertical: 10,
  },
  qrLoadingBox: {
    width: 200,
    height: 200,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#0F131A',
    borderRadius: 14,
  },
  loadingText: {
    color: '#9CA3AF',
    fontSize: 12,
    marginTop: 10,
  },
  qrImageWrapper: {
    padding: 10,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
  },
  qrImage: {
    width: 180,
    height: 180,
  },
  qrRetryBox: {
    width: 200,
    height: 200,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#0F131A',
    borderRadius: 14,
  },
  retryText: {
    color: '#3B82F6',
    fontSize: 13,
    marginTop: 8,
  },
  qrStatus: {
    color: '#F9FAFB',
    fontSize: 14,
    fontWeight: '600',
    marginTop: 16,
    textAlign: 'center',
  },
  qrTip: {
    color: '#9CA3AF',
    fontSize: 12,
    marginTop: 6,
    textAlign: 'center',
    lineHeight: 18,
  },
  cookieContainer: {
    paddingVertical: 4,
  },
  cookieLabel: {
    color: '#D1D5DB',
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 10,
  },
  cookieInput: {
    backgroundColor: '#0F131A',
    borderWidth: 1,
    borderColor: '#374151',
    borderRadius: 10,
    padding: 12,
    color: '#F9FAFB',
    fontSize: 12,
    fontFamily: 'monospace',
    textAlignVertical: 'top',
    height: 100,
    marginBottom: 16,
  },
  submitBtn: {
    backgroundColor: '#2563EB',
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
  },
  submitBtnDisabled: {
    opacity: 0.6,
  },
  submitBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
});
