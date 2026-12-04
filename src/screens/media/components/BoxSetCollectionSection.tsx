import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import { Image } from 'expo-image';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { JellyfinClient, JellyfinItem } from '../../../services/api/jellyfin-client';
import { ThemeColors, useAppTheme } from '../../../theme';

export interface BoxSetCollectionSectionProps {
  client: JellyfinClient | null;
  collectionItems: JellyfinItem[];
  isLoadingCollection: boolean;
  formatRuntime: (ticks?: number) => string | null;
  onSelectMovie: (movie: JellyfinItem) => void;
  onPlayMovie: (movie: JellyfinItem, nextMovie?: JellyfinItem) => void;
}

export const BoxSetCollectionSection: React.FC<BoxSetCollectionSectionProps> = ({
  client,
  collectionItems,
  isLoadingCollection,
  formatRuntime,
  onSelectMovie,
  onPlayMovie,
}) => {
  const { colors, isDark } = useAppTheme();
  const styles = React.useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  return (
    <View style={styles.collectionSection}>
      <View style={styles.seriesSectionHeaderRow}>
        <View>
          <Text style={styles.sectionHeader}>合集影片</Text>
          <Text style={styles.collectionSubHeader}>
            {collectionItems.length} 部影片
          </Text>
        </View>
      </View>

      {isLoadingCollection ? (
        <View style={styles.collectionLoadingBox}>
          <ActivityIndicator size="small" color={colors.primary} />
          <Text style={styles.collectionLoadingText}>加载中...</Text>
        </View>
      ) : collectionItems.length === 0 ? (
        <View style={styles.collectionEmptyBox}>
          <Text style={styles.collectionEmptyText}>暂无影片</Text>
        </View>
      ) : (
        <View style={styles.collectionList}>
          {collectionItems.map((movie, index) => {
            const posterUri =
              client && movie.Id
                ? client.getImageUrl(movie.Id, 'Primary', 300)
                : undefined;
            const isWatched = movie.UserData?.Played;

            return (
              <TouchableOpacity
                key={movie.Id}
                style={styles.collectionCard}
                onPress={() => onSelectMovie(movie)}
                activeOpacity={0.75}
              >
                <View style={styles.collectionIndexBadge}>
                  <Text style={styles.collectionIndexText}>{index + 1}</Text>
                </View>

                <View style={styles.collectionPosterBox}>
                  {posterUri ? (
                    <Image
                      source={{ uri: posterUri }}
                      style={styles.collectionPosterImage}
                      contentFit="cover"
                      cachePolicy="memory-disk"
                    />
                  ) : (
                    <View style={styles.collectionPosterPlaceholder}>
                      <MaterialCommunityIcons name="movie-outline" size={24} color="#6B7280" />
                    </View>
                  )}
                </View>

                <View style={styles.collectionInfo}>
                  <Text style={styles.collectionMovieTitle} numberOfLines={1}>
                    {movie.Name}
                  </Text>
                  <View style={styles.collectionMetaRow}>
                    {movie.ProductionYear && (
                      <Text style={styles.collectionMetaText}>{movie.ProductionYear} 年</Text>
                    )}
                    {movie.RunTimeTicks && (
                      <Text style={styles.collectionMetaText}>
                        · {formatRuntime(movie.RunTimeTicks)}
                      </Text>
                    )}
                    {movie.CommunityRating && movie.CommunityRating > 0 && (
                      <View style={styles.collectionRatingPill}>
                        <MaterialCommunityIcons name="star" size={11} color="#FBBF24" />
                        <Text style={styles.collectionRatingText}>
                          {movie.CommunityRating.toFixed(1)}
                        </Text>
                      </View>
                    )}
                  </View>
                  {movie.Overview && (
                    <Text style={styles.collectionOverviewText} numberOfLines={2}>
                      {movie.Overview}
                    </Text>
                  )}
                </View>

                <TouchableOpacity
                  style={[
                    styles.collectionPlayBtn,
                    isWatched && styles.collectionPlayBtnWatched,
                  ]}
                  onPress={() => onPlayMovie(movie, collectionItems[index + 1])}
                  activeOpacity={0.8}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <MaterialCommunityIcons
                    name={isWatched ? 'replay' : 'play'}
                    size={18}
                    color={isWatched ? colors.textMuted : colors.primary}
                  />
                </TouchableOpacity>
              </TouchableOpacity>
            );
          })}
        </View>
      )}
    </View>
  );
};

const createStyles = (colors: ThemeColors, isDark: boolean) => {
  const glassSurface = isDark ? 'rgba(22, 27, 36, 0.72)' : 'rgba(255, 255, 255, 0.78)';
  const glassSurfaceSub = isDark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(15, 23, 42, 0.05)';
  const glassBorder = isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.07)';

  return StyleSheet.create({
    sectionHeader: {
      color: colors.textPrimary,
      fontSize: 16,
      fontWeight: '700',
      marginBottom: 8,
    },
    seriesSectionHeaderRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 8,
    },
    collectionSection: {
      marginTop: 24,
    },
    collectionSubHeader: {
      color: colors.textSecondary,
      fontSize: 12,
      marginTop: 2,
    },
    collectionLoadingBox: {
      paddingVertical: 32,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
    },
    collectionLoadingText: {
      color: colors.textSecondary,
      fontSize: 12,
    },
    collectionEmptyBox: {
      paddingVertical: 28,
      alignItems: 'center',
      justifyContent: 'center',
    },
    collectionEmptyText: {
      color: colors.textMuted,
      fontSize: 13,
    },
    collectionList: {
      marginTop: 12,
      gap: 10,
    },
    collectionCard: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: glassSurface,
      borderRadius: 12,
      padding: 10,
      borderWidth: 1,
      borderColor: glassBorder,
    },
    collectionIndexBadge: {
      width: 20,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: 8,
    },
    collectionIndexText: {
      color: colors.textMuted,
      fontSize: 12,
      fontWeight: '700',
    },
    collectionPosterBox: {
      width: 50,
      height: 74,
      borderRadius: 6,
      overflow: 'hidden',
      backgroundColor: glassSurfaceSub,
      marginRight: 12,
    },
    collectionPosterImage: {
      width: '100%',
      height: '100%',
    },
    collectionPosterPlaceholder: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    collectionInfo: {
      flex: 1,
      marginRight: 10,
    },
    collectionMovieTitle: {
      color: colors.textPrimary,
      fontSize: 14,
      fontWeight: '600',
      marginBottom: 4,
    },
    collectionMetaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginBottom: 4,
    },
    collectionMetaText: {
      color: colors.textSecondary,
      fontSize: 11,
    },
    collectionRatingPill: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.warningLight,
      paddingHorizontal: 5,
      paddingVertical: 1,
      borderRadius: 4,
      gap: 2,
    },
    collectionRatingText: {
      color: colors.warning,
      fontSize: 11,
      fontWeight: '700',
    },
    collectionOverviewText: {
      color: colors.textMuted,
      fontSize: 11,
      lineHeight: 15,
    },
    collectionPlayBtn: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: colors.primaryLight,
      alignItems: 'center',
      justifyContent: 'center',
    },
    collectionPlayBtnWatched: {
      backgroundColor: glassSurfaceSub,
    },
  });
};
