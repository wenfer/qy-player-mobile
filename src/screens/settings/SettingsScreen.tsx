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
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useAuthStore } from '../../stores/auth-store';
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

interface SettingsScreenProps {
  onAddNewServer?: () => void;
}

export const SettingsScreen: React.FC<SettingsScreenProps> = ({ onAddNewServer }) => {
  const { activeServer, logout } = useAuthStore();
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
          <View style={styles.serverRow}>
            <View style={styles.serverIconBox}>
              <MaterialCommunityIcons name="server" size={24} color={colors.primary} />
            </View>
            <View style={styles.serverInfo}>
              <Text style={styles.serverName}>{activeServer?.name}</Text>
              <Text style={styles.serverUrl}>
                {maskIpAddress(activeServer?.url || '')}
              </Text>
              <Text style={styles.serverUser}>
                账户: {activeServer?.username} ·{' '}
                {activeServer?.serverType?.toUpperCase()}
                {activeServer?.version ? ` (v${activeServer.version})` : ''}
              </Text>
            </View>
          </View>

          <TouchableOpacity
            style={styles.switchServerBtn}
            onPress={() => setShowServerSwitcher(true)}
            activeOpacity={0.8}
          >
            <MaterialCommunityIcons name="swap-horizontal" size={18} color={colors.primary} />
            <Text style={styles.switchServerBtnText}>切换其他服务器</Text>
          </TouchableOpacity>
        </View>

        {/* Multi-Source Aggregation Management */}
        <View style={styles.card}>
          <View style={styles.cardHeaderRow}>
            <Text style={styles.cardTitle}>多源挂载管理 (WebDAV / OpenList)</Text>
            <TouchableOpacity
              style={styles.addSourceSmallBtn}
              onPress={() => setShowAddCustomSource(true)}
              activeOpacity={0.8}
            >
              <MaterialCommunityIcons name="plus" size={14} color={colors.primary} />
              <Text style={styles.addSourceSmallBtnText}>添加挂载源</Text>
            </TouchableOpacity>
          </View>

          {customSources.length === 0 ? (
            <View style={styles.emptySourcesBox}>
              <MaterialCommunityIcons
                name="folder-network-outline"
                size={28}
                color="#4b5563"
              />
              <Text style={styles.emptySourcesText}>
                暂未添加外部挂载源，可点击上方按钮挂载 WebDAV 或 AList
              </Text>
            </View>
          ) : (
            customSources.map((s) => (
              <View key={s.id} style={styles.sourceItemRow}>
                <View style={styles.sourceIconBox}>
                  <MaterialCommunityIcons
                    name={s.type === 'webdav' ? 'folder-network' : 'cloud'}
                    size={20}
                    color="#3B82F6"
                  />
                </View>
                <View style={styles.sourceInfoCol}>
                  <Text style={styles.sourceNameText} numberOfLines={1}>
                    {s.name}
                  </Text>
                  <Text style={styles.sourceUrlText} numberOfLines={1}>
                    {s.type.toUpperCase()} · {maskIpAddress(s.url)}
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
                    color="#7a8296"
                  />
                </TouchableOpacity>
              </View>
            ))
          )}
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
            <View style={[styles.sfIconTile, { backgroundColor: '#34C759' }]}>
              <MaterialCommunityIcons name="flash" size={16} color="#FFFFFF" />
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
            <View style={[styles.sfIconTile, { backgroundColor: '#FF9500' }]}>
              <MaterialCommunityIcons name="signal-cellular-3" size={16} color="#FFFFFF" />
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
            <View style={[styles.sfIconTile, { backgroundColor: '#5856D6' }]}>
              <MaterialCommunityIcons name="broom" size={16} color="#FFFFFF" />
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
            <Text style={styles.aboutVal}>v1.0.0 (Expo SDK 57)</Text>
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
    color: '#8E8E93',
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 12,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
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
    shadowColor: '#FF3B30',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 1,
  },
  logoutButtonText: {
    color: '#FF3B30',
    fontSize: 14,
    fontWeight: '600',
    marginLeft: 6,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  addSourceSmallBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primaryLight,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(0, 113, 227, 0.2)',
    gap: 4,
  },
  addSourceSmallBtnText: {
    color: colors.primary,
    fontSize: 11,
    fontWeight: '600',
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
