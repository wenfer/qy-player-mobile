import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  RefreshControl,
  ActivityIndicator,
  StatusBar,
  useWindowDimensions,
  Alert,
  BackHandler,
  NativeSyntheticEvent,
  NativeScrollEvent,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { usePan115Store } from '../../stores/pan115-store';
import { guardProFeature } from '../../stores/license-store';
import { Pan115MediaItem, Pan115File, pan115Client } from '../../services/pan115/pan115-client';
import { Pan115LoginModal } from '../../components/pan115/Pan115LoginModal';
import { useToast } from '../../components/common/Toast';
import { ThemeColors, useAppTheme } from '../../theme';
import { useTabContentBottomPadding } from '../../theme/useTabContentBottomPadding';
import type { Pan115PlayPayload } from '../../services/playback/playable-media';
import type { UnifiedMediaItem } from '../../services/media-source/types';
import { pan115MediaItemToUnified } from '../../services/media-source/providers/pan115-provider';

export type { Pan115PlayPayload };

interface Pan115ScreenProps {
  onPlayVideo: (payload: Pan115PlayPayload) => void;
  onSelectUnifiedMedia?: (
    item: UnifiedMediaItem,
    seriesEpisodes?: UnifiedMediaItem[]
  ) => void;
  embedded?: boolean;
  isFocused?: boolean;
}

