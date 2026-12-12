import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { JellyfinItem } from '../../../services/api/jellyfin-client';
import { buildEpisodeRanges } from '../../../core/utils/media-navigation-helpers';
import { useDownloadStore } from '../../../services/storage/download-store';
import { ThemeColors, useAppTheme } from '../../../theme';

export interface EpisodesSectionProps {
  episodes: JellyfinItem[];
  displayedEpisodes: JellyfinItem[];
  seasons: JellyfinItem[];
  selectedSeasonId: string | null;
  onSelectSeason: (seasonId: string) => void;
  isLoadingEpisodes: boolean;
  isDescending: boolean;
  onToggleSort: () => void;
  viewMode: 'grid' | 'list';
  onToggleViewMode: () => void;
  isAllEpisodesWatched: boolean;
  onToggleAllWatched: () => void;
  hasClient: boolean;
  onBatchSeasonDownload: () => void;
  isWideSplit: boolean;
  gridGap: number;
  gridCardWidth: number;
  formatRuntime: (ticks?: number) => string | null;
  onEpisodePress: (ep: JellyfinItem) => void;
  onDownloadSingleEpisode: (ep: JellyfinItem, e: { stopPropagation?: () => void }) => void;
  onToggleEpisodePlayed: (ep: JellyfinItem, e: { stopPropagation?: () => void }) => void;
}

