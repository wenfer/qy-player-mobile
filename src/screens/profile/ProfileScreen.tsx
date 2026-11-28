import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  StatusBar,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { JellyfinItem } from '../../services/api/jellyfin-client';
import { useAuthStore } from '../../stores/auth-store';
import { usePan115Store } from '../../stores/pan115-store';
import { useCustomSources } from '../../services/storage/use-custom-sources';
import {
  useWatchHistoryStore,
  formatRelativeWatchTime,
  WatchHistoryRecord,
} from '../../services/storage/watch-history-store';
import { usePlaylistStore } from '../../services/storage/playlist-store';
import { useDownloadStore, DownloadItem, formatBytes } from '../../services/storage/download-store';
import { useLocalMediaStore } from '../../services/storage/local-media-store';
import { LocalVideoFile, formatFileSize } from '../../services/playback/local-video-helper';
import { WatchHistoryModal } from '../../components/media/WatchHistoryModal';
import { PlaylistCenterModal } from '../../components/media/PlaylistCenterModal';
import { DownloadCenterModal } from '../../components/media/DownloadCenterModal';
import { LocalMediaModal } from '../../components/media/LocalMediaModal';
import { LicenseSection } from '../../components/license/LicenseSection';
import { ThemeColors, useAppTheme } from '../../theme';

export interface ProfileScreenProps {
  onSelectMedia: (item: JellyfinItem) => void;
  onPlayMedia?: (item: JellyfinItem) => void;
  onPlayOffline?: (item: DownloadItem) => void;
  onPlayLocalVideo?: (video: LocalVideoFile) => void;
  onOpenSourceCenter?: () => void;
  onOpenLibrariesMode?: (mode: 'server' | 'custom' | 'pan115') => void;
  onOpenMusic?: () => void;
}

function recordToJellyfinItem(record: WatchHistoryRecord): JellyfinItem {
  const positionTicks = Math.floor(Math.max(0, record.positionSeconds) * 10000000);
  if (record.rawItem && 'Id' in record.rawItem) {
    const base = record.rawItem as JellyfinItem;
    return {
      ...base,
      UserData: {
        ...base.UserData,
        PlaybackPositionTicks: positionTicks,
        Played: record.isFinished,
      },
    };
  }
  return {
    Id: record.itemId,
    Name: record.title,
    Type: (record.type as JellyfinItem['Type']) || 'Movie',
    UserData: {
      PlaybackPositionTicks: positionTicks,
      Played: record.isFinished,
      PlayCount: 1,
      IsFavorite: false,
    },
  } as JellyfinItem;
}

