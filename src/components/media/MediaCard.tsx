import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ViewStyle,
} from 'react-native';
import { Image } from 'expo-image';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { JellyfinItem } from '../../services/api/jellyfin-client';
import { clientManager } from '../../services/api/client-manager';
import { extractMediaSpecs } from '../../services/playback/media-spec-helper';
import { useLibraryLayoutStore } from '../../services/storage/library-layout-store';
import { getCurrentThemeColors, ThemeColors } from '../../theme';

export interface MediaCardProps {
  item: JellyfinItem;
  variant?: 'poster' | 'backdrop' | 'list';
  onPress: (item: JellyfinItem) => void;
  onLongPress?: (item: JellyfinItem) => void;
  style?: ViewStyle;
  aspectRatio?: number;
  columns?: number;
  isSelectable?: boolean;
  isSelected?: boolean;
  showResolutionBadge?: boolean;
  showRatingBadge?: boolean;
  showYear?: boolean;
}

const mediaCardStylesCache = new WeakMap<ThemeColors, ReturnType<typeof createStyles>>();

function getMediaCardStyles(themeColors: ThemeColors) {
  let cached = mediaCardStylesCache.get(themeColors);
  if (!cached) {
    cached = createStyles(themeColors);
    mediaCardStylesCache.set(themeColors, cached);
  }
  return cached;
}

