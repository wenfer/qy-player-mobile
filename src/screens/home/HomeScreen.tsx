import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  RefreshControl,
  ActivityIndicator,
  StatusBar,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useAuthStore } from '../../stores/auth-store';
import { clientManager } from '../../services/api/client-manager';
import {
  JellyfinLibrary,
  JellyfinItem,
} from '../../services/api/jellyfin-client';
import { UnifiedMediaItem } from '../../services/media-source/types';
import { ServerSwitcherModal } from '../../components/auth/ServerSwitcherModal';
import { MediaCard } from '../../components/media/MediaCard';
import { MediaQuickActionModal } from '../../components/media/MediaQuickActionModal';
import { GlobalSearchModal } from '../../components/media/GlobalSearchModal';
import { AddToPlaylistModal } from '../../components/media/AddToPlaylistModal';
import { LocalMediaModal } from '../../components/media/LocalMediaModal';
import { CustomSourceStorageService } from '../../services/storage/storage-service';
import { useCustomSources } from '../../services/storage/use-custom-sources';
import { usePan115Store } from '../../stores/pan115-store';
import { useDownloadStore, DownloadItem } from '../../services/storage/download-store';
import { useLocalMediaStore } from '../../services/storage/local-media-store';
import { LocalVideoFile, formatFileSize } from '../../services/playback/local-video-helper';
import { deduplicateNextUpEpisodes } from '../../services/api/library-filter-helper';
import {
  getRecentPlaybackProgress,
  clearRecentPlaybackProgress,
} from '../../services/storage/watch-history-store';
import { mergeRecentProgressIntoItem } from '../../services/playback/resume-seek-helper';
import { useToast } from '../../components/common/Toast';
import { ThemeColors, useAppTheme } from '../../theme';

