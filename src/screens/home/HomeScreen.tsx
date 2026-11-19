import React, { useState, useEffect, useCallback } from 'react';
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
import { useDrawerStore } from '../../stores/drawer-store';
import { clientManager } from '../../services/api/client-manager';
import {
  JellyfinLibrary,
  JellyfinItem,
} from '../../services/api/jellyfin-client';
import { ServerSwitcherModal } from '../../components/auth/ServerSwitcherModal';
import { MediaCard } from '../../components/media/MediaCard';
import { useToast } from '../../components/common/Toast';
import { colors } from '../../theme';

interface HomeScreenProps {
  onSelectMedia: (item: JellyfinItem) => void;
  onOpenLibraries?: () => void;
  onAddNewServer?: () => void;
  onOpenSourceCenter?: () => void;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  onSelectMedia,
  onOpenLibraries,
  onAddNewServer,
  onOpenSourceCenter,
}) => {
  const { activeServer, logout, reconnect, reconnectStatus, isReconnecting } =
    useAuthStore();
  const { openDrawer } = useDrawerStore();
  const { showSuccess, showError, showInfo } = useToast();

  const [libraries, setLibraries] = useState<JellyfinLibrary[]>([]);
  const [continueWatching, setContinueWatching] = useState<JellyfinItem[]>([]);
  const [latestItems, setLatestItems] = useState<JellyfinItem[]>([]);
  const [isLoading, setIsLoading] = useState(Boolean(activeServer));
  const [refreshing, setRefreshing] = useState(false);
  const [showServerSwitcher, setShowServerSwitcher] = useState(false);

  const fetchHomeContent = useCallback(async () => {
    const client = clientManager.getActiveClient();
    if (!client) return;

    try {
      // Parallel fetch views, continue watching, and latest items
      const [viewsResult, continueResult, latestResult] =
        await Promise.allSettled([
          client.getViews(),
          client.getContinueWatching(),
          client.getLatestMedia(undefined, 16),
        ]);

      if (viewsResult.status === 'fulfilled') {
        setLibraries(viewsResult.value);
      }
      if (continueResult.status === 'fulfilled') {
        setContinueWatching(continueResult.value);
      }
      if (latestResult.status === 'fulfilled') {
        setLatestItems(latestResult.value);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '加载首页数据失败';
      showError(msg);
    } finally {
      setIsLoading(false);
      setRefreshing(false);
    }
  }, [showError]);

  // Load home data on active server change
  useEffect(() => {
    let isMounted = true;
    if (activeServer) {
      const client = clientManager.getActiveClient();
      if (client) {
        Promise.allSettled([
          client.getViews(),
          client.getContinueWatching(),
          client.getLatestMedia(undefined, 16),
        ]).then(([viewsRes, continueRes, latestRes]) => {
          if (isMounted) {
            if (viewsRes.status === 'fulfilled') setLibraries(viewsRes.value);
            if (continueRes.status === 'fulfilled') setContinueWatching(continueRes.value);
            if (latestRes.status === 'fulfilled') setLatestItems(latestRes.value);
            setIsLoading(false);
          }
        });
      }
    }
    return () => {
      isMounted = false;
    };
  }, [activeServer]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    fetchHomeContent();
  }, [fetchHomeContent]);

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

  const getLibraryIcon = (collectionType: string) => {
    switch (collectionType?.toLowerCase()) {
      case 'movies':
        return 'movie-roll' as const;
      case 'tvshows':
      case 'series':
        return 'television-classic' as const;
      case 'music':
      case 'audio':
        return 'music' as const;
      case 'books':
        return 'book-open-page-variant' as const;
      case 'photos':
        return 'image-multiple' as const;
      default:
        return 'folder-play-outline' as const;
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <StatusBar barStyle="dark-content" backgroundColor={colors.background} />
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor="#3B82F6"
            colors={['#3B82F6']}
          />
        }
      >
        {/* Top Header Bar (Drawer Menu + Title + Floating Source Switcher) */}
        <View style={styles.topBar}>
          <View style={styles.topBarLeft}>
            <TouchableOpacity
              style={styles.menuButton}
              onPress={openDrawer}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              activeOpacity={0.7}
            >
              <MaterialCommunityIcons name="menu" size={22} color={colors.textPrimary} />
            </TouchableOpacity>

            <View style={styles.titleColumn}>
              <Text style={styles.appTitle} numberOfLines={1}>
                QY Player
              </Text>
              <Text style={styles.headerSubtitle} numberOfLines={1}>
                个人影音中心
              </Text>
            </View>
          </View>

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
              <View style={styles.welcomeBadge}>
                <MaterialCommunityIcons name="play-box-multiple" size={15} color={colors.primary} />
                <Text style={styles.welcomeBadgeText}>流媒体与私有网盘聚合</Text>
              </View>

              <Text style={styles.welcomeHeroTitle}>欢迎使用 QY Player</Text>
              <Text style={styles.welcomeHeroSubtitle}>
                随时随地连接您的私有影视库。无需单一绑定，支持 Emby、Jellyfin、115 云盘直链以及 WebDAV / AList 本地与网络挂载源。
              </Text>

              <TouchableOpacity
                style={styles.welcomePrimaryBtn}
                onPress={onOpenSourceCenter || (() => setShowServerSwitcher(true))}
                activeOpacity={0.8}
              >
                <MaterialCommunityIcons name="plus-circle" size={18} color="#FFFFFF" />
                <Text style={styles.welcomePrimaryBtnText}>添加与管理媒体源</Text>
              </TouchableOpacity>
            </View>

            <Text style={styles.guideSectionTitle}>支持的媒体源类型</Text>
            <View style={styles.guideCardsGrid}>
              <TouchableOpacity
                style={styles.guideCard}
                onPress={onOpenSourceCenter || (() => setShowServerSwitcher(true))}
                activeOpacity={0.75}
              >
                <View style={[styles.guideIconTile, { backgroundColor: colors.primaryLight }]}>
                  <MaterialCommunityIcons name="server-network" size={22} color={colors.primary} />
                </View>
                <Text style={styles.guideCardTitle}>Emby / Jellyfin</Text>
                <Text style={styles.guideCardDesc}>个人媒体中心与海报墙同步</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.guideCard}
                onPress={onOpenSourceCenter || (() => setShowServerSwitcher(true))}
                activeOpacity={0.75}
              >
                <View style={[styles.guideIconTile, { backgroundColor: colors.indigoLight }]}>
                  <MaterialCommunityIcons name="folder-network" size={22} color={colors.indigo} />
                </View>
                <Text style={styles.guideCardTitle}>WebDAV 挂载</Text>
                <Text style={styles.guideCardDesc}>群晖 NAS 与 NFO 本地刮削</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.guideCard}
                onPress={onOpenSourceCenter || (() => setShowServerSwitcher(true))}
                activeOpacity={0.75}
              >
                <View style={[styles.guideIconTile, { backgroundColor: colors.purpleLight }]}>
                  <MaterialCommunityIcons name="cloud" size={22} color={colors.purple} />
                </View>
                <Text style={styles.guideCardTitle}>115 云盘</Text>
                <Text style={styles.guideCardDesc}>原画极速免下载直链播放</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.guideCard}
                onPress={onOpenSourceCenter || (() => setShowServerSwitcher(true))}
                activeOpacity={0.75}
              >
                <View style={[styles.guideIconTile, { backgroundColor: colors.warningLight }]}>
                  <MaterialCommunityIcons name="cloud-sync" size={22} color={colors.warning} />
                </View>
                <Text style={styles.guideCardTitle}>AList 聚合挂载</Text>
                <Text style={styles.guideCardDesc}>多网盘多存储一键访问</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <>
            {/* Section 1: Continue Watching (AC-MEDIA-01) */}
            {continueWatching.length > 0 && (
              <View style={styles.sectionContainer}>
                <View style={styles.sectionHeader}>
                  <Text style={styles.sectionTitle}>继续观看</Text>
                  <Text style={styles.sectionCount}>{continueWatching.length} 部未完</Text>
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
                    />
                  ))}
                </ScrollView>
              </View>
            )}

            {/* Section 2: Latest Added (AC-MEDIA-01) */}
            <View style={styles.sectionContainer}>
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>最新入库</Text>
                {latestItems.length > 0 && (
                  <Text style={styles.sectionCount}>{latestItems.length} 部更新</Text>
                )}
              </View>

              {isLoading && latestItems.length === 0 ? (
                <View style={styles.loadingBox}>
                  <ActivityIndicator size="small" color="#3B82F6" />
                  <Text style={styles.loadingText}>正在载入媒体海报墙...</Text>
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
                    />
                  ))}
                </ScrollView>
              )}
            </View>

            {/* Section 3: Media Libraries Classification */}
            <View style={styles.sectionContainer}>
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>媒体库</Text>
                <TouchableOpacity onPress={onOpenLibraries}>
                  <Text style={styles.sectionMore}>查看全部</Text>
                </TouchableOpacity>
              </View>

              <View style={styles.libraryGrid}>
                {libraries.map((lib) => (
                  <TouchableOpacity
                    key={lib.Id}
                    style={styles.libraryCard}
                    activeOpacity={0.75}
                    onPress={onOpenLibraries}
                  >
                    <View style={styles.libraryIconWrapper}>
                      <MaterialCommunityIcons
                        name={getLibraryIcon(lib.CollectionType)}
                        size={22}
                        color="#a3a9b8"
                      />
                    </View>
                    <Text style={styles.libraryName} numberOfLines={1}>
                      {lib.Name}
                    </Text>
                    <Text style={styles.libraryType}>
                      {lib.CollectionType || 'mixed'}
                    </Text>
                  </TouchableOpacity>
                ))}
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
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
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
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 14,
  },
  topBarLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 12,
    gap: 12,
  },
  menuButton: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.06)',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  titleColumn: {
    flex: 1,
  },
  appTitle: {
    color: colors.textPrimary,
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  headerSubtitle: {
    color: colors.textSecondary,
    fontSize: 11,
    fontWeight: '500',
    marginTop: 1,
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
    marginHorizontal: 20,
    marginBottom: 20,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.05)',
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 14,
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
    marginBottom: 28,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    marginBottom: 12,
  },
  sectionTitle: {
    color: colors.textPrimary,
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  sectionCount: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  sectionMore: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: '600',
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
  libraryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 20,
    justifyContent: 'space-between',
  },
  libraryCard: {
    width: '48%',
    backgroundColor: colors.surface,
    borderRadius: 18,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.04)',
    alignItems: 'center',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 2,
  },
  libraryIconWrapper: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  libraryName: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: '700',
    textAlign: 'center',
    letterSpacing: -0.2,
  },
  libraryType: {
    color: colors.textMuted,
    fontSize: 11,
    marginTop: 2,
    fontWeight: '500',
  },
  welcomeSection: {
    paddingHorizontal: 20,
    paddingTop: 8,
  },
  welcomeHeroCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.05)',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.08,
    shadowRadius: 14,
    elevation: 3,
    marginBottom: 24,
  },
  welcomeBadge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primaryLight,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    gap: 5,
    marginBottom: 12,
  },
  welcomeBadgeText: {
    color: colors.primary,
    fontSize: 11.5,
    fontWeight: '700',
  },
  welcomeHeroTitle: {
    color: colors.textPrimary,
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.4,
    marginBottom: 8,
  },
  welcomeHeroSubtitle: {
    color: colors.textSecondary,
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 20,
  },
  welcomePrimaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    paddingVertical: 13,
    borderRadius: 12,
    gap: 8,
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 4,
  },
  welcomePrimaryBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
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
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.05)',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  guideIconTile: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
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
