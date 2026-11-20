import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  StatusBar,
  Dimensions,
  BackHandler,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { BlurView } from 'expo-blur';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import {
  JellyfinItem,
  JellyfinPerson,
} from '../../services/api/jellyfin-client';
import { clientManager } from '../../services/api/client-manager';
import { useToast } from '../../components/common/Toast';
import { colors } from '../../theme';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

interface MediaDetailScreenProps {
  itemId: string;
  initialItem?: JellyfinItem;
  onBack: () => void;
  onPlay: (
    item: JellyfinItem,
    episode?: JellyfinItem,
    nextEpisode?: JellyfinItem,
    seriesEpisodes?: JellyfinItem[]
  ) => void;
}

export const MediaDetailScreen: React.FC<MediaDetailScreenProps> = ({
  itemId,
  initialItem,
  onBack,
  onPlay,
}) => {
  const { showError } = useToast();
  const client = clientManager.getActiveClient();

  const [item, setItem] = useState<JellyfinItem | undefined>(initialItem);
  const [isLoading, setIsLoading] = useState(!initialItem);

  // Series-specific state
  const [seasons, setSeasons] = useState<JellyfinItem[]>([]);
  const [selectedSeasonId, setSelectedSeasonId] = useState<string | null>(null);
  const [episodes, setEpisodes] = useState<JellyfinItem[]>([]);
  const [isLoadingEpisodes, setIsLoadingEpisodes] = useState(false);

  // User request: Default to reverse order (倒序), optimized layout without preview images
  const [isDescending, setIsDescending] = useState(true);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

  const { width: windowWidth } = useWindowDimensions();
  const numGridCols = windowWidth >= 600 ? 6 : 4;
  const gridGap = 8;
  const contentPadding = 20;
  const gridCardWidth = Math.floor(
    (windowWidth - contentPadding * 2 - (numGridCols - 1) * gridGap) / numGridCols
  );

  const chronologicalEpisodes = useMemo(() => {
    return [...episodes].sort((a, b) => (a.IndexNumber ?? 0) - (b.IndexNumber ?? 0));
  }, [episodes]);

  const displayedEpisodes = useMemo(() => {
    return isDescending
      ? [...episodes].sort((a, b) => (b.IndexNumber ?? 0) - (a.IndexNumber ?? 0))
      : [...episodes].sort((a, b) => (a.IndexNumber ?? 0) - (b.IndexNumber ?? 0));
  }, [episodes, isDescending]);

  const handleEpisodePress = (ep: JellyfinItem) => {
    if (!item) return;
    const chronoIdx = chronologicalEpisodes.findIndex((e) => e.Id === ep.Id);
    const nextEp = chronoIdx >= 0 ? chronologicalEpisodes[chronoIdx + 1] : undefined;
    onPlay(item, ep, nextEp, chronologicalEpisodes);
  };

  // Hardware back button support on Android
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack();
      return true;
    });
    return () => {
      subscription.remove();
    };
  }, [onBack]);

  // Load item details
  useEffect(() => {
    let isMounted = true;
    if (client) {
      client
        .getItemDetails(itemId)
        .then((detail) => {
          if (isMounted) {
            setItem(detail);
            setIsLoading(false);
          }
        })
        .catch((err: unknown) => {
          if (isMounted) {
            setIsLoading(false);
            const msg = err instanceof Error ? err.message : '获取详情失败';
            showError(msg);
          }
        });
    }
    return () => {
      isMounted = false;
    };
  }, [client, itemId, showError]);

  // Load seasons if series
  useEffect(() => {
    let isMounted = true;
    if (client && item?.Type === 'Series') {
      client
        .getSeasons(item.Id)
        .then((loadedSeasons) => {
          if (isMounted && loadedSeasons.length > 0) {
            setSeasons(loadedSeasons);
            setSelectedSeasonId(loadedSeasons[0].Id);
          }
        })
        .catch(() => {});
    }
    return () => {
      isMounted = false;
    };
  }, [client, item]);

  // Load episodes when season changes
  useEffect(() => {
    let isMounted = true;
    if (client && item && selectedSeasonId) {
      client
        .getEpisodes(item.Id, selectedSeasonId)
        .then((loadedEpisodes) => {
          if (isMounted) {
            setEpisodes(loadedEpisodes);
            setIsLoadingEpisodes(false);
          }
        })
        .catch((err: unknown) => {
          if (isMounted) {
            setIsLoadingEpisodes(false);
            const msg = err instanceof Error ? err.message : '加载分集失败';
            showError(msg);
          }
        });
    }
    return () => {
      isMounted = false;
    };
  }, [client, item, selectedSeasonId, showError]);

  if (isLoading || !item) {
    return (
      <SafeAreaView style={styles.loadingContainer}>
        <StatusBar barStyle="light-content" backgroundColor="#0B0E14" />
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={styles.loadingText}>正在载入媒体详情...</Text>
      </SafeAreaView>
    );
  }

  // Backdrop and Primary Image URLs
  const backdropUrl = client
    ? client.getImageUrl(item.Id, 'Backdrop', 720)
    : undefined;
  const primaryUrl = client
    ? client.getImageUrl(item.Id, 'Primary', 400)
    : undefined;

  // Format runtime
  const formatRuntime = (ticks?: number) => {
    if (!ticks) return null;
    const totalMinutes = Math.round(ticks / (10000 * 1000 * 60));
    const hours = Math.floor(totalMinutes / 60);
    const mins = totalMinutes % 60;
    return hours > 0 ? `${hours}小时 ${mins}分钟` : `${mins}分钟`;
  };

  // Playback resume calculation
  let resumeText = '开始播放';
  if (
    item.UserData?.PlaybackPositionTicks &&
    item.RunTimeTicks &&
    item.RunTimeTicks > 0
  ) {
    const resumeMins = Math.floor(
      item.UserData.PlaybackPositionTicks / (10000 * 1000 * 60)
    );
    resumeText = `继续播放 (${resumeMins}分钟处)`;
  }

  const handleMainPlayPress = () => {
    if (item.Type === 'Series' && chronologicalEpisodes.length > 0) {
      const targetIdx = chronologicalEpisodes.findIndex((ep) => !ep.UserData?.Played);
      const chosenIdx = targetIdx >= 0 ? targetIdx : 0;
      const targetEp = chronologicalEpisodes[chosenIdx];
      const nextEp = chronologicalEpisodes[chosenIdx + 1];
      onPlay(item, targetEp, nextEp, chronologicalEpisodes);
    } else {
      onPlay(item);
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['bottom']}>
      <StatusBar barStyle="light-content" backgroundColor="transparent" translucent />
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Backdrop Banner Header */}
        <View style={styles.backdropBox}>
          {backdropUrl ? (
            <Image
              source={{ uri: backdropUrl }}
              style={styles.backdropImage}
              contentFit="cover"
              cachePolicy="memory-disk"
            />
          ) : (
            <View style={styles.backdropPlaceholder} />
          )}

          {/* Gradient-like dark overlay */}
          <View style={styles.backdropOverlay} />

          {/* Back button with Frosted Glass BlurView */}
          <TouchableOpacity
            style={styles.backButton}
            onPress={onBack}
            activeOpacity={0.8}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <BlurView intensity={70} tint="dark" style={styles.backButtonBlur}>
              <MaterialCommunityIcons name="arrow-left" size={20} color="#FFFFFF" />
            </BlurView>
          </TouchableOpacity>
        </View>

        {/* Content Section */}
        <View style={styles.mainInfoSection}>
          <View style={styles.headerRow}>
            {/* Poster Thumbnail */}
            <View style={styles.posterWrapper}>
              {primaryUrl ? (
                <Image
                  source={{ uri: primaryUrl }}
                  style={styles.posterImage}
                  contentFit="cover"
                  cachePolicy="memory-disk"
                />
              ) : (
                <View style={styles.posterPlaceholder}>
                  <MaterialCommunityIcons name="filmstrip" size={32} color="#6B7280" />
                </View>
              )}
            </View>

            {/* Title, Year, Rating */}
            <View style={styles.metaColumn}>
              <Text style={styles.title} numberOfLines={2}>
                {item.Name}
              </Text>

              {item.SeriesName && (
                <Text style={styles.seriesName}>{item.SeriesName}</Text>
              )}

              <View style={styles.metaBadgesRow}>
                {item.ProductionYear && (
                  <View style={styles.metaBadge}>
                    <Text style={styles.metaBadgeText}>{item.ProductionYear}</Text>
                  </View>
                )}

                {item.OfficialRating && (
                  <View style={styles.metaBadge}>
                    <Text style={styles.metaBadgeText}>{item.OfficialRating}</Text>
                  </View>
                )}

                {item.CommunityRating && item.CommunityRating > 0 && (
                  <View style={[styles.metaBadge, styles.ratingBadge]}>
                    <MaterialCommunityIcons name="star" size={12} color={colors.gold} />
                    <Text style={[styles.metaBadgeText, styles.ratingBadgeText]}>
                      {item.CommunityRating.toFixed(1)}
                    </Text>
                  </View>
                )}
              </View>

              {item.RunTimeTicks && (
                <Text style={styles.runtimeText}>
                  时长: {formatRuntime(item.RunTimeTicks)}
                </Text>
              )}
            </View>
          </View>

          {/* Action CTA: Play / Resume */}
          <TouchableOpacity
            style={styles.playButton}
            onPress={handleMainPlayPress}
            activeOpacity={0.8}
          >
            <MaterialCommunityIcons name="play" size={20} color="#FFFFFF" />
            <Text style={styles.playButtonText}>{resumeText}</Text>
          </TouchableOpacity>

          {/* Genres Chips */}
          {item.Genres && item.Genres.length > 0 && (
            <View style={styles.genresRow}>
              {item.Genres.map((g) => (
                <View key={g} style={styles.genreChip}>
                  <Text style={styles.genreChipText}>{g}</Text>
                </View>
              ))}
            </View>
          )}

          {/* Overview */}
          {item.Overview && (
            <View style={styles.overviewSection}>
              <Text style={styles.sectionHeader}>剧情梗概</Text>
              <Text style={styles.overviewText}>{item.Overview}</Text>
            </View>
          )}

          {/* People / Cast Section */}
          {item.People && item.People.length > 0 && (
            <View style={styles.castSection}>
              <Text style={styles.sectionHeader}>演职员</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.castScroll}
              >
                {item.People.map((person: JellyfinPerson, idx: number) => {
                  const personImg =
                    client && person.Id && person.PrimaryImageTag
                      ? client.getImageUrl(person.Id, 'Primary', 150)
                      : undefined;
                  return (
                    <View key={person.Id ?? `${person.Name}_${idx}`} style={styles.personCard}>
                      <View style={styles.personAvatarBox}>
                        {personImg ? (
                          <Image
                            source={{ uri: personImg }}
                            style={styles.personAvatar}
                            contentFit="cover"
                            cachePolicy="memory-disk"
                          />
                        ) : (
                          <MaterialCommunityIcons name="account" size={26} color="#6B7280" />
                        )}
                      </View>
                      <Text style={styles.personName} numberOfLines={1}>
                        {person.Name}
                      </Text>
                      {person.Role && (
                        <Text style={styles.personRole} numberOfLines={1}>
                          {person.Role}
                        </Text>
                      )}
                    </View>
                  );
                })}
              </ScrollView>
            </View>
          )}

          {/* Series: Seasons and Episodes */}
          {item.Type === 'Series' && (
            <View style={styles.seriesSection}>
              {/* Header with Title and Sorting/View Controls */}
              <View style={styles.seriesSectionHeaderRow}>
                <View style={styles.seriesTitleCol}>
                  <Text style={styles.sectionHeader}>剧集选集</Text>
                  {episodes.length > 0 && (
                    <Text style={styles.episodesMetaCount}>
                      共 {episodes.length} 集 · {isDescending ? '倒序' : '正序'}
                    </Text>
                  )}
                </View>

                {episodes.length > 0 && (
                  <View style={styles.seriesActionControls}>
                    {/* Sort Order Button (倒序/正序) */}
                    <TouchableOpacity
                      style={styles.controlPillBtn}
                      onPress={() => setIsDescending((prev) => !prev)}
                      activeOpacity={0.75}
                      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                    >
                      <MaterialCommunityIcons
                        name={isDescending ? 'sort-numeric-descending' : 'sort-numeric-ascending'}
                        size={15}
                        color={colors.primary}
                      />
                      <Text style={styles.controlPillBtnText}>
                        {isDescending ? '倒序' : '正序'}
                      </Text>
                    </TouchableOpacity>

                    {/* View Mode Button (网格/列表) */}
                    <TouchableOpacity
                      style={styles.controlPillBtn}
                      onPress={() => setViewMode((prev) => (prev === 'grid' ? 'list' : 'grid'))}
                      activeOpacity={0.75}
                      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                    >
                      <MaterialCommunityIcons
                        name={viewMode === 'grid' ? 'view-list-outline' : 'view-grid-outline'}
                        size={15}
                        color={colors.textSecondary}
                      />
                      <Text style={styles.controlPillBtnText}>
                        {viewMode === 'grid' ? '列表' : '网格'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>

              {/* Season selection pills */}
              {seasons.length > 1 && (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.seasonsScroll}
                >
                  {seasons.map((season) => {
                    const isSelected = season.Id === selectedSeasonId;
                    return (
                      <TouchableOpacity
                        key={season.Id}
                        style={[
                          styles.seasonPill,
                          isSelected && styles.seasonPillActive,
                        ]}
                        onPress={() => setSelectedSeasonId(season.Id)}
                        activeOpacity={0.8}
                      >
                        <Text
                          style={[
                            styles.seasonPillText,
                            isSelected && styles.seasonPillTextActive,
                          ]}
                        >
                          {season.Name}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              )}

              {/* Episode list */}
              {isLoadingEpisodes ? (
                <View style={styles.episodesLoading}>
                  <ActivityIndicator size="small" color={colors.primary} />
                  <Text style={styles.episodesLoadingText}>正在加载分集...</Text>
                </View>
              ) : episodes.length === 0 ? (
                <View style={styles.emptyEpisodesBox}>
                  <MaterialCommunityIcons
                    name="filmstrip-off"
                    size={28}
                    color={colors.textMuted}
                  />
                  <Text style={styles.emptyEpisodesText}>暂无分集数据</Text>
                </View>
              ) : viewMode === 'grid' ? (
                /* 1. OPTIMIZED GRID MODE (4-columns squircle buttons, no preview images) */
                <View style={[styles.episodesGridContainer, { gap: gridGap }]}>
                  {displayedEpisodes.map((ep, idx) => {
                    const isWatched = Boolean(ep.UserData?.Played);
                    const playbackTicks = ep.UserData?.PlaybackPositionTicks || 0;
                    const runTimeTicks = ep.RunTimeTicks || 0;
                    const hasProgress = playbackTicks > 0 && runTimeTicks > 0;
                    const progressPercent = hasProgress
                      ? Math.min(100, Math.max(0, (playbackTicks / runTimeTicks) * 100))
                      : 0;

                    const cleanSub = ep.Name
                      ? ep.Name.replace(/^第\s*\d+\s*集[:：\s]*/, '').trim()
                      : '';
                    const showSub = cleanSub && cleanSub !== `${ep.IndexNumber}`;

                    return (
                      <TouchableOpacity
                        key={ep.Id}
                        style={[
                          styles.episodeGridCard,
                          { width: gridCardWidth },
                          isWatched && styles.episodeGridCardWatched,
                        ]}
                        onPress={() => handleEpisodePress(ep)}
                        activeOpacity={0.75}
                      >
                        <View style={styles.gridCardContent}>
                          <Text
                            style={[
                              styles.gridCardNumber,
                              isWatched && styles.gridCardNumberWatched,
                            ]}
                            numberOfLines={1}
                          >
                            {ep.IndexNumber ?? idx + 1}
                          </Text>

                          {showSub ? (
                            <Text
                              style={[
                                styles.gridCardTitle,
                                isWatched && styles.gridCardTitleWatched,
                              ]}
                              numberOfLines={1}
                            >
                              {cleanSub}
                            </Text>
                          ) : null}
                        </View>

                        {/* Watched subtle checkmark */}
                        {isWatched && (
                          <View style={styles.gridWatchedBadge}>
                            <MaterialCommunityIcons
                              name="check"
                              size={10}
                              color={colors.success}
                            />
                          </View>
                        )}

                        {/* Progress Bar (no preview image) */}
                        {progressPercent > 0 && !isWatched && (
                          <View style={styles.gridProgressBarTrack}>
                            <View
                              style={[
                                styles.gridProgressBarFill,
                                { width: `${progressPercent}%` },
                              ]}
                            />
                          </View>
                        )}
                      </TouchableOpacity>
                    );
                  })}
                </View>
              ) : (
                /* 2. OPTIMIZED COMPACT LIST MODE (single column, no preview images) */
                <View style={styles.episodesListContainer}>
                  {displayedEpisodes.map((ep, idx) => {
                    const isWatched = Boolean(ep.UserData?.Played);
                    const playbackTicks = ep.UserData?.PlaybackPositionTicks || 0;
                    const runTimeTicks = ep.RunTimeTicks || 0;
                    const hasProgress = playbackTicks > 0 && runTimeTicks > 0;
                    const progressPercent = hasProgress
                      ? Math.min(100, Math.max(0, (playbackTicks / runTimeTicks) * 100))
                      : 0;

                    return (
                      <TouchableOpacity
                        key={ep.Id}
                        style={[
                          styles.episodeListItem,
                          isWatched && styles.episodeListItemWatched,
                        ]}
                        onPress={() => handleEpisodePress(ep)}
                        activeOpacity={0.7}
                      >
                        {/* Number Badge */}
                        <View
                          style={[
                            styles.listIndexBadge,
                            isWatched && styles.listIndexBadgeWatched,
                          ]}
                        >
                          <Text
                            style={[
                              styles.listIndexBadgeText,
                              isWatched && styles.listIndexBadgeTextWatched,
                            ]}
                          >
                            {ep.IndexNumber ?? idx + 1}
                          </Text>
                        </View>

                        {/* Episode Info */}
                        <View style={styles.listInfoCol}>
                          <Text style={styles.listTitle} numberOfLines={1}>
                            {ep.Name || `第 ${ep.IndexNumber ?? idx + 1} 集`}
                          </Text>
                          <View style={styles.listMetaRow}>
                            {ep.RunTimeTicks && (
                              <Text style={styles.listMetaText}>
                                {formatRuntime(ep.RunTimeTicks)}
                              </Text>
                            )}
                            {hasProgress && !isWatched && (
                              <Text style={styles.listProgressText}>
                                · 已看至 {Math.round(progressPercent)}%
                              </Text>
                            )}
                            {isWatched && (
                              <Text style={styles.listWatchedText}>
                                · 已看完
                              </Text>
                            )}
                          </View>
                        </View>

                        {/* Play Action */}
                        <View style={styles.listActionBtn}>
                          <MaterialCommunityIcons
                            name={isWatched ? 'replay' : 'play'}
                            size={16}
                            color={isWatched ? colors.textMuted : colors.primary}
                          />
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}
            </View>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  loadingContainer: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: {
    color: colors.textSecondary,
    fontSize: 13,
    marginTop: 12,
  },
  scrollContent: {
    paddingBottom: 40,
  },
  backdropBox: {
    width: SCREEN_WIDTH,
    height: 230,
    position: 'relative',
    backgroundColor: '#0F172A',
  },
  backdropImage: {
    width: '100%',
    height: '100%',
  },
  backdropPlaceholder: {
    width: '100%',
    height: '100%',
    backgroundColor: '#334155',
  },
  backdropOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
  },
  backButton: {
    position: 'absolute',
    top: 48,
    left: 16,
    zIndex: 10,
  },
  backButtonBlur: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.25)',
    overflow: 'hidden',
  },
  mainInfoSection: {
    paddingHorizontal: 20,
    marginTop: -32,
  },
  headerRow: {
    flexDirection: 'row',
  },
  posterWrapper: {
    width: 110,
    height: 162,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: colors.surfaceSub,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.18,
    shadowRadius: 14,
    elevation: 8,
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
  metaColumn: {
    flex: 1,
    marginLeft: 16,
    justifyContent: 'flex-end',
    paddingBottom: 4,
  },
  title: {
    color: colors.textPrimary,
    fontSize: 21,
    fontWeight: '700',
    lineHeight: 27,
    letterSpacing: -0.4,
  },
  seriesName: {
    color: colors.textSecondary,
    fontSize: 13,
    marginTop: 2,
    fontWeight: '500',
  },
  metaBadgesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
    flexWrap: 'wrap',
  },
  metaBadge: {
    backgroundColor: colors.surfaceSub,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    marginRight: 6,
    marginBottom: 4,
    borderWidth: 1,
    borderColor: colors.border,
  },
  metaBadgeText: {
    color: colors.textPrimary,
    fontSize: 11,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  ratingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF3C7',
    borderColor: '#FDE68A',
  },
  ratingBadgeText: {
    color: '#D97706',
    marginLeft: 3,
    fontWeight: '700',
  },
  runtimeText: {
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 4,
  },
  playButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    paddingVertical: 13,
    borderRadius: 14,
    marginTop: 20,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
    elevation: 2,
  },
  playButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
    marginLeft: 6,
  },
  genresRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: 14,
  },
  genreChip: {
    backgroundColor: colors.surfaceSub,
    borderColor: colors.border,
    borderWidth: 1,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 6,
    marginRight: 8,
    marginBottom: 6,
  },
  genreChipText: {
    color: colors.textSecondary,
    fontSize: 11,
    fontWeight: '500',
  },
  overviewSection: {
    marginTop: 20,
  },
  sectionHeader: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 8,
  },
  overviewText: {
    color: colors.textSecondary,
    fontSize: 13,
    lineHeight: 20,
  },
  castSection: {
    marginTop: 22,
  },
  castScroll: {
    paddingRight: 10,
  },
  personCard: {
    width: 74,
    alignItems: 'center',
    marginRight: 12,
  },
  personAvatarBox: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.surfaceSub,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 6,
  },
  personAvatar: {
    width: '100%',
    height: '100%',
  },
  personName: {
    color: colors.textPrimary,
    fontSize: 11,
    fontWeight: '500',
    textAlign: 'center',
  },
  personRole: {
    color: colors.textSecondary,
    fontSize: 10,
    textAlign: 'center',
    marginTop: 1,
  },
  seriesSection: {
    marginTop: 26,
  },
  seriesSectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  seriesTitleCol: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
  },
  episodesMetaCount: {
    fontSize: 12,
    color: colors.textSecondary,
    fontWeight: '500',
  },
  seriesActionControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  controlPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 14,
    backgroundColor: colors.surfaceSub,
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.05)',
    gap: 4,
  },
  controlPillBtnText: {
    fontSize: 11.5,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  seasonsScroll: {
    marginBottom: 14,
  },
  seasonPill: {
    paddingHorizontal: 16,
    paddingVertical: 7,
    borderRadius: 16,
    backgroundColor: 'rgba(118, 118, 128, 0.08)',
    marginRight: 8,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  seasonPillActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  seasonPillText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '500',
  },
  seasonPillTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  episodesLoading: {
    padding: 24,
    alignItems: 'center',
  },
  episodesLoadingText: {
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 8,
  },
  emptyEpisodesBox: {
    alignItems: 'center',
    paddingVertical: 28,
    backgroundColor: colors.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.04)',
    gap: 6,
  },
  emptyEpisodesText: {
    fontSize: 12,
    color: colors.textMuted,
  },
  episodesGridContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  episodeGridCard: {
    height: 52,
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.06)',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    overflow: 'hidden',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 4,
    elevation: 1,
  },
  episodeGridCardWatched: {
    backgroundColor: 'rgba(241, 245, 249, 0.6)',
    borderColor: 'rgba(0, 0, 0, 0.04)',
  },
  gridCardContent: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  gridCardNumber: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  gridCardNumberWatched: {
    color: colors.textMuted,
  },
  gridCardTitle: {
    fontSize: 9.5,
    color: colors.textSecondary,
    marginTop: 1,
  },
  gridCardTitleWatched: {
    color: colors.textMuted,
  },
  gridWatchedBadge: {
    position: 'absolute',
    top: 4,
    right: 4,
  },
  gridProgressBarTrack: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 3,
    backgroundColor: 'rgba(0, 0, 0, 0.06)',
  },
  gridProgressBarFill: {
    height: '100%',
    backgroundColor: colors.primary,
  },
  episodesListContainer: {
    gap: 8,
  },
  episodeListItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(0, 0, 0, 0.06)',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 4,
    elevation: 1,
  },
  episodeListItemWatched: {
    backgroundColor: 'rgba(248, 250, 252, 0.8)',
  },
  listIndexBadge: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: colors.surfaceSub,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  listIndexBadgeWatched: {
    backgroundColor: 'rgba(226, 232, 240, 0.6)',
  },
  listIndexBadgeText: {
    color: colors.primary,
    fontSize: 14,
    fontWeight: '700',
  },
  listIndexBadgeTextWatched: {
    color: colors.textMuted,
  },
  listInfoCol: {
    flex: 1,
  },
  listTitle: {
    color: colors.textPrimary,
    fontSize: 13.5,
    fontWeight: '600',
  },
  listMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 3,
    gap: 4,
  },
  listMetaText: {
    color: colors.textSecondary,
    fontSize: 11,
  },
  listProgressText: {
    color: colors.primary,
    fontSize: 11,
    fontWeight: '500',
  },
  listWatchedText: {
    color: colors.textMuted,
    fontSize: 11,
  },
  listActionBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.surfaceSub,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
