import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  StatusBar,
  useWindowDimensions,
  Platform,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { BlurView } from 'expo-blur';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { JellyfinItem } from '../../services/api/jellyfin-client';
import { MediaCard } from '../../components/media/MediaCard';
import { ActorFilmographyModal } from '../../components/media/ActorFilmographyModal';
import { AddToPlaylistModal } from '../../components/media/AddToPlaylistModal';
import { formatBookmarkTime } from '../../services/storage/bookmark-store';
import { useToast } from '../../components/common/Toast';
import { ThemeColors, useAppTheme } from '../../theme';
import { extractItemStills } from '../../services/api/media-stills-helper';
import { UnifiedMediaItem } from '../../services/media-source/types';
import { computeHeroTopPadding, resolveDetailBackground } from './media-detail-background';
import { useMediaDetail } from './useMediaDetail';
import { MediaDetailInfoSections } from './components/MediaDetailInfoSections';
import { EpisodesSection } from './components/EpisodesSection';
import { BoxSetCollectionSection } from './components/BoxSetCollectionSection';
import { StillsLightboxModal } from './components/StillsLightboxModal';

interface MediaDetailScreenProps {
  itemId: string;
  initialItem?: JellyfinItem;
  unifiedItem?: UnifiedMediaItem;
  unifiedSeriesEpisodes?: UnifiedMediaItem[];
  onBack: () => void;
  onPlay: (
    item: JellyfinItem,
    episode?: JellyfinItem,
    nextEpisode?: JellyfinItem,
    seriesEpisodes?: JellyfinItem[],
    options?: { initialStartTimeSeconds?: number }
  ) => void;
  onPlayUnifiedMedia?: (
    item: UnifiedMediaItem,
    customStreamUrl?: string,
    customHeaders?: Record<string, string>,
    seriesEpisodes?: UnifiedMediaItem[],
    options?: { initialStartTimeSeconds?: number }
  ) => void;
  onSelectMedia?: (item: JellyfinItem) => void;
}

