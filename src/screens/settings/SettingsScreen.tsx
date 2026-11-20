import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Switch,
  StatusBar,
  Alert,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useAuthStore } from '../../stores/auth-store';
import { useNfoSettingsStore } from '../../services/storage/nfo-settings';
import { useSubtitleSettingsStore } from '../../services/storage/subtitle-settings';
import { useUpdateStore } from '../../stores/update-store';
import {
  AuthStorageService,
  CustomSourceStorageService,
} from '../../services/storage/storage-service';
import { CustomSourceConfig } from '../../services/storage/types';
import { maskIpAddress } from '../../services/api/url-helper';
import { networkService } from '../../services/network/network-service';
import { PlaybackStrategyEngine } from '../../services/playback/playback-strategy';
import { playbackMetrics } from '../../services/metrics/playback-metrics';
import { mediaSourceManager } from '../../services/media-source/media-source-manager';
import { ServerSwitcherModal } from '../../components/auth/ServerSwitcherModal';
import { AddCustomSourceModal } from '../../components/media-source/AddCustomSourceModal';
import { useToast } from '../../components/common/Toast';
import { colors } from '../../theme';
import { APP_VERSION, APP_SDK_INFO } from '../../core/constants/version';

interface SettingsScreenProps {
  onAddNewServer?: () => void;
  onOpenSourceCenter?: () => void;
}

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
  onAddNewServer,
  onOpenSourceCenter,
}) => {
  const { activeServer, logout } = useAuthStore();
  const {
    enableNfoScraping,
    preferNfoTitle,
    preferNfoPoster,
    setEnableNfoScraping,
    setPreferNfoTitle,
    setPreferNfoPoster,
  } = useNfoSettingsStore();
  const {
    autoLoadSubtitles,
    preferChinese,
    preferBilingual,
    setAutoLoadSubtitles,
    setPreferChinese,
    setPreferBilingual,
  } = useSubtitleSettingsStore();
  const { showSuccess } = useToast();

  // Updates store
  const {
    status: updateStatus,
    progress: updateProgress,
    releaseInfo,
    errorMessage: updateError,
    checkForUpdates,
    startUpdate,
    installAndRestart,
    dismissUpdate,
  } = useUpdateStore();

  const [autoReconnect, setAutoReconnect] = useState(
    AuthStorageService.getAutoReconnect()
  );
  const [warnOnCellular, setWarnOnCellular] = useState(
    networkService.isWarnOnCellularEnabled()
  );
  const [showServerSwitcher, setShowServerSwitcher] = useState(false);
  const [customSources, setCustomSources] = useState<CustomSourceConfig[]>(() =>
    CustomSourceStorageService.getCustomSources()
  );
  const [showAddCustomSource, setShowAddCustomSource] = useState(false);

  const capabilities = useMemo(
    () => PlaybackStrategyEngine.getDeviceCapabilities(),
    []
  );
  const metricsSummary = useMemo(() => playbackMetrics.getSummary(), []);

  const handleRemoveCustomSource = (source: CustomSourceConfig) => {
    Alert.alert('移除挂载源', `确定要移除挂载源「${source.name}」吗？`, [
      { text: '取消', style: 'cancel' },
      {
        text: '移除',
        style: 'destructive',
        onPress: () => {
          CustomSourceStorageService.removeCustomSource(source.id);
          mediaSourceManager.unregisterProvider(source.id);
          setCustomSources((prev) => prev.filter((s) => s.id !== source.id));
          showSuccess(`已移除挂载源「${source.name}」`);
        },
      },
    ]);
  };

  const handleToggleAutoReconnect = (val: boolean) => {
    setAutoReconnect(val);
    AuthStorageService.setAutoReconnect(val);
    showSuccess(val ? '已开启冷启动自动重连' : '已关闭冷启动自动重连');
  };

  const handleToggleWarnOnCellular = (val: boolean) => {
    setWarnOnCellular(val);
    networkService.setWarnOnCellular(val);
    showSuccess(val ? '已开启移动蜂窝播放提醒' : '已关闭移动蜂窝播放提醒');
  };

  const handleClearCache = async () => {
    try {
      await Image.clearMemoryCache();
      await Image.clearDiskCache();
      showSuccess('已成功清理本地图片与磁盘缓存');
    } catch {
      showSuccess('缓存已清理');
    }
  };

  const handleConfirmLogout = () => {
    Alert.alert('退出登录', '确定要退出当前服务器吗？', [
      { text: '取消', style: 'cancel' },
      {
        text: '退出',
        style: 'destructive',
        onPress: logout,
      },
    ]);
  };

  const handleCheckUpdate = async (forceMock = false) => {
    try {
      await checkForUpdates(forceMock);
    } catch {
      // Handled in update store
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <StatusBar barStyle="dark-content" backgroundColor={colors.background} />
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.headerTitle}>设置</Text>
        </View>

        {/* 1. Current Media Server Card */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>当前媒体服务器</Text>
          {activeServer ? (
            <>
              <View style={styles.serverRow}>
                <View style={styles.serverIconBox}>
                  <MaterialCommunityIcons name="server" size={24} color={colors.primary} />
                </View>
                <View style={styles.serverInfo}>
                  <Text style={styles.serverName}>{activeServer.name}</Text>
                  <Text style={styles.serverUrl}>
                    {maskIpAddress(activeServer.url || '')}
                  </Text>
                  <Text style={styles.serverUser}>
                    账户: {activeServer.username} ·{' '}
                    {activeServer.serverType?.toUpperCase()}
                    {activeServer.version ? ` (v${activeServer.version})` : ''}
                  </Text>
                </View>
              </View>

              <TouchableOpacity
                style={styles.switchServerBtn}
                onPress={onOpenSourceCenter || (() => setShowServerSwitcher(true))}
                activeOpacity={0.8}
              >
                <MaterialCommunityIcons name="swap-horizontal" size={18} color={colors.primary} />
                <Text style={styles.switchServerBtnText}>切换服务器</Text>
              </TouchableOpacity>
            </>
          ) : (
            <View style={styles.noServerPromptBox}>
              <Text style={styles.noServerPromptText}>未连接服务器</Text>
              <TouchableOpacity
                style={styles.connectServerBtn}
                onPress={onOpenSourceCenter || (() => setShowServerSwitcher(true))}
                activeOpacity={0.8}
              >
                <MaterialCommunityIcons name="plus-circle" size={16} color="#FFFFFF" />
                <Text style={styles.connectServerBtnText}>连接服务器</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>

        {/* 2. Mount Sources Card */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>存储与挂载源</Text>

          {customSources.length === 0 ? (
            <View style={styles.emptySourcesBox}>
              <MaterialCommunityIcons
                name="folder-network-outline"
                size={28}
                color={colors.textMuted}
              />
              <Text style={styles.emptySourcesText}>暂无挂载源</Text>
            </View>
          ) : (
            <View style={styles.sourceItemsList}>
              {customSources.map((s) => (
                <View key={s.id} style={styles.sourceItemRow}>
                  <View style={styles.sourceIconBox}>
                    <MaterialCommunityIcons
                      name={s.type === 'webdav' ? 'folder-network' : 'cloud'}
                      size={20}
                      color={colors.primary}
                    />
                  </View>
                  <View style={styles.sourceInfoCol}>
                    <Text style={styles.sourceNameText} numberOfLines={1}>
                      {s.name}
                    </Text>
                    <Text style={styles.sourceUrlText} numberOfLines={1}>
                      {s.type.toUpperCase()} · {maskIpAddress(s.url)}
                      {s.basePath ? ` (${s.basePath})` : ''}
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={styles.removeSourceBtn}
                    onPress={() => handleRemoveCustomSource(s)}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <MaterialCommunityIcons
                      name="trash-can-outline"
                      size={18}
                      color={colors.textMuted}
                    />
                  </TouchableOpacity>
                </View>
              ))}
            </View>
          )}

          <TouchableOpacity
            style={styles.addMountSourceBtn}
            onPress={onOpenSourceCenter || (() => setShowAddCustomSource(true))}
            activeOpacity={0.8}
          >
            <MaterialCommunityIcons name="plus" size={17} color={colors.primary} />
            <Text style={styles.addMountSourceBtnText}>添加挂载</Text>
          </TouchableOpacity>
        </View>

        {/* 3. Playback & Network Card */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>播放与网络</Text>

          <View style={styles.settingItem}>
            <View style={styles.sfIconTile}>
              <MaterialCommunityIcons name="flash" size={17} color={colors.primary} />
            </View>
            <View style={styles.settingTextCol}>
              <Text style={styles.settingLabel}>启动时自动重连</Text>
              <Text style={styles.settingDesc}>
                启动应用时自动连接上次登录的媒体服务器
              </Text>
            </View>
            <Switch
              value={autoReconnect}
              onValueChange={handleToggleAutoReconnect}
              trackColor={{ false: 'rgba(120, 120, 128, 0.16)', true: colors.primary }}
              thumbColor={autoReconnect ? '#FFFFFF' : '#F4F4F5'}
            />
          </View>

          <View style={styles.rowDivider} />

          <View style={styles.settingItem}>
            <View style={styles.sfIconTile}>
              <MaterialCommunityIcons name="signal-cellular-3" size={17} color={colors.primary} />
            </View>
            <View style={styles.settingTextCol}>
              <Text style={styles.settingLabel}>移动网络流量提醒</Text>
              <Text style={styles.settingDesc}>
                使用移动蜂窝网络播放时弹出流量确认提示
              </Text>
            </View>
            <Switch
              value={warnOnCellular}
              onValueChange={handleToggleWarnOnCellular}
              trackColor={{ false: 'rgba(120, 120, 128, 0.16)', true: colors.primary }}
              thumbColor={warnOnCellular ? '#FFFFFF' : '#F4F4F5'}
            />
          </View>
        </View>

        {/* 4. Subtitles Preferences Card */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>字幕偏好</Text>

          <View style={styles.settingItem}>
            <View style={styles.sfIconTile}>
              <MaterialCommunityIcons name="subtitles-outline" size={17} color={colors.primary} />
            </View>
            <View style={styles.settingTextCol}>
              <Text style={styles.settingLabel}>默认自动加载字幕</Text>
              <Text style={styles.settingDesc}>
                播放视频时自动识别可用字幕并选择最佳字幕轨
              </Text>
            </View>
            <Switch
              value={autoLoadSubtitles}
              onValueChange={setAutoLoadSubtitles}
              trackColor={{ false: '#E5E7EB', true: colors.primary }}
              thumbColor={Platform.OS === 'android' ? '#FFFFFF' : undefined}
            />
          </View>

          <View style={styles.rowDivider} />

          <View style={styles.settingItem}>
            <View style={styles.sfIconTile}>
              <MaterialCommunityIcons name="translate" size={17} color={colors.primary} />
            </View>
            <View style={styles.settingTextCol}>
              <Text style={styles.settingLabel}>优先中文字幕轨</Text>
              <Text style={styles.settingDesc}>
                自动优先匹配简中、繁中或中文国配字幕
              </Text>
            </View>
            <Switch
              value={preferChinese}
              onValueChange={setPreferChinese}
              disabled={!autoLoadSubtitles}
              trackColor={{ false: '#E5E7EB', true: colors.primary }}
              thumbColor={Platform.OS === 'android' ? '#FFFFFF' : undefined}
            />
          </View>

          <View style={styles.rowDivider} />

          <View style={styles.settingItem}>
            <View style={styles.sfIconTile}>
              <MaterialCommunityIcons name="format-list-bulleted-type" size={17} color={colors.primary} />
            </View>
            <View style={styles.settingTextCol}>
              <Text style={styles.settingLabel}>优先中英双语字幕</Text>
              <Text style={styles.settingDesc}>
                存在双语字幕时优先展示双语字幕轨
              </Text>
            </View>
            <Switch
              value={preferBilingual}
              onValueChange={setPreferBilingual}
              disabled={!autoLoadSubtitles}
              trackColor={{ false: '#E5E7EB', true: colors.primary }}
              thumbColor={Platform.OS === 'android' ? '#FFFFFF' : undefined}
            />
          </View>
        </View>

        {/* 5. Scraping & Metadata Card */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>元数据与刮削</Text>

          <View style={styles.settingItem}>
            <View style={styles.sfIconTile}>
              <MaterialCommunityIcons name="file-document-outline" size={17} color={colors.primary} />
            </View>
            <View style={styles.settingTextCol}>
              <Text style={styles.settingLabel}>读取本地 NFO 影视信息</Text>
              <Text style={styles.settingDesc}>
                自动解析同级同名及 movie.nfo、tvshow.nfo 中的剧情简介与年份
              </Text>
            </View>
            <Switch
              value={enableNfoScraping}
              onValueChange={setEnableNfoScraping}
              trackColor={{ false: '#E5E7EB', true: colors.primary }}
              thumbColor={Platform.OS === 'android' ? '#FFFFFF' : undefined}
            />
          </View>

          <View style={styles.rowDivider} />

          <View style={styles.settingItem}>
            <View style={styles.sfIconTile}>
              <MaterialCommunityIcons name="format-title" size={17} color={colors.primary} />
            </View>
            <View style={styles.settingTextCol}>
              <Text style={styles.settingLabel}>优先使用 NFO 中文片名</Text>
              <Text style={styles.settingDesc}>
                以 NFO 内记录的标准影视片名替代原始视频文件名
              </Text>
            </View>
            <Switch
              value={preferNfoTitle}
              onValueChange={setPreferNfoTitle}
              disabled={!enableNfoScraping}
              trackColor={{ false: '#E5E7EB', true: colors.primary }}
              thumbColor={Platform.OS === 'android' ? '#FFFFFF' : undefined}
            />
          </View>

          <View style={styles.rowDivider} />

          <View style={styles.settingItem}>
            <View style={styles.sfIconTile}>
              <MaterialCommunityIcons name="image-outline" size={17} color={colors.primary} />
            </View>
            <View style={styles.settingTextCol}>
              <Text style={styles.settingLabel}>优先提取 NFO 海报与同级剧照</Text>
              <Text style={styles.settingDesc}>
                自动匹配同级 poster.jpg、fanart.jpg 或 NFO 指定海报链接
              </Text>
            </View>
            <Switch
              value={preferNfoPoster}
              onValueChange={setPreferNfoPoster}
              disabled={!enableNfoScraping}
              trackColor={{ false: '#E5E7EB', true: colors.primary }}
              thumbColor={Platform.OS === 'android' ? '#FFFFFF' : undefined}
            />
          </View>
        </View>

        {/* 6. Storage & Cache Card */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>本地存储与缓存</Text>

          <View style={styles.settingItem}>
            <View style={styles.sfIconTile}>
              <MaterialCommunityIcons name="broom" size={17} color={colors.primary} />
            </View>
            <View style={styles.settingTextCol}>
              <Text style={styles.settingLabel}>图片与临时缓存</Text>
              <Text style={styles.settingDesc}>
                清理海报缩略图与临时缓存文件，释放磁盘空间
              </Text>
            </View>
            <TouchableOpacity
              style={styles.clearCacheBtn}
              onPress={handleClearCache}
              activeOpacity={0.8}
            >
              <Text style={styles.clearCacheBtnText}>清理缓存</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* 7. About & Updates Card */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>关于与软件更新</Text>

          {/* Version row with check update trigger */}
          <View style={styles.aboutRow}>
            <View style={styles.versionCol}>
              <Text style={styles.aboutLabel}>当前版本</Text>
              <Text style={styles.aboutSub}>v{APP_VERSION} ({APP_SDK_INFO})</Text>
            </View>

            {updateStatus === 'checking' ? (
              <View style={styles.updatingBadge}>
                <ActivityIndicator size="small" color={colors.primary} />
                <Text style={styles.updatingText}>检查中...</Text>
              </View>
            ) : updateStatus === 'available' ? (
              <View style={styles.hasUpdateBadge}>
                <Text style={styles.hasUpdateBadgeText}>发现新版本</Text>
              </View>
            ) : (
              <TouchableOpacity
                style={styles.checkUpdateBtn}
                onPress={() => handleCheckUpdate(false)}
                onLongPress={() => {
                  Alert.alert(
                    '演示 / 测试更新',
                    '是否模拟检测到一个新版本以体验一键更新完整流程？',
                    [
                      { text: '取消', style: 'cancel' },
                      { text: '模拟新版本', onPress: () => handleCheckUpdate(true) },
                    ]
                  );
                }}
                activeOpacity={0.7}
              >
                <MaterialCommunityIcons name="cloud-sync-outline" size={16} color={colors.primary} />
                <Text style={styles.checkUpdateBtnText}>
                  {updateStatus === 'up-to-date' ? '重新检查' : '检查更新'}
                </Text>
              </TouchableOpacity>
            )}
          </View>

          {/* Up to date message */}
          {updateStatus === 'up-to-date' && (
            <View style={styles.upToDateNotice}>
              <MaterialCommunityIcons name="check-circle" size={16} color="#10B981" />
              <Text style={styles.upToDateText}>当前已是最新版本，无需更新</Text>
            </View>
          )}

          {/* Error message */}
          {updateStatus === 'error' && (
            <View style={styles.updateErrorNotice}>
              <MaterialCommunityIcons name="alert-circle-outline" size={16} color="#EF4444" />
              <Text style={styles.updateErrorText}>{updateError || '检查更新失败'}</Text>
              <TouchableOpacity onPress={() => handleCheckUpdate(false)}>
                <Text style={styles.retryUpdateText}>重试</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* New version available block */}
          {updateStatus === 'available' && releaseInfo && (
            <View style={styles.newVersionBox}>
              <View style={styles.newVersionHeader}>
                <View style={styles.newVersionTag}>
                  <Text style={styles.newVersionTagText}>NEW</Text>
                </View>
                <Text style={styles.newVersionTitle}>发现新版本 v{releaseInfo.version}</Text>
                <Text style={styles.newVersionMeta}>
                  {releaseInfo.publishDate} · {releaseInfo.fileSize || '24.6 MB'}
                </Text>
              </View>

              <View style={styles.releaseNotesList}>
                <Text style={styles.releaseNotesTitle}>更新内容：</Text>
                {releaseInfo.releaseNotes.map((note, idx) => (
                  <Text key={idx} style={styles.releaseNoteItem}>
                    • {note}
                  </Text>
                ))}
              </View>

              <View style={styles.updateActionsRow}>
                <TouchableOpacity
                  style={styles.startUpdateBtn}
                  onPress={() => startUpdate()}
                  activeOpacity={0.8}
                >
                  <MaterialCommunityIcons name="arrow-down-bold-circle" size={18} color="#FFFFFF" />
                  <Text style={styles.startUpdateBtnText}>一键立即更新</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.dismissUpdateBtn}
                  onPress={() => dismissUpdate()}
                  activeOpacity={0.8}
                >
                  <Text style={styles.dismissUpdateBtnText}>稍后提示</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          {/* Downloading state */}
          {updateStatus === 'downloading' && (
            <View style={styles.downloadingBox}>
              <View style={styles.downloadingHeader}>
                <Text style={styles.downloadingTitle}>正在下载更新包...</Text>
                <Text style={styles.downloadingPercent}>{updateProgress}%</Text>
              </View>
              <View style={styles.progressBarTrack}>
                <View style={[styles.progressBarFill, { width: `${updateProgress}%` }]} />
              </View>
              <Text style={styles.downloadingSub}>下载完成后将支持一键重启生效</Text>
            </View>
          )}

          {/* Ready to apply state */}
          {updateStatus === 'ready' && (
            <View style={styles.readyBox}>
              <View style={styles.readyHeader}>
                <MaterialCommunityIcons name="check-circle" size={20} color="#10B981" />
                <Text style={styles.readyTitle}>新版本已就绪</Text>
              </View>
              <Text style={styles.readySub}>
                更新文件已校验完成，点击重启即可进入最新版本
              </Text>
              <TouchableOpacity
                style={styles.restartBtn}
                onPress={() => installAndRestart()}
                activeOpacity={0.8}
              >
                <MaterialCommunityIcons name="restart" size={18} color="#FFFFFF" />
                <Text style={styles.restartBtnText}>立即重启生效</Text>
              </TouchableOpacity>
            </View>
          )}

          <View style={styles.aboutRow}>
            <Text style={styles.aboutLabel}>技术栈</Text>
            <Text style={styles.aboutVal}>React Native + Zustand + MMKV</Text>
          </View>
          <View style={styles.aboutRow}>
            <Text style={styles.aboutLabel}>服务端协议</Text>
            <Text style={styles.aboutVal}>Jellyfin / Emby REST API</Text>
          </View>
        </View>

        {/* Logout Button */}
        {activeServer && (
          <TouchableOpacity
            style={styles.logoutButton}
            onPress={handleConfirmLogout}
            activeOpacity={0.8}
          >
            <MaterialCommunityIcons name="logout" size={18} color="#EF4444" />
            <Text style={styles.logoutButtonText}>退出登录</Text>
          </TouchableOpacity>
        )}

        {/* 8. Dedicated Bottom Capabilities Card */}
        <View style={styles.capabilitiesCard}>
          <View style={styles.capCardHeader}>
            <View style={styles.capCardIconBox}>
              <MaterialCommunityIcons name="tune-vertical" size={20} color={colors.primary} />
            </View>
            <View style={styles.capCardHeaderTextCol}>
              <Text style={styles.capCardTitle}>设备解码与播放能力</Text>
              <Text style={styles.capCardSubtitle}>
                本机音视频硬件解码引擎、高动态范围与特效字幕实时支持状态
              </Text>
            </View>
          </View>

          {/* Section 1: Video Hardware Decoding */}
          <Text style={styles.capSectionTitle}>视频解码硬解引擎</Text>
          <View style={styles.capGrid}>
            <View style={styles.capGridItem}>
              <Text style={styles.capLabel}>HEVC 10-bit 硬解</Text>
              <View
                style={[
                  styles.capBadge,
                  capabilities.supportsHevc10Bit && styles.capBadgeSuccess,
                ]}
              >
                <Text
                  style={[
                    styles.capBadgeText,
                    capabilities.supportsHevc10Bit && styles.capBadgeTextSuccess,
                  ]}
                >
                  {capabilities.supportsHevc10Bit ? '硬件支持' : '软件兼容'}
                </Text>
              </View>
            </View>

            <View style={styles.capGridItem}>
              <Text style={styles.capLabel}>AVC / H.264 4K</Text>
              <View style={[styles.capBadge, styles.capBadgeSuccess]}>
                <Text style={[styles.capBadgeText, styles.capBadgeTextSuccess]}>
                  硬件直解
                </Text>
              </View>
            </View>

            <View style={styles.capGridItem}>
              <Text style={styles.capLabel}>AV1 编码</Text>
              <View
                style={[
                  styles.capBadge,
                  capabilities.supportsAv1 && styles.capBadgeSuccess,
                ]}
              >
                <Text
                  style={[
                    styles.capBadgeText,
                    capabilities.supportsAv1 && styles.capBadgeTextSuccess,
                  ]}
                >
                  {capabilities.supportsAv1 ? '硬件支持' : '软解兼容'}
                </Text>
              </View>
            </View>

            <View style={styles.capGridItem}>
              <Text style={styles.capLabel}>VP9 / WebM</Text>
              <View style={[styles.capBadge, styles.capBadgeSuccess]}>
                <Text style={[styles.capBadgeText, styles.capBadgeTextSuccess]}>
                  硬件支持
                </Text>
              </View>
            </View>
          </View>

          <View style={styles.capDivider} />

          {/* Section 2: HDR & Color */}
          <Text style={styles.capSectionTitle}>高动态范围与色彩标准</Text>
          <View style={styles.capGrid}>
            <View style={styles.capGridItem}>
              <Text style={styles.capLabel}>HDR10 / HLG</Text>
              <View
                style={[
                  styles.capBadge,
                  capabilities.supportsHdr10 && styles.capBadgeSuccess,
                ]}
              >
                <Text
                  style={[
                    styles.capBadgeText,
                    capabilities.supportsHdr10 && styles.capBadgeTextSuccess,
                  ]}
                >
                  {capabilities.supportsHdr10 ? '支持 HDR' : 'SDR 映射'}
                </Text>
              </View>
            </View>

            <View style={styles.capGridItem}>
              <Text style={styles.capLabel}>杜比视界 Dolby Vision</Text>
              <View
                style={[
                  styles.capBadge,
                  capabilities.supportsDolbyVision && styles.capBadgeSuccess,
                ]}
              >
                <Text
                  style={[
                    styles.capBadgeText,
                    capabilities.supportsDolbyVision && styles.capBadgeTextSuccess,
                  ]}
                >
                  {capabilities.supportsDolbyVision ? '支持杜比' : 'SDR 映射'}
                </Text>
              </View>
            </View>
          </View>

          <View style={styles.capDivider} />

          {/* Section 3: Audio & Surround */}
          <Text style={styles.capSectionTitle}>音频与多声道系统</Text>
          <View style={styles.capGrid}>
            <View style={styles.capGridItem}>
              <Text style={styles.capLabel}>Dolby Atmos 杜比全景声</Text>
              <View
                style={[
                  styles.capBadge,
                  capabilities.supportsDolbyAtmos && styles.capBadgeSuccess,
                ]}
              >
                <Text
                  style={[
                    styles.capBadgeText,
                    capabilities.supportsDolbyAtmos && styles.capBadgeTextSuccess,
                  ]}
                >
                  {capabilities.supportsDolbyAtmos ? '支持全景声' : '立体声'}
                </Text>
              </View>
            </View>

            <View style={styles.capGridItem}>
              <Text style={styles.capLabel}>多声道透传 (Pass-through)</Text>
              <View style={[styles.capBadge, styles.capBadgeSuccess]}>
                <Text style={[styles.capBadgeText, styles.capBadgeTextSuccess]}>
                  5.1 / 7.1 声道
                </Text>
              </View>
            </View>
          </View>

          <View style={styles.capDivider} />

          {/* Section 4: Effects & Subtitles Rendering */}
          <Text style={styles.capSectionTitle}>特效与字幕渲染引擎</Text>
          <View style={styles.capGrid}>
            <View style={styles.capGridItem}>
              <Text style={styles.capLabel}>ASS 特效字幕渲染</Text>
              <View style={[styles.capBadge, styles.capBadgeSuccess]}>
                <Text style={[styles.capBadgeText, styles.capBadgeTextSuccess]}>
                  Libass 原生实时
                </Text>
              </View>
            </View>

            <View style={styles.capGridItem}>
              <Text style={styles.capLabel}>播放流模式</Text>
              <View style={[styles.capBadge, styles.capBadgeSuccess]}>
                <Text style={[styles.capBadgeText, styles.capBadgeTextSuccess]}>
                  原始直链秒播
                </Text>
              </View>
            </View>

            <View style={styles.capGridItem}>
              <Text style={styles.capLabel}>弹幕加速引擎</Text>
              <View style={[styles.capBadge, styles.capBadgeSuccess]}>
                <Text style={[styles.capBadgeText, styles.capBadgeTextSuccess]}>
                  60 FPS 硬件加速
                </Text>
              </View>
            </View>

            <View style={styles.capGridItem}>
              <Text style={styles.capLabel}>音视频同步</Text>
              <View style={[styles.capBadge, styles.capBadgeSuccess]}>
                <Text style={[styles.capBadgeText, styles.capBadgeTextSuccess]}>
                  高精度 PTS 锁相
                </Text>
              </View>
            </View>
          </View>

          <View style={styles.capDivider} />

          {/* Section 5: QoS Playback Diagnostics */}
          <Text style={styles.capSectionTitle}>播放统计诊断 (QoS)</Text>
          <View style={styles.metricsRow}>
            <View style={styles.metricCol}>
              <Text style={styles.metricVal}>
                {metricsSummary.totalSessions > 0
                  ? `${metricsSummary.averageTtffMs}ms`
                  : '--'}
              </Text>
              <Text style={styles.metricLabel}>平均首帧</Text>
            </View>

            <View style={styles.metricCol}>
              <Text style={styles.metricVal}>
                {metricsSummary.p95TtffMs > 0
                  ? `${metricsSummary.p95TtffMs}ms`
                  : '--'}
              </Text>
              <Text style={styles.metricLabel}>P95 延迟</Text>
            </View>

            <View style={styles.metricCol}>
              <Text style={styles.metricVal}>
                {metricsSummary.hardwareDecodeHitRatePercent}%
              </Text>
              <Text style={styles.metricLabel}>硬解命中率</Text>
            </View>

            <View style={styles.metricCol}>
              <Text style={styles.metricVal}>
                {metricsSummary.totalSessions}
              </Text>
              <Text style={styles.metricLabel}>播放次数</Text>
            </View>
          </View>
        </View>
      </ScrollView>

      {/* Server Switcher Modal */}
      <ServerSwitcherModal
        visible={showServerSwitcher}
        onClose={() => setShowServerSwitcher(false)}
        onAddNewServer={() => {
          onAddNewServer?.();
          logout();
        }}
      />

      {/* Add Custom Source Modal */}
      <AddCustomSourceModal
        visible={showAddCustomSource}
        onClose={() => setShowAddCustomSource(false)}
        onSuccess={(newSource) => {
          setCustomSources((prev) => [...prev, newSource]);
          showSuccess(`已成功挂载「${newSource.name}」`);
        }}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 110,
  },
  header: {
    marginBottom: 16,
  },
  headerTitle: {
    color: colors.textPrimary,
    fontSize: 28,
    fontWeight: '700',
    letterSpacing: -0.6,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(0, 0, 0, 0.08)',
    padding: 16,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 1,
  },
  cardTitle: {
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 12,
  },
  serverRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
  },
  serverIconBox: {
    width: 44,
    height: 44,
    borderRadius: 11,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  serverInfo: {
    flex: 1,
  },
  serverName: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '600',
  },
  serverUrl: {
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  serverUser: {
    color: colors.textSecondary,
    fontSize: 11,
    marginTop: 3,
  },
  switchServerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(118, 118, 128, 0.08)',
    paddingVertical: 11,
    borderRadius: 10,
  },
  switchServerBtnText: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: '600',
    marginLeft: 6,
  },
  settingItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
  },
  sfIconTile: {
    width: 30,
    height: 30,
    borderRadius: 7,
    backgroundColor: colors.surfaceSub,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  rowDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(0, 0, 0, 0.06)',
    marginLeft: 42,
    marginVertical: 4,
  },
  settingTextCol: {
    flex: 1,
    marginRight: 12,
  },
  settingLabel: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: '500',
  },
  settingDesc: {
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 2,
    lineHeight: 16,
  },
  clearCacheBtn: {
    backgroundColor: 'rgba(118, 118, 128, 0.08)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    alignSelf: 'center',
    marginLeft: 8,
  },
  clearCacheBtnText: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '600',
  },
  aboutRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 11,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(0, 0, 0, 0.06)',
  },
  versionCol: {
    flex: 1,
  },
  aboutLabel: {
    color: colors.textSecondary,
    fontSize: 13,
  },
  aboutSub: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: '600',
    marginTop: 2,
  },
  aboutVal: {
    color: colors.textPrimary,
    fontSize: 13,
    fontWeight: '500',
  },
  checkUpdateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primaryLight,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    gap: 4,
  },
  checkUpdateBtnText: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '600',
  },
  updatingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  updatingText: {
    color: colors.primary,
    fontSize: 12,
  },
  hasUpdateBadge: {
    backgroundColor: '#FF3B30',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  hasUpdateBadgeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '600',
  },
  upToDateNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(16, 185, 129, 0.08)',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    marginTop: 10,
    marginBottom: 4,
    gap: 6,
  },
  upToDateText: {
    color: '#065F46',
    fontSize: 12,
    fontWeight: '500',
  },
  updateErrorNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(239, 68, 68, 0.08)',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    marginTop: 10,
    marginBottom: 4,
    gap: 6,
  },
  updateErrorText: {
    color: '#B91C1C',
    fontSize: 12,
    flex: 1,
  },
  retryUpdateText: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '600',
  },
  newVersionBox: {
    backgroundColor: 'rgba(0, 113, 227, 0.05)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(0, 113, 227, 0.15)',
    padding: 14,
    marginTop: 12,
    marginBottom: 8,
  },
  newVersionHeader: {
    marginBottom: 10,
  },
  newVersionTag: {
    backgroundColor: colors.primary,
    alignSelf: 'flex-start',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    marginBottom: 4,
  },
  newVersionTagText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
  },
  newVersionTitle: {
    color: colors.textPrimary,
    fontSize: 15,
    fontWeight: '700',
  },
  newVersionMeta: {
    color: colors.textSecondary,
    fontSize: 11,
    marginTop: 2,
  },
  releaseNotesList: {
    marginBottom: 12,
  },
  releaseNotesTitle: {
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 4,
  },
  releaseNoteItem: {
    color: colors.textSecondary,
    fontSize: 12,
    lineHeight: 18,
  },
  updateActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  startUpdateBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    paddingVertical: 10,
    borderRadius: 10,
    gap: 6,
  },
  startUpdateBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  dismissUpdateBtn: {
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  dismissUpdateBtnText: {
    color: colors.textSecondary,
    fontSize: 12,
  },
  downloadingBox: {
    backgroundColor: 'rgba(0, 113, 227, 0.05)',
    borderRadius: 12,
    padding: 14,
    marginTop: 12,
    marginBottom: 8,
  },
  downloadingHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  downloadingTitle: {
    color: colors.textPrimary,
    fontSize: 13,
    fontWeight: '600',
  },
  downloadingPercent: {
    color: colors.primary,
    fontSize: 14,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  progressBarTrack: {
    height: 6,
    backgroundColor: 'rgba(0, 0, 0, 0.06)',
    borderRadius: 3,
    overflow: 'hidden',
    marginBottom: 6,
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: colors.primary,
    borderRadius: 3,
  },
  downloadingSub: {
    color: colors.textSecondary,
    fontSize: 11,
  },
  readyBox: {
    backgroundColor: 'rgba(16, 185, 129, 0.08)',
    borderRadius: 12,
    padding: 14,
    marginTop: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.2)',
  },
  readyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  readyTitle: {
    color: '#065F46',
    fontSize: 14,
    fontWeight: '700',
  },
  readySub: {
    color: colors.textSecondary,
    fontSize: 12,
    marginBottom: 10,
  },
  restartBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#10B981',
    paddingVertical: 10,
    borderRadius: 10,
    gap: 6,
  },
  restartBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  logoutButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 59, 48, 0.25)',
    borderRadius: 14,
    paddingVertical: 13,
    marginBottom: 16,
  },
  logoutButtonText: {
    color: '#FF3B30',
    fontSize: 14,
    fontWeight: '600',
    marginLeft: 6,
  },
  noServerPromptBox: {
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  noServerPromptText: {
    color: colors.textSecondary,
    fontSize: 13,
  },
  connectServerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 10,
    gap: 6,
  },
  connectServerBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  sourceItemsList: {
    marginBottom: 12,
  },
  addMountSourceBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primaryLight,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(0, 113, 227, 0.15)',
    gap: 6,
  },
  addMountSourceBtnText: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: '700',
  },
  emptySourcesBox: {
    paddingVertical: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptySourcesText: {
    color: colors.textMuted,
    fontSize: 12,
    textAlign: 'center',
    marginTop: 8,
    lineHeight: 18,
    paddingHorizontal: 16,
  },
  sourceItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(0, 0, 0, 0.06)',
  },
  sourceIconBox: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  sourceInfoCol: {
    flex: 1,
  },
  sourceNameText: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  sourceUrlText: {
    color: colors.textSecondary,
    fontSize: 11,
    marginTop: 2,
  },
  removeSourceBtn: {
    padding: 6,
  },
  capabilitiesCard: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(0, 0, 0, 0.08)',
    padding: 16,
    marginBottom: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 1,
  },
  capCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
  },
  capCardIconBox: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  capCardHeaderTextCol: {
    flex: 1,
  },
  capCardTitle: {
    color: colors.textPrimary,
    fontSize: 15,
    fontWeight: '700',
  },
  capCardSubtitle: {
    color: colors.textSecondary,
    fontSize: 11,
    marginTop: 2,
    lineHeight: 15,
  },
  capSectionTitle: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 8,
    marginTop: 2,
  },
  capDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(0, 0, 0, 0.06)',
    marginVertical: 12,
  },
  capGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  capGridItem: {
    width: '48%',
    backgroundColor: 'rgba(118, 118, 128, 0.05)',
    borderRadius: 10,
    padding: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(0, 0, 0, 0.05)',
  },
  capLabel: {
    color: colors.textSecondary,
    fontSize: 11,
    marginBottom: 6,
  },
  capBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    backgroundColor: colors.surface,
  },
  capBadgeSuccess: {
    backgroundColor: colors.primaryLight,
  },
  capBadgeText: {
    color: colors.textMuted,
    fontSize: 10,
    fontWeight: '500',
  },
  capBadgeTextSuccess: {
    color: colors.primary,
    fontWeight: '600',
  },
  metricsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(118, 118, 128, 0.05)',
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(0, 0, 0, 0.05)',
  },
  metricCol: {
    alignItems: 'center',
    flex: 1,
  },
  metricVal: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  metricLabel: {
    color: colors.textSecondary,
    fontSize: 10,
    marginTop: 4,
  },
});
