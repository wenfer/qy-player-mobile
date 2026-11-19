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
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  onSelectMedia,
  onOpenLibraries,
  onAddNewServer,
}) => {
  const { activeServer, logout, reconnect, reconnectStatus, isReconnecting } =
    useAuthStore();
  const { showSuccess, showError, showInfo } = useToast();

  const [libraries, setLibraries] = useState<JellyfinLibrary[]>([]);
  const [continueWatching, setContinueWatching] = useState<JellyfinItem[]>([]);
  const [latestItems, setLatestItems] = useState<JellyfinItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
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
        {/* Top Header Bar */}
        <View style={styles.topBar}>
          <View>
            <Text style={styles.appTitle}>QY Player</Text>
            <Text style={styles.welcomeUser}>
              {activeServer?.name} · {activeServer?.username}
            </Text>
          </View>

          <View style={styles.topBarRight}>
            <TouchableOpacity
              style={styles.headerActionBtn}
              onPress={() => setShowServerSwitcher(true)}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <MaterialCommunityIcons name="server-network" size={18} color={colors.textSecondary} />
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.headerActionBtn, styles.logoutBtn]}
              onPress={logout}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <MaterialCommunityIcons name="logout" size={17} color={colors.error} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Server Status Ribbon if offline or checking */}
        {reconnectStatus !== 'connected' && (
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
    paddingBottom: 32,
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 16,
  },
  appTitle: {
    color: colors.textPrimary,
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  welcomeUser: {
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  topBarRight: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerActionBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 10,
    borderWidth: 1,
    borderColor: colors.border,
  },
  logoutBtn: {
    backgroundColor: colors.errorLight,
    borderColor: '#FECACA',
  },
  statusRibbon: {
    marginHorizontal: 20,
    marginBottom: 16,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  statusRibbonLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: 8,
  },
  statusRibbonText: {
    color: colors.textSecondary,
    fontSize: 12,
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
    fontSize: 17,
    fontWeight: '600',
  },
  sectionCount: {
    color: colors.textMuted,
    fontSize: 12,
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
    borderRadius: 12,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  emptyTitle: {
    color: colors.textSecondary,
    fontSize: 13,
    marginTop: 6,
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
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 3,
    elevation: 1,
  },
  libraryIconWrapper: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: colors.surfaceSub,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  libraryName: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
  },
  libraryType: {
    color: colors.textMuted,
    fontSize: 11,
    marginTop: 2,
  },
});