export const MediaDetailScreen: React.FC<MediaDetailScreenProps> = ({
  itemId,
  initialItem,
  unifiedItem,
  unifiedSeriesEpisodes,
  onBack,
  onPlay,
  onPlayUnifiedMedia,
  onSelectMedia,
}) => {
  const { colors, isDark, reduceTransparency } = useAppTheme();
  const useGlass = Platform.OS === 'ios' && !reduceTransparency;
  const styles = React.useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const insets = useSafeAreaInsets();
  const { showError, showSuccess, showInfo } = useToast();
  const [isPlaylistModalVisible, setIsPlaylistModalVisible] = useState(false);
  const [seriesDetailTab, setSeriesDetailTab] = useState<'episodes' | 'info'>('episodes');

  const {
    client,
    isUnifiedSource,
    item,
    isLoading,
    loadError,
    handleRetryLoad,
    seasons,
    selectedSeasonId,
    setSelectedSeasonId,
    episodes,
    displayedEpisodes,
    isDescending,
    setIsDescending,
    viewMode,
    setViewMode,
    isLoadingEpisodes,
    isAllEpisodesWatched,
    collectionItems,
    isLoadingCollection,
    similarItems,
    selectedPerson,
    setSelectedPerson,
    handleSelectPersonWork,
    backdropLoadFailed,
    setBackdropLoadFailed,
    posterLoadFailed,
    setPosterLoadFailed,
    failedStillUrls,
    handleStillImageError,
    previewStillIndex,
    setPreviewStillIndex,
    availableMediaSources,
    effectiveMediaSourceId,
    setSelectedMediaSourceId,
    mediaSpecs,
    savedBookmarks,
    downloadInfo,
    isDownloaded,
    isDownloading,
    isDeletingMedia,
    isFavorite,
    isPlayed,
    resumeSeconds,
    handleToggleFavorite,
    handleTogglePlayed,
    handleToggleEpisodePlayed,
    handleToggleAllEpisodesWatched,
    handleMainPlayPress,
    handleRestartPlayPress,
    handleEpisodePress,
    handleBookmarkPress,
    handleDownloadPress,
    handleDownloadSingleEpisode,
    handleBatchSeasonDownload,
    handleMoreMenuPress,
  } = useMediaDetail({
    itemId,
    initialItem,
    unifiedItem,
    unifiedSeriesEpisodes,
    onBack,
    onPlay,
    onPlayUnifiedMedia,
    onSelectMedia,
    showError,
    showSuccess,
    showInfo,
  });

  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const isSeries = item?.Type === 'Series';
  const isWideSplit = isSeries && windowWidth >= 580;
  const gridGap = 8;
  const contentPadding = 20;
  const splitGap = 16;
  const episodesPanelWidth = isWideSplit
    ? Math.floor((windowWidth - contentPadding * 2 - splitGap) * 0.54) - 24
    : windowWidth - contentPadding * 2;
  const numGridCols = episodesPanelWidth >= 420 ? 5 : episodesPanelWidth >= 290 ? 4 : 3;
  const gridCardWidth = Math.max(
    52,
    Math.floor((episodesPanelWidth - (numGridCols - 1) * gridGap) / numGridCols)
  );

  if (isLoading && !item) {
    return (
      <SafeAreaView style={styles.loadingContainer}>
        <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
        <TouchableOpacity
          style={[styles.backButton, { top: Math.max(insets.top + 8, 24) }]}
          onPress={onBack}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityLabel="返回"
        >
          <View style={[styles.backButtonBlur, styles.backButtonOpaque]}>
            <MaterialCommunityIcons name="chevron-left" size={26} color={colors.textPrimary} />
          </View>
        </TouchableOpacity>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={styles.loadingText}>加载中...</Text>
      </SafeAreaView>
    );
  }

  if (!item) {
    return (
      <SafeAreaView style={styles.loadingContainer}>
        <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
        <TouchableOpacity
          style={[styles.backButton, { top: Math.max(insets.top + 8, 24) }]}
          onPress={onBack}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityLabel="返回"
        >
          <View style={[styles.backButtonBlur, styles.backButtonOpaque]}>
            <MaterialCommunityIcons name="chevron-left" size={26} color={colors.textPrimary} />
          </View>
        </TouchableOpacity>
        <MaterialCommunityIcons name="alert-circle-outline" size={44} color={colors.textMuted} />
        <Text style={styles.errorTitleText}>{loadError || '无法加载媒体详情'}</Text>
        <View style={styles.errorActionRow}>
          <TouchableOpacity
            style={styles.errorRetryBtn}
            onPress={handleRetryLoad}
            activeOpacity={0.8}
          >
            <Text style={styles.errorRetryBtnText}>重试</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.errorBackBtn}
            onPress={onBack}
            activeOpacity={0.8}
          >
            <Text style={styles.errorBackBtnText}>返回</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  // Backdrop, Primary & Stills URLs (for episodes, fall back to Series/Parent images)
  const isLandscapeViewport = isWideSplit || windowWidth > windowHeight;
  const { backdropUrl, primaryUrl, pageBackgroundUri } = resolveDetailBackground({
    item,
    unifiedItem,
    itemId,
    client,
    isLandscapeViewport,
    backdropLoadFailed,
    posterLoadFailed,
  });
  const stills = extractItemStills(item, isUnifiedSource ? null : client, failedStillUrls);

  // Format runtime
  const formatRuntime = (ticks?: number) => {
    if (!ticks) return null;
    const totalMinutes = Math.round(ticks / (10000 * 1000 * 60));
    const hours = Math.floor(totalMinutes / 60);
    const mins = totalMinutes % 60;
    return hours > 0 ? `${hours}小时 ${mins}分钟` : `${mins}分钟`;
  };

  // Playback resume display text
  let resumeText = '开始播放';
  const hasResume = resumeSeconds > 0;

  if (item.Type === 'BoxSet') {
    resumeText = collectionItems.length > 0 ? `播放首部 (${collectionItems[0].Name})` : '播放合集影片';
  } else if (hasResume) {
    const resumeSecs = Math.floor(resumeSeconds);
    if (resumeSecs >= 60) {
      resumeText = `继续播放 (${Math.floor(resumeSecs / 60)}分钟处)`;
    } else {
      resumeText = `继续播放 (${resumeSecs}秒处)`;
    }
  }

  const topControlReserve = Math.max(insets.top, 16) + 54;
  const hasBackgroundImage = Boolean(pageBackgroundUri);
  const heroTopPadding = computeHeroTopPadding({
    topControlReserve,
    windowHeight,
    isLandscapeViewport,
    hasBackgroundImage,
  });

  const runtimeLabel = item.Type !== 'BoxSet' ? formatRuntime(item.RunTimeTicks) : null;
  const genresLabel =
    item.Genres && item.Genres.length > 0 ? item.Genres.slice(0, 4).join(' / ') : null;
  const studiosLabel =
    item.Studios && item.Studios.length > 0
      ? item.Studios.slice(0, 2)
          .map((s) => s.Name)
          .join(' · ')
      : null;
  const heroSubMetaLine = [genresLabel, studiosLabel].filter(Boolean).join(' · ');

  const heroMetaParts: string[] = [];
  if (item.Type === 'BoxSet') heroMetaParts.push('系列合集');
  if (item.ProductionYear) heroMetaParts.push(String(item.ProductionYear));
  if (item.OfficialRating) heroMetaParts.push(item.OfficialRating);
  if (runtimeLabel) heroMetaParts.push(runtimeLabel);
  const hasCommunityRating =
    typeof item.CommunityRating === 'number' && item.CommunityRating > 0;
  const hasCriticRating = typeof item.CriticRating === 'number' && item.CriticRating > 0;

  const playAndActionsNode = (
    <>
      {/* Action CTA: Play / Resume / Restart */}
      {hasResume ? (
        <View style={styles.dualPlayButtonsRow}>
          <TouchableOpacity
            style={[styles.playButton, styles.resumePlayButton]}
            onPress={handleMainPlayPress}
            activeOpacity={0.8}
          >
            <MaterialCommunityIcons name="play" size={20} color="#FFFFFF" />
            <Text style={styles.playButtonText} numberOfLines={1}>
              {resumeText}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.restartButton}
            onPress={handleRestartPlayPress}
            activeOpacity={0.8}
          >
            <MaterialCommunityIcons name="replay" size={18} color={colors.textPrimary} />
            <Text style={styles.restartButtonText}>从头播放</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <TouchableOpacity
          style={styles.playButton}
          onPress={handleMainPlayPress}
          activeOpacity={0.8}
        >
          <MaterialCommunityIcons name="play" size={20} color="#FFFFFF" />
          <Text style={styles.playButtonText}>{resumeText}</Text>
        </TouchableOpacity>
      )}

      {/* Secondary Actions: Offline Download & Playlist */}
      <View style={styles.detailActionRow}>
        {item.Type !== 'BoxSet' && (
          <TouchableOpacity
            style={[
              styles.secondaryActionTile,
              isDownloaded && styles.downloadBtnCompleted,
              isDownloading && styles.downloadBtnDownloading,
            ]}
            onPress={handleDownloadPress}
            activeOpacity={0.8}
          >
            <MaterialCommunityIcons
              name={
                isDownloaded
                  ? 'check-circle'
                  : isDownloading
                  ? 'progress-download'
                  : 'cloud-download-outline'
              }
              size={17}
              color={isDownloaded ? colors.success : isDownloading ? colors.primary : colors.textPrimary}
            />
            <Text
              style={[
                styles.secondaryActionTileText,
                isDownloaded && styles.downloadBtnTextCompleted,
                isDownloading && styles.downloadBtnTextDownloading,
              ]}
              numberOfLines={1}
            >
              {isDownloaded
                ? '已离线'
                : isDownloading
                ? `${Math.round((downloadInfo?.progress || 0) * 100)}%`
                : '离线缓存'}
            </Text>
          </TouchableOpacity>
        )}

        <TouchableOpacity
          style={styles.secondaryActionTile}
          onPress={() => setIsPlaylistModalVisible(true)}
          activeOpacity={0.8}
        >
          <MaterialCommunityIcons name="playlist-plus" size={17} color={colors.textPrimary} />
          <Text style={styles.secondaryActionTileText} numberOfLines={1}>加入片单</Text>
        </TouchableOpacity>
      </View>
    </>
  );

  const mediaInfoSectionsNode = (
    <MediaDetailInfoSections
      item={item}
      client={client}
      mediaSpecs={mediaSpecs}
      availableMediaSources={availableMediaSources}
      effectiveMediaSourceId={effectiveMediaSourceId}
      onSelectMediaSource={setSelectedMediaSourceId}
      stills={stills}
      onSelectPerson={setSelectedPerson}
      onOpenStillPreview={setPreviewStillIndex}
      onStillImageError={handleStillImageError}
    />
  );

  const episodesSectionNode = item.Type === 'Series' ? (
    <EpisodesSection
      episodes={episodes}
      displayedEpisodes={displayedEpisodes}
      seasons={seasons}
      selectedSeasonId={selectedSeasonId}
      onSelectSeason={setSelectedSeasonId}
      isLoadingEpisodes={isLoadingEpisodes}
      isDescending={isDescending}
      onToggleSort={() => setIsDescending((prev) => !prev)}
      viewMode={viewMode}
      onToggleViewMode={() => setViewMode((prev) => (prev === 'grid' ? 'list' : 'grid'))}
      isAllEpisodesWatched={isAllEpisodesWatched}
      onToggleAllWatched={handleToggleAllEpisodesWatched}
      hasClient={Boolean(client)}
      onBatchSeasonDownload={handleBatchSeasonDownload}
      isWideSplit={isWideSplit}
      gridGap={gridGap}
      gridCardWidth={gridCardWidth}
      formatRuntime={formatRuntime}
      onEpisodePress={handleEpisodePress}
      onDownloadSingleEpisode={handleDownloadSingleEpisode}
      onToggleEpisodePlayed={handleToggleEpisodePlayed}
    />
  ) : null;

  return (
    <SafeAreaView style={styles.container} edges={['bottom']}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />

      {/* Full-Page Poster / Backdrop Atmospheric Background */}
      <View style={styles.pageBackgroundLayer} pointerEvents="none">
        {pageBackgroundUri ? (
          <Image
            source={{ uri: pageBackgroundUri }}
            style={styles.pageBackgroundImage}
            contentFit="cover"
            contentPosition="top"
            cachePolicy="memory-disk"
            onError={() => {
              if (pageBackgroundUri === backdropUrl) {
                setBackdropLoadFailed(true);
              } else if (pageBackgroundUri === primaryUrl) {
                setPosterLoadFailed(true);
              }
            }}
          />
        ) : (
          <View style={styles.pageBackgroundPlaceholder} />
        )}
        <View style={styles.pageBackgroundScrim} />
      </View>

      {/* Floating Top Navigation Controls */}
      <TouchableOpacity
        style={[styles.backButton, { top: Math.max(insets.top, 16) + 8 }]}
        onPress={onBack}
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityLabel="返回"
      >
        {useGlass ? (
          <BlurView intensity={70} tint={isDark ? 'dark' : 'light'} style={styles.backButtonBlur}>
            <MaterialCommunityIcons name="arrow-left" size={20} color={colors.textPrimary} />
          </BlurView>
        ) : (
          <View style={[styles.backButtonBlur, styles.backButtonOpaque]}>
            <MaterialCommunityIcons name="arrow-left" size={20} color={colors.textPrimary} />
          </View>
        )}
      </TouchableOpacity>

      {!isUnifiedSource && Boolean(client) && (
        <View style={[styles.topRightActions, { top: Math.max(insets.top, 16) + 8 }]}>
          <TouchableOpacity
            onPress={handleToggleFavorite}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel={isFavorite ? '取消收藏' : '收藏'}
            accessibilityState={{ selected: isFavorite }}
          >
            {useGlass ? (
              <BlurView intensity={70} tint={isDark ? 'dark' : 'light'} style={styles.backButtonBlur}>
                <MaterialCommunityIcons
                  name={isFavorite ? 'heart' : 'heart-outline'}
                  size={20}
                  color={isFavorite ? colors.error : colors.textPrimary}
                />
              </BlurView>
            ) : (
              <View style={[styles.backButtonBlur, styles.backButtonOpaque]}>
                <MaterialCommunityIcons
                  name={isFavorite ? 'heart' : 'heart-outline'}
                  size={20}
                  color={isFavorite ? colors.error : colors.textPrimary}
                />
              </View>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            onPress={handleTogglePlayed}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel={isPlayed ? '标记为未看' : '标记为已看'}
            accessibilityState={{ checked: isPlayed }}
          >
            {useGlass ? (
              <BlurView intensity={70} tint={isDark ? 'dark' : 'light'} style={styles.backButtonBlur}>
                <MaterialCommunityIcons
                  name={isPlayed ? 'check-circle' : 'check-circle-outline'}
                  size={20}
                  color={isPlayed ? colors.success : colors.textPrimary}
                />
              </BlurView>
            ) : (
              <View style={[styles.backButtonBlur, styles.backButtonOpaque]}>
                <MaterialCommunityIcons
                  name={isPlayed ? 'check-circle' : 'check-circle-outline'}
                  size={20}
                  color={isPlayed ? colors.success : colors.textPrimary}
                />
              </View>
            )}
          </TouchableOpacity>

          {item.CanDelete !== false && (
            <TouchableOpacity
              onPress={handleMoreMenuPress}
              disabled={isDeletingMedia}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="更多操作"
            >
              {useGlass ? (
                <BlurView intensity={70} tint={isDark ? 'dark' : 'light'} style={styles.backButtonBlur}>
                  <MaterialCommunityIcons
                    name="dots-horizontal"
                    size={20}
                    color={colors.textPrimary}
                  />
                </BlurView>
              ) : (
                <View style={[styles.backButtonBlur, styles.backButtonOpaque]}>
                  <MaterialCommunityIcons
                    name="dots-horizontal"
                    size={20}
                    color={colors.textPrimary}
                  />
                </View>
              )}
            </TouchableOpacity>
          )}
        </View>
      )}

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Compact Header Info over Full-Page Background */}
        <View
          style={[
            styles.heroSection,
            {
              paddingTop: heroTopPadding,
            },
          ]}
        >
          {/* Full-width Title & Metadata */}
          <View style={styles.heroContent}>
            <Text style={styles.heroTitle} numberOfLines={3}>
              {item.Name}
            </Text>

            {item.SeriesName && (
              item.SeriesId && onSelectMedia ? (
                <TouchableOpacity
                  style={styles.heroSeriesLink}
                  activeOpacity={0.75}
                  onPress={() =>
                    onSelectMedia({
                      Id: item.SeriesId!,
                      Name: item.SeriesName!,
                      Type: 'Series',
                    } as JellyfinItem)
                  }
                >
                  <Text style={styles.heroSeriesName} numberOfLines={1}>
                    {item.SeriesName}
                  </Text>
                  <MaterialCommunityIcons
                    name="chevron-right"
                    size={16}
                    color={colors.primary}
                  />
                </TouchableOpacity>
              ) : (
                <Text style={styles.heroSeriesName} numberOfLines={1}>
                  {item.SeriesName}
                </Text>
              )
            )}

            {(heroMetaParts.length > 0 || hasCommunityRating || hasCriticRating) && (
              <View style={styles.heroMetaRow}>
                {heroMetaParts.map((part, idx) => (
                  <React.Fragment key={`${part}_${idx}`}>
                    {idx > 0 && <Text style={styles.heroMetaDot}>·</Text>}
                    <Text style={styles.heroMetaText}>{part}</Text>
                  </React.Fragment>
                ))}
                {hasCommunityRating && (
                  <>
                    {heroMetaParts.length > 0 && <Text style={styles.heroMetaDot}>·</Text>}
                    <View style={styles.heroMetaInlineItem}>
                      <MaterialCommunityIcons name="star" size={13} color={colors.warning} />
                      <Text style={styles.heroMetaText}>
                        {item.CommunityRating!.toFixed(1)}
                      </Text>
                    </View>
                  </>
                )}
                {hasCriticRating && (
                  <>
                    {(heroMetaParts.length > 0 || hasCommunityRating) && (
                      <Text style={styles.heroMetaDot}>·</Text>
                    )}
                    <View style={styles.heroMetaInlineItem}>
                      <MaterialCommunityIcons
                        name="thumb-up-outline"
                        size={12}
                        color={colors.textSecondary}
                      />
                      <Text style={styles.heroMetaText}>
                        {Math.round(item.CriticRating!)}%
                      </Text>
                    </View>
                  </>
                )}
              </View>
            )}

            {heroSubMetaLine ? (
              <Text style={styles.heroSubMetaText} numberOfLines={1}>
                {heroSubMetaLine}
              </Text>
            ) : null}
          </View>
        </View>

        {/* Main Content Body */}
        <View style={styles.mainInfoSection}>
          {isWideSplit ? (
            /* Wide / Landscape Split Layout: Left = Media Info, Right = Episodes */
            <View style={styles.splitLayoutRow}>
              <View style={styles.splitLeftCol}>
                {playAndActionsNode}
                {mediaInfoSectionsNode}
              </View>
              <View style={styles.splitRightCol}>
                {episodesSectionNode}
              </View>
            </View>
          ) : isSeries ? (
            /* Narrow Portrait Phone: Prominent Left-Right Segmented Bar (Episodes | Media Info) right under Play CTA */
            <>
              {playAndActionsNode}
              <View style={styles.seriesSwitchBar}>
                <TouchableOpacity
                  style={[
                    styles.seriesSwitchBtn,
                    seriesDetailTab === 'episodes' && styles.seriesSwitchBtnActive,
                  ]}
                  onPress={() => setSeriesDetailTab('episodes')}
                  activeOpacity={0.8}
                >
                  <MaterialCommunityIcons
                    name="playlist-play"
                    size={16}
                    color={seriesDetailTab === 'episodes' ? colors.primary : colors.textSecondary}
                  />
                  <Text
                    style={[
                      styles.seriesSwitchBtnText,
                      seriesDetailTab === 'episodes' && styles.seriesSwitchBtnTextActive,
                    ]}
                  >
                    分集选集{episodes.length > 0 ? ` (${episodes.length})` : ''}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.seriesSwitchBtn,
                    seriesDetailTab === 'info' && styles.seriesSwitchBtnActive,
                  ]}
                  onPress={() => setSeriesDetailTab('info')}
                  activeOpacity={0.8}
                >
                  <MaterialCommunityIcons
                    name="information-outline"
                    size={15}
                    color={seriesDetailTab === 'info' ? colors.primary : colors.textSecondary}
                  />
                  <Text
                    style={[
                      styles.seriesSwitchBtnText,
                      seriesDetailTab === 'info' && styles.seriesSwitchBtnTextActive,
                    ]}
                  >
                    媒体信息
                  </Text>
                </TouchableOpacity>
              </View>
              {seriesDetailTab === 'episodes' ? episodesSectionNode : mediaInfoSectionsNode}
            </>
          ) : (
            /* Movie / BoxSet Layout */
            <>
              {playAndActionsNode}
              {mediaInfoSectionsNode}
            </>
          )}

          {/* BoxSet / Franchise Movies Section */}
          {item.Type === 'BoxSet' && (
            <BoxSetCollectionSection
              client={client}
              collectionItems={collectionItems}
              isLoadingCollection={isLoadingCollection}
              formatRuntime={formatRuntime}
              onSelectMovie={handleSelectPersonWork}
              onPlayMovie={(movie, nextMovie) =>
                onPlay(movie, undefined, nextMovie, collectionItems)
              }
            />
          )}

          {/* Saved Bookmarks Section */}
          {savedBookmarks.length > 0 && (
            <View style={styles.bookmarksSection}>
              <View style={styles.bookmarksHeaderRow}>
                <View style={styles.bookmarksTitleGroup}>
                  <MaterialCommunityIcons name="bookmark-multiple" size={18} color={colors.gold} />
                  <Text style={styles.sectionHeader}>
                    书签 ({savedBookmarks.length})
                  </Text>
                </View>
              </View>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.bookmarksScroll}
              >
                {savedBookmarks.map((bm) => (
                  <TouchableOpacity
                    key={bm.id}
                    style={styles.detailBookmarkCard}
                    onPress={() => handleBookmarkPress(bm.timeSeconds)}
                    activeOpacity={0.8}
                  >
                    <View style={styles.detailBookmarkTimeBadge}>
                      <MaterialCommunityIcons name="play" size={12} color={colors.warning} />
                      <Text style={styles.detailBookmarkTimeText}>
                        {formatBookmarkTime(bm.timeSeconds)}
                      </Text>
                    </View>
                    <Text style={styles.detailBookmarkNoteText} numberOfLines={1}>
                      {bm.note}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          )}

          {/* Similar Items Section */}
          {similarItems.length > 0 && (
            <View style={styles.similarSection}>
              <Text style={styles.sectionHeader}>相似推荐</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.similarScroll}
              >
                {similarItems.map((similarItem) => (
                  <View key={similarItem.Id} style={styles.similarCardWrapper}>
                    <MediaCard
                      item={similarItem}
                      variant="poster"
                      onPress={handleSelectPersonWork}
                    />
                  </View>
                ))}
              </ScrollView>
            </View>
          )}
        </View>
      </ScrollView>
      <ActorFilmographyModal
        visible={Boolean(selectedPerson)}
        person={selectedPerson}
        onClose={() => setSelectedPerson(null)}
        onSelectMedia={handleSelectPersonWork}
      />
      {(unifiedItem || item) && (
        <AddToPlaylistModal
          visible={isPlaylistModalVisible}
          item={unifiedItem || item}
          posterUrl={primaryUrl}
          onClose={() => setIsPlaylistModalVisible(false)}
        />
      )}

      {/* Stills Fullscreen Lightbox Modal */}
      <StillsLightboxModal
        stills={stills}
        previewStillIndex={previewStillIndex}
        onChangeIndex={setPreviewStillIndex}
      />
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors, isDark: boolean) => {
  const glassSurface = isDark ? 'rgba(22, 27, 36, 0.72)' : 'rgba(255, 255, 255, 0.78)';
  const glassSurfaceSub = isDark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(15, 23, 42, 0.05)';
  const glassBorder = isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.07)';

  return StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  pageBackgroundLayer: {
    ...StyleSheet.absoluteFill,
    zIndex: 0,
  },
  pageBackgroundImage: {
    ...StyleSheet.absoluteFill,
  },
  pageBackgroundPlaceholder: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.background,
  },
  pageBackgroundScrim: {
    ...StyleSheet.absoluteFill,
    experimental_backgroundImage: isDark
      ? 'linear-gradient(to bottom, rgba(11, 14, 20, 0.34) 0%, rgba(11, 14, 20, 0.14) 18%, rgba(11, 14, 20, 0.62) 40%, rgba(11, 14, 20, 0.92) 58%, rgba(11, 14, 20, 0.98) 76%, #0B0E14 100%)'
      : 'linear-gradient(to bottom, rgba(15, 23, 42, 0.26) 0%, rgba(242, 244, 248, 0.08) 18%, rgba(242, 244, 248, 0.68) 38%, rgba(242, 244, 248, 0.94) 56%, rgba(242, 244, 248, 0.99) 74%, #F2F4F8 100%)',
  },
  scrollView: {
    flex: 1,
    zIndex: 2,
  },
  loadingContainer: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  loadingText: {
    color: colors.textSecondary,
    fontSize: 13,
    marginTop: 12,
  },
  errorTitleText: {
    color: colors.textPrimary,
    fontSize: 15,
    fontWeight: '600',
    marginTop: 12,
    textAlign: 'center',
  },
  errorActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 18,
  },
  errorRetryBtn: {
    backgroundColor: colors.primary,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 10,
  },
  errorRetryBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
  errorBackBtn: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 10,
  },
  errorBackBtnText: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: '500',
  },
  scrollContent: {
    paddingBottom: 40,
  },
  heroSection: {
    width: '100%',
    position: 'relative',
    paddingBottom: 4,
    zIndex: 1,
  },
  backButton: {
    position: 'absolute',
    top: 48,
    left: 20,
    zIndex: 20,
  },
  backButtonBlur: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: isDark ? 'rgba(255, 255, 255, 0.22)' : 'rgba(15, 23, 42, 0.12)',
    overflow: 'hidden',
  },
  backButtonOpaque: {
    backgroundColor: colors.surface,
  },
  topRightActions: {
    position: 'absolute',
    top: 48,
    right: 20,
    zIndex: 20,
    flexDirection: 'row',
    gap: 10,
  },
  heroContent: {
    width: '100%',
    paddingHorizontal: 20,
    paddingBottom: 8,
    zIndex: 5,
  },
  heroTitle: {
    width: '100%',
    color: colors.textPrimary,
    fontSize: 24,
    fontWeight: '800',
    lineHeight: 30,
    letterSpacing: -0.4,
  },
  heroSeriesLink: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    marginTop: 4,
    gap: 2,
  },
  heroSeriesName: {
    color: colors.primary,
    fontSize: 13.5,
    fontWeight: '600',
  },
  heroMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    marginTop: 8,
    gap: 6,
  },
  heroMetaDot: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '600',
  },
  heroMetaInlineItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  heroMetaText: {
    color: colors.textSecondary,
    fontSize: 12.5,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  heroSubMetaText: {
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 5,
    fontWeight: '500',
  },
  mainInfoSection: {
    paddingHorizontal: 20,
    paddingTop: 16,
    zIndex: 2,
    overflow: 'visible',
  },
  splitLayoutRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 16,
  },
  splitLeftCol: {
    flex: 46,
  },
  splitRightCol: {
    flex: 54,
  },
  seriesSwitchBar: {
    flexDirection: 'row',
    backgroundColor: glassSurfaceSub,
    borderRadius: 12,
    padding: 4,
    borderWidth: 1,
    borderColor: glassBorder,
    marginTop: 16,
    marginBottom: 4,
    gap: 4,
  },
  seriesSwitchBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 9,
    borderRadius: 9,
    gap: 6,
  },
  seriesSwitchBtnActive: {
    backgroundColor: glassSurface,
  },
  seriesSwitchBtnText: {
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  seriesSwitchBtnTextActive: {
    color: colors.primary,
    fontWeight: '700',
  },
  seriesSectionSplitCard: {
    marginTop: 0,
    backgroundColor: glassSurface,
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: glassBorder,
  },
  playButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    paddingVertical: 13,
    borderRadius: 14,
    marginTop: 4,
  },
  dualPlayButtonsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 4,
  },
  resumePlayButton: {
    flex: 1,
    marginTop: 0,
  },
  restartButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: glassSurface,
    borderWidth: 1,
    borderColor: glassBorder,
    paddingVertical: 13,
    paddingHorizontal: 16,
    borderRadius: 14,
  },
  restartButtonText: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: '600',
    marginLeft: 5,
  },
  detailActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 10,
    gap: 6,
  },
  secondaryActionTile: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 44,
    backgroundColor: glassSurface,
    borderWidth: 1,
    borderColor: glassBorder,
    borderRadius: 12,
    paddingHorizontal: 10,
    gap: 6,
  },
  secondaryActionTileText: {
    color: colors.textPrimary,
    fontSize: 12.5,
    fontWeight: '600',
  },
  downloadBtnCompleted: {
    backgroundColor: colors.successLight,
    borderColor: 'rgba(52, 199, 89, 0.35)',
  },
  downloadBtnDownloading: {
    backgroundColor: colors.primaryLight,
    borderColor: 'rgba(0, 113, 227, 0.3)',
  },
  downloadBtnTextCompleted: {
    color: colors.success,
  },
  downloadBtnTextDownloading: {
    color: colors.primary,
  },
  playButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
    marginLeft: 6,
  },
  sectionHeader: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 8,
  },
  similarSection: {
    marginTop: 26,
  },
  similarScroll: {
    paddingRight: 10,
    gap: 12,
  },
  similarCardWrapper: {
    width: 120,
  },
  bookmarksSection: {
    marginTop: 20,
    marginBottom: 4,
  },
  bookmarksHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  bookmarksTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  bookmarksScroll: {
    gap: 10,
    paddingRight: 16,
  },
  detailBookmarkCard: {
    backgroundColor: glassSurface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: glassBorder,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minWidth: 130,
    maxWidth: 200,
  },
  detailBookmarkTimeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginBottom: 4,
  },
  detailBookmarkTimeText: {
    color: colors.warning,
    fontSize: 13,
    fontWeight: '700',
    fontFamily: 'monospace',
  },
  detailBookmarkNoteText: {
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: '500',
  },
  });
};
