import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  FlatList,
  RefreshControl,
  ActivityIndicator,
  StatusBar,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import {
  JellyfinLibrary,
  JellyfinItem,
} from '../../services/api/jellyfin-client';
import { UnifiedMediaItem } from '../../services/media-source/types';
import { MemoMediaCard } from '../../components/media/MediaCard';
import { MediaQuickActionModal } from '../../components/media/MediaQuickActionModal';
import { GlobalSearchModal } from '../../components/media/GlobalSearchModal';
import { AddToPlaylistModal } from '../../components/media/AddToPlaylistModal';
import { LocalMediaModal } from '../../components/media/LocalMediaModal';
import { DownloadItem } from '../../services/storage/download-store';
import { LocalVideoFile, formatFileSize } from '../../services/playback/local-video-helper';
import { useToast } from '../../components/common/Toast';
import { ThemeColors, useAppTheme } from '../../theme';
import { useTabContentBottomPadding } from '../../theme/useTabContentBottomPadding';
import { useHomeFeed } from './useHomeFeed';

interface HomeScreenProps {
  onSelectMedia: (item: JellyfinItem) => void;
  onSelectUnifiedMedia?: (
    item: UnifiedMediaItem,
    seriesEpisodes?: UnifiedMediaItem[]
  ) => void;
  onPlayMedia?: (item: JellyfinItem) => void;
  onOpenLibraries?: (library?: JellyfinLibrary) => void;
  onOpenLibrariesMode?: (mode: 'server' | 'custom' | 'pan115') => void;
  onNavigateToTab?: (tab: string) => void;
  onAddNewServer?: () => void;
  onOpenSourceCenter?: () => void;
  onPlayUnifiedMedia?: (
    item: UnifiedMediaItem,
    streamUrl?: string,
    headers?: Record<string, string>,
    seriesEpisodes?: UnifiedMediaItem[]
  ) => void;
  onPlayOffline?: (item: DownloadItem) => void;
  onPlayLocalVideo?: (video: LocalVideoFile) => void;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  onSelectMedia,
  onSelectUnifiedMedia,
  onPlayMedia,
  onOpenLibraries,
  onOpenLibrariesMode,
  onOpenSourceCenter,
  onPlayUnifiedMedia,
  onPlayLocalVideo,
}) => {
  const { colors, isDark } = useAppTheme();
  const tabBottomPadding = useTabContentBottomPadding(110);
  const styles = React.useMemo(() => createStyles(colors), [colors]);
  const { showSuccess, showError, showInfo } = useToast();

  const [showSearch, setShowSearch] = useState(false);
  const [showLocalMediaModal, setShowLocalMediaModal] = useState(false);

  const {
    activeServer,
    reconnectStatus,
    isReconnecting,
    librarySections,
    continueWatching,
    nextUpItems,
    latestItems,
    collections,
    isLoading,
    loadError,
    refreshing,
    localVideos,
    isPan115LoggedIn,
    pan115User,
    customSources,
    hasAnyFallbackSource,
    playlistTargetItem,
    setPlaylistTargetItem,
    quickActionItem,
    setQuickActionItem,
    onRefresh,
    fetchHomeContent,
    handleCardLongPress,
    handleContinueWatchingLongPress,
    handleTogglePlayedFromQuickAction,
    handleToggleFavoriteFromQuickAction,
    handleClearContinueProgress,
    handleManualReconnect,
    handleQuickActionDownload,
    getPosterUrl,
  } = useHomeFeed({ showSuccess, showError, showInfo });


  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingBottom: tabBottomPadding }]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      >
        {/* Top Header Bar (Title + Floating Source Switcher) */}
        <View style={styles.topBar}>
          <View style={styles.topBarLeft}>
            <View style={styles.titleColumn}>
              <Text style={styles.appTitle} numberOfLines={1}>
                QY-PLAYER
              </Text>
            </View>
          </View>

          <View style={styles.headerRightActions}>
            {/* Search Button */}
            <TouchableOpacity
              style={styles.headerSearchBtn}
              onPress={() => setShowSearch(true)}
              activeOpacity={0.75}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              accessibilityRole="button"
              accessibilityLabel="搜索"
            >
              <MaterialCommunityIcons name="magnify" size={20} color={colors.textPrimary} />
            </TouchableOpacity>

            {/* Floating Media Source Switcher Button */}
            <TouchableOpacity
              style={styles.floatingSourceButton}
              onPress={onOpenSourceCenter}
              activeOpacity={0.75}
            >
              <View
                style={[
                  styles.serverStatusDot,
                  {
                    backgroundColor: !activeServer
                      ? colors.primary
                      : reconnectStatus === 'connected'
                      ? colors.success
                      : colors.warning,
                  },
                ]}
              />
              <Text style={styles.sourcePillText} numberOfLines={1}>
                {activeServer?.name || '添加媒体源'}
              </Text>
              <MaterialCommunityIcons
                name="chevron-down"
                size={15}
                color={colors.textSecondary}
              />
            </TouchableOpacity>
          </View>
        </View>

        {/* Server Status Ribbon if offline or checking */}
        {activeServer && reconnectStatus !== 'connected' && (
          <TouchableOpacity
            style={styles.statusRibbon}
            onPress={handleManualReconnect}
            activeOpacity={0.8}
          >
            <View style={styles.statusRibbonLeft}>
              <View
                style={[
                  styles.statusDot,
                  {
                    backgroundColor:
                      reconnectStatus === 'checking' ? '#f59e0b' : colors.error,
                  },
                ]}
              />
              <Text style={styles.statusRibbonText}>
                {reconnectStatus === 'checking'
                  ? '正在连接服务器...'
                  : '离线状态 · 点击重连'}
              </Text>
            </View>
            {isReconnecting ? (
              <ActivityIndicator size="small" color={colors.textSecondary} />
            ) : (
              <MaterialCommunityIcons name="refresh" size={16} color={colors.textSecondary} />
            )}
          </TouchableOpacity>
        )}

        {/* WELCOME HERO SECTION WHEN NO SERVER CONNECTED */}
        {!activeServer ? (
          <View style={styles.welcomeSection}>
            <View style={styles.welcomeHeroCard}>
              <Text style={styles.welcomeHeroTitle}>
                {hasAnyFallbackSource ? '已挂载媒体源' : '未连接媒体源'}
              </Text>
              {hasAnyFallbackSource && (
                <Text style={styles.welcomeHeroSubtitle}>
                  {`${customSources.length} 个挂载源${
                    isPan115LoggedIn ? ` · 115网盘 (${pan115User?.userName || '已登录'})` : ''
                  }已就绪`}
                </Text>
              )}

              <TouchableOpacity
                style={styles.welcomePrimaryBtn}
                onPress={
                  hasAnyFallbackSource && onOpenLibrariesMode
                    ? () => onOpenLibrariesMode(customSources.length > 0 ? 'custom' : 'pan115')
                    : onOpenSourceCenter
                }
                activeOpacity={0.8}
              >
                <MaterialCommunityIcons
                  name={hasAnyFallbackSource ? 'folder-play' : 'plus-circle'}
                  size={18}
                  color="#FFFFFF"
                />
                <Text style={styles.welcomePrimaryBtnText}>
                  {hasAnyFallbackSource ? '浏览媒体库' : '添加媒体源'}
                </Text>
              </TouchableOpacity>
            </View>

            {/* Local Imported Videos Section in Welcome Mode */}
            {localVideos.length > 0 && (
              <View style={styles.sectionContainer}>
                <View style={styles.sectionHeader}>
                  <Text style={styles.sectionTitle}>本地视频</Text>
                  <TouchableOpacity
                    onPress={() => setShowLocalMediaModal(true)}
                    activeOpacity={0.7}
                  >
                    <Text style={styles.sectionMoreText}>
                      管理 ({localVideos.length})
                    </Text>
                  </TouchableOpacity>
                </View>

                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.horizontalScroll}
                >
                  {localVideos.map((vid) => (
                    <TouchableOpacity
                      key={vid.id}
                      style={styles.localVideoCard}
                      onPress={() => onPlayLocalVideo?.(vid)}
                      activeOpacity={0.8}
                    >
                      <View style={styles.localVideoCardIconTile}>
                        <Text style={styles.localVideoFormatBadge}>
                          {vid.extension.toUpperCase()}
                        </Text>
                        <MaterialCommunityIcons name="play" size={18} color="#FFFFFF" />
                      </View>
                      <Text style={styles.localVideoCardTitle} numberOfLines={1}>
                        {vid.title}
                      </Text>
                      <Text style={styles.localVideoCardSize} numberOfLines={1}>
                        {formatFileSize(vid.size)}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </View>
            )}
          </View>
        ) : (
          <>
            {/* Section 1: Continue Watching (AC-MEDIA-01) */}
            {continueWatching.length > 0 && (
              <View style={styles.sectionContainer}>
                <View style={styles.sectionHeader}>
                  <Text style={styles.sectionTitle}>继续观看</Text>
                </View>

                <FlatList
                  horizontal
                  data={continueWatching}
                  keyExtractor={(item) => item.Id}
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.horizontalScroll}
                  initialNumToRender={4}
                  maxToRenderPerBatch={4}
                  windowSize={5}
                  renderItem={({ item }) => (
                    <MemoMediaCard
                      item={item}
                      variant="backdrop"
                      onPress={onSelectMedia}
                      onLongPress={handleContinueWatchingLongPress}
                    />
                  )}
                />
              </View>
            )}

            {/* Section 1.5: Next Up Episodes (剧集追更) */}
            {nextUpItems.length > 0 && (
              <View style={styles.sectionContainer}>
                <View style={styles.sectionHeader}>
                  <View style={styles.franchiseTitleRow}>
                    <MaterialCommunityIcons name="television-play" size={17} color="#10B981" />
                    <Text style={styles.sectionTitle}>接下来看</Text>
                  </View>
                </View>

                <FlatList
                  horizontal
                  data={nextUpItems}
                  keyExtractor={(item) => `nextup_${item.Id}`}
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.horizontalScroll}
                  initialNumToRender={4}
                  maxToRenderPerBatch={4}
                  windowSize={5}
                  renderItem={({ item }) => (
                    <MemoMediaCard
                      item={item}
                      variant="backdrop"
                      onPress={onSelectMedia}
                      onLongPress={handleCardLongPress}
                    />
                  )}
                />
              </View>
            )}

            {/* Section 2: Latest Added (AC-MEDIA-01) */}
            <View style={styles.sectionContainer}>
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>最新入库</Text>
              </View>

              {isLoading && latestItems.length === 0 ? (
                <View style={styles.loadingBox}>
                  <ActivityIndicator size="small" color={colors.primary} />
                  <Text style={styles.loadingText}>加载中...</Text>
                </View>
              ) : latestItems.length === 0 && loadError ? (
                <View style={styles.emptyBox}>
                  <MaterialCommunityIcons name="alert-circle-outline" size={32} color={colors.error} />
                  <Text style={styles.emptyTitle}>{loadError}</Text>
                  <TouchableOpacity
                    style={styles.retryInlineBtn}
                    onPress={fetchHomeContent}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityLabel="重试加载"
                  >
                    <Text style={styles.retryInlineBtnText}>重试</Text>
                  </TouchableOpacity>
                </View>
              ) : latestItems.length === 0 ? (
                <View style={styles.emptyBox}>
                  <MaterialCommunityIcons name="filmstrip" size={32} color="#7a8296" />
                  <Text style={styles.emptyTitle}>暂无最新媒体</Text>
                </View>
              ) : (
                <FlatList
                  horizontal
                  data={latestItems}
                  keyExtractor={(item) => item.Id}
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.horizontalScroll}
                  initialNumToRender={4}
                  maxToRenderPerBatch={4}
                  windowSize={5}
                  renderItem={({ item }) => (
                    <MemoMediaCard
                      item={item}
                      variant="poster"
                      onPress={onSelectMedia}
                      onLongPress={handleCardLongPress}
                    />
                  )}
                />
              )}
            </View>

            {/* Section: Film Collections / Franchises (BoxSet) */}
            {collections.length > 0 && (
              <View style={styles.sectionContainer}>
                <View style={styles.sectionHeader}>
                  <View style={styles.franchiseTitleRow}>
                    <MaterialCommunityIcons name="folder-multiple" size={17} color="#60A5FA" />
                    <Text style={styles.sectionTitle}>影视合集</Text>
                  </View>
                </View>

                <FlatList
                  horizontal
                  data={collections}
                  keyExtractor={(item) => item.Id}
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.horizontalScroll}
                  initialNumToRender={4}
                  maxToRenderPerBatch={4}
                  windowSize={5}
                  renderItem={({ item }) => (
                    <MemoMediaCard
                      item={item}
                      variant="poster"
                      onPress={onSelectMedia}
                      onLongPress={handleCardLongPress}
                    />
                  )}
                />
              </View>
            )}

            {/* Section 3: Media Items by Library */}
            {librarySections.map(({ library, items }) => (
              <View key={library.Id} style={styles.sectionContainer}>
                <View style={styles.sectionHeader}>
                  <Text style={styles.sectionTitle}>{library.Name}</Text>
                  <TouchableOpacity
                    onPress={() => onOpenLibraries?.(library)}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    activeOpacity={0.7}
                  >
                    <Text style={styles.sectionMore}>查看全部</Text>
                  </TouchableOpacity>
                </View>

                <FlatList
                  horizontal
                  data={items}
                  keyExtractor={(item) => `${library.Id}_${item.Id}`}
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.horizontalScroll}
                  initialNumToRender={4}
                  maxToRenderPerBatch={4}
                  windowSize={5}
                  renderItem={({ item }) => (
                    <MemoMediaCard
                      item={item}
                      variant="poster"
                      onPress={onSelectMedia}
                      onLongPress={handleCardLongPress}
                    />
                  )}
                />
              </View>
            ))}
          </>
        )}
      </ScrollView>

      {/* Global Search Modal */}
      <GlobalSearchModal
        visible={showSearch}
        onClose={() => setShowSearch(false)}
        onSelectMedia={onSelectMedia}
        onSelectUnifiedMedia={onSelectUnifiedMedia}
        onPlayUnifiedMedia={onPlayUnifiedMedia}
      />

      {/* Media Card Long-Press Quick Action Sheet */}
      <MediaQuickActionModal
        visible={Boolean(quickActionItem)}
        item={quickActionItem}
        onClose={() => setQuickActionItem(null)}
        onPlay={(item) => {
          if (onPlayMedia) {
            onPlayMedia(item);
          } else {
            onSelectMedia(item);
          }
        }}
        onViewDetail={onSelectMedia}
        onTogglePlayed={handleTogglePlayedFromQuickAction}
        onToggleFavorite={handleToggleFavoriteFromQuickAction}
        onAddToPlaylist={(item) => setPlaylistTargetItem(item)}
        onClearProgress={handleClearContinueProgress}
        onDownload={handleQuickActionDownload}
      />

      {/* Local Media Library Modal */}
      <LocalMediaModal
        visible={showLocalMediaModal}
        onClose={() => setShowLocalMediaModal(false)}
        onPlayLocalVideo={(video) => onPlayLocalVideo?.(video)}
      />

      {/* Add To Custom Playlist Modal */}
      <AddToPlaylistModal
        visible={Boolean(playlistTargetItem)}
        item={playlistTargetItem}
        posterUrl={getPosterUrl(playlistTargetItem)}
        onClose={() => setPlaylistTargetItem(null)}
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
    paddingBottom: 110, // Generous spacing for floating MiniPlayer & Tab Bar
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingTop: 4,
    paddingBottom: 8,
  },
  topBarLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 12,
    gap: 12,
  },
  titleColumn: {
    flex: 1,
  },
  appTitle: {
    color: colors.textPrimary,
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  headerRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerSearchBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 2,
    position: 'relative',
  },
  floatingSourceButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 3,
    maxWidth: 160,
  },
  serverStatusDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: colors.success,
    marginRight: 6,
  },
  sourcePillText: {
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: '600',
    marginRight: 4,
    flexShrink: 1,
  },
  statusRibbon: {
    marginHorizontal: 18,
    marginBottom: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingVertical: 8,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    shadowColor: '#0F172A',
    shadowOpacity: 0.03,
    shadowRadius: 4,
  },
  statusRibbonLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 8,
  },
  statusRibbonText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '500',
  },
  sectionContainer: {
    marginBottom: 18,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 18,
    marginBottom: 8,
  },
  franchiseTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sectionTitle: {
    color: colors.textPrimary,
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  sectionMore: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: '600',
  },
  sectionMoreText: {
    color: colors.primary,
    fontSize: 12.5,
    fontWeight: '600',
  },
  localVideoCard: {
    width: 140,
    backgroundColor: colors.surface,
    borderRadius: 14,
    padding: 10,
    marginRight: 12,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 3,
    elevation: 1,
  },
  localVideoCardIconTile: {
    width: '100%',
    height: 80,
    borderRadius: 8,
    backgroundColor: '#1E293B',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
    position: 'relative',
  },
  localVideoFormatBadge: {
    position: 'absolute',
    top: 6,
    left: 6,
    fontSize: 11,
    fontWeight: '800',
    color: '#93C5FD',
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 3,
  },
  localVideoCardTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  localVideoCardSize: {
    fontSize: 11,
    color: colors.textMuted,
    marginTop: 2,
  },
  horizontalScroll: {
    paddingLeft: 20,
    paddingRight: 8,
  },
  loadingBox: {
    padding: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: {
    color: colors.textMuted,
    fontSize: 12,
    marginTop: 8,
  },
  emptyBox: {
    marginHorizontal: 20,
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 28,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: '#0F172A',
    shadowOpacity: 0.03,
    shadowRadius: 8,
  },
  emptyTitle: {
    color: colors.textSecondary,
    fontSize: 13,
    marginTop: 6,
    fontWeight: '500',
    textAlign: 'center',
  },
  retryInlineBtn: {
    marginTop: 12,
    backgroundColor: colors.primary,
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderRadius: 10,
  },
  retryInlineBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  welcomeSection: {
    paddingHorizontal: 18,
    paddingTop: 2,
  },
  welcomeHeroCard: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 15,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 10,
    elevation: 2,
    marginBottom: 14,
  },
  welcomeHeroTitle: {
    color: colors.textPrimary,
    fontSize: 19,
    fontWeight: '800',
    letterSpacing: -0.4,
    marginBottom: 4,
  },
  welcomeHeroSubtitle: {
    color: colors.textSecondary,
    fontSize: 12.5,
    lineHeight: 18,
    marginBottom: 12,
  },
  welcomePrimaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    paddingVertical: 10,
    borderRadius: 10,
    gap: 8,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
    elevation: 2,
  },
  welcomePrimaryBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  welcomeSecondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primaryLight,
    paddingVertical: 11,
    borderRadius: 12,
    gap: 6,
    marginTop: 10,
  },
  welcomeSecondaryBtnText: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: '600',
  },
  guideSectionTitle: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.3,
    marginBottom: 12,
  },
  guideCardsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  guideCard: {
    width: '48%',
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  guideIcon: {
    marginBottom: 8,
  },
  guideCardTitle: {
    color: colors.textPrimary,
    fontSize: 13.5,
    fontWeight: '700',
    marginBottom: 4,
  },
  guideCardDesc: {
    color: colors.textSecondary,
    fontSize: 11,
    lineHeight: 15,
  },
});
