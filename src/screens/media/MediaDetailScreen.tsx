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
import { MaterialCommunityIcons } from '@expo/vector-icons';
import {
  JellyfinItem,
  JellyfinPerson,
} from '../../services/api/jellyfin-client';
import { clientManager } from '../../services/api/client-manager';
import { useToast } from '../../components/common/Toast';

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
        <ActivityIndicator size="large" color="#3B82F6" />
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

          {/* Back button */}
          <TouchableOpacity
            style={styles.backButton}
            onPress={onBack}
            activeOpacity={0.8}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <MaterialCommunityIcons name="arrow-left" size={22} color="#F3F4F6" />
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
                    <MaterialCommunityIcons name="star" size={12} color="#FBBF24" />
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
            <MaterialCommunityIcons name="play" size={20} color="#0b0d14" />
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
                  <ActivityIndicator size="small" color="#3B82F6" />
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

                        <MaterialCommunityIcons name="play" size={20} color="#3B82F6" />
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
    backgroundColor: '#0B0E14',
  },
  loadingContainer: {
    flex: 1,
    backgroundColor: '#0B0E14',
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: {
    color: '#9CA3AF',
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
    backgroundColor: '#151A22',
  },
  backdropImage: {
    width: '100%',
    height: '100%',
  },
  backdropPlaceholder: {
    width: '100%',
    height: '100%',
    backgroundColor: '#1E293B',
  },
  backdropOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(11, 14, 20, 0.45)',
  },
  backButton: {
    position: 'absolute',
    top: 48,
    left: 16,
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  mainInfoSection: {
    paddingHorizontal: 20,
    marginTop: -30,
  },
  headerRow: {
    flexDirection: 'row',
  },
  posterWrapper: {
    width: 105,
    height: 155,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: '#1C2330',
    borderWidth: 1.5,
    borderColor: '#2F3C52',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.4,
    shadowRadius: 8,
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
    color: '#eef0f5',
    fontSize: 18,
    fontWeight: '600',
    lineHeight: 24,
  },
  seriesName: {
    color: '#a3a9b8',
    fontSize: 13,
    marginTop: 2,
  },
  metaBadgesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
    flexWrap: 'wrap',
  },
  metaBadge: {
    backgroundColor: '#1a1e28',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 4,
    marginRight: 6,
    marginBottom: 4,
    borderWidth: 1,
    borderColor: 'rgba(238, 240, 245, 0.08)',
  },
  metaBadgeText: {
    color: '#eef0f5',
    fontSize: 11,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  ratingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(11, 13, 20, 0.85)',
    borderColor: 'rgba(238, 240, 245, 0.08)',
  },
  ratingBadgeText: {
    color: '#eef0f5',
    marginLeft: 3,
  },
  runtimeText: {
    color: '#7a8296',
    fontSize: 12,
    marginTop: 4,
  },
  playButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#eef0f5',
    paddingVertical: 12,
    borderRadius: 8,
    marginTop: 20,
  },
  playButtonText: {
    color: '#0b0d14',
    fontSize: 14,
    fontWeight: '500',
    marginLeft: 6,
  },
  genresRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: 14,
  },
  genreChip: {
    backgroundColor: '#1a1e28',
    borderColor: 'rgba(238, 240, 245, 0.08)',
    borderWidth: 1,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 6,
    marginRight: 8,
    marginBottom: 6,
  },
  genreChipText: {
    color: '#a3a9b8',
    fontSize: 11,
    fontWeight: '400',
  },
  overviewSection: {
    marginTop: 20,
  },
  sectionHeader: {
    color: '#eef0f5',
    fontSize: 15,
    fontWeight: '500',
    marginBottom: 8,
  },
  overviewText: {
    color: '#a3a9b8',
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
    backgroundColor: '#11141c',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(238, 240, 245, 0.08)',
    marginBottom: 6,
  },
  personAvatar: {
    width: '100%',
    height: '100%',
  },
  personName: {
    color: '#eef0f5',
    fontSize: 11,
    fontWeight: '400',
    textAlign: 'center',
  },
  personRole: {
    color: '#7a8296',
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
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    backgroundColor: '#11141c',
    marginRight: 8,
    borderWidth: 1,
    borderColor: 'rgba(238, 240, 245, 0.08)',
  },
  seasonPillActive: {
    backgroundColor: '#1a1e28',
    borderColor: 'rgba(238, 240, 245, 0.16)',
  },
  seasonPillText: {
    color: '#7a8296',
    fontSize: 12,
    fontWeight: '400',
  },
  seasonPillTextActive: {
    color: '#eef0f5',
    fontWeight: '500',
  },
  episodesLoading: {
    padding: 24,
    alignItems: 'center',
  },
  episodesLoadingText: {
    color: '#7a8296',
    fontSize: 12,
    marginTop: 8,
  },
  episodesList: {
    marginTop: 4,
  },
  episodeItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#11141c',
    padding: 10,
    borderRadius: 8,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: 'rgba(238, 240, 245, 0.08)',
  },
  epThumbBox: {
    width: 86,
    height: 50,
    borderRadius: 6,
    backgroundColor: '#1a1e28',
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
    color: '#7a8296',
    fontSize: 11,
    fontWeight: '500',
  },
  epName: {
    color: '#eef0f5',
    fontSize: 13,
    fontWeight: '500',
    marginTop: 2,
  },
  epRuntime: {
    color: '#7a8296',
    fontSize: 11,
    marginTop: 2,
  },
});
