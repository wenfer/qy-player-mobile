import React, { useState, useMemo, useRef } from 'react';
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
  useAudioSettingsStore,
  AudioLanguagePreference,
  BassBoostLevel,
} from '../../services/storage/audio-settings';
import {
  usePlaybackSettingsStore,
  SmartVersionPreference,
} from '../../services/storage/playback-settings';
import {
  useLibraryLayoutStore,
  PosterGridColumns,
} from '../../services/storage/library-layout-store';
import { useDownloadStore, formatBytes, DownloadItem } from '../../services/storage/download-store';
import { useLocalMediaStore } from '../../services/storage/local-media-store';
import { useWatchHistoryStore } from '../../services/storage/watch-history-store';
import { usePlaylistStore } from '../../services/storage/playlist-store';
import { LocalMediaModal } from '../../components/media/LocalMediaModal';
import { LocalVideoFile, formatFileSize } from '../../services/playback/local-video-helper';
import {
  AuthStorageService,
  CustomSourceStorageService,
} from '../../services/storage/storage-service';
import { useCustomSources } from '../../services/storage/use-custom-sources';
import { CustomSourceConfig } from '../../services/storage/types';
import { maskIpAddress } from '../../services/api/url-helper';
import { networkService } from '../../services/network/network-service';
import { PlaybackStrategyEngine } from '../../services/playback/playback-strategy';
import { playbackMetrics } from '../../services/metrics/playback-metrics';
import { mediaSourceManager } from '../../services/media-source/media-source-manager';
import { ServerSwitcherModal } from '../../components/auth/ServerSwitcherModal';
import { AddCustomSourceModal } from '../../components/media-source/AddCustomSourceModal';
import { DownloadCenterModal } from '../../components/media/DownloadCenterModal';
import { KeyboardShortcutsModal } from '../../components/player/KeyboardShortcutsModal';
import {
  SelectDropdownModal,
  SelectDropdownOption,
} from '../../components/common/SelectDropdownModal';
import { useToast } from '../../components/common/Toast';
import { ThemeColors, ThemeMode, useAppTheme } from '../../theme';
import { BRAND_ASSETS } from '../../theme/brand-assets';
import { APP_VERSION, APP_SDK_INFO } from '../../core/constants/version';
import { LicenseSection } from '../../components/license/LicenseSection';
import { useLicenseStore } from '../../stores/license-store';

import { SETTINGS_TABS, SettingsTabKey } from './settings-tabs';
export { SETTINGS_TABS, SettingsTabKey };

