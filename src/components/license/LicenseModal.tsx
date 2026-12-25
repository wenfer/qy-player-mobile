import React, { useState } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ScrollView,
  ActivityIndicator,
  Linking,
  Share,
  Platform,
  Keyboard,
  KeyboardAvoidingView,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { PRO_FEATURES, getFeatureMeta, licenseService } from '../../services/license';
import { useLicenseStore } from '../../stores/license-store';
import { useToast } from '../common/Toast';
import { useKeyboardVisible } from '../common/useKeyboardVisible';
import { ThemeColors, useAppTheme } from '../../theme';
import { BRAND_ASSETS } from '../../theme/brand-assets';

function formatUnixSec(sec?: number | null): string {
  if (sec === null || sec === undefined) return '永久买断有效';
  const d = new Date(sec * 1000);
  return Number.isNaN(d.getTime()) ? '未知' : d.toLocaleDateString('zh-CN');
}

export const LicenseModal: React.FC = () => {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const styles = React.useMemo(() => createStyles(colors), [colors]);
  const { showSuccess, showError, showInfo } = useToast();

  const modalOpen = useLicenseStore((s) => s.modalOpen);
  const pendingFeature = useLicenseStore((s) => s.pendingFeature);
  const status = useLicenseStore((s) => s.status);
  const busy = useLicenseStore((s) => s.busy);
  const closeModal = useLicenseStore((s) => s.closeModal);
  const activateOnline = useLicenseStore((s) => s.activateOnline);
  const activateOffline = useLicenseStore((s) => s.activateOffline);
  const importLicenseFile = useLicenseStore((s) => s.importLicenseFile);
  const deactivate = useLicenseStore((s) => s.deactivate);
  const checkStatus = useLicenseStore((s) => s.checkStatus);

  const [tab, setTab] = useState<'online' | 'offline'>('online');
  const [licenseKey, setLicenseKey] = useState('');
  const [serverUrl, setServerUrl] = useState(status.serverUrl || '');
  const [showServerInput, setShowServerInput] = useState(false);
  const [offlineToken, setOfflineToken] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showPortalHint, setShowPortalHint] = useState(false);
  const [showFeatures, setShowFeatures] = useState(false);
  const [showForceLocal, setShowForceLocal] = useState(false);
  const [prevModalOpen, setPrevModalOpen] = useState(modalOpen);

  if (prevModalOpen !== modalOpen) {
    setPrevModalOpen(modalOpen);
    if (modalOpen) {
      setErrorMsg(null);
      setShowPortalHint(false);
      setShowForceLocal(false);
      setServerUrl(status.serverUrl || '');
    }
  }

  const isKeyboardVisible = useKeyboardVisible(modalOpen);

  if (!modalOpen) return null;

  const pendingMeta = pendingFeature ? getFeatureMeta(pendingFeature) : null;
  const portalUrl = (() => {
    const custom = showServerInput ? serverUrl.trim().replace(/\/+$/, '') : '';
    if (custom && /^https?:\/\//i.test(custom)) {
      return `${custom}/portal`;
    }
    return licenseService.getPortalUrl();
  })();

  const handleCopyMachineCode = async () => {
    try {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(status.machineCode);
        showSuccess('已复制本机机器码');
        return;
      }
      await Share.share({ message: status.machineCode, title: 'QY-PLAYER 机器码' });
    } catch {
      showError('分享/复制失败，请长按机器码选中复制');
    }
  };

  const handleOpenPortal = async () => {
    if (!portalUrl) {
      showInfo('请先在高级设置中填写激活服务器地址');
      setShowServerInput(true);
      return;
    }
    try {
      await Linking.openURL(portalUrl);
    } catch {
      showError('无法打开自助门户链接');
    }
  };

  const handleOnlineSubmit = async () => {
    setErrorMsg(null);
    setShowPortalHint(false);
    const res = await activateOnline(licenseKey, showServerInput ? serverUrl : undefined);
    if (!res.ok) {
      setErrorMsg(res.error.message);
      if (res.error.code === 'MAX_DEVICES_REACHED') {
        setShowPortalHint(true);
      }
      return;
    }
    setLicenseKey('');
    showSuccess('Pro 授权已激活，全功能已解锁');
  };

  const handleOfflineSubmit = async () => {
    setErrorMsg(null);
    setShowPortalHint(false);
    const res = await activateOffline(offlineToken);
    if (!res.ok) {
      setErrorMsg(res.error.message);
      return;
    }
    setOfflineToken('');
    showSuccess('离线授权激活成功');
  };

  const handleImportFile = async () => {
    setErrorMsg(null);
    setShowPortalHint(false);
    const res = await importLicenseFile();
    if (!res.ok) {
      if (res.error.code !== 'CANCELLED') {
        setErrorMsg(res.error.message);
      }
      return;
    }
    showSuccess('已导入授权文件并解锁 Pro 功能');
  };

  const handleDeactivate = async (forceLocal = false) => {
    setErrorMsg(null);
    const res = await deactivate(forceLocal);
    if (!res.ok) {
      setErrorMsg(res.error.message);
      setShowForceLocal(true);
      return;
    }
    setShowForceLocal(false);
    showSuccess('已解除本机授权');
  };

  const handleCheckStatus = async () => {
    setErrorMsg(null);
    const res = await checkStatus(true);
    if (!res.ok) {
      setErrorMsg(res.error.message);
      return;
    }
    showInfo(res.data.isPro ? '授权状态有效' : '当前为免费基础版');
  };

  return (
    <Modal
      visible={modalOpen}
      animationType="slide"
      transparent
      statusBarTranslucent
      onRequestClose={closeModal}
    >
      <View style={styles.backdrop}>
        <TouchableOpacity
          style={StyleSheet.absoluteFill}
          activeOpacity={1}
          onPress={() => {
            Keyboard.dismiss();
            closeModal();
          }}
        />
        <KeyboardAvoidingView
          style={styles.keyboardAvoiding}
          behavior="padding"
          pointerEvents="box-none"
        >
          <View
            style={[styles.sheetWrapper, { paddingTop: insets.top + 12 }]}
            pointerEvents="box-none"
          >
            <View
              style={[
                styles.sheetContainer,
                { paddingBottom: isKeyboardVisible ? 0 : insets.bottom },
                isKeyboardVisible && styles.sheetContainerKeyboardOpen,
              ]}
            >
          <View style={styles.grabberContainer}>
            <View style={styles.grabber} />
          </View>

          <View style={styles.header}>
            <View style={styles.headerTitleRow}>
              <MaterialCommunityIcons name="crown" size={20} color={colors.warning} />
              <Text style={styles.headerTitle}>
                {status.isPro ? 'QY-PLAYER Pro 授权管理' : '激活 QY-PLAYER Pro'}
              </Text>
            </View>
            <TouchableOpacity style={styles.closeBtn} onPress={closeModal} hitSlop={8}>
              <MaterialCommunityIcons name="close" size={18} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <ScrollView
            contentContainerStyle={[
              styles.scrollContent,
              isKeyboardVisible && styles.scrollContentKeyboardOpen,
            ]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {/* Brand Kit Decorative Illustration Panel (strictly dark #0B0E14, no text overlay) */}
            <View style={styles.heroIllustrationPanel}>
              <Image
                source={
                  status.isPro
                    ? BRAND_ASSETS.illustrations.heroUnlocked
                    : status.warning
                    ? BRAND_ASSETS.illustrations.stateExpired
                    : showPortalHint
                    ? BRAND_ASSETS.illustrations.stateDevices
                    : tab === 'offline'
                    ? BRAND_ASSETS.illustrations.stateLicenseKey
                    : BRAND_ASSETS.illustrations.heroActivation
                }
                style={styles.heroIllustrationImage}
                contentFit="cover"
              />
            </View>

            {pendingMeta && !status.isPro ? (
              <View style={styles.pendingBanner}>
                <Text style={styles.pendingTitle}>「{pendingMeta.name}」为 Pro 专属功能</Text>
                <Text style={styles.pendingDesc}>
                  {pendingMeta.description} 激活一次即可解锁全部 Pro 权益（单码支持最多 {status.maxDevices} 台设备）。
                </Text>
              </View>
            ) : null}

            {status.warning ? (
              <View style={styles.errorBanner}>
                <MaterialCommunityIcons name="alert-circle-outline" size={15} color={colors.error} />
                <Text style={styles.errorBannerText}>{status.warning}</Text>
              </View>
            ) : null}

            {/* Machine Code Box */}
            <View style={styles.machineBox}>
              <View style={styles.machineTextCol}>
                <Text style={styles.machineHint}>本机机器码（离线激活 / 设备绑定用）</Text>
                <Text style={styles.machineCode} selectable numberOfLines={1}>
                  {status.machineCode}
                </Text>
              </View>
              <TouchableOpacity
                style={styles.copyMachineBtn}
                onPress={() => void handleCopyMachineCode()}
                activeOpacity={0.75}
              >
                <MaterialCommunityIcons name="content-copy" size={13} color={colors.textPrimary} />
                <Text style={styles.copyMachineText}>{Platform.OS === 'web' ? '复制' : '分享'}</Text>
              </TouchableOpacity>
            </View>

            {status.isPro ? (
              <View style={styles.sectionBlock}>
                <View style={styles.proCard}>
                  <View style={styles.proCardHeader}>
                    <MaterialCommunityIcons
                      name="check-circle"
                      size={17}
                      color={colors.success}
                    />
                    <Text style={styles.proCardTitle}>Pro 全功能已解锁</Text>
                  </View>
                  <View style={styles.proMetaGrid}>
                    <Text style={styles.proMetaItem}>
                      授权码：<Text style={styles.proMetaVal}>{status.keyHint || '已激活'}</Text>
                    </Text>
                    <Text style={styles.proMetaItem}>
                      激活方式：
                      <Text style={styles.proMetaVal}>
                        {status.source === 'online' ? '在线激活' : '离线凭证'}
                      </Text>
                    </Text>
                    <Text style={styles.proMetaItem}>
                      有效期：<Text style={styles.proMetaVal}>{formatUnixSec(status.expiresAt)}</Text>
                    </Text>
                    <Text style={styles.proMetaItem}>
                      设备上限：<Text style={styles.proMetaVal}>最多 {status.maxDevices} 台</Text>
                    </Text>
                  </View>
                </View>

                {errorMsg ? (
                  <View style={styles.errorBanner}>
                    <MaterialCommunityIcons name="alert-circle-outline" size={15} color={colors.error} />
                    <Text style={styles.errorBannerText}>{errorMsg}</Text>
                  </View>
                ) : null}

                <View style={styles.proActionsRow}>
                  {status.source === 'online' ? (
                    <TouchableOpacity
                      style={styles.secondaryBtn}
                      disabled={busy}
                      onPress={() => void handleCheckStatus()}
                    >
                      <MaterialCommunityIcons name="refresh" size={14} color={colors.textPrimary} />
                      <Text style={styles.secondaryBtnText}>刷新状态</Text>
                    </TouchableOpacity>
                  ) : null}

                  {portalUrl ? (
                    <TouchableOpacity
                      style={styles.secondaryBtn}
                      disabled={busy}
                      onPress={() => void handleOpenPortal()}
                    >
                      <MaterialCommunityIcons name="open-in-new" size={14} color={colors.textPrimary} />
                      <Text style={styles.secondaryBtnText}>自助门户</Text>
                    </TouchableOpacity>
                  ) : null}

                  <TouchableOpacity
                    style={styles.dangerOutlineBtn}
                    disabled={busy}
                    onPress={() => void handleDeactivate(false)}
                  >
                    <MaterialCommunityIcons name="link-off" size={14} color={colors.error} />
                    <Text style={styles.dangerOutlineBtnText}>
                      {status.source === 'online' ? '在本机解绑' : '移除本机授权'}
                    </Text>
                  </TouchableOpacity>

                  {showForceLocal ? (
                    <TouchableOpacity
                      style={styles.dangerSolidBtn}
                      disabled={busy}
                      onPress={() => void handleDeactivate(true)}
                    >
                      <Text style={styles.dangerSolidBtnText}>仅清除本机授权</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              </View>
            ) : (
              <View style={styles.sectionBlock}>
                {/* Segmented Tab */}
                <View style={styles.tabRow}>
                  <TouchableOpacity
                    style={[styles.tabBtn, tab === 'online' && styles.tabBtnActive]}
                    onPress={() => {
                      setTab('online');
                      setErrorMsg(null);
                      setShowPortalHint(false);
                    }}
                  >
                    <MaterialCommunityIcons
                      name="key-variant"
                      size={14}
                      color={tab === 'online' ? colors.textPrimary : colors.textSecondary}
                    />
                    <Text style={[styles.tabText, tab === 'online' && styles.tabTextActive]}>
                      在线激活
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.tabBtn, tab === 'offline' && styles.tabBtnActive]}
                    onPress={() => {
                      setTab('offline');
                      setErrorMsg(null);
                      setShowPortalHint(false);
                    }}
                  >
                    <MaterialCommunityIcons
                      name="file-key-outline"
                      size={14}
                      color={tab === 'offline' ? colors.textPrimary : colors.textSecondary}
                    />
                    <Text style={[styles.tabText, tab === 'offline' && styles.tabTextActive]}>
                      离线激活
                    </Text>
                  </TouchableOpacity>
                </View>

                {tab === 'online' ? (
                  <View style={styles.formBlock}>
                    <Text style={styles.fieldLabel}>
                      输入激活码（单码支持最多 {status.maxDevices} 台设备，激活后日常可完全离线使用）
                    </Text>
                    <TextInput
                      style={styles.textInput}
                      value={licenseKey}
                      onChangeText={setLicenseKey}
                      placeholder="QYP-XXXX-XXXX-XXXX"
                      placeholderTextColor={colors.textMuted}
                      autoCapitalize="characters"
                      autoCorrect={false}
                    />

                    <TouchableOpacity
                      style={styles.advancedToggle}
                      onPress={() => setShowServerInput((v) => !v)}
                    >
                      <MaterialCommunityIcons
                        name={showServerInput ? 'chevron-up' : 'chevron-down'}
                        size={14}
                        color={colors.textSecondary}
                      />
                      <Text style={styles.advancedToggleText}>高级：自定义激活服务器地址</Text>
                    </TouchableOpacity>

                    {showServerInput ? (
                      <TextInput
                        style={styles.textInput}
                        value={serverUrl}
                        onChangeText={setServerUrl}
                        placeholder="https://license.example.com"
                        placeholderTextColor={colors.textMuted}
                        autoCapitalize="none"
                        autoCorrect={false}
                        keyboardType="url"
                      />
                    ) : null}

                    {errorMsg ? (
                      <View style={styles.errorBanner}>
                        <MaterialCommunityIcons name="alert-circle-outline" size={15} color={colors.error} />
                        <View style={{ flex: 1, gap: 6 }}>
                          <Text style={styles.errorBannerText}>{errorMsg}</Text>
                          {showPortalHint && portalUrl ? (
                            <TouchableOpacity
                              style={styles.portalInlineBtn}
                              onPress={() => void handleOpenPortal()}
                            >
                              <MaterialCommunityIcons
                                name="open-in-new"
                                size={13}
                                color={colors.primary}
                              />
                              <Text style={styles.portalInlineBtnText}>前往自助门户管理旧设备</Text>
                            </TouchableOpacity>
                          ) : null}
                        </View>
                      </View>
                    ) : null}

                    <TouchableOpacity
                      style={[
                        styles.primaryBtn,
                        (busy || !licenseKey.trim()) && styles.btnDisabled,
                      ]}
                      disabled={busy || !licenseKey.trim()}
                      onPress={() => void handleOnlineSubmit()}
                    >
                      {busy ? (
                        <ActivityIndicator size="small" color="#FFFFFF" />
                      ) : (
                        <Text style={styles.primaryBtnText}>立即在线激活</Text>
                      )}
                    </TouchableOpacity>
                  </View>
                ) : (
                  <View style={styles.formBlock}>
                    <View style={styles.offlineHintRow}>
                      <Text style={styles.fieldLabel}>
                        粘贴离线授权凭证（lic1...）或导入 .lic 文件
                      </Text>
                      {portalUrl ? (
                        <TouchableOpacity
                          style={styles.portalInlineBtn}
                          onPress={() => void handleOpenPortal()}
                        >
                          <MaterialCommunityIcons name="open-in-new" size={12} color={colors.primary} />
                          <Text style={styles.portalInlineBtnText}>前往自助门户</Text>
                        </TouchableOpacity>
                      ) : null}
                    </View>

                    <TextInput
                      style={[styles.textInput, styles.textArea]}
                      value={offlineToken}
                      onChangeText={setOfflineToken}
                      placeholder="lic1.eyJ2IjoxLC..."
                      placeholderTextColor={colors.textMuted}
                      multiline
                      numberOfLines={3}
                      autoCapitalize="none"
                      autoCorrect={false}
                      textAlignVertical="top"
                    />

                    {errorMsg ? (
                      <View style={styles.errorBanner}>
                        <MaterialCommunityIcons name="alert-circle-outline" size={15} color={colors.error} />
                        <Text style={styles.errorBannerText}>{errorMsg}</Text>
                      </View>
                    ) : null}

                    <View style={styles.offlineBtnRow}>
                      <TouchableOpacity
                        style={[styles.secondaryBtn, busy && styles.btnDisabled]}
                        disabled={busy}
                        onPress={() => void handleImportFile()}
                      >
                        <MaterialCommunityIcons
                          name="file-import-outline"
                          size={15}
                          color={colors.textPrimary}
                        />
                        <Text style={styles.secondaryBtnText}>导入 .lic 文件</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={[
                          styles.primaryBtn,
                          { flex: 1 },
                          (busy || !offlineToken.trim()) && styles.btnDisabled,
                        ]}
                        disabled={busy || !offlineToken.trim()}
                        onPress={() => void handleOfflineSubmit()}
                      >
                        {busy ? (
                          <ActivityIndicator size="small" color="#FFFFFF" />
                        ) : (
                          <Text style={styles.primaryBtnText}>验证并离线激活</Text>
                        )}
                      </TouchableOpacity>
                    </View>
                  </View>
                )}
              </View>
            )}

            {/* Collapsible Pro Features */}
            <View style={styles.featuresFooter}>
              <TouchableOpacity
                style={styles.featuresToggle}
                onPress={() => setShowFeatures((v) => !v)}
              >
                <View style={styles.featuresToggleLeft}>
                  <MaterialCommunityIcons
                    name="shield-check-outline"
                    size={15}
                    color={colors.textSecondary}
                  />
                  <Text style={styles.featuresToggleText}>
                    查看 Pro 全部解锁权益（共 {Object.keys(PRO_FEATURES).length} 项）
                  </Text>
                </View>
                <MaterialCommunityIcons
                  name={showFeatures ? 'chevron-up' : 'chevron-down'}
                  size={16}
                  color={colors.textSecondary}
                />
              </TouchableOpacity>

              {showFeatures ? (
                <View style={styles.featuresGrid}>
                  {Object.values(PRO_FEATURES).map((feat) => (
                    <View key={feat.id} style={styles.featureCard}>
                      <Text style={styles.featureName}>{feat.name}</Text>
                      <Text style={styles.featureDesc}>{feat.description}</Text>
                    </View>
                  ))}
                </View>
              ) : null}
            </View>
          </ScrollView>
            </View>
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    backdrop: {
      flex: 1,
      backgroundColor: 'rgba(0, 0, 0, 0.5)',
    },
    keyboardAvoiding: {
      flex: 1,
    },
    sheetWrapper: {
      flex: 1,
      justifyContent: 'flex-end',
    },
    sheetContainer: {
      backgroundColor: colors.surface,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      maxHeight: '88%',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    sheetContainerKeyboardOpen: {
      maxHeight: '100%',
    },
    grabberContainer: {
      alignItems: 'center',
      paddingTop: 10,
      paddingBottom: 4,
    },
    grabber: {
      width: 36,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.textMuted,
      opacity: 0.4,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 18,
      paddingVertical: 12,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    headerTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    headerTitle: {
      fontSize: 16,
      fontWeight: '700',
      color: colors.textPrimary,
    },
    closeBtn: {
      width: 30,
      height: 30,
      borderRadius: 15,
      backgroundColor: colors.surfaceSub,
      alignItems: 'center',
      justifyContent: 'center',
    },
    scrollContent: {
      padding: 16,
      gap: 12,
    },
    scrollContentKeyboardOpen: {
      paddingBottom: 16,
    },
    heroIllustrationPanel: {
      backgroundColor: '#0B0E14',
      borderRadius: 16,
      overflow: 'hidden',
      height: 124,
    },
    heroIllustrationImage: {
      width: '100%',
      height: '100%',
    },
    pendingBanner: {
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceSub,
      padding: 12,
      gap: 4,
    },
    pendingTitle: {
      fontSize: 12.5,
      fontWeight: '700',
      color: colors.warning,
    },
    pendingDesc: {
      fontSize: 11.5,
      lineHeight: 16,
      color: colors.textSecondary,
    },
    errorBanner: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 7,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceSub,
      paddingHorizontal: 11,
      paddingVertical: 9,
    },
    errorBannerText: {
      flex: 1,
      fontSize: 12,
      lineHeight: 17,
      color: colors.textPrimary,
    },
    machineBox: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceSub,
      paddingHorizontal: 12,
      paddingVertical: 10,
    },
    machineTextCol: {
      flex: 1,
      minWidth: 0,
    },
    machineHint: {
      fontSize: 11,
      color: colors.textMuted,
    },
    machineCode: {
      marginTop: 2,
      fontSize: 12.5,
      fontWeight: '600',
      fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
      color: colors.textPrimary,
    },
    copyMachineBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 8,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    copyMachineText: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.textPrimary,
    },
    sectionBlock: {
      gap: 12,
    },
    proCard: {
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceSub,
      padding: 13,
      gap: 10,
    },
    proCardHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    proCardTitle: {
      fontSize: 13.5,
      fontWeight: '700',
      color: colors.textPrimary,
    },
    proMetaGrid: {
      gap: 6,
    },
    proMetaItem: {
      fontSize: 12,
      color: colors.textSecondary,
    },
    proMetaVal: {
      color: colors.textPrimary,
      fontWeight: '600',
    },
    proActionsRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'flex-end',
      gap: 8,
    },
    tabRow: {
      flexDirection: 'row',
      gap: 8,
    },
    tabBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingVertical: 9,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    tabBtnActive: {
      backgroundColor: colors.surfaceSub,
      borderColor: colors.primary,
    },
    tabText: {
      fontSize: 12.5,
      color: colors.textSecondary,
      fontWeight: '500',
    },
    tabTextActive: {
      color: colors.textPrimary,
      fontWeight: '700',
    },
    formBlock: {
      gap: 10,
    },
    fieldLabel: {
      fontSize: 12,
      lineHeight: 17,
      color: colors.textSecondary,
    },
    textInput: {
      backgroundColor: colors.surfaceSub,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 10,
      paddingHorizontal: 12,
      paddingVertical: 10,
      fontSize: 13,
      color: colors.textPrimary,
      fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    },
    textArea: {
      minHeight: 82,
    },
    advancedToggle: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingVertical: 2,
    },
    advancedToggleText: {
      fontSize: 11.5,
      color: colors.textSecondary,
    },
    offlineHintRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      flexWrap: 'wrap',
      gap: 6,
    },
    portalInlineBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    portalInlineBtnText: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.primary,
    },
    offlineBtnRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    primaryBtn: {
      backgroundColor: '#0071E3',
      borderRadius: 10,
      paddingVertical: 11,
      paddingHorizontal: 14,
      alignItems: 'center',
      justifyContent: 'center',
    },
    primaryBtnText: {
      color: '#FFFFFF',
      fontSize: 13.5,
      fontWeight: '700',
    },
    secondaryBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 5,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceSub,
      paddingVertical: 10,
      paddingHorizontal: 12,
    },
    secondaryBtnText: {
      fontSize: 12.5,
      fontWeight: '600',
      color: colors.textPrimary,
    },
    dangerOutlineBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 5,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: 'rgba(255, 59, 48, 0.35)',
      backgroundColor: colors.errorLight,
      paddingVertical: 10,
      paddingHorizontal: 12,
    },
    dangerOutlineBtnText: {
      fontSize: 12.5,
      fontWeight: '600',
      color: colors.error,
    },
    dangerSolidBtn: {
      borderRadius: 10,
      backgroundColor: colors.error,
      paddingVertical: 10,
      paddingHorizontal: 12,
      alignItems: 'center',
      justifyContent: 'center',
    },
    dangerSolidBtnText: {
      fontSize: 12.5,
      fontWeight: '700',
      color: '#FFFFFF',
    },
    btnDisabled: {
      opacity: 0.5,
    },
    featuresFooter: {
      marginTop: 4,
      paddingTop: 10,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    featuresToggle: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: 4,
    },
    featuresToggleLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    featuresToggleText: {
      fontSize: 12,
      color: colors.textSecondary,
      fontWeight: '500',
    },
    featuresGrid: {
      marginTop: 8,
      gap: 8,
    },
    featureCard: {
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceSub,
      padding: 10,
      gap: 2,
    },
    featureName: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.textPrimary,
    },
    featureDesc: {
      fontSize: 11,
      lineHeight: 15,
      color: colors.textSecondary,
    },
  });
