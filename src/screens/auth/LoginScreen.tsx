import React, { useState, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StatusBar,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useAuthStore } from '../../stores/auth-store';
import { FREE_MAX_SERVERS } from '../../services/license';
import { useLicenseStore } from '../../stores/license-store';
import { isValidServerUrl, normalizeServerUrl } from '../../services/api/url-helper';
import { ServerType } from '../../services/storage/types';
import { useToast } from '../../components/common/Toast';
import { QRScannerModal } from '../../components/auth/QRScannerModal';
import { LanDiscoveryModal } from '../../components/auth/LanDiscoveryModal';
import { UnifiedSourceManagerModal } from '../../components/media-source/UnifiedSourceManagerModal';
import { DiscoveredServer } from '../../services/discovery/lan-discovery';
import { ThemeColors, useAppTheme } from '../../theme';
import { BRAND_ASSETS } from '../../theme/brand-assets';

export const LoginScreen: React.FC = () => {
  const { colors, isDark } = useAppTheme();
  const styles = React.useMemo(() => createStyles(colors), [colors]);
  const { login, isLoggingIn, servers, switchServer } = useAuthStore();
  const { showError, showSuccess, showInfo } = useToast();

  const [url, setUrl] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [serverType, setServerType] = useState<ServerType | 'auto'>('auto');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const usernameInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const passwordInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  // Modals state
  const [showQRScanner, setShowQRScanner] = useState(false);
  const [showLanDiscovery, setShowLanDiscovery] = useState(false);
  const [showServerSwitcher, setShowServerSwitcher] = useState(false);

  const handleLogin = async () => {
    if (!url.trim()) {
      showError('请输入服务器地址');
      return;
    }

    if (!isValidServerUrl(url)) {
      showError('服务器地址格式不正确，如 http://192.168.1.100:8096');
      return;
    }

    if (!username.trim()) {
      showError('请输入用户名');
      return;
    }

    const normalizedCandidate = normalizeServerUrl(url.trim());
    const alreadySaved = servers.some((s) => s.url === normalizedCandidate);
    if (
      !alreadySaved &&
      servers.length >= FREE_MAX_SERVERS &&
      !useLicenseStore.getState().hasFeature('unlimited-servers')
    ) {
      useLicenseStore.getState().openModal('unlimited-servers');
      return;
    }

    try {
      const typeParam = serverType === 'auto' ? undefined : serverType;
      const server = await login({
        url: url.trim(),
        username: username.trim(),
        password,
        serverType: typeParam,
        rememberMe,
      });
      showSuccess(`连接成功: ${server.name}`);
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : '登录失败，请检查服务器地址与密码';
      showError(message);
    }
  };

  const handleQRScanned = (scannedUrl: string) => {
    setUrl(scannedUrl);
    showSuccess('已读取服务器二维码地址');
  };

  const handleLanSelected = (server: DiscoveredServer) => {
    setUrl(server.url);
    setServerType(server.serverType);
    showInfo(`已选择局域网服务: ${server.name}`);
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <KeyboardAvoidingView
        style={styles.keyboardView}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Header Branding */}
          <View style={styles.brandingBox}>
            <Image
              source={isDark ? BRAND_ASSETS.logoStacked.dark : BRAND_ASSETS.logoStacked.light}
              style={styles.brandLogo}
              contentFit="contain"
            />
          </View>

          {/* Quick Saved Server Switcher banner only when more than 3 saved servers exist */}
          {servers.length > 3 && (
            <TouchableOpacity
              style={styles.savedServersBar}
              activeOpacity={0.8}
              onPress={() => setShowServerSwitcher(true)}
            >
              <View style={styles.savedServersLeft}>
                <MaterialCommunityIcons name="server-network" size={20} color={colors.primary} />
                <Text style={styles.savedServersText}>
                  查看全部 {servers.length} 个已保存服务器
                </Text>
              </View>
              <MaterialCommunityIcons name="chevron-right" size={20} color={colors.textMuted} />
            </TouchableOpacity>
          )}

          {/* Form Card */}
          <View style={styles.card}>
            {/* Server Address Section */}
            <View style={styles.inputGroup}>
              <View style={styles.inputLabelRow}>
                <Text style={styles.inputLabel}>服务器地址</Text>
                <View style={styles.scanToolsRow}>
                  <TouchableOpacity
                    style={styles.toolBtn}
                    onPress={() => setShowLanDiscovery(true)}
                    activeOpacity={0.7}
                  >
                    <MaterialCommunityIcons name="radar" size={15} color={colors.primary} />
                    <Text style={styles.toolBtnText}>搜索</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.toolBtn, styles.toolBtnHighlight]}
                    onPress={() => setShowQRScanner(true)}
                    activeOpacity={0.7}
                  >
                    <MaterialCommunityIcons name="qrcode-scan" size={14} color={colors.primary} />
                    <Text style={[styles.toolBtnText, styles.toolBtnTextHighlight]}>扫码</Text>
                  </TouchableOpacity>
                </View>
              </View>

              <View style={styles.inputWrapper}>
                <MaterialCommunityIcons
                  name="web"
                  size={20}
                  color={colors.textMuted}
                  style={styles.inputIcon}
                />
                <TextInput
                  style={styles.input}
                  placeholder="例如: http://192.168.1.100:8096"
                  placeholderTextColor={colors.textMuted}
                  value={url}
                  onChangeText={setUrl}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="url"
                  returnKeyType="next"
                  onSubmitEditing={() => usernameInputRef.current?.focus()}
                />
                {url.length > 0 && (
                  <TouchableOpacity
                    onPress={() => setUrl('')}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <MaterialCommunityIcons name="close-circle" size={18} color={colors.textMuted} />
                  </TouchableOpacity>
                )}
              </View>
            </View>

            {/* Server Type Selector */}
            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>服务类型</Text>
              <View style={styles.typeSelector}>
                {(['auto', 'jellyfin', 'emby'] as const).map((type) => {
                  const isSelected = serverType === type;
                  const label =
                    type === 'auto' ? '自动检测' : type === 'jellyfin' ? 'Jellyfin' : 'Emby';
                  return (
                    <TouchableOpacity
                      key={type}
                      style={[styles.typeOption, isSelected && styles.typeOptionActive]}
                      onPress={() => setServerType(type)}
                      activeOpacity={0.8}
                    >
                      <Text
                        style={[
                          styles.typeOptionText,
                          isSelected && styles.typeOptionTextActive,
                        ]}
                      >
                        {label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* Username Section */}
            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>用户名</Text>
              <View style={styles.inputWrapper}>
                <MaterialCommunityIcons
                  name="account-outline"
                  size={20}
                  color={colors.textMuted}
                  style={styles.inputIcon}
                />
                <TextInput
                  ref={usernameInputRef}
                  style={styles.input}
                  placeholder="输入用户名"
                  placeholderTextColor={colors.textMuted}
                  value={username}
                  onChangeText={setUsername}
                  autoCapitalize="none"
                  autoCorrect={false}
                  textContentType="username"
                  autoComplete="username"
                  returnKeyType="next"
                  onSubmitEditing={() => passwordInputRef.current?.focus()}
                />
              </View>
            </View>

            {/* Password Section */}
            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>密码</Text>
              <View style={styles.inputWrapper}>
                <MaterialCommunityIcons
                  name="lock-outline"
                  size={20}
                  color={colors.textMuted}
                  style={styles.inputIcon}
                />
                <TextInput
                  ref={passwordInputRef}
                  style={styles.input}
                  placeholder="输入密码（可留空）"
                  placeholderTextColor={colors.textMuted}
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  autoCorrect={false}
                  textContentType="password"
                  autoComplete="password"
                  returnKeyType="done"
                  onSubmitEditing={handleLogin}
                />
                <TouchableOpacity
                  onPress={() => setShowPassword((prev) => !prev)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <MaterialCommunityIcons
                    name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                    size={20}
                    color={colors.textMuted}
                  />
                </TouchableOpacity>
              </View>
            </View>

            {/* Auto Reconnect / Remember Me Toggle */}
            <TouchableOpacity
              style={styles.rememberRow}
              activeOpacity={0.8}
              onPress={() => setRememberMe((prev) => !prev)}
            >
              <MaterialCommunityIcons
                name={rememberMe ? 'checkbox-marked' : 'checkbox-blank-outline'}
                size={20}
                color={rememberMe ? colors.primary : colors.textMuted}
              />
              <Text style={styles.rememberText}>记住登录状态</Text>
            </TouchableOpacity>

            {/* Submit Button */}
            <TouchableOpacity
              style={[styles.submitButton, isLoggingIn && styles.submitButtonDisabled]}
              onPress={handleLogin}
              disabled={isLoggingIn}
              activeOpacity={0.8}
            >
              {isLoggingIn ? (
                <View style={styles.loadingRow}>
                  <ActivityIndicator size="small" color="#FFFFFF" />
                  <Text style={styles.submitButtonText}>连接中...</Text>
                </View>
              ) : (
                <Text style={styles.submitButtonText}>登录</Text>
              )}
            </TouchableOpacity>
          </View>

          {/* Quick Connect List for Existing Servers */}
          {servers.length > 0 && (
            <View style={styles.quickServersSection}>
              <Text style={styles.quickSectionTitle}>常用服务器</Text>
              {servers.slice(0, 3).map((item) => (
                <TouchableOpacity
                  key={item.id}
                  style={styles.quickServerItem}
                  activeOpacity={0.7}
                  onPress={async () => {
                    await switchServer(item.id);
                  }}
                >
                  <View style={styles.quickServerLeft}>
                    <MaterialCommunityIcons
                      name="server"
                      size={20}
                      color={colors.primary}
                      style={styles.quickServerIcon}
                    />
                    <View>
                      <Text style={styles.quickServerName}>{item.name}</Text>
                      <Text style={styles.quickServerSub}>
                        {item.username} · {item.serverType.toUpperCase()}
                      </Text>
                    </View>
                  </View>
                  <MaterialCommunityIcons name="arrow-right" size={18} color="#6B7280" />
                </TouchableOpacity>
              ))}
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      {/* QR Scanner Modal */}
      <QRScannerModal
        visible={showQRScanner}
        onClose={() => setShowQRScanner(false)}
        onScanSuccess={handleQRScanned}
      />

      {/* LAN Discovery Modal */}
      <LanDiscoveryModal
        visible={showLanDiscovery}
        targetUrl={url}
        onClose={() => setShowLanDiscovery(false)}
        onSelectServer={handleLanSelected}
      />

      {/* Server Switcher Modal */}
      <UnifiedSourceManagerModal
        visible={showServerSwitcher}
        initialTab="sources"
        onClose={() => setShowServerSwitcher(false)}
      />
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  keyboardView: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 36,
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
  },
  brandingBox: {
    alignItems: 'center',
    marginBottom: 24,
    marginTop: 8,
  },
  logoBadge: {
    width: 56,
    height: 56,
    borderRadius: 16,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
    borderWidth: 1,
    borderColor: 'rgba(0, 113, 227, 0.2)',
  },
  brandLogo: {
    width: 140,
    height: 112,
    marginBottom: 4,
  },
  brandTitle: {
    color: colors.textPrimary,
    fontSize: 26,
    fontWeight: '700',
    letterSpacing: -0.5,
  },
  brandSubtitle: {
    color: colors.textSecondary,
    fontSize: 13,
    marginTop: 4,
    fontWeight: '500',
  },
  savedServersBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 1,
  },
  savedServersLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  savedServersText: {
    color: colors.textPrimary,
    fontSize: 13,
    marginLeft: 8,
    fontWeight: '500',
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 12,
    elevation: 2,
  },
  inputGroup: {
    marginBottom: 16,
  },
  inputLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  inputLabel: {
    color: colors.textPrimary,
    fontSize: 13,
    fontWeight: '600',
  },
  scanToolsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  toolBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(118, 118, 128, 0.08)',
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 8,
    marginLeft: 8,
  },
  toolBtnHighlight: {
    backgroundColor: colors.primaryLight,
    borderWidth: 1,
    borderColor: 'rgba(0, 113, 227, 0.2)',
  },
  toolBtnText: {
    color: colors.textSecondary,
    fontSize: 11,
    fontWeight: '500',
    marginLeft: 4,
  },
  toolBtnTextHighlight: {
    color: colors.primary,
    fontWeight: '600',
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceSub,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    borderRadius: 11,
    paddingHorizontal: 12,
    height: 46,
  },
  inputIcon: {
    marginRight: 8,
  },
  input: {
    flex: 1,
    color: colors.textPrimary,
    fontSize: 14,
    height: '100%',
  },
  inputTip: {
    color: colors.textMuted,
    fontSize: 11,
    marginTop: 4,
  },
  typeSelector: {
    flexDirection: 'row',
    backgroundColor: 'rgba(118, 118, 128, 0.12)',
    borderRadius: 9,
    padding: 2,
    marginTop: 4,
  },
  typeOption: {
    flex: 1,
    paddingVertical: 7,
    alignItems: 'center',
    borderRadius: 7,
  },
  typeOptionActive: {
    backgroundColor: colors.surface,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.12,
    shadowRadius: 2.5,
    elevation: 2,
  },
  typeOptionText: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '500',
  },
  typeOptionTextActive: {
    color: colors.textPrimary,
    fontWeight: '600',
  },
  rememberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 12,
  },
  rememberText: {
    color: colors.textSecondary,
    fontSize: 12,
    marginLeft: 8,
  },
  submitButton: {
    backgroundColor: colors.primary,
    borderRadius: 14,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
    elevation: 2,
  },
  submitButtonDisabled: {
    opacity: 0.5,
  },
  submitButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  quickServersSection: {
    marginTop: 24,
  },
  quickSectionTitle: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 8,
    paddingLeft: 4,
  },
  quickServerItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surface,
    padding: 14,
    borderRadius: 14,
    marginBottom: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.03,
    shadowRadius: 4,
    elevation: 1,
  },
  quickServerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  quickServerIcon: {
    marginRight: 10,
  },
  quickServerName: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  quickServerSub: {
    color: colors.textSecondary,
    fontSize: 11,
    marginTop: 2,
  },
});
