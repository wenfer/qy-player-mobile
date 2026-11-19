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
import { colors } from '../../theme';

export interface MediaCardProps {
  item: JellyfinItem;
  variant?: 'poster' | 'backdrop';
  onPress: (item: JellyfinItem) => void;
  style?: ViewStyle;
  aspectRatio?: number;
}

export const MediaCard: React.FC<MediaCardProps> = ({
  item,
  variant = 'poster',
  onPress,
  style,
  aspectRatio: customAspectRatio,
}) => {
  const client = clientManager.getActiveClient();

  const isBackdrop = variant === 'backdrop';
  const defaultWidth = isBackdrop ? 220 : 130;
  const cardAspectRatio = customAspectRatio || (isBackdrop ? 16 / 9 : 2 / 3);

  // Determine image URL with crisp retina resolution
  const imageType = isBackdrop && item.BackdropImageTags?.length ? 'Backdrop' : 'Primary';
  const imageUrl = client
    ? client.getImageUrl(item.Id, imageType, isBackdrop ? 280 : 420)
    : undefined;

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
    : item.ProductionYear
    ? String(item.ProductionYear)
    : undefined;

  return (
    <TouchableOpacity
      style={[
        styles.card,
        { width: defaultWidth },
        style,
      ]}
      activeOpacity={0.75}
      onPress={() => onPress(item)}
    >
      <View style={[styles.imageContainer, { aspectRatio: cardAspectRatio }]}>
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
              size={32}
              color="#4B5563"
            />
          </View>
        )}

        {/* Rating Badge */}
        {item.CommunityRating && item.CommunityRating > 0 && !isBackdrop && (
          <BlurView intensity={70} tint="dark" style={styles.ratingBadge}>
            <MaterialCommunityIcons name="star" size={11} color={colors.gold} />
            <Text style={styles.ratingText}>
              {item.CommunityRating.toFixed(1)}
            </Text>
          </BlurView>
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

      <Text style={styles.title} numberOfLines={1}>
        {displayTitle}
      </Text>
      {displaySubtitle && (
        <Text style={styles.subtitle} numberOfLines={1}>
          {displaySubtitle}
        </Text>
      )}
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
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
  ratingBadge: {
    position: 'absolute',
    top: 7,
    right: 7,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
    paddingVertical: 2.5,
    borderRadius: 6,
    overflow: 'hidden',
  },
  ratingText: {
    color: '#FFFFFF',
    fontSize: 10.5,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    marginLeft: 3,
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
  subtitle: {
    color: colors.textSecondary,
    fontSize: 11.5,
    marginTop: 2,
    fontWeight: '400',
  },
});
