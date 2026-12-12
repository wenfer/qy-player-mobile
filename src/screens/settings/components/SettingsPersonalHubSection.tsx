import React, { useMemo, useState } from 'react';
import {
  Alert,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { JellyfinItem } from '../../../services/api/jellyfin-client';
import { UnifiedMediaItem } from '../../../services/media-source/types';
import { useAuthStore } from '../../../stores/auth-store';
import { useToast } from '../../../components/common/Toast';
import { useWatchHistoryStore } from '../../../services/storage/watch-history-store';
import { usePlaylistStore } from '../../../services/storage/playlist-store';
import {
  DownloadItem,
  formatBytes,
  useDownloadStore,
} from '../../../services/storage/download-store';
import { useLocalMediaStore } from '../../../services/storage/local-media-store';
import {
  formatFileSize,
  LocalVideoFile,
} from '../../../services/playback/local-video-helper';
import { WatchHistoryModal } from '../../../components/media/WatchHistoryModal';
import { PlaylistCenterModal } from '../../../components/media/PlaylistCenterModal';
import { DownloadCenterModal } from '../../../components/media/DownloadCenterModal';
import { LocalMediaModal } from '../../../components/media/LocalMediaModal';
import { LicenseSection } from '../../../components/license/LicenseSection';
import { ThemeColors, useAppTheme } from '../../../theme';

export interface SettingsPersonalHubSectionProps {
  onSelectMedia?: (item: JellyfinItem) => void;
  onSelectUnifiedMedia?: (item: UnifiedMediaItem) => void;
  onPlayMedia?: (item: JellyfinItem) => void;
  onPlayOffline?: (item: DownloadItem) => void;
  onPlayLocalVideo?: (video: LocalVideoFile) => void;
  onOpenSourceCenter?: () => void;
}

export const SettingsPersonalHubSection: React.FC<SettingsPersonalHubSectionProps> = ({
  onSelectMedia,
  onSelectUnifiedMedia,
  onPlayMedia,
  onPlayOffline,
  onPlayLocalVideo,
  onOpenSourceCenter,
}) => {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { activeServer, reconnectStatus, logout } = useAuthStore();
  const { showInfo } = useToast();

  const { records: watchHistoryRecords } = useWatchHistoryStore();
  const { playlists } = usePlaylistStore();
  const { items: downloadItems, getTotalDownloadedBytes } = useDownloadStore();
  const { items: localVideos } = useLocalMediaStore();

  const [showHistory, setShowHistory] = useState(false);
  const [showPlaylistCenter, setShowPlaylistCenter] = useState(false);
  const [showDownloadCenter, setShowDownloadCenter] = useState(false);
  const [showLocalMediaModal, setShowLocalMediaModal] = useState(false);

  const completedDownloads = useMemo(
    () => downloadItems.filter((item) => item.status === 'completed'),
    [downloadItems]
  );
  const hasActiveDownloads = useMemo(
    () => downloadItems.some((item) => item.status === 'downloading'),
    [downloadItems]
  );
  const totalDownloadedBytes = getTotalDownloadedBytes();
  const totalLocalBytes = useMemo(
    () => localVideos.reduce((acc, it) => acc + (it.size || 0), 0),
    [localVideos]
  );

  const handleConfirmLogout = () => {
    Alert.alert('退出登录', '确定要退出当前服务器吗？', [
      { text: '取消', style: 'cancel' },
      {
        text: '退出',
        style: 'destructive',
        onPress: () => {
          logout();
          showInfo('已退出登录');
        },
      },
    ]);
  };

  return (
    <>
      {/* Server / Source Summary Card */}
      <View style={styles.card}>
        <View style={styles.sourceSummaryTop}>
          <MaterialCommunityIcons
            name={activeServer ? 'server-security' : 'cloud-outline'}
            size={22}
            color={colors.primary}
            style={styles.sourceAvatarIcon}
          />
          <View style={styles.sourceSummaryTextCol}>
            <Text style={styles.sourceSummaryTitle} numberOfLines={1}>
              {activeServer ? activeServer.name : '未连接服务器'}
            </Text>
            {activeServer && (
              <Text style={styles.sourceSummaryMeta} numberOfLines={1}>
                {`${activeServer.username} · ${reconnectStatus === 'connected' ? '在线' : '待重连'}`}
              </Text>
            )}
          </View>
          {onOpenSourceCenter && (
            <TouchableOpacity
              style={styles.switchChip}
              onPress={onOpenSourceCenter}
              activeOpacity={0.75}
            >
              <Text style={styles.switchChipText}>{activeServer ? '切换' : '连接'}</Text>
            </TouchableOpacity>
          )}
          {activeServer && (
            <TouchableOpacity
              style={styles.logoutChip}
              onPress={handleConfirmLogout}
              activeOpacity={0.75}
              accessibilityLabel="退出登录"
            >
              <MaterialCommunityIcons name="logout" size={16} color={colors.error} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      <LicenseSection />

      {/* 2x2 Personal Media Hub */}
      <View style={styles.hubGrid}>
        <TouchableOpacity
          style={styles.hubTile}
          onPress={() => setShowHistory(true)}
          activeOpacity={0.75}
        >
          <MaterialCommunityIcons name="history" size={20} color={colors.textSecondary} />
          <View style={styles.hubTextCol}>
            <Text style={styles.hubTileTitle} numberOfLines={1}>
              观看历史
            </Text>
            <Text style={styles.hubTileValue} numberOfLines={1}>
              {watchHistoryRecords.length} 条
            </Text>
          </View>
          <MaterialCommunityIcons name="chevron-right" size={16} color={colors.textMuted} />
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.hubTile}
          onPress={() => setShowPlaylistCenter(true)}
          activeOpacity={0.75}
        >
          <MaterialCommunityIcons name="playlist-play" size={20} color={colors.textSecondary} />
          <View style={styles.hubTextCol}>
            <Text style={styles.hubTileTitle} numberOfLines={1}>
              片单
            </Text>
            <Text style={styles.hubTileValue} numberOfLines={1}>
              {playlists.length} 个
            </Text>
          </View>
          <MaterialCommunityIcons name="chevron-right" size={16} color={colors.textMuted} />
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.hubTile}
          onPress={() => setShowDownloadCenter(true)}
          activeOpacity={0.75}
        >
          <View style={styles.hubIconSlot}>
            <MaterialCommunityIcons name="download-outline" size={20} color={colors.textSecondary} />
            {hasActiveDownloads && <View style={styles.activeDot} />}
          </View>
          <View style={styles.hubTextCol}>
            <Text style={styles.hubTileTitle} numberOfLines={1}>
              离线缓存
            </Text>
            <Text style={styles.hubTileValue} numberOfLines={1}>
              {completedDownloads.length} 部 · {formatBytes(totalDownloadedBytes)}
            </Text>
          </View>
          <MaterialCommunityIcons name="chevron-right" size={16} color={colors.textMuted} />
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.hubTile}
          onPress={() => setShowLocalMediaModal(true)}
          activeOpacity={0.75}
        >
          <MaterialCommunityIcons name="folder-play-outline" size={20} color={colors.textSecondary} />
          <View style={styles.hubTextCol}>
            <Text style={styles.hubTileTitle} numberOfLines={1}>
              本地视频
            </Text>
            <Text style={styles.hubTileValue} numberOfLines={1}>
              {localVideos.length} 部 · {formatFileSize(totalLocalBytes)}
            </Text>
          </View>
          <MaterialCommunityIcons name="chevron-right" size={16} color={colors.textMuted} />
        </TouchableOpacity>
      </View>

      {/* Modals */}
      <WatchHistoryModal
        visible={showHistory}
        onClose={() => setShowHistory(false)}
        onSelectMedia={(item) => {
          setShowHistory(false);
          onSelectMedia?.(item);
        }}
        onSelectUnifiedMedia={(item) => {
          setShowHistory(false);
          onSelectUnifiedMedia?.(item);
        }}
      />

      <PlaylistCenterModal
        visible={showPlaylistCenter}
        onClose={() => setShowPlaylistCenter(false)}
        onPlayMedia={(item) => {
          setShowPlaylistCenter(false);
          onPlayMedia?.(item);
        }}
        onSelectMedia={(item) => {
          setShowPlaylistCenter(false);
          onSelectMedia?.(item);
        }}
        onSelectUnifiedMedia={(item) => {
          setShowPlaylistCenter(false);
          onSelectUnifiedMedia?.(item);
        }}
      />

      <DownloadCenterModal
        visible={showDownloadCenter}
        onClose={() => setShowDownloadCenter(false)}
        onPlayOffline={(item) => {
          setShowDownloadCenter(false);
          onPlayOffline?.(item);
        }}
      />

      <LocalMediaModal
        visible={showLocalMediaModal}
        onClose={() => setShowLocalMediaModal(false)}
        onPlayLocalVideo={(video) => {
          setShowLocalMediaModal(false);
          onPlayLocalVideo?.(video);
        }}
      />
    </>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    card: {
      backgroundColor: colors.surface,
      borderRadius: 16,
      padding: 14,
      marginBottom: 14,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    sourceSummaryTop: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    sourceAvatarIcon: {
      marginRight: 10,
    },
    sourceSummaryTextCol: {
      flex: 1,
      marginRight: 8,
    },
    sourceSummaryTitle: {
      color: colors.textPrimary,
      fontSize: 15,
      fontWeight: '700',
    },
    sourceSummaryMeta: {
      color: colors.textSecondary,
      fontSize: 12,
      marginTop: 2,
    },
    switchChip: {
      backgroundColor: colors.primaryLight,
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 14,
    },
    switchChipText: {
      color: colors.primary,
      fontSize: 12,
      fontWeight: '600',
    },
    logoutChip: {
      marginLeft: 8,
      padding: 6,
      borderRadius: 12,
      backgroundColor: colors.surfaceSub,
    },
    hubGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
      gap: 8,
      marginBottom: 14,
    },
    hubTile: {
      width: '48.6%',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      backgroundColor: colors.surface,
      borderRadius: 14,
      paddingHorizontal: 12,
      paddingVertical: 11,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    hubIconSlot: {
      position: 'relative',
      alignItems: 'center',
      justifyContent: 'center',
    },
    hubTextCol: {
      flex: 1,
    },
    activeDot: {
      position: 'absolute',
      top: -2,
      right: -3,
      width: 6,
      height: 6,
      borderRadius: 3,
      backgroundColor: colors.primary,
    },
    hubTileTitle: {
      color: colors.textPrimary,
      fontSize: 14.5,
      fontWeight: '700',
    },
    hubTileValue: {
      color: colors.textSecondary,
      fontSize: 11.5,
      marginTop: 2,
      fontVariant: ['tabular-nums'],
    },
  });