export const Pan115Screen: React.FC<Pan115ScreenProps> = ({
  onPlayVideo,
  onSelectUnifiedMedia,
  embedded = false,
  isFocused = true,
}) => {
  const { colors, isDark } = useAppTheme();
  const tabBottomPadding = useTabContentBottomPadding(110);
  const { width: windowWidth } = useWindowDimensions();
  const styles = React.useMemo(() => createStyles(colors, windowWidth), [colors, windowWidth]);
  const { showError } = useToast();
  const {
    isLoggedIn,
    user,
    directoryStack,
    folders,
    mediaItems,
    isLoadingFiles,
    errorMessage,
    init,
    openFolder,
    navigateBack,
    navigateToBreadcrumb,
    refreshCurrentFolder,
    logout,
  } = usePan115Store();

  const [showLoginModal, setShowLoginModal] = useState(false);
  const [resolvingPickcode, setResolvingPickcode] = useState<string | null>(null);

  const isFocusedRef = useRef(isFocused);
  const scrollViewRef = useRef<React.ComponentRef<typeof ScrollView> | null>(null);
  const savedScrollOffsetRef = useRef(0);
  const isRestoringScrollRef = useRef(false);
  const restoreTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const currentFolderCid = directoryStack[directoryStack.length - 1]?.cid ?? '';
  const prevFolderCidRef = useRef(currentFolderCid);

  useEffect(() => {
    isFocusedRef.current = isFocused;
  }, [isFocused]);

  useEffect(() => {
    if (prevFolderCidRef.current !== currentFolderCid) {
      prevFolderCidRef.current = currentFolderCid;
      savedScrollOffsetRef.current = 0;
    }
  }, [currentFolderCid]);

  const restoreScrollPosition = useCallback(() => {
    const targetOffset = savedScrollOffsetRef.current;
    if (targetOffset <= 0) return;
    isRestoringScrollRef.current = true;
    if (restoreTimerRef.current) clearTimeout(restoreTimerRef.current);
    requestAnimationFrame(() => {
      scrollViewRef.current?.scrollTo({ y: targetOffset, animated: false });
      restoreTimerRef.current = setTimeout(() => {
        scrollViewRef.current?.scrollTo({ y: targetOffset, animated: false });
        isRestoringScrollRef.current = false;
      }, 80);
    });
  }, []);

  useEffect(() => {
    if (isFocused && !isLoadingFiles) {
      restoreScrollPosition();
    }
  }, [isFocused, isLoadingFiles, restoreScrollPosition]);

  useEffect(() => {
    return () => {
      if (restoreTimerRef.current) clearTimeout(restoreTimerRef.current);
    };
  }, []);

  const handleScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (isFocusedRef.current && !isRestoringScrollRef.current) {
      savedScrollOffsetRef.current = Math.max(0, e.nativeEvent.contentOffset.y);
    }
  }, []);

  useEffect(() => {
    init();
  }, [init]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (isFocusedRef.current && directoryStack.length > 1) {
        navigateBack();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [directoryStack.length, navigateBack]);

  const handlePlayMedia = async (item: Pan115MediaItem) => {
    if (!guardProFeature('remote-mounts')) return;
    const pickcode = item.videoFile.pickcode;
    if (!pickcode) {
      showError('无法获取该视频的提取码 (pickcode)');
      return;
    }

    if (onSelectUnifiedMedia) {
      const unifiedItem = pan115MediaItemToUnified(item);
      const siblingUnifiedItems = mediaItems.map((m) => pan115MediaItemToUnified(m));
      onSelectUnifiedMedia(unifiedItem, siblingUnifiedItems);
      return;
    }

    setResolvingPickcode(pickcode);
    try {
      const { downloadUrl, headers } = await pan115Client.getFileDownloadUrl(pickcode);
      setResolvingPickcode(null);

      const title = item.nfoMetadata?.title || item.videoFile.name;
      onPlayVideo({
        name: title,
        streamUrl: downloadUrl,
        headers,
        overview: item.nfoMetadata?.plot,
        year: item.nfoMetadata?.year,
        posterUrl: item.posterUrl,
        pickcode,
      });
    } catch (err: unknown) {
      setResolvingPickcode(null);
      const msg = err instanceof Error ? err.message : '获取 115 播放直链失败';
      showError(msg);
    }
  };

  const handleLogoutPress = () => {
    Alert.alert('退出 115 网盘', '确定要退出当前 115 网盘账号登录吗？', [
      { text: '取消', style: 'cancel' },
      { text: '退出登录', style: 'destructive', onPress: logout },
    ]);
  };

  const headerBar = (
    <View style={[styles.header, embedded && styles.embeddedHeader]}>
      <View style={styles.headerLeft}>
        <MaterialCommunityIcons name="cloud" size={embedded ? 20 : 26} color={colors.primary} />
        <Text style={[styles.headerTitle, embedded && styles.embeddedHeaderTitle]}>
          115 网盘
        </Text>
      </View>

      {isLoggedIn && (
        <View style={styles.headerRight}>
          <TouchableOpacity
            style={styles.iconAction}
            onPress={refreshCurrentFolder}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <MaterialCommunityIcons name="refresh" size={20} color={colors.textSecondary} />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.userBadge}
            onPress={handleLogoutPress}
            activeOpacity={0.7}
          >
            <MaterialCommunityIcons name="account-circle" size={16} color={colors.primary} />
            <Text style={styles.userNameText} numberOfLines={1}>
              {user?.userName || '已登录'}
            </Text>
            <MaterialCommunityIcons name="logout" size={14} color={colors.textMuted} />
          </TouchableOpacity>
        </View>
      )}
    </View>
  );

  const mainContent = (
    <View style={styles.container}>
      {headerBar}

        {!isLoggedIn ? (
          /* Not Logged In State */
          <View style={styles.emptyContainer}>
            <View style={styles.emptyIconCircle}>
              <MaterialCommunityIcons name="folder-sync-outline" size={44} color={colors.textMuted} />
            </View>
            <Text style={styles.emptyHeading}>未连接 115 网盘</Text>
            <TouchableOpacity
              style={[styles.bigLoginBtn, { marginTop: 12 }]}
              onPress={() => {
                if (!guardProFeature('remote-mounts')) return;
                setShowLoginModal(true);
              }}
              activeOpacity={0.8}
            >
              <MaterialCommunityIcons name="qrcode-scan" size={18} color="#FFFFFF" />
              <Text style={styles.bigLoginBtnText}>登录 115</Text>
            </TouchableOpacity>
          </View>
        ) : (
          /* Logged In Content */
          <View style={styles.body}>
            {/* Breadcrumb Navigation Bar */}
            <View style={styles.breadcrumbBar}>
              {directoryStack.length > 1 && (
                <TouchableOpacity
                  style={styles.backBtn}
                  onPress={navigateBack}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <MaterialCommunityIcons name="arrow-left" size={18} color={colors.textSecondary} />
                </TouchableOpacity>
              )}
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                {directoryStack.map((crumb, idx) => {
                  const isLast = idx === directoryStack.length - 1;
                  return (
                    <TouchableOpacity
                      key={crumb.cid + idx}
                      style={styles.crumbItem}
                      onPress={() => navigateToBreadcrumb(idx)}
                      disabled={isLast}
                    >
                      <Text style={[styles.crumbText, isLast && styles.crumbTextActive]}>
                        {crumb.name}
                      </Text>
                      {!isLast && (
                        <MaterialCommunityIcons
                          name="chevron-right"
                          size={14}
                          color="#7a8296"
                        />
                      )}
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>

            {isLoadingFiles ? (
              <View style={styles.loadingBox}>
                <ActivityIndicator size="small" color={colors.primary} />
                <Text style={styles.loadingText}>加载中...</Text>
              </View>
            ) : errorMessage ? (
              <View style={styles.errorBox}>
                <MaterialCommunityIcons name="alert-circle-outline" size={36} color="#e5484d" />
                <Text style={styles.errorText}>{errorMessage}</Text>
                <TouchableOpacity style={styles.retryBtn} onPress={refreshCurrentFolder}>
                  <Text style={styles.retryBtnText}>重试</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <ScrollView
                ref={scrollViewRef}
                style={styles.scrollArea}
                contentContainerStyle={[styles.scrollContent, { paddingBottom: tabBottomPadding }]}
                showsVerticalScrollIndicator={false}
                refreshControl={
                  <RefreshControl
                    refreshing={isLoadingFiles}
                    onRefresh={refreshCurrentFolder}
                    tintColor={colors.primary}
                  />
                }
                onScroll={handleScroll}
                scrollEventThrottle={16}
              >
                {/* 1. Folders Section */}
                {folders.length > 0 && (
                  <View style={styles.section}>
                    <Text style={styles.sectionTitle}>文件夹 ({folders.length})</Text>
                    <View style={styles.foldersGrid}>
                      {folders.map((folder: Pan115File) => (
                        <TouchableOpacity
                          key={folder.id}
                          style={styles.folderCard}
                          onPress={() => openFolder(folder.id, folder.name)}
                          activeOpacity={0.7}
                        >
                          <MaterialCommunityIcons name="folder" size={24} color="#7a8296" />
                          <Text style={styles.folderName} numberOfLines={2}>
                            {folder.name}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </View>
                )}

                {/* 2. NFO-Enriched Media Wall */}
                {mediaItems.length > 0 && (
                  <View style={styles.section}>
                    <Text style={styles.sectionTitle}>
                      视频 ({mediaItems.length})
                    </Text>
                    <View style={styles.mediaGrid}>
                      {mediaItems.map((item: Pan115MediaItem) => {
                        const isResolving = resolvingPickcode === item.videoFile.pickcode;
                        const title = item.nfoMetadata?.title || item.videoFile.name;
                        const year = item.nfoMetadata?.year;
                        const rating = item.nfoMetadata?.rating;
                        const plot = item.nfoMetadata?.plot;

                        return (
                          <TouchableOpacity
                            key={item.videoFile.id}
                            style={styles.mediaCard}
                            onPress={() => handlePlayMedia(item)}
                            activeOpacity={0.8}
                          >
                            <View style={styles.posterContainer}>
                              {item.posterUrl ? (
                                <Image
                                  source={{ uri: item.posterUrl }}
                                  recyclingKey={item.posterUrl}
                                  style={styles.posterImage}
                                  contentFit="cover"
                                  cachePolicy="memory-disk"
                                  transition={300}
                                />
                              ) : (
                                <View style={styles.posterPlaceholder}>
                                  <MaterialCommunityIcons
                                    name="movie-open-outline"
                                    size={36}
                                    color="#4B5563"
                                  />
                                </View>
                              )}

                              {/* Rating badge */}
                              {rating !== undefined && (
                                <View style={styles.ratingBadge}>
                                  <MaterialCommunityIcons name="star" size={11} color={colors.gold} />
                                  <Text style={styles.ratingText}>{rating}</Text>
                                </View>
                              )}

                              {/* Play Action Overlay */}
                              <View style={styles.playOverlay}>
                                {isResolving ? (
                                  <ActivityIndicator size="small" color="#FFFFFF" />
                                ) : (
                                  <MaterialCommunityIcons
                                    name="play-circle"
                                    size={38}
                                    color="rgba(255, 255, 255, 0.9)"
                                  />
                                )}
                              </View>
                            </View>

                            <View style={styles.cardInfo}>
                              <Text style={styles.mediaTitle} numberOfLines={1}>
                                {title}
                              </Text>
                              <View style={styles.mediaSubRow}>
                                {year && <Text style={styles.yearText}>{year}</Text>}
                                {item.nfoMetadata?.genres?.[0] && (
                                  <Text style={styles.genreText}>
                                    {item.nfoMetadata.genres[0]}
                                  </Text>
                                )}
                              </View>
                              {plot && (
                                <Text style={styles.plotText} numberOfLines={2}>
                                  {plot}
                                </Text>
                              )}
                            </View>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>
                )}

                {/* Empty directory */}
                {folders.length === 0 && mediaItems.length === 0 && (
                  <View style={styles.emptyFolderBox}>
                    <MaterialCommunityIcons name="folder-open-outline" size={48} color="#4B5563" />
                    <Text style={styles.emptyFolderText}>空目录</Text>
                  </View>
                )}
              </ScrollView>
            )}
          </View>
        )}

        {/* Login Modal */}
        <Pan115LoginModal
          visible={showLoginModal}
          onClose={() => setShowLoginModal(false)}
          onSuccess={() => {
            setShowLoginModal(false);
            refreshCurrentFolder();
          }}
        />
    </View>
  );

  if (embedded) {
    return mainContent;
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      {mainContent}
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors, windowWidth: number) => {
  const folderCols = windowWidth >= 768 ? 5 : 3;
  const folderCardWidth = Math.floor((windowWidth - 32 - 10 * (folderCols - 1)) / folderCols);
  const mediaCols = windowWidth >= 768 ? 4 : 2;
  const mediaCardWidth = Math.floor((windowWidth - 32 - 12 * (mediaCols - 1)) / mediaCols);

  return StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
  },
  embeddedHeader: {
    paddingVertical: 6,
    backgroundColor: colors.background,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerTitle: {
    color: colors.textPrimary,
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  embeddedHeaderTitle: {
    fontSize: 15,
    fontWeight: '600',
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconAction: {
    padding: 6,
  },
  userBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceSub,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 6,
  },
  userNameText: {
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: '600',
    maxWidth: 90,
  },
  emptyContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 30,
  },
  emptyIconCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: colors.surfaceSub,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  emptyHeading: {
    color: colors.textPrimary,
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 8,
  },
  bigLoginBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primary,
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: 10,
    gap: 8,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
    elevation: 2,
  },
  bigLoginBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
  body: {
    flex: 1,
  },
  breadcrumbBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.surfaceSub,
  },
  backBtn: {
    marginRight: 8,
    padding: 4,
  },
  crumbItem: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  crumbText: {
    color: colors.textSecondary,
    fontSize: 13,
    marginRight: 4,
  },
  crumbTextActive: {
    color: colors.primary,
    fontWeight: '600',
  },
  loadingBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  loadingText: {
    color: colors.textSecondary,
    fontSize: 13,
    marginTop: 12,
  },
  errorBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  errorText: {
    color: '#e5484d',
    fontSize: 14,
    marginTop: 10,
    textAlign: 'center',
  },
  retryBtn: {
    backgroundColor: colors.surfaceSub,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
    marginTop: 14,
    borderWidth: 1,
    borderColor: colors.border,
  },
  retryBtnText: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: '600',
  },
  scrollArea: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 110,
  },
  section: {
    marginBottom: 24,
  },
  sectionTitle: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 12,
  },
  foldersGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  folderCard: {
    width: folderCardWidth,
    backgroundColor: colors.surface,
    borderRadius: 10,
    padding: 10,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: '#000',
    shadowOpacity: 0.03,
    shadowRadius: 2,
    elevation: 1,
  },
  folderName: {
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: '500',
    textAlign: 'center',
    marginTop: 6,
  },
  mediaGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  mediaCard: {
    width: mediaCardWidth,
    backgroundColor: colors.surface,
    borderRadius: 10,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 8,
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 3,
    elevation: 1,
  },
  posterContainer: {
    width: '100%',
    aspectRatio: 2 / 3,
    backgroundColor: colors.surfaceSub,
    position: 'relative',
  },
  posterImage: {
    width: '100%',
    height: '100%',
  },
  posterPlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ratingBadge: {
    position: 'absolute',
    top: 8,
    right: 8,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.75)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    gap: 3,
  },
  ratingText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  playOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0, 0, 0, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardInfo: {
    padding: 10,
  },
  mediaTitle: {
    color: colors.textPrimary,
    fontSize: 13,
    fontWeight: '600',
  },
  mediaSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
  },
  yearText: {
    color: colors.textSecondary,
    fontSize: 11,
    fontVariant: ['tabular-nums'],
  },
  genreText: {
    color: colors.textSecondary,
    fontSize: 11,
    fontWeight: '400',
  },
  plotText: {
    color: colors.textSecondary,
    fontSize: 11,
    lineHeight: 15,
    marginTop: 4,
  },
  emptyFolderBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
  },
  emptyFolderText: {
    color: colors.textMuted,
    fontSize: 13,
    marginTop: 10,
  },
  });
};
