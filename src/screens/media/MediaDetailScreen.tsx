import React, { useState, useEffect } from 'react';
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
    if (item.Type === 'Series' && episodes.length > 0) {
      const targetIdx = episodes.findIndex((ep) => !ep.UserData?.Played);
      const chosenIdx = targetIdx >= 0 ? targetIdx : 0;
      const targetEp = episodes[chosenIdx];
      const nextEp = episodes[chosenIdx + 1];
      onPlay(item, targetEp, nextEp, episodes);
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
              <Text style={styles.sectionHeader}>剧集分季</Text>

              {/* Season selection pills */}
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

              {/* Episode list */}
              {isLoadingEpisodes ? (
                <View style={styles.episodesLoading}>
                  <ActivityIndicator size="small" color={colors.primary} />
                  <Text style={styles.episodesLoadingText}>正在加载分集...</Text>
                </View>
              ) : (
                <View style={styles.episodesList}>
                  {episodes.map((ep, idx) => {
                    const epThumb = client
                        ? client.getImageUrl(ep.Id, 'Primary', 180)
                      : undefined;
                    const nextEp = episodes[idx + 1];
                    return (
                      <TouchableOpacity
                        key={ep.Id}
                        style={styles.episodeItem}
                        onPress={() => onPlay(item, ep, nextEp, episodes)}
                        activeOpacity={0.7}
                      >
                        <View style={styles.epThumbBox}>
                          {epThumb ? (
                            <Image
                              source={{ uri: epThumb }}
                              style={styles.epThumb}
                              contentFit="cover"
                            />
                          ) : (
                            <MaterialCommunityIcons name="play-circle-outline" size={24} color="#6B7280" />
                          )}
                        </View>

                        <View style={styles.epInfoBox}>
                          <Text style={styles.epIndex}>
                            第 {ep.IndexNumber ?? 1} 集
                          </Text>
                          <Text style={styles.epName} numberOfLines={1}>
                            {ep.Name}
                          </Text>
                          {ep.RunTimeTicks && (
                            <Text style={styles.epRuntime}>
                              {formatRuntime(ep.RunTimeTicks)}
                            </Text>
                          )}
                        </View>

                        <MaterialCommunityIcons name="play" size={20} color={colors.primary} />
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
    marginTop: 24,
  },
  seasonsScroll: {
    marginBottom: 12,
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
  episodesList: {
    marginTop: 4,
  },
  episodeItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    padding: 10,
    borderRadius: 14,
    marginBottom: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(0, 0, 0, 0.06)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.03,
    shadowRadius: 4,
    elevation: 1,
  },
  epThumbBox: {
    width: 86,
    height: 50,
    borderRadius: 9,
    backgroundColor: colors.surfaceSub,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  epThumb: {
    width: '100%',
    height: '100%',
  },
  epInfoBox: {
    flex: 1,
  },
  epIndex: {
    color: colors.primary,
    fontSize: 11,
    fontWeight: '600',
  },
  epName: {
    color: colors.textPrimary,
    fontSize: 13,
    fontWeight: '600',
    marginTop: 2,
  },
  epRuntime: {
    color: colors.textSecondary,
    fontSize: 11,
    marginTop: 2,
  },
});