export const ProfileScreen: React.FC<ProfileScreenProps> = ({
  onSelectMedia,
  onPlayMedia,
  onPlayOffline,
  onPlayLocalVideo,
  onOpenSourceCenter,
  onOpenLibrariesMode,
  onOpenMusic,
}) => {
  const { colors, isDark } = useAppTheme();
  const styles = React.useMemo(() => createStyles(colors), [colors]);
  const { activeServer, reconnectStatus } = useAuthStore();
  const { isLoggedIn: isPan115LoggedIn, user: pan115User } = usePan115Store();
  const customSources = useCustomSources();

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
  const recentRecords = useMemo(() => watchHistoryRecords.slice(0, 5), [watchHistoryRecords]);

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <StatusBar
        barStyle={isDark ? 'light-content' : 'dark-content'}
        backgroundColor={colors.background}
      />
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.headerTitle}>我的</Text>
        </View>

        {/* Source Summary Card */}
        <View style={styles.card}>
          <View style={styles.sourceSummaryTop}>
            <View style={styles.sourceAvatar}>
              <MaterialCommunityIcons
                name={activeServer ? 'server-security' : 'cloud-outline'}
                size={22}
                color={colors.primary}
              />
            </View>
            <View style={styles.sourceSummaryTextCol}>
              <Text style={styles.sourceSummaryTitle} numberOfLines={1}>
                {activeServer ? activeServer.name : '未连接服务器'}
              </Text>
              <Text style={styles.sourceSummaryMeta} numberOfLines={1}>
                {activeServer
                  ? `${activeServer.username} · ${reconnectStatus === 'connected' ? '在线' : '待重连'}`
                  : '支持挂载源、115 网盘及本地视频'}
              </Text>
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
          </View>

          <View style={styles.quickSourceBadgesRow}>
            <TouchableOpacity
              style={styles.quickSourceBadge}
              onPress={() => onOpenLibrariesMode?.('custom')}
              activeOpacity={0.75}
            >
              <MaterialCommunityIcons name="folder-network-outline" size={14} color={colors.primary} />
              <Text style={styles.quickSourceBadgeText}>
                挂载源 · {customSources.length}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.quickSourceBadge}
              onPress={() => onOpenLibrariesMode?.('pan115')}
              activeOpacity={0.75}
            >
              <MaterialCommunityIcons name="cloud-outline" size={14} color={colors.purple} />
              <Text style={styles.quickSourceBadgeText}>
                115 网盘{isPan115LoggedIn ? ` · ${pan115User?.userName || '已登录'}` : ' · 未登录'}
              </Text>
            </TouchableOpacity>

            {onOpenMusic && (
              <TouchableOpacity
                style={styles.quickSourceBadge}
                onPress={onOpenMusic}
                activeOpacity={0.75}
              >
                <MaterialCommunityIcons name="music-circle-outline" size={14} color={colors.primary} />
                <Text style={styles.quickSourceBadgeText}>音乐库</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>

        <LicenseSection />

        {/* 2x2 Personal Media Hub (Compact horizontal tiles) */}
        <View style={styles.hubGrid}>
          <TouchableOpacity
            style={styles.hubTile}
            onPress={() => setShowHistory(true)}
            activeOpacity={0.75}
          >
            <View style={[styles.hubIconBox, { backgroundColor: colors.warningLight }]}>
              <MaterialCommunityIcons name="history" size={18} color={colors.warning} />
            </View>
            <View style={styles.hubTextCol}>
              <Text style={styles.hubTileTitle} numberOfLines={1}>观看历史</Text>
              <Text style={styles.hubTileValue} numberOfLines={1}>{watchHistoryRecords.length} 条</Text>
            </View>
            <MaterialCommunityIcons name="chevron-right" size={16} color={colors.textMuted} />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.hubTile}
            onPress={() => setShowPlaylistCenter(true)}
            activeOpacity={0.75}
          >
            <View style={[styles.hubIconBox, { backgroundColor: colors.purpleLight }]}>
              <MaterialCommunityIcons name="playlist-play" size={19} color={colors.purple} />
            </View>
            <View style={styles.hubTextCol}>
              <Text style={styles.hubTileTitle} numberOfLines={1}>片单</Text>
              <Text style={styles.hubTileValue} numberOfLines={1}>{playlists.length} 个</Text>
            </View>
            <MaterialCommunityIcons name="chevron-right" size={16} color={colors.textMuted} />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.hubTile}
            onPress={() => setShowDownloadCenter(true)}
            activeOpacity={0.75}
          >
            <View style={[styles.hubIconBox, { backgroundColor: colors.primaryLight }]}>
              <MaterialCommunityIcons name="download-outline" size={18} color={colors.primary} />
              {hasActiveDownloads && <View style={styles.activeDot} />}
            </View>
            <View style={styles.hubTextCol}>
              <Text style={styles.hubTileTitle} numberOfLines={1}>离线缓存</Text>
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
            <View style={[styles.hubIconBox, { backgroundColor: colors.successLight }]}>
              <MaterialCommunityIcons name="folder-play-outline" size={18} color={colors.success} />
            </View>
            <View style={styles.hubTextCol}>
              <Text style={styles.hubTileTitle} numberOfLines={1}>本地视频</Text>
              <Text style={styles.hubTileValue} numberOfLines={1}>
                {localVideos.length} 部 · {formatFileSize(totalLocalBytes)}
              </Text>
            </View>
            <MaterialCommunityIcons name="chevron-right" size={16} color={colors.textMuted} />
          </TouchableOpacity>
        </View>

        {/* Recent Watch History Quick Resume */}
        <View style={styles.card}>
          <View style={styles.sectionHeader}>
            <Text style={styles.cardTitle}>最近观看</Text>
            {watchHistoryRecords.length > 0 && (
              <TouchableOpacity onPress={() => setShowHistory(true)} activeOpacity={0.7}>
                <Text style={styles.sectionMore}>全部 ({watchHistoryRecords.length})</Text>
              </TouchableOpacity>
            )}
          </View>

          {recentRecords.length === 0 ? (
            <View style={styles.emptyBox}>
              <MaterialCommunityIcons name="movie-open-outline" size={28} color={colors.textMuted} />
              <Text style={styles.emptyText}>暂无观看记录</Text>
            </View>
          ) : (
            <View style={styles.recentList}>
              {recentRecords.map((record, index) => (
                <React.Fragment key={record.id}>
                  {index > 0 && <View style={styles.rowDivider} />}
                  <TouchableOpacity
                    style={styles.recentRow}
                    onPress={() => onSelectMedia(recordToJellyfinItem(record))}
                    activeOpacity={0.75}
                  >
                    <View style={styles.recentIconTile}>
                      <MaterialCommunityIcons
                        name={record.type === 'Episode' || record.type === 'Series' ? 'television-play' : 'filmstrip'}
                        size={18}
                        color={colors.primary}
                      />
                    </View>
                    <View style={styles.recentInfoCol}>
                      <Text style={styles.recentTitle} numberOfLines={1}>
                        {record.title}
                      </Text>
                      <Text style={styles.recentMeta} numberOfLines={1}>
                        {record.subtitle ? `${record.subtitle} · ` : ''}
                        {record.isFinished ? '已看完' : `已看 ${Math.round(record.progressPercent)}%`}
                        {' · '}
                        {formatRelativeWatchTime(record.updatedAt)}
                      </Text>
                    </View>
                    <MaterialCommunityIcons name="chevron-right" size={18} color={colors.textMuted} />
                  </TouchableOpacity>
                </React.Fragment>
              ))}
            </View>
          )}
        </View>

        {/* Offline Ready Quick Play */}
        {completedDownloads.length > 0 && (
          <View style={styles.card}>
            <View style={styles.sectionHeader}>
              <Text style={styles.cardTitle}>离线就绪</Text>
              <TouchableOpacity onPress={() => setShowDownloadCenter(true)} activeOpacity={0.7}>
                <Text style={styles.sectionMore}>管理 ({completedDownloads.length})</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.recentList}>
              {completedDownloads.slice(0, 4).map((dl, index) => (
                <React.Fragment key={dl.id}>
                  {index > 0 && <View style={styles.rowDivider} />}
                  <TouchableOpacity
                    style={styles.recentRow}
                    onPress={() => onPlayOffline?.(dl)}
                    activeOpacity={0.75}
                  >
                    <View style={[styles.recentIconTile, { backgroundColor: colors.successLight }]}>
                      <MaterialCommunityIcons name="play-circle" size={19} color={colors.success} />
                    </View>
                    <View style={styles.recentInfoCol}>
                      <Text style={styles.recentTitle} numberOfLines={1}>
                        {dl.seriesName ? `${dl.seriesName} · ${dl.title}` : dl.title}
                      </Text>
                      <Text style={styles.recentMeta} numberOfLines={1}>
                        {formatBytes(dl.totalBytes || dl.downloadedBytes)} · 已缓存
                      </Text>
                    </View>
                    <View style={styles.playPill}>
                      <Text style={styles.playPillText}>播放</Text>
                    </View>
                  </TouchableOpacity>
                </React.Fragment>
              ))}
            </View>
          </View>
        )}
      </ScrollView>

      {/* Modals */}
      <WatchHistoryModal
        visible={showHistory}
        onClose={() => setShowHistory(false)}
        onSelectMedia={onSelectMedia}
      />

      <PlaylistCenterModal
        visible={showPlaylistCenter}
        onClose={() => setShowPlaylistCenter(false)}
        onPlayMedia={onPlayMedia}
        onSelectMedia={onSelectMedia}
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
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scrollContent: {
    paddingHorizontal: 18,
    paddingTop: 6,
    paddingBottom: 100,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  headerTitle: {
    color: colors.textPrimary,
    fontSize: 21,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 15,
    padding: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 1,
  },
  sourceSummaryTop: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  sourceAvatar: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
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
  quickSourceBadgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  quickSourceBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.surfaceSub,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  quickSourceBadgeText: {
    color: colors.textSecondary,
    fontSize: 11.5,
    fontWeight: '500',
  },
  hubGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 10,
  },
  hubTile: {
    width: '48.6%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    backgroundColor: colors.surface,
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 1,
  },
  hubIconBox: {
    width: 32,
    height: 32,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  hubTextCol: {
    flex: 1,
  },
  activeDot: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 7,
    height: 7,
    borderRadius: 3.5,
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
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  cardTitle: {
    color: colors.textPrimary,
    fontSize: 15.5,
    fontWeight: '700',
  },
  sectionMore: {
    color: colors.primary,
    fontSize: 12.5,
    fontWeight: '600',
  },
  emptyBox: {
    alignItems: 'center',
    paddingVertical: 18,
    gap: 6,
  },
  emptyText: {
    color: colors.textMuted,
    fontSize: 12.5,
  },
  recentList: {},
  rowDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
    marginVertical: 8,
  },
  recentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 4,
  },
  recentIconTile: {
    width: 34,
    height: 34,
    borderRadius: 9,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  recentInfoCol: {
    flex: 1,
    marginRight: 8,
  },
  recentTitle: {
    color: colors.textPrimary,
    fontSize: 13.5,
    fontWeight: '600',
  },
  recentMeta: {
    color: colors.textSecondary,
    fontSize: 11.5,
    marginTop: 2,
  },
  playPill: {
    backgroundColor: colors.primaryLight,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
  },
  playPillText: {
    color: colors.primary,
    fontSize: 11.5,
    fontWeight: '600',
  },
});
