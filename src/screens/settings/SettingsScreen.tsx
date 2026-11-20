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
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useAuthStore } from '../../stores/auth-store';
import { useNfoSettingsStore } from '../../services/storage/nfo-settings';
import { useSubtitleSettingsStore } from '../../services/storage/subtitle-settings';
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

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <StatusBar barStyle="dark-content" backgroundColor={colors.background} />
      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.headerTitle}>应用设置</Text>
        </View>

        {/* Server Card */}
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
                <Text style={styles.switchServerBtnText}>切换与管理服务器</Text>
              </TouchableOpacity>
            </>
          ) : (
            <View style={styles.noServerPromptBox}>
              <Text style={styles.noServerPromptText}>尚未连接 Emby 或 Jellyfin 服务器</Text>
              <TouchableOpacity
                style={styles.connectServerBtn}
                onPress={onOpenSourceCenter || (() => setShowServerSwitcher(true))}
                activeOpacity={0.8}
              >
                <MaterialCommunityIcons name="plus-circle" size={16} color="#FFFFFF" />
                <Text style={styles.connectServerBtnText}>连接媒体服务器</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>

        {/* Multi-Source Aggregation Management (Redesigned & Streamlined) */}
        <View style={styles.card}>
          <View style={styles.mountHeaderSection}>
            <Text style={styles.cardTitle}>存储与挂载源</Text>
            <Text style={styles.cardSubtitle}>
              支持 WebDAV、AList 及 115 网盘外部存储，无需下载直接播放。
            </Text>
          </View>

          {customSources.length === 0 ? (
            <View style={styles.emptySourcesBox}>
              <MaterialCommunityIcons
                name="folder-network-outline"
                size={28}
                color={colors.textMuted}
              />
              <Text style={styles.emptySourcesText}>
                暂未添加外部挂载源，可点击下方按钮配置 WebDAV 或 AList
              </Text>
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

          {/* Full-width clean Apple button inside the card (zero overflow) */}
          <TouchableOpacity
            style={styles.addMountSourceBtn}
            onPress={onOpenSourceCenter || (() => setShowAddCustomSource(true))}
            activeOpacity={0.8}
          >
            <MaterialCommunityIcons name="plus" size={17} color={colors.primary} />
            <Text style={styles.addMountSourceBtnText}>添加与管理挂载源</Text>
          </TouchableOpacity>
        </View>

        {/* NFO & Local Metadata Scraping Card */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>元数据与 NFO 刮削</Text>
          <Text style={styles.cardSubtitle}>
            针对 WebDAV 挂载与网盘，自动读取同级 .nfo 描述文件呈现影视海报与剧情。
          </Text>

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

        {/* Subtitles & Default Language Preference Card */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>字幕偏好与默认轨道</Text>
          <Text style={styles.cardSubtitle}>
            开启播放时自动匹配并选定最适合的字幕轨，避免繁琐手动切换。
          </Text>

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
                存在双语字幕时优先展示双语轨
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

        {/* Device Capabilities & Hardware Decoding Engine */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>播放策略与设备能力</Text>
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
              <Text style={styles.capLabel}>HDR10 / HLG 呈现</Text>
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
                  {capabilities.supportsHdr10 ? '高动态直通' : 'SDR 映射'}
                </Text>
              </View>
            </View>

            <View style={styles.capGridItem}>
              <Text style={styles.capLabel}>Dolby Vision 杜比视界</Text>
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
                  {capabilities.supportsDolbyVision ? 'XDR 原生呈现' : '兼容映射'}
                </Text>
              </View>
            </View>

            <View style={styles.capGridItem}>
              <Text style={styles.capLabel}>Dolby Atmos 音效</Text>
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
                  {capabilities.supportsDolbyAtmos ? '全景声透传' : '双声道混音'}
                </Text>
              </View>
            </View>
          </View>
        </View>

        {/* QoS Metrics Diagnostics Card */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>播放体验指标诊断 (QoS)</Text>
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
                {metricsSummary.totalSessions > 0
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
              <Text style={styles.metricLabel}>会话总数</Text>
            </View>
          </View>
        </View>

        {/* Preferences Section */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>连接与存储偏好</Text>

          <View style={styles.settingItem}>
            <View style={styles.sfIconTile}>
              <MaterialCommunityIcons name="flash" size={17} color={colors.primary} />
            </View>
            <View style={styles.settingTextCol}>
              <Text style={styles.settingLabel}>冷启动自动重连</Text>
              <Text style={styles.settingDesc}>
                启动应用时自动读取已持久化的凭据恢复登录 (&lt;500ms)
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

          {/* Cellular Warning Switch (Phase 4) */}
          <View style={styles.settingItem}>
            <View style={styles.sfIconTile}>
              <MaterialCommunityIcons name="signal-cellular-3" size={17} color={colors.primary} />
            </View>
            <View style={styles.settingTextCol}>
              <Text style={styles.settingLabel}>移动蜂窝播放提醒</Text>
              <Text style={styles.settingDesc}>
                在 4G/5G 蜂窝数据网络下起播视频前弹出流量消耗提醒
              </Text>
            </View>
            <Switch
              value={warnOnCellular}
              onValueChange={handleToggleWarnOnCellular}
              trackColor={{ false: 'rgba(120, 120, 128, 0.16)', true: colors.primary }}
              thumbColor={warnOnCellular ? '#FFFFFF' : '#F4F4F5'}
            />
          </View>

          <View style={styles.rowDivider} />

          {/* Clear Cache Button (Phase 4) */}
          <View style={styles.settingItem}>
            <View style={styles.sfIconTile}>
              <MaterialCommunityIcons name="broom" size={17} color={colors.primary} />
            </View>
            <View style={styles.settingTextCol}>
              <Text style={styles.settingLabel}>本地磁盘与图片缓存</Text>
              <Text style={styles.settingDesc}>
                清理海报墙、背景大图及临时离线缓存文件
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

        {/* About Section */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>关于应用</Text>
          <View style={styles.aboutRow}>
            <Text style={styles.aboutLabel}>版本</Text>
            <Text style={styles.aboutVal}>v{APP_VERSION} ({APP_SDK_INFO})</Text>
          </View>
          <View style={styles.aboutRow}>
            <Text style={styles.aboutLabel}>架构体系</Text>
            <Text style={styles.aboutVal}>React Native + Zustand + MMKV</Text>
          </View>
          <View style={styles.aboutRow}>
            <Text style={styles.aboutLabel}>服务端协议</Text>
            <Text style={styles.aboutVal}>Jellyfin / Emby REST API</Text>
          </View>
        </View>

        {/* Logout Button */}
        <TouchableOpacity
          style={styles.logoutButton}
          onPress={handleConfirmLogout}
          activeOpacity={0.8}
        >
          <MaterialCommunityIcons name="logout" size={18} color="#EF4444" />
          <Text style={styles.logoutButtonText}>退出登录</Text>
        </TouchableOpacity>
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
    marginBottom: 10,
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
    justifyContent: 'space-between',
    paddingVertical: 11,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(0, 0, 0, 0.06)',
  },
  aboutLabel: {
    color: colors.textSecondary,
    fontSize: 13,
  },
  aboutVal: {
    color: colors.textPrimary,
    fontSize: 13,
    fontWeight: '500',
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
    marginTop: 8,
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
  mountHeaderSection: {
    marginBottom: 10,
  },
  cardSubtitle: {
    color: colors.textSecondary,
    fontSize: 12,
    lineHeight: 16,
    marginTop: 2,
    marginBottom: 12,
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