export const EpisodesSection: React.FC<EpisodesSectionProps> = ({
  episodes,
  displayedEpisodes,
  seasons,
  selectedSeasonId,
  onSelectSeason,
  isLoadingEpisodes,
  isDescending,
  onToggleSort,
  viewMode,
  onToggleViewMode,
  isAllEpisodesWatched,
  onToggleAllWatched,
  hasClient,
  onBatchSeasonDownload,
  isWideSplit,
  gridGap,
  gridCardWidth,
  formatRuntime,
  onEpisodePress,
  onDownloadSingleEpisode,
  onToggleEpisodePlayed,
}) => {
  const { colors, isDark } = useAppTheme();
  const styles = React.useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const getItemDownload = useDownloadStore((s) => s.getItemDownload);

  const ranges = React.useMemo(
    () => buildEpisodeRanges(displayedEpisodes, 50, 60),
    [displayedEpisodes]
  );
  const [activeRangeIndex, setActiveRangeIndex] = React.useState(0);
  const rangeResetKey = `${selectedSeasonId ?? ''}|${isDescending}`;
  const [prevRangeResetKey, setPrevRangeResetKey] = React.useState(rangeResetKey);
  if (prevRangeResetKey !== rangeResetKey) {
    setPrevRangeResetKey(rangeResetKey);
    setActiveRangeIndex(0);
  }
  const safeRangeIndex =
    ranges.length > 0 ? Math.min(activeRangeIndex, ranges.length - 1) : 0;
  const activeRange = ranges.length > 0 ? ranges[safeRangeIndex] : null;
  const visibleEpisodes = activeRange
    ? displayedEpisodes.slice(activeRange.startIndex, activeRange.endIndex)
    : displayedEpisodes;

  return (
    <View style={[styles.seriesSection, isWideSplit && styles.seriesSectionSplitCard]}>
      {/* Header with Title and Sorting/View Controls */}
      <View style={styles.seriesSectionHeaderRow}>
        <View style={styles.seriesTitleCol}>
          <Text style={[styles.sectionHeader, { marginBottom: 0 }]}>选集</Text>
          {episodes.length > 0 && (
            <Text style={styles.episodesMetaCount}>
              共 {episodes.length} 集
            </Text>
          )}
        </View>
      </View>

      {episodes.length > 0 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.seriesActionControls}
          style={styles.seriesActionControlsScroll}
        >
          {/* Sort Order Button (倒序/正序) */}
          <TouchableOpacity
            style={styles.controlPillBtn}
            onPress={onToggleSort}
            activeOpacity={0.75}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
          >
            <MaterialCommunityIcons
              name={isDescending ? 'sort-numeric-descending' : 'sort-numeric-ascending'}
              size={15}
              color={colors.textSecondary}
            />
            <Text style={styles.controlPillBtnText}>
              {isDescending ? '倒序' : '正序'}
            </Text>
          </TouchableOpacity>

          {/* View Mode Button (网格/列表) */}
          <TouchableOpacity
            style={styles.controlPillBtn}
            onPress={onToggleViewMode}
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

          {/* Batch Mark Watched Button */}
          <TouchableOpacity
            style={styles.controlPillBtn}
            onPress={onToggleAllWatched}
            activeOpacity={0.75}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
          >
            <MaterialCommunityIcons
              name={isAllEpisodesWatched ? 'check-circle' : 'check-all'}
              size={15}
              color={isAllEpisodesWatched ? colors.success : colors.textSecondary}
            />
            <Text
              style={[
                styles.controlPillBtnText,
                isAllEpisodesWatched && { color: colors.success },
              ]}
            >
              {isAllEpisodesWatched ? '已全看' : '全标已看'}
            </Text>
          </TouchableOpacity>

          {/* Batch Season Offline Download Button */}
          {hasClient && (
            <TouchableOpacity
              style={styles.controlPillBtn}
              onPress={onBatchSeasonDownload}
              activeOpacity={0.75}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            >
              <MaterialCommunityIcons
                name="cloud-download-outline"
                size={15}
                color={colors.textSecondary}
              />
              <Text style={styles.controlPillBtnText}>缓存整季</Text>
            </TouchableOpacity>
          )}
        </ScrollView>
      )}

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
                onPress={() => onSelectSeason(season.Id)}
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

      {/* Episode range pills for large series (>60 episodes) */}
      {ranges.length > 0 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.seasonsScroll}
        >
          {ranges.map((bucket, idx) => {
            const isSelected = idx === safeRangeIndex;
            return (
              <TouchableOpacity
                key={bucket.label}
                style={[styles.seasonPill, isSelected && styles.seasonPillActive]}
                onPress={() => setActiveRangeIndex(idx)}
                activeOpacity={0.8}
              >
                <Text
                  style={[
                    styles.seasonPillText,
                    isSelected && styles.seasonPillTextActive,
                  ]}
                >
                  {bucket.label}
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
          <Text style={styles.emptyEpisodesText}>暂无分集</Text>
        </View>
      ) : viewMode === 'grid' ? (
        <View style={[styles.episodesGridContainer, { gap: gridGap }]}>
          {visibleEpisodes.map((ep, idx) => {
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
                onPress={() => onEpisodePress(ep)}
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
                    {ep.IndexNumber ?? (activeRange ? activeRange.startIndex + idx + 1 : idx + 1)}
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

                {isWatched && (
                  <View style={styles.gridWatchedBadge}>
                    <MaterialCommunityIcons
                      name="check"
                      size={10}
                      color={colors.success}
                    />
                  </View>
                )}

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
        <View style={styles.episodesListContainer}>
          {visibleEpisodes.map((ep, idx) => {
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
                onPress={() => onEpisodePress(ep)}
                activeOpacity={0.7}
              >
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

                {hasClient && (() => {
                  const epDl = getItemDownload(ep.Id);
                  const isEpDone = epDl?.status === 'completed';
                  const isEpDl = epDl?.status === 'downloading';
                  return (
                    <TouchableOpacity
                      style={styles.listActionBtn}
                      onPress={(e) => onDownloadSingleEpisode(ep, e)}
                      activeOpacity={0.7}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <MaterialCommunityIcons
                        name={
                          isEpDone
                            ? 'cloud-check'
                            : isEpDl
                            ? 'progress-download'
                            : 'cloud-download-outline'
                        }
                        size={17}
                        color={isEpDone ? colors.success : isEpDl ? colors.primary : colors.textMuted}
                      />
                    </TouchableOpacity>
                  );
                })()}

                <TouchableOpacity
                  style={styles.listActionBtn}
                  onPress={(e) => onToggleEpisodePlayed(ep, e)}
                  activeOpacity={0.7}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <MaterialCommunityIcons
                    name={isWatched ? 'check-circle' : 'check-circle-outline'}
                    size={18}
                    color={isWatched ? colors.success : colors.textMuted}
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
    seriesSection: {
      marginTop: 26,
    },
    seriesSectionSplitCard: {
      marginTop: 0,
      backgroundColor: glassSurface,
      borderRadius: 16,
      padding: 12,
      borderWidth: 1,
      borderColor: glassBorder,
    },
    seriesSectionHeaderRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 8,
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
    seriesActionControlsScroll: {
      marginBottom: 12,
    },
    seriesActionControls: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingRight: 4,
    },
    controlPillBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 5,
      paddingHorizontal: 10,
      borderRadius: 14,
      backgroundColor: glassSurfaceSub,
      borderWidth: 1,
      borderColor: glassBorder,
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
      backgroundColor: glassSurfaceSub,
      marginRight: 8,
      borderWidth: 1,
      borderColor: glassBorder,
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
      backgroundColor: glassSurface,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: glassBorder,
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
      backgroundColor: glassSurface,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: glassBorder,
      alignItems: 'center',
      justifyContent: 'center',
      position: 'relative',
      overflow: 'hidden',
    },
    episodeGridCardWatched: {
      backgroundColor: glassSurfaceSub,
      borderColor: glassBorder,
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
      fontSize: 11,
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
      backgroundColor: glassSurface,
      paddingVertical: 10,
      paddingHorizontal: 12,
      borderRadius: 14,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: glassBorder,
    },
    episodeListItemWatched: {
      backgroundColor: glassSurfaceSub,
    },
    listIndexBadge: {
      width: 38,
      height: 38,
      borderRadius: 10,
      backgroundColor: glassSurfaceSub,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: 12,
    },
    listIndexBadgeWatched: {
      backgroundColor: colors.border,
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
      backgroundColor: glassSurfaceSub,
      alignItems: 'center',
      justifyContent: 'center',
    },
  });
};