interface HomeScreenProps {
  onSelectMedia: (item: JellyfinItem) => void;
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
  onPlayMedia,
  onOpenLibraries,
  onOpenLibrariesMode,
  onNavigateToTab,
  onAddNewServer,
  onOpenSourceCenter,
  onPlayUnifiedMedia,
  onPlayLocalVideo,
}) => {
  const { colors, isDark } = useAppTheme();
  const styles = React.useMemo(() => createStyles(colors), [colors]);
  const { activeServer, logout, reconnect, reconnectStatus, isReconnecting } =
    useAuthStore();
  const { showSuccess, showError, showInfo } = useToast();

  const [librarySections, setLibrarySections] = useState<
    { library: JellyfinLibrary; items: JellyfinItem[] }[]
  >([]);
  const [continueWatching, setContinueWatching] = useState<JellyfinItem[]>([]);
  const [nextUpItems, setNextUpItems] = useState<JellyfinItem[]>([]);
  const [latestItems, setLatestItems] = useState<JellyfinItem[]>([]);
  const [collections, setCollections] = useState<JellyfinItem[]>([]);
  const [isLoading, setIsLoading] = useState(Boolean(activeServer));
  const [refreshing, setRefreshing] = useState(false);
  const [showServerSwitcher, setShowServerSwitcher] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [showLocalMediaModal, setShowLocalMediaModal] = useState(false);

  const localVideos = useLocalMediaStore((s) => s.items);
  const { isLoggedIn: isPan115LoggedIn, user: pan115User } = usePan115Store();
  const customSources = useCustomSources();
  const hasAnyFallbackSource = customSources.length > 0 || isPan115LoggedIn;
  const [playlistTargetItem, setPlaylistTargetItem] = useState<JellyfinItem | null>(null);
  const [quickActionItem, setQuickActionItem] = useState<JellyfinItem | null>(null);

  const handleCardLongPress = useCallback((item: JellyfinItem) => {
    setQuickActionItem(item);
  }, []);

  const updateItemUserData = useCallback(
    (itemId: string, patch: Partial<NonNullable<JellyfinItem['UserData']>>) => {
      const patchList = (list: JellyfinItem[]) =>
        list.map((it) =>
          it.Id === itemId ? { ...it, UserData: { ...it.UserData, ...patch } } : it
        );
      setLatestItems(patchList);
      setCollections(patchList);
      setLibrarySections((prev) =>
        prev.map((sec) => ({ ...sec, items: patchList(sec.items) }))
      );
    },
    []
  );

  const handleTogglePlayedFromQuickAction = useCallback(
    async (targetItem: JellyfinItem) => {
      const client = clientManager.getActiveClient();
      if (!client) return;
      const wasPlayed = Boolean(targetItem.UserData?.Played);
      const next = !wasPlayed;

      updateItemUserData(targetItem.Id, { Played: next });

      try {
        if (next) {
          await client.markPlayed(targetItem.Id);
          showSuccess(`《${targetItem.Name}》已标记为已看`);
        } else {
          await client.unmarkPlayed(targetItem.Id);
          showInfo(`《${targetItem.Name}》已标记为未看`);
        }
      } catch {
        updateItemUserData(targetItem.Id, { Played: wasPlayed });
        showError('同步观看状态失败');
      }
    },
    [updateItemUserData, showSuccess, showInfo, showError]
  );

  const handleToggleFavoriteFromQuickAction = useCallback(
    async (targetItem: JellyfinItem) => {
      const client = clientManager.getActiveClient();
      if (!client) return;
      const wasFav = Boolean(targetItem.UserData?.IsFavorite);
      const next = !wasFav;

      updateItemUserData(targetItem.Id, { IsFavorite: next });

      try {
        if (next) {
          await client.markFavorite(targetItem.Id);
          showSuccess(`已将《${targetItem.Name}》加入收藏`);
        } else {
          await client.unmarkFavorite(targetItem.Id);
          showInfo(`已将《${targetItem.Name}》移出收藏`);
        }
      } catch {
        updateItemUserData(targetItem.Id, { IsFavorite: wasFav });
        showError('同步收藏状态失败');
      }
    },
    [updateItemUserData, showSuccess, showInfo, showError]
  );

  const fetchHomePayload = useCallback(async () => {
    const client = clientManager.getActiveClient();
    if (!client) return null;

    const [viewsResult, continueResult, nextUpResult, latestResult, collectionsResult] =
      await Promise.allSettled([
        client.getViews(),
        client.getContinueWatching(),
        typeof client.getNextUpEpisodes === 'function'
          ? client.getNextUpEpisodes(16)
          : Promise.resolve([]),
        client.getLatestMedia(undefined, 16),
        client.getCollections(),
      ]);

    const resolvedContinue =
      continueResult.status === 'fulfilled' ? continueResult.value : undefined;
    const resolvedNextUp =
      nextUpResult.status === 'fulfilled'
        ? deduplicateNextUpEpisodes(nextUpResult.value, resolvedContinue ?? [])
        : undefined;
    const resolvedLatest =
      latestResult.status === 'fulfilled' ? latestResult.value : undefined;
    const resolvedCollections =
      collectionsResult.status === 'fulfilled' ? collectionsResult.value : undefined;

    let resolvedSections: { library: JellyfinLibrary; items: JellyfinItem[] }[] | undefined;
    if (viewsResult.status === 'fulfilled') {
      const excludedTypes = new Set(['music', 'audio', 'boxsets', 'playlists']);
      const mediaLibraries = viewsResult.value.filter(
        (lib) => !excludedTypes.has((lib.CollectionType || '').toLowerCase())
      );
      const sectionResults = await Promise.allSettled(
        mediaLibraries.map(async (lib) => ({
          library: lib,
          items: await client.getLatestMedia(lib.Id, 12),
        }))
      );
      resolvedSections = sectionResults
        .filter(
          (res): res is PromiseFulfilledResult<{ library: JellyfinLibrary; items: JellyfinItem[] }> =>
            res.status === 'fulfilled' && res.value.items.length > 0
        )
        .map((res) => res.value);
    }

    return {
      continueWatching: resolvedContinue,
      nextUpItems: resolvedNextUp,
      latestItems: resolvedLatest,
      collections: resolvedCollections,
      librarySections: resolvedSections,
    };
  }, []);

  const applyHomePayload = useCallback(
    (payload: Awaited<ReturnType<typeof fetchHomePayload>>) => {
      if (!payload) return;
      const withRecent = (items: JellyfinItem[]) =>
        items.map((it) =>
          mergeRecentProgressIntoItem(it, getRecentPlaybackProgress(it.Id, 120000))
        );
      if (payload.continueWatching) setContinueWatching(withRecent(payload.continueWatching));
      if (payload.nextUpItems) setNextUpItems(withRecent(payload.nextUpItems));
      if (payload.latestItems) setLatestItems(withRecent(payload.latestItems));
      if (payload.collections) setCollections(payload.collections);
      if (payload.librarySections) {
        setLibrarySections(
          payload.librarySections.map((sec) => ({
            ...sec,
            items: withRecent(sec.items),
          }))
        );
      }
    },
    []
  );

  const fetchHomeContent = useCallback(async () => {
    try {
      const payload = await fetchHomePayload();
      applyHomePayload(payload);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '加载首页数据失败';
      showError(msg);
    } finally {
      setIsLoading(false);
      setRefreshing(false);
    }
  }, [fetchHomePayload, applyHomePayload, showError]);

  // Load home data on active server change
  const activeServerKey = activeServer
    ? `${activeServer.id}|${activeServer.url}|${activeServer.serverType}`
    : null;
  const hasMountedFocusRef = useRef(false);

  useEffect(() => {
    let isMounted = true;
    Promise.resolve().then(() => {
      if (!isMounted) return;
      setContinueWatching([]);
      setNextUpItems([]);
      setLatestItems([]);
      setCollections([]);
      setLibrarySections([]);

      if (activeServerKey) {
        setIsLoading(true);
        fetchHomePayload()
          .then((payload) => {
            if (isMounted) {
              applyHomePayload(payload);
              setIsLoading(false);
            }
          })
          .catch(() => {
            if (isMounted) {
              setIsLoading(false);
            }
          });
      } else {
        setIsLoading(false);
      }
    });
    return () => {
      isMounted = false;
    };
  }, [activeServerKey, fetchHomePayload, applyHomePayload]);

  // Silently refresh home continue watching / next-up when returning from player or detail
  useFocusEffect(
    useCallback(() => {
      if (!hasMountedFocusRef.current) {
        hasMountedFocusRef.current = true;
        return;
      }
      if (!activeServerKey) return;
      let isActive = true;
      fetchHomePayload()
        .then((payload) => {
          if (isActive) {
            applyHomePayload(payload);
          }
        })
        .catch(() => {});
      return () => {
        isActive = false;
      };
    }, [activeServerKey, fetchHomePayload, applyHomePayload])
  );

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    fetchHomeContent();
  }, [fetchHomeContent]);

  const handleContinueWatchingLongPress = useCallback(
    (item: JellyfinItem) => {
      setQuickActionItem(item);
    },
    []
  );

  const handleClearContinueProgress = useCallback(
    async (item: JellyfinItem) => {
      const client = clientManager.getActiveClient();
      if (!client) return;
      try {
        await client.clearPlaybackProgress(item.Id);
        clearRecentPlaybackProgress(item.Id);
        setContinueWatching((prev) => prev.filter((i) => i.Id !== item.Id));
        showSuccess('已从继续观看中移除');
      } catch {
        showError('移除失败，请稍后重试');
      }
    },
    [showSuccess, showError]
  );

  const handleManualReconnect = async () => {
    showInfo('正在重新连接服务器...');
    const ok = await reconnect();
    if (ok) {
      showSuccess('重新连接成功');
      fetchHomeContent();
    } else {
      showError('重连失败，请检查网络');
    }
  };


  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <StatusBar
        barStyle={isDark ? 'light-content' : 'dark-content'}
        backgroundColor={colors.background}
      />
      <ScrollView
        contentContainerStyle={styles.scrollContent}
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
              accessibilityLabel="搜索"
            >
              <MaterialCommunityIcons name="magnify" size={20} color={colors.textPrimary} />
            </TouchableOpacity>

            {/* Floating Media Source Switcher Button */}
            <TouchableOpacity
              style={styles.floatingSourceButton}
              onPress={onOpenSourceCenter || (() => setShowServerSwitcher(true))}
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
                  : '当前处于离线状态，点击重新连接'}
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
              <Text style={styles.welcomeHeroSubtitle}>
                {hasAnyFallbackSource
                  ? `${customSources.length} 个挂载源${
                      isPan115LoggedIn ? ` · 115网盘 (${pan115User?.userName || '已登录'})` : ''
                    }已就绪`
                  : '连接媒体服务器或挂载网盘开始播放'}
              </Text>

              <TouchableOpacity
                style={styles.welcomePrimaryBtn}
                onPress={
                  hasAnyFallbackSource && onOpenLibrariesMode
                    ? () => onOpenLibrariesMode(customSources.length > 0 ? 'custom' : 'pan115')
                    : onOpenSourceCenter || (() => setShowServerSwitcher(true))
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

              {hasAnyFallbackSource && (
                <TouchableOpacity
                  style={styles.welcomeSecondaryBtn}
                  onPress={onOpenSourceCenter || (() => setShowServerSwitcher(true))}
                  activeOpacity={0.8}
                >
                  <MaterialCommunityIcons name="plus-circle-outline" size={16} color={colors.primary} />
                  <Text style={styles.welcomeSecondaryBtnText}>管理媒体源</Text>
                </TouchableOpacity>
              )}
            </View>

            <Text style={styles.guideSectionTitle}>媒体源</Text>
            <View style={styles.guideCardsGrid}>
              <TouchableOpacity
                style={styles.guideCard}
                onPress={onOpenSourceCenter || (() => setShowServerSwitcher(true))}
                activeOpacity={0.75}
              >
                <MaterialCommunityIcons name="server-network" size={24} color={colors.primary} style={styles.guideIcon} />
                <Text style={styles.guideCardTitle}>Emby / Jellyfin</Text>
                <Text style={styles.guideCardDesc}>媒体服务器</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.guideCard}
                onPress={() => {
                  const customList = CustomSourceStorageService.getCustomSources();
                  if (customList.some((s) => s.type === 'webdav')) {
                    onOpenLibrariesMode?.('custom');
                  } else {
                    onOpenSourceCenter?.();
                  }
                }}
                activeOpacity={0.75}
              >
                <MaterialCommunityIcons name="folder-network" size={24} color={colors.primary} style={styles.guideIcon} />
                <Text style={styles.guideCardTitle}>WebDAV</Text>
                <Text style={styles.guideCardDesc}>文件挂载</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.guideCard}
                onPress={() => {
                  if (onOpenLibrariesMode) {
                    onOpenLibrariesMode('pan115');
                  } else if (onNavigateToTab) {
                    onNavigateToTab('LibrariesTab');
                  } else {
                    onOpenSourceCenter?.();
                  }
                }}
                activeOpacity={0.75}
              >
                <MaterialCommunityIcons name="cloud" size={24} color={colors.primary} style={styles.guideIcon} />
                <Text style={styles.guideCardTitle}>115 网盘</Text>
                <Text style={styles.guideCardDesc}>云盘直链</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.guideCard}
                onPress={() => {
                  const customList = CustomSourceStorageService.getCustomSources();
                  if (customList.some((s) => s.type === 'openlist')) {
                    onOpenLibrariesMode?.('custom');
                  } else {
                    onOpenSourceCenter?.();
                  }
                }}
                activeOpacity={0.75}
              >
                <MaterialCommunityIcons name="cloud-sync" size={24} color={colors.primary} style={styles.guideIcon} />
                <Text style={styles.guideCardTitle}>OpenList</Text>
                <Text style={styles.guideCardDesc}>聚合盘</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.guideCard}
                onPress={() => setShowLocalMediaModal(true)}
                activeOpacity={0.75}
              >
                <MaterialCommunityIcons name="folder-play" size={24} color={colors.primary} style={styles.guideIcon} />
                <Text style={styles.guideCardTitle}>本地视频</Text>
                <Text style={styles.guideCardDesc}>本机文件</Text>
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

                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.horizontalScroll}
                >
                  {continueWatching.map((item) => (
                    <MediaCard
                      key={item.Id}
                      item={item}
                      variant="backdrop"
                      onPress={onSelectMedia}
                      onLongPress={handleContinueWatchingLongPress}
                    />
                  ))}
                </ScrollView>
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

                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.horizontalScroll}
                >
                  {nextUpItems.map((item) => (
                    <MediaCard
                      key={`nextup_${item.Id}`}
                      item={item}
                      variant="backdrop"
                      onPress={onSelectMedia}
                      onLongPress={handleCardLongPress}
                    />
                  ))}
                </ScrollView>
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
              ) : latestItems.length === 0 ? (
                <View style={styles.emptyBox}>
                  <MaterialCommunityIcons name="filmstrip" size={32} color="#7a8296" />
                  <Text style={styles.emptyTitle}>暂无最新媒体</Text>
                </View>
              ) : (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.horizontalScroll}
                >
                  {latestItems.map((item) => (
                    <MediaCard
                      key={item.Id}
                      item={item}
                      variant="poster"
                      onPress={onSelectMedia}
                      onLongPress={handleCardLongPress}
                    />
                  ))}
                </ScrollView>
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

                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.horizontalScroll}
                >
                  {collections.map((item) => (
                    <MediaCard
                      key={item.Id}
                      item={item}
                      variant="poster"
                      onPress={onSelectMedia}
                      onLongPress={handleCardLongPress}
                    />
                  ))}
                </ScrollView>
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

                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.horizontalScroll}
                >
                  {items.map((item) => (
                    <MediaCard
                      key={`${library.Id}_${item.Id}`}
                      item={item}
                      variant="poster"
                      onPress={onSelectMedia}
                      onLongPress={handleCardLongPress}
                    />
                  ))}
                </ScrollView>
              </View>
            ))}

            {/* Local Imported Videos Section (kept after primary server content) */}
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

      {/* Global Search Modal */}
      <GlobalSearchModal
        visible={showSearch}
        onClose={() => setShowSearch(false)}
        onSelectMedia={onSelectMedia}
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
        onDownload={async (item) => {
          const client = clientManager.getActiveClient();
          if (!client) return;
          try {
            showInfo(`正在建立「${item.Name}」离线下载任务...`);
            const mediaSourceId = item.MediaSources?.[0]?.Id || item.Id;
            const streamUrl = client.getStreamingUrl(item.Id, mediaSourceId, 'direct');
            const posterUrl = client.getImageUrl(item.Id, 'Primary', 400);
            await useDownloadStore.getState().addDownload(item, streamUrl, {
              headers: client.accessToken ? { 'X-Emby-Token': client.accessToken } : undefined,
              posterUrl,
            });
            showSuccess(`已添加「${item.Name}」至离线下载队列`);
          } catch (err: any) {
            showError(`下载任务创建失败: ${err?.message || '未知错误'}`);
          }
        }}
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
        posterUrl={
          clientManager.getActiveClient() && playlistTargetItem?.Id
            ? clientManager.getActiveClient()!.getImageUrl(playlistTargetItem.Id, 'Primary', 300)
            : undefined
        }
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
    borderColor: 'rgba(0, 0, 0, 0.06)',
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
    borderColor: 'rgba(0, 0, 0, 0.06)',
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
    borderColor: 'rgba(0, 0, 0, 0.05)',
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
    borderColor: 'rgba(0, 0, 0, 0.04)',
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
    fontSize: 9.5,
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
    borderColor: 'rgba(0, 0, 0, 0.04)',
    shadowColor: '#0F172A',
    shadowOpacity: 0.03,
    shadowRadius: 8,
  },
  emptyTitle: {
    color: colors.textSecondary,
    fontSize: 13,
    marginTop: 6,
    fontWeight: '500',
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