export const MediaCard: React.FC<MediaCardProps> = ({
  item,
  variant = 'poster',
  onPress,
  onLongPress,
  style,
  aspectRatio: customAspectRatio,
  columns,
  isSelectable = false,
  isSelected = false,
  showResolutionBadge: propShowResolutionBadge,
  showRatingBadge: propShowRatingBadge,
  showYear: propShowYear,
}) => {
  const colors = getCurrentThemeColors();
  const styles = getMediaCardStyles(colors);
  const client = clientManager.getActiveClient();
  const storeSettings = useLibraryLayoutStore();
  const showResolutionBadge = propShowResolutionBadge ?? storeSettings.showResolutionBadge;
  const showRatingBadge = propShowRatingBadge ?? storeSettings.showRatingBadge;
  const showYear = propShowYear ?? storeSettings.showYear;
  const specs = extractMediaSpecs(item);

  const isBackdrop = variant === 'backdrop';
  const defaultWidth = isBackdrop ? 220 : 130;
  const flatStyle =
    style && typeof StyleSheet.flatten === 'function' ? StyleSheet.flatten(style) : style;
  const explicitWidth =
    flatStyle && !Array.isArray(flatStyle) && typeof flatStyle.width === 'number'
      ? flatStyle.width
      : undefined;
  const isCompact = !isBackdrop && ((columns !== undefined && columns >= 4) || (explicitWidth !== undefined && explicitWidth < 96));
  const cardAspectRatio = customAspectRatio || (isBackdrop ? 16 / 9 : 2 / 3);

  // Determine image URL with crisp retina resolution
  const imageType = isBackdrop && item.BackdropImageTags?.length ? 'Backdrop' : 'Primary';
  const imageUrl =
    (item as any)._posterUrl ||
    (item as any).posterUrl ||
    (client ? client.getImageUrl(item.Id, imageType, isBackdrop ? 280 : 420) : undefined);

  // Calculate playback percentage for progress bar
  let progressPercent = 0;
  if (
    item.UserData?.PlaybackPositionTicks &&
    item.RunTimeTicks &&
    item.RunTimeTicks > 0
  ) {
    progressPercent = Math.min(
      100,
      Math.max(0, (item.UserData.PlaybackPositionTicks / item.RunTimeTicks) * 100)
    );
  }

  // Determine title and subtitle
  const displayTitle = item.SeriesName ? item.SeriesName : item.Name;
  const displaySubtitle = item.SeriesName
    ? `S${item.ParentIndexNumber ?? 1} E${item.IndexNumber ?? 1} · ${item.Name}`
    : (showYear && item.ProductionYear)
    ? String(item.ProductionYear)
    : undefined;

  // Render High-Density List Mode
  if (variant === 'list') {
    const durationMins = item.RunTimeTicks
      ? Math.round(item.RunTimeTicks / (10000 * 1000 * 60))
      : 0;
    const specs = extractMediaSpecs(item);

    return (
      <TouchableOpacity
        style={[styles.listCard, style]}
        activeOpacity={0.75}
        onPress={() => onPress(item)}
        onLongPress={() => onLongPress?.(item)}
      >
        <View style={styles.listImageContainer}>
          {imageUrl ? (
            <Image
              source={{ uri: imageUrl }}
              style={styles.image}
              contentFit="cover"
              transition={200}
              cachePolicy="memory-disk"
            />
          ) : (
            <View style={styles.placeholderBox}>
              <MaterialCommunityIcons
                name={item.Type === 'Series' ? 'television-classic' : 'movie-roll'}
                size={24}
                color="#4B5563"
              />
            </View>
          )}

          {progressPercent > 0 && (
            <View style={styles.progressBarBg}>
              <View style={[styles.progressBarFill, { width: `${progressPercent}%` }]} />
            </View>
          )}

          {item.UserData?.Played && (
            <View style={styles.listPlayedBadge}>
              <MaterialCommunityIcons name="check" size={10} color="#FFFFFF" />
            </View>
          )}

          {isSelectable && (
            <View style={[styles.selectBadge, isSelected && styles.selectBadgeActive]}>
              {isSelected ? (
                <MaterialCommunityIcons name="check" size={14} color="#FFFFFF" />
              ) : null}
            </View>
          )}
        </View>

        <View style={styles.listContentCol}>
          <View style={styles.listTitleRow}>
            <Text style={styles.listTitle} numberOfLines={1}>
              {displayTitle}
            </Text>
            {item.CommunityRating && item.CommunityRating > 0 && (
              <View style={styles.listRatingBadge}>
                <MaterialCommunityIcons name="star" size={11} color={colors.gold} />
                <Text style={styles.listRatingText}>{item.CommunityRating.toFixed(1)}</Text>
              </View>
            )}
          </View>

          <View style={styles.listMetaRow}>
            {item.ProductionYear && (
              <Text style={styles.listMetaText}>{item.ProductionYear}</Text>
            )}
            <Text style={styles.listMetaDot}>·</Text>
            <Text style={styles.listMetaText}>
              {item.Type === 'Series'
                ? (item.ChildCount ? `${item.ChildCount}集` : '电视剧')
                : (durationMins > 0 ? `${durationMins}分钟` : '电影')}
            </Text>
            {specs.resolution && (
              <>
                <Text style={styles.listMetaDot}>·</Text>
                <View style={styles.listSpecBadge}>
                  <Text style={styles.listSpecBadgeText}>{specs.resolution}</Text>
                </View>
              </>
            )}
            {specs.hdr && (
              <View style={[styles.listSpecBadge, styles.listHdrBadge]}>
                <Text style={[styles.listSpecBadgeText, styles.listHdrBadgeText]}>
                  {specs.hdr}
                </Text>
              </View>
            )}
          </View>

          {item.Overview ? (
            <Text style={styles.listOverview} numberOfLines={2}>
              {item.Overview}
            </Text>
          ) : displaySubtitle ? (
            <Text style={styles.listOverview} numberOfLines={1}>
              {displaySubtitle}
            </Text>
          ) : null}
        </View>
      </TouchableOpacity>
    );
  }

  return (
    <TouchableOpacity
      style={[
        styles.card,
        { width: defaultWidth },
        style,
      ]}
      activeOpacity={0.75}
      onPress={() => onPress(item)}
      onLongPress={() => onLongPress?.(item)}
    >
      <View
        style={[
          styles.imageContainer,
          { aspectRatio: cardAspectRatio },
          isCompact && styles.imageContainerCompact,
        ]}
      >
        {imageUrl ? (
          <Image
            source={{ uri: imageUrl }}
            style={styles.image}
            contentFit="cover"
            transition={200}
            cachePolicy="memory-disk"
          />
        ) : (
          <View style={styles.placeholderBox}>
            <MaterialCommunityIcons
              name={item.Type === 'Series' ? 'television-classic' : 'movie-roll'}
              size={isCompact ? 24 : 32}
              color="#4B5563"
            />
          </View>
        )}

        {/* Top-Left Corner Zone: Source & Resolution Badges (non-overlapping row) */}
        {!isBackdrop && (
          <View style={[styles.topLeftBadgesRow, isCompact && styles.topLeftBadgesRowCompact]}>
            {(item as any)._sourceType && (item as any)._sourceType !== 'jellyfin' && (
              <View
                style={[
                  styles.sourceBadge,
                  isCompact && styles.sourceBadgeCompact,
                  (item as any)._sourceType === 'webdav' && styles.sourceBadgeWebDav,
                  (item as any)._sourceType === 'openlist' && styles.sourceBadgeOpenList,
                  (item as any)._sourceType === 'pan115' && styles.sourceBadgePan115,
                  (item as any)._sourceType === 'emby' && styles.sourceBadgeEmby,
                ]}
              >
                <Text style={[styles.sourceBadgeText, isCompact && styles.badgeTextCompact]}>
                  {(item as any)._sourceType === 'webdav'
                    ? 'WebDAV'
                    : (item as any)._sourceType === 'openlist'
                    ? 'OpenList'
                    : (item as any)._sourceType === 'pan115'
                    ? '115'
                    : 'Emby'}
                </Text>
              </View>
            )}

            {showResolutionBadge && specs.resolution && (
              <View style={[styles.resolutionBadge, isCompact && styles.resolutionBadgeCompact]}>
                <Text style={[styles.resolutionBadgeText, isCompact && styles.badgeTextCompact]}>
                  {specs.resolution}
                </Text>
              </View>
            )}
          </View>
        )}

        {/* Top-Right Corner Zone: Selection checkbox during batch mode, else Rating Badge */}
        {isSelectable ? (
          <View
            style={[
              styles.selectBadge,
              isCompact && styles.selectBadgeCompact,
              isSelected && styles.selectBadgeActive,
            ]}
          >
            {isSelected ? (
              <MaterialCommunityIcons name="check" size={isCompact ? 11 : 14} color="#FFFFFF" />
            ) : null}
          </View>
        ) : (
          showRatingBadge &&
          item.CommunityRating &&
          item.CommunityRating > 0 &&
          !isBackdrop && (
            <BlurView
              intensity={70}
              tint="dark"
              style={[styles.ratingBadge, isCompact && styles.ratingBadgeCompact]}
            >
              <MaterialCommunityIcons name="star" size={isCompact ? 9 : 11} color={colors.gold} />
              <Text style={[styles.ratingText, isCompact && styles.ratingTextCompact]}>
                {item.CommunityRating.toFixed(1)}
              </Text>
            </BlurView>
          )
        )}

        {/* Play Icon Overlay on Backdrops */}
        {isBackdrop && (
          <View style={styles.playOverlay}>
            <BlurView intensity={75} tint="systemThinMaterial" style={styles.playIconCircle}>
              <MaterialCommunityIcons name="play" size={22} color="#FFFFFF" style={{ marginLeft: 2 }} />
            </BlurView>
          </View>
        )}

        {/* Progress Bar for In-Progress Items */}
        {progressPercent > 0 && (
          <View style={styles.progressBarBg}>
            <View
              style={[styles.progressBarFill, { width: `${progressPercent}%` }]}
            />
          </View>
        )}
      </View>

      <Text style={[styles.title, isCompact && styles.titleCompact]} numberOfLines={1}>
        {displayTitle}
      </Text>
      {displaySubtitle && (
        <Text style={[styles.subtitle, isCompact && styles.subtitleCompact]} numberOfLines={1}>
          {displaySubtitle}
        </Text>
      )}
    </TouchableOpacity>
  );
};

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  card: {
    marginRight: 14,
  },
  imageContainer: {
    width: '100%',
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: colors.surfaceSub,
    position: 'relative',
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.04)',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 3,
  },
  imageContainerCompact: {
    borderRadius: 10,
  },
  image: {
    width: '100%',
    height: '100%',
  },
  placeholderBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceSub,
  },
  topLeftBadgesRow: {
    position: 'absolute',
    top: 6,
    left: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    zIndex: 10,
    maxWidth: '72%',
  },
  topLeftBadgesRowCompact: {
    top: 4,
    left: 4,
    gap: 2,
  },
  ratingBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
    paddingVertical: 2.5,
    borderRadius: 6,
    overflow: 'hidden',
    zIndex: 10,
  },
  ratingBadgeCompact: {
    top: 4,
    right: 4,
    paddingHorizontal: 4,
    paddingVertical: 1.5,
    borderRadius: 4,
  },
  ratingText: {
    color: '#FFFFFF',
    fontSize: 10.5,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    marginLeft: 3,
  },
  ratingTextCompact: {
    fontSize: 9,
    marginLeft: 2,
  },
  playOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.2)',
  },
  playIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255, 255, 255, 0.3)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.6)',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  progressBarBg: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 3,
    backgroundColor: 'rgba(0, 0, 0, 0.25)',
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: colors.primary,
  },
  title: {
    color: colors.textPrimary,
    fontSize: 13.5,
    fontWeight: '600',
    marginTop: 8,
    letterSpacing: -0.2,
  },
  titleCompact: {
    fontSize: 11.5,
    marginTop: 5,
  },
  subtitle: {
    color: colors.textSecondary,
    fontSize: 11.5,
    marginTop: 2,
    fontWeight: '400',
  },
  subtitleCompact: {
    fontSize: 10,
    marginTop: 1,
  },

  // List Mode Styles
  listCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.04)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 3,
    elevation: 1,
  },
  listImageContainer: {
    width: 68,
    height: 100,
    borderRadius: 8,
    overflow: 'hidden',
    backgroundColor: colors.surfaceSub,
    position: 'relative',
  },
  listPlayedBadge: {
    position: 'absolute',
    top: 5,
    left: 5,
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#10B981',
    alignItems: 'center',
    justifyContent: 'center',
  },
  listContentCol: {
    flex: 1,
    marginLeft: 12,
    justifyContent: 'center',
  },
  listTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  listTitle: {
    flex: 1,
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  listRatingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  listRatingText: {
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: '600',
  },
  listMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
    gap: 4,
    flexWrap: 'wrap',
  },
  listMetaText: {
    color: colors.textSecondary,
    fontSize: 11.5,
  },
  listMetaDot: {
    color: colors.textMuted,
    fontSize: 10,
  },
  listSpecBadge: {
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
    backgroundColor: 'rgba(0, 113, 227, 0.08)',
  },
  listSpecBadgeText: {
    color: colors.primary,
    fontSize: 10,
    fontWeight: '600',
  },
  listHdrBadge: {
    backgroundColor: 'rgba(245, 158, 11, 0.12)',
  },
  listHdrBadgeText: {
    color: '#D97706',
  },
  listOverview: {
    color: colors.textSecondary,
    fontSize: 11,
    lineHeight: 15,
    marginTop: 6,
  },
  sourceBadge: {
    borderRadius: 4,
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    backgroundColor: 'rgba(0, 164, 228, 0.88)',
  },
  sourceBadgeCompact: {
    paddingHorizontal: 3.5,
    paddingVertical: 1,
    borderRadius: 3,
  },
  sourceBadgeWebDav: {
    backgroundColor: 'rgba(245, 158, 11, 0.9)',
  },
  sourceBadgeOpenList: {
    backgroundColor: 'rgba(16, 185, 129, 0.9)',
  },
  sourceBadgePan115: {
    backgroundColor: 'rgba(139, 92, 246, 0.9)',
  },
  sourceBadgeEmby: {
    backgroundColor: 'rgba(82, 181, 75, 0.9)',
  },
  sourceBadgeText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  badgeTextCompact: {
    fontSize: 8,
  },
  selectBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 11,
  },
  selectBadgeCompact: {
    top: 4,
    right: 4,
    width: 18,
    height: 18,
    borderRadius: 9,
  },
  selectBadgeActive: {
    backgroundColor: '#10B981',
    borderColor: '#10B981',
  },
  resolutionBadge: {
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    borderRadius: 4,
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },
  resolutionBadgeCompact: {
    paddingHorizontal: 3,
    paddingVertical: 1,
    borderRadius: 3,
  },
  resolutionBadgeText: {
    color: '#93C5FD',
    fontSize: 9,
    fontWeight: '700',
  },
});