interface SettingsScreenProps {
  onAddNewServer?: () => void;
  onOpenSourceCenter?: (options?: {
    initialTab?: 'sources' | 'add' | 'nfo';
    editCustomSourceId?: string;
  }) => void;
  onPlayOffline?: (item: DownloadItem) => void;
  onPlayLocalVideo?: (video: LocalVideoFile) => void;
}

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
  onAddNewServer,
  onOpenSourceCenter,
  onPlayOffline,
  onPlayLocalVideo,
}) => {
  const { colors, isDark, themeMode, setThemeMode } = useAppTheme();
  const styles = React.useMemo(() => createStyles(colors), [colors]);
  const [activeTab, setActiveTab] = useState<SettingsTabKey>('sources');
  const scrollRef = useRef<ScrollView | null>(null);

  const handleSelectTab = (tab: SettingsTabKey) => {
    setActiveTab(tab);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  };

  const { activeServer, logout } = useAuthStore();
  const licenseStatus = useLicenseStore((s) => s.status);
  const {
    enableNfoScraping,
    preferNfoPoster,
    setEnableNfoScraping,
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
  const {
    preferAudioLanguage,
    spatialAudio,
    bassBoost,
    audioPassThrough,
    setPreferAudioLanguage,
    setSpatialAudio,
    setBassBoost,
    setAudioPassThrough,
  } = useAudioSettingsStore();
  const { smartVersionPreference, setSmartVersionPreference } = usePlaybackSettingsStore();
  const {
    posterColumns,
    setPosterColumns,
    showResolutionBadge,
    setShowResolutionBadge,
    showRatingBadge,
    setShowRatingBadge,
    showYear,
    setShowYear,
    resetLayoutSettings,
  } = useLibraryLayoutStore();

  const [showLocalMediaModal, setShowLocalMediaModal] = useState(false);
  const [showDownloadCenter, setShowDownloadCenter] = useState(false);
  const [showKeyboardShortcuts, setShowKeyboardShortcuts] = useState(false);
  const [activeDropdown, setActiveDropdown] = useState<
    null | 'version' | 'audioLang' | 'bassBoost' | 'theme' | 'columns'
  >(null);

  const versionOptions: readonly SelectDropdownOption<SmartVersionPreference>[] = [
    { value: 'quality', label: '画质优先' },
    { value: 'speed', label: '低延迟优先' },
    { value: 'balanced', label: '均衡' },
  ];
  const audioLangOptions: readonly SelectDropdownOption<AudioLanguagePreference>[] = [
    { value: 'auto', label: '自动' },
    { value: 'chi', label: '中文' },
    { value: 'eng', label: '英语' },
    { value: 'jpn', label: '日语' },
    { value: 'kor', label: '韩语' },
  ];
  const bassBoostOptions: readonly SelectDropdownOption<BassBoostLevel>[] = [
    { value: 'off', label: '关闭' },
    { value: 'mild', label: '+3 dB' },
    { value: 'heavy', label: '+6 dB' },
  ];
  const themeOptions: readonly SelectDropdownOption<ThemeMode>[] = [
    { value: 'system', label: '跟随系统', icon: 'theme-light-dark' },
    { value: 'light', label: '浅色', icon: 'white-balance-sunny' },
    { value: 'dark', label: '深色', icon: 'weather-night' },
  ];
  const columnOptions: readonly SelectDropdownOption<PosterGridColumns>[] = [
    { value: 2, label: '2 列' },
    { value: 3, label: '3 列' },
    { value: 4, label: '4 列' },
  ];

  const getOptionLabel = <T extends string | number>(
    opts: readonly SelectDropdownOption<T>[],
    val: T
  ) => opts.find((o) => o.value === val)?.label || String(val);

  // Storage and analytics store connections
  const downloadItems = useDownloadStore((s) => s.items);
  const totalDownloadedBytes = useDownloadStore((s) => s.getTotalDownloadedBytes());
  const completedDownloadsCount = downloadItems.filter((i) => i.status === 'completed').length;

  const localVideos = useLocalMediaStore((s) => s.items);
  const totalLocalBytes = localVideos.reduce((acc, it) => acc + (it.size || 0), 0);

  const watchHistoryRecords = useWatchHistoryStore((s) => s.records);
  const playlists = usePlaylistStore((s) => s.playlists);

  const handleClearHistory = () => {
    Alert.alert('清空观看历史', '确定要删除所有历史播放进度与记录吗？', [
      { text: '取消', style: 'cancel' },
      {
        text: '确定清空',
        style: 'destructive',
        onPress: () => {
          useWatchHistoryStore.getState().clearAll();
          showSuccess('已清空观看历史');
        },
      },
    ]);
  };
  const { showSuccess } = useToast();

  const [autoReconnect, setAutoReconnect] = useState(
    AuthStorageService.getAutoReconnect()
  );
  const [warnOnCellular, setWarnOnCellular] = useState(
    networkService.isWarnOnCellularEnabled()
  );
  const [showServerSwitcher, setShowServerSwitcher] = useState(false);
  const customSources = useCustomSources();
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
          showSuccess(`已移除挂载源「${source.name}」`);
        },
      },
    ]);
  };

  const handleToggleAutoReconnect = (val: boolean) => {
    setAutoReconnect(val);
    AuthStorageService.setAutoReconnect(val);
    showSuccess(val ? '已开启自动重连' : '已关闭自动重连');
  };

  const handleToggleWarnOnCellular = (val: boolean) => {
    setWarnOnCellular(val);
    networkService.setWarnOnCellular(val);
    showSuccess(val ? '已开启流量提醒' : '已关闭流量提醒');
  };

  const handleClearCache = async () => {
    try {
      await Image.clearMemoryCache();
      await Image.clearDiskCache();
      showSuccess('已清理缓存');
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
      <StatusBar
        barStyle={isDark ? 'light-content' : 'dark-content'}
        backgroundColor={colors.background}
      />

      {/* Pinned Header & Segmented Tab Bar */}
      <View style={styles.pinnedTopContainer}>
        <View style={styles.header}>
          <Text style={styles.headerTitle}>设置</Text>
          <Text style={styles.headerVersionTag}>v{APP_VERSION}</Text>
        </View>

        <View style={styles.tabBarContainer}>
          {SETTINGS_TABS.map((tab) => {
            const isSelected = activeTab === tab.key;
            return (
              <TouchableOpacity
                key={tab.key}
                style={[styles.tabPill, isSelected && styles.tabPillActive]}
                onPress={() => handleSelectTab(tab.key)}
                activeOpacity={0.75}
                accessibilityRole="tab"
                accessibilityState={{ selected: isSelected }}
              >
                <MaterialCommunityIcons
                  name={tab.icon as any}
                  size={15}
                  color={isSelected ? colors.primary : colors.textSecondary}
                />
                <Text
                  style={[styles.tabPillText, isSelected && styles.tabPillTextActive]}
                  numberOfLines={1}
                >
                  {tab.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {activeTab === 'sources' && (
          <>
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
                    {activeServer.username} ·{' '}
                    {activeServer.serverType?.toUpperCase()}
                    {activeServer.version ? ` v${activeServer.version}` : ''}
                  </Text>
                </View>
              </View>

              <TouchableOpacity
                style={styles.switchServerBtn}
                onPress={onOpenSourceCenter ? () => onOpenSourceCenter({ initialTab: 'sources' }) : () => setShowServerSwitcher(true)}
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
                onPress={onOpenSourceCenter ? () => onOpenSourceCenter({ initialTab: 'add' }) : () => setShowServerSwitcher(true)}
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
                  {onOpenSourceCenter && (
                    <TouchableOpacity
                      style={styles.removeSourceBtn}
                      onPress={() => onOpenSourceCenter({ editCustomSourceId: s.id })}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      accessibilityLabel="编辑挂载源"
                    >
                      <MaterialCommunityIcons
                        name="pencil-outline"
                        size={18}
                        color={colors.primary}
                      />
                    </TouchableOpacity>
                  )}
                  <TouchableOpacity
                    style={styles.removeSourceBtn}
                    onPress={() => handleRemoveCustomSource(s)}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    accessibilityLabel="移除挂载源"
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
            onPress={onOpenSourceCenter ? () => onOpenSourceCenter({ initialTab: 'add' }) : () => setShowAddCustomSource(true)}
            activeOpacity={0.8}
          >
            <MaterialCommunityIcons name="plus" size={17} color={colors.primary} />
            <Text style={styles.addMountSourceBtnText}>添加挂载</Text>
          </TouchableOpacity>
        </View>
          </>
        )}

        {activeTab === 'playback' && (
          <>
            {/* 3. Playback & Network Card */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>播放与网络</Text>

          <View style={styles.settingItem}>
            <View style={styles.sfIconTile}>
              <MaterialCommunityIcons name="flash" size={17} color={colors.primary} />
            </View>
            <View style={styles.settingTextCol}>
              <Text style={styles.settingLabel}>启动自动重连</Text>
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
              <Text style={styles.settingLabel}>移动网络提醒</Text>
            </View>
            <Switch
              value={warnOnCellular}
              onValueChange={handleToggleWarnOnCellular}
              trackColor={{ false: 'rgba(120, 120, 128, 0.16)', true: colors.primary }}
              thumbColor={warnOnCellular ? '#FFFFFF' : '#F4F4F5'}
            />
          </View>

          <View style={styles.rowDivider} />

          {/* Smart Version Selection Preference (Dropdown) */}
          <TouchableOpacity
            style={styles.settingItem}
            onPress={() => setActiveDropdown('version')}
            activeOpacity={0.75}
          >
            <View style={styles.sfIconTile}>
              <MaterialCommunityIcons name="layers-search-outline" size={17} color={colors.primary} />
            </View>
            <View style={styles.settingTextCol}>
              <Text style={styles.settingLabel}>多版本偏好</Text>
            </View>
            <View style={styles.dropdownPill}>
              <Text style={styles.dropdownPillText}>
                {getOptionLabel(versionOptions, smartVersionPreference)}
              </Text>
              <MaterialCommunityIcons name="chevron-down" size={15} color={colors.textSecondary} />
            </View>
          </TouchableOpacity>

          <View style={styles.rowDivider} />

          {/* Hardware Keyboard & Remote Shortcuts Guide */}
          <TouchableOpacity
            style={styles.settingItem}
            onPress={() => setShowKeyboardShortcuts(true)}
            activeOpacity={0.75}
          >
            <View style={styles.sfIconTile}>
              <MaterialCommunityIcons name="keyboard-outline" size={17} color={colors.primary} />
            </View>
            <View style={styles.settingTextCol}>
              <Text style={styles.settingLabel}>快捷键与遥控器</Text>
            </View>
            <MaterialCommunityIcons name="chevron-right" size={20} color={colors.textSecondary} />
          </TouchableOpacity>
        </View>

        {/* 4. Subtitles & Audio Preferences Card */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>字幕与音轨</Text>

          <View style={styles.settingItem}>
            <View style={styles.sfIconTile}>
              <MaterialCommunityIcons name="subtitles-outline" size={17} color={colors.primary} />
            </View>
            <View style={styles.settingTextCol}>
              <Text style={styles.settingLabel}>自动加载字幕</Text>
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
              <Text style={styles.settingLabel}>优先中文字幕</Text>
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
              <Text style={styles.settingLabel}>优先双语字幕</Text>
            </View>
            <Switch
              value={preferBilingual}
              onValueChange={setPreferBilingual}
              disabled={!autoLoadSubtitles}
              trackColor={{ false: '#E5E7EB', true: colors.primary }}
              thumbColor={Platform.OS === 'android' ? '#FFFFFF' : undefined}
            />
          </View>

          <View style={styles.rowDivider} />

          {/* Prefer Audio Language (Dropdown) */}
          <TouchableOpacity
            style={styles.settingItem}
            onPress={() => setActiveDropdown('audioLang')}
            activeOpacity={0.75}
          >
            <View style={styles.sfIconTile}>
              <MaterialCommunityIcons name="volume-high" size={17} color={colors.primary} />
            </View>
            <View style={styles.settingTextCol}>
              <Text style={styles.settingLabel}>首选音轨语言</Text>
            </View>
            <View style={styles.dropdownPill}>
              <Text style={styles.dropdownPillText}>
                {getOptionLabel(audioLangOptions, preferAudioLanguage || 'auto')}
              </Text>
              <MaterialCommunityIcons name="chevron-down" size={15} color={colors.textSecondary} />
            </View>
          </TouchableOpacity>

          <View style={styles.rowDivider} />

          {/* Spatial Audio Virtualizer */}
          <View style={styles.settingItem}>
            <View style={styles.sfIconTile}>
              <MaterialCommunityIcons name="surround-sound" size={17} color={colors.primary} />
            </View>
            <View style={styles.settingTextCol}>
              <Text style={styles.settingLabel}>空间音频</Text>
              <Text style={styles.settingDesc}>耳机模拟环绕声场</Text>
            </View>
            <Switch
              value={spatialAudio}
              onValueChange={setSpatialAudio}
              trackColor={{ false: 'rgba(120, 120, 128, 0.16)', true: colors.primary }}
              thumbColor={spatialAudio ? '#FFFFFF' : '#F4F4F5'}
            />
          </View>

          <View style={styles.rowDivider} />

          {/* Bass Boost (Dropdown) */}
          <TouchableOpacity
            style={styles.settingItem}
            onPress={() => setActiveDropdown('bassBoost')}
            activeOpacity={0.75}
          >
            <View style={styles.sfIconTile}>
              <MaterialCommunityIcons name="speaker" size={17} color={colors.primary} />
            </View>
            <View style={styles.settingTextCol}>
              <Text style={styles.settingLabel}>重低音增强</Text>
            </View>
            <View style={styles.dropdownPill}>
              <Text style={styles.dropdownPillText}>
                {getOptionLabel(bassBoostOptions, bassBoost)}
              </Text>
              <MaterialCommunityIcons name="chevron-down" size={15} color={colors.textSecondary} />
            </View>
          </TouchableOpacity>

          <View style={styles.rowDivider} />

          {/* Audio Pass-Through */}
          <View style={styles.settingItem}>
            <View style={styles.sfIconTile}>
              <MaterialCommunityIcons name="audio-video" size={17} color={colors.primary} />
            </View>
            <View style={styles.settingTextCol}>
              <Text style={styles.settingLabel}>音频源码直通</Text>
              <Text style={styles.settingDesc}>HDMI / 外置功放解码</Text>
            </View>
            <Switch
              value={audioPassThrough}
              onValueChange={setAudioPassThrough}
              trackColor={{ false: 'rgba(120, 120, 128, 0.16)', true: colors.primary }}
              thumbColor={audioPassThrough ? '#FFFFFF' : '#F4F4F5'}
            />
          </View>
        </View>
          </>
        )}

        {activeTab === 'library' && (
          <>
            {/* 5. Scraping & Metadata Card */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>本地 NFO</Text>

          <View style={styles.settingItem}>
            <View style={styles.sfIconTile}>
              <MaterialCommunityIcons name="file-document-outline" size={17} color={colors.primary} />
            </View>
            <View style={styles.settingTextCol}>
              <Text style={styles.settingLabel}>读取本地 NFO</Text>
              <Text style={styles.settingDesc}>
                解析同级 .nfo 简介与年份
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
              <MaterialCommunityIcons name="image-outline" size={17} color={colors.primary} />
            </View>
            <View style={styles.settingTextCol}>
              <Text style={styles.settingLabel}>使用 NFO 海报</Text>
              <Text style={styles.settingDesc}>
                匹配同级 poster / fanart 图片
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

        {/* 6. 外观与片库显示 Card */}
        <View style={styles.card}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
            <Text style={[styles.cardTitle, { marginBottom: 0 }]}>外观与片库显示</Text>
            <TouchableOpacity
              onPress={() => {
                resetLayoutSettings();
                showSuccess('已恢复默认海报排版');
              }}
              activeOpacity={0.7}
              style={{ paddingVertical: 2, paddingHorizontal: 6 }}
            >
              <Text style={{ fontSize: 12, color: colors.primary, fontWeight: '500' }}>恢复默认</Text>
            </TouchableOpacity>
          </View>

          {/* 外观主题 (Dropdown) */}
          <TouchableOpacity
            style={styles.settingItem}
            onPress={() => setActiveDropdown('theme')}
            activeOpacity={0.75}
          >
            <View style={styles.sfIconTile}>
              <MaterialCommunityIcons name="theme-light-dark" size={17} color={colors.primary} />
            </View>
            <View style={styles.settingTextCol}>
              <Text style={styles.settingLabel}>外观主题</Text>
            </View>
            <View style={styles.dropdownPill}>
              <Text style={styles.dropdownPillText}>
                {getOptionLabel(themeOptions, themeMode)}
              </Text>
              <MaterialCommunityIcons name="chevron-down" size={15} color={colors.textSecondary} />
            </View>
          </TouchableOpacity>

          <View style={styles.rowDivider} />

          {/* 海报列数 (Dropdown) */}
          <TouchableOpacity
            style={styles.settingItem}
            onPress={() => setActiveDropdown('columns')}
            activeOpacity={0.75}
          >
            <View style={styles.sfIconTile}>
              <MaterialCommunityIcons name="view-grid-outline" size={17} color={colors.primary} />
            </View>
            <View style={styles.settingTextCol}>
              <Text style={styles.settingLabel}>海报列数</Text>
            </View>
            <View style={styles.dropdownPill}>
              <Text style={styles.dropdownPillText}>
                {getOptionLabel(columnOptions, posterColumns)}
              </Text>
              <MaterialCommunityIcons name="chevron-down" size={15} color={colors.textSecondary} />
            </View>
          </TouchableOpacity>

          <View style={styles.rowDivider} />

          {/* 显示画质分辨率角标 */}
          <View style={styles.settingItem}>
            <View style={styles.sfIconTile}>
              <MaterialCommunityIcons name="high-definition" size={17} color={colors.primary} />
            </View>
            <View style={styles.settingTextCol}>
              <Text style={styles.settingLabel}>分辨率角标</Text>
            </View>
            <Switch
              value={showResolutionBadge}
              onValueChange={setShowResolutionBadge}
              trackColor={{ false: '#E5E7EB', true: colors.primary }}
              thumbColor={Platform.OS === 'android' ? '#FFFFFF' : undefined}
            />
          </View>

          <View style={styles.rowDivider} />

          {/* 显示社区评分星级 */}
          <View style={styles.settingItem}>
            <View style={styles.sfIconTile}>
              <MaterialCommunityIcons name="star-outline" size={17} color="#F59E0B" />
            </View>
            <View style={styles.settingTextCol}>
              <Text style={styles.settingLabel}>评分角标</Text>
            </View>
            <Switch
              value={showRatingBadge}
              onValueChange={setShowRatingBadge}
              trackColor={{ false: '#E5E7EB', true: colors.primary }}
              thumbColor={Platform.OS === 'android' ? '#FFFFFF' : undefined}
            />
          </View>

          <View style={styles.rowDivider} />

          {/* 显示上映年份 */}
          <View style={styles.settingItem}>
            <View style={styles.sfIconTile}>
              <MaterialCommunityIcons name="calendar-outline" size={17} color="#10B981" />
            </View>
            <View style={styles.settingTextCol}>
              <Text style={styles.settingLabel}>上映年份</Text>
            </View>
            <Switch
              value={showYear}
              onValueChange={setShowYear}
              trackColor={{ false: '#E5E7EB', true: colors.primary }}
              thumbColor={Platform.OS === 'android' ? '#FFFFFF' : undefined}
            />
          </View>
        </View>
          </>
        )}

        {activeTab === 'sources' && (
          <>
            {/* 7. Storage & Cache Card */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>存储与缓存</Text>

          {/* 4-Grid Storage Dashboard */}
          <View style={styles.storageDashboardGrid}>
            <TouchableOpacity
              style={styles.storageStatTile}
              onPress={() => setShowDownloadCenter(true)}
              activeOpacity={0.75}
            >
              <View style={styles.storageStatTop}>
                <MaterialCommunityIcons name="download-circle-outline" size={20} color={colors.primary} />
                <Text style={styles.storageStatLabel}>离线下载</Text>
              </View>
              <Text style={styles.storageStatVal}>{formatBytes(totalDownloadedBytes)}</Text>
              <Text style={styles.storageStatSub}>{completedDownloadsCount} 部</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.storageStatTile}
              onPress={() => setShowLocalMediaModal(true)}
              activeOpacity={0.75}
            >
              <View style={styles.storageStatTop}>
                <MaterialCommunityIcons name="file-video-outline" size={20} color="#10B981" />
                <Text style={styles.storageStatLabel}>本地视频</Text>
              </View>
              <Text style={styles.storageStatVal}>{formatFileSize(totalLocalBytes)}</Text>
              <Text style={styles.storageStatSub}>{localVideos.length} 部</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.storageStatTile}
              onPress={handleClearHistory}
              activeOpacity={0.75}
            >
              <View style={styles.storageStatTop}>
                <MaterialCommunityIcons name="history" size={20} color="#F59E0B" />
                <Text style={styles.storageStatLabel}>观看历史</Text>
              </View>
              <Text style={styles.storageStatVal}>{watchHistoryRecords.length}</Text>
              <Text style={styles.storageStatSub}>条记录</Text>
            </TouchableOpacity>

            <View style={styles.storageStatTile}>
              <View style={styles.storageStatTop}>
                <MaterialCommunityIcons name="playlist-play" size={20} color="#8B5CF6" />
                <Text style={styles.storageStatLabel}>片单</Text>
              </View>
              <Text style={styles.storageStatVal}>{playlists.length}</Text>
              <Text style={styles.storageStatSub}>个</Text>
            </View>
          </View>

          <View style={styles.rowDivider} />

          <View style={styles.settingItem}>
            <View style={styles.sfIconTile}>
              <MaterialCommunityIcons name="broom" size={17} color={colors.primary} />
            </View>
            <View style={styles.settingTextCol}>
              <Text style={styles.settingLabel}>图片与临时缓存</Text>
              <Text style={styles.settingDesc}>释放缩略图磁盘空间</Text>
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
          </>
        )}

        {activeTab === 'about' && (
          <>
            <LicenseSection />

            {/* 7. About Card */}
        <View style={styles.card}>
          <View style={styles.aboutBrandHeader}>
            <Image
              source={isDark ? BRAND_ASSETS.logoHorizontal.dark : BRAND_ASSETS.logoHorizontal.light}
              style={styles.aboutBrandLogo}
              contentFit="contain"
            />
          </View>
          <Text style={styles.cardTitle}>关于</Text>

          <View style={styles.aboutRow}>
            <Text style={styles.aboutLabel}>授权状态</Text>
            <Text style={styles.aboutVal}>
              {licenseStatus.isPro ? 'Pro 已解锁' : '免费基础版'}
            </Text>
          </View>

          <View style={styles.aboutRow}>
            <Text style={styles.aboutLabel}>当前版本</Text>
            <Text style={styles.aboutVal}>v{APP_VERSION} ({APP_SDK_INFO})</Text>
          </View>

          <View style={styles.aboutRow}>
            <Text style={styles.aboutLabel}>支持协议</Text>
            <Text style={styles.aboutVal}>Jellyfin / Emby / WebDAV / AList</Text>
          </View>
        </View>
          </>
        )}

        {activeTab === 'sources' && activeServer && (
          <TouchableOpacity
            style={styles.logoutButton}
            onPress={handleConfirmLogout}
            activeOpacity={0.8}
          >
            <MaterialCommunityIcons name="logout" size={18} color="#EF4444" />
            <Text style={styles.logoutButtonText}>退出登录</Text>
          </TouchableOpacity>
        )}

        {activeTab === 'about' && (
          <>
            {/* 8. Dedicated Bottom Capabilities Card */}
        <View style={styles.capabilitiesCard}>
          <View style={styles.capCardHeader}>
            <View style={styles.capCardIconBox}>
              <MaterialCommunityIcons name="tune-vertical" size={20} color={colors.primary} />
            </View>
            <View style={styles.capCardHeaderTextCol}>
              <Text style={styles.capCardTitle}>设备解码能力</Text>
            </View>
          </View>

          {/* Section 1: Video Hardware Decoding */}
          <Text style={styles.capSectionTitle}>视频解码</Text>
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
          <Text style={styles.capSectionTitle}>音频系统</Text>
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
              <Text style={styles.capLabel}>多声道透传</Text>
              <View style={[styles.capBadge, styles.capBadgeSuccess]}>
                <Text style={[styles.capBadgeText, styles.capBadgeTextSuccess]}>
                  5.1 / 7.1
                </Text>
              </View>
            </View>
          </View>

          <View style={styles.capDivider} />

          {/* Section 5: QoS Playback Diagnostics */}
          <Text style={styles.capSectionTitle}>播放统计 (QoS)</Text>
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
          </>
        )}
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
          showSuccess(`已成功挂载「${newSource.name}」`);
        }}
      />

      {/* Local Media Import & Library Modal */}
      <LocalMediaModal
        visible={showLocalMediaModal}
        onClose={() => setShowLocalMediaModal(false)}
        onPlayLocalVideo={onPlayLocalVideo || (() => {})}
      />

      {/* Download Center Modal */}
      <DownloadCenterModal
        visible={showDownloadCenter}
        onClose={() => setShowDownloadCenter(false)}
        onPlayOffline={onPlayOffline}
      />

      {/* Hardware Keyboard & Remote Shortcuts Modal */}
      <KeyboardShortcutsModal
        visible={showKeyboardShortcuts}
        onClose={() => setShowKeyboardShortcuts(false)}
      />

      {/* Dropdown Picker Modals */}
      <SelectDropdownModal
        visible={activeDropdown === 'version'}
        title="多版本偏好"
        options={versionOptions}
        selectedValue={smartVersionPreference}
        onSelect={(val) => setSmartVersionPreference(val)}
        onClose={() => setActiveDropdown(null)}
      />
      <SelectDropdownModal
        visible={activeDropdown === 'audioLang'}
        title="首选音轨语言"
        options={audioLangOptions}
        selectedValue={preferAudioLanguage || 'auto'}
        onSelect={(val) => {
          setPreferAudioLanguage(val);
          showSuccess(`首选音轨已设为: ${getOptionLabel(audioLangOptions, val)}`);
        }}
        onClose={() => setActiveDropdown(null)}
      />
      <SelectDropdownModal
        visible={activeDropdown === 'bassBoost'}
        title="重低音增强"
        options={bassBoostOptions}
        selectedValue={bassBoost}
        onSelect={(val) => setBassBoost(val)}
        onClose={() => setActiveDropdown(null)}
      />
      <SelectDropdownModal
        visible={activeDropdown === 'theme'}
        title="外观主题"
        options={themeOptions}
        selectedValue={themeMode}
        onSelect={(val) => {
          setThemeMode(val);
          showSuccess(`已切换至「${getOptionLabel(themeOptions, val)}」`);
        }}
        onClose={() => setActiveDropdown(null)}
      />
      <SelectDropdownModal
        visible={activeDropdown === 'columns'}
        title="海报列数"
        options={columnOptions}
        selectedValue={posterColumns}
        onSelect={(val) => setPosterColumns(val)}
        onClose={() => setActiveDropdown(null)}
      />
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  pinnedTopContainer: {
    paddingHorizontal: 18,
    paddingTop: 4,
    paddingBottom: 8,
    backgroundColor: colors.background,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  scrollContent: {
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 100,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  headerTitle: {
    color: colors.textPrimary,
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  headerVersionTag: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '500',
  },
  tabBarContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(118, 118, 128, 0.1)',
    borderRadius: 12,
    padding: 3,
    gap: 3,
  },
  tabPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 7.5,
    paddingHorizontal: 4,
    borderRadius: 9.5,
    gap: 4,
    position: 'relative',
  },
  tabPillActive: {
    backgroundColor: colors.surface,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
    elevation: 2,
  },
  tabPillText: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  tabPillTextActive: {
    color: colors.primary,
    fontWeight: '700',
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: 13,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 1,
  },
  cardTitle: {
    color: colors.textSecondary,
    fontSize: 12.5,
    fontWeight: '600',
    marginBottom: 8,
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
  aboutBrandHeader: {
    alignItems: 'flex-start',
    marginBottom: 10,
  },
  aboutBrandLogo: {
    width: 148,
    height: 36,
  },
  aboutRow: {
    flexDirection: 'row',
    alignItems: 'center',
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

  dropdownPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.surfaceSub,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  dropdownPillText: {
    color: colors.textPrimary,
    fontSize: 12.5,
    fontWeight: '600',
  },

  // Storage & Cache Dashboard
  storageDashboardGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 8,
  },
  storageStatTile: {
    width: '48%',
    backgroundColor: 'rgba(118, 118, 128, 0.05)',
    borderRadius: 12,
    padding: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(0, 0, 0, 0.05)',
  },
  storageStatTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 6,
  },
  storageStatLabel: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '500',
  },
  storageStatVal: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  storageStatSub: {
    color: colors.textSecondary,
    fontSize: 11,
    marginTop: 2,
  },
});
