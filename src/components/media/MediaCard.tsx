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
import { JellyfinItem } from '../../services/api/jellyfin-client';
import { clientManager } from '../../services/api/client-manager';

export interface MediaCardProps {
  item: JellyfinItem;
  variant?: 'poster' | 'backdrop';
  onPress: (item: JellyfinItem) => void;
  style?: ViewStyle;
}

export const MediaCard: React.FC<MediaCardProps> = ({
  item,
  variant = 'poster',
  onPress,
  style,
}) => {
  const client = clientManager.getActiveClient();

  const isBackdrop = variant === 'backdrop';
  const width = isBackdrop ? 220 : 130;
  const height = isBackdrop ? 124 : 195;

  // Determine image URL
  const imageType = isBackdrop && item.BackdropImageTags?.length ? 'Backdrop' : 'Primary';
  const imageUrl = client
    ? client.getImageUrl(item.Id, imageType, height * 2)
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
      style={[styles.card, { width }, style]}
      activeOpacity={0.75}
      onPress={() => onPress(item)}
    >
      <View style={[styles.imageContainer, { width, height }]}>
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
          <View style={styles.ratingBadge}>
            <MaterialCommunityIcons name="star" size={11} color="#FBBF24" />
            <Text style={styles.ratingText}>
              {item.CommunityRating.toFixed(1)}
            </Text>
          </View>
        )}

        {/* Play Icon Overlay on Backdrops */}
        {isBackdrop && (
          <View style={styles.playOverlay}>
            <View style={styles.playIconCircle}>
              <MaterialCommunityIcons name="play" size={20} color="#FFFFFF" />
            </View>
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
    marginRight: 12,
  },
  imageContainer: {
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: '#1E293B',
    position: 'relative',
    borderWidth: 1,
    borderColor: '#263449',
  },
  image: {
    width: '100%',
    height: '100%',
  },
  placeholderBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#161F2E',
  },
  ratingBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 4,
  },
  ratingText: {
    color: '#F9FAFB',
    fontSize: 10,
    fontWeight: '700',
    marginLeft: 3,
  },
  playOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.25)',
  },
  playIconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(37, 99, 235, 0.85)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressBarBg: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 3,
    backgroundColor: 'rgba(255, 255, 255, 0.3)',
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: '#3B82F6',
  },
  title: {
    color: '#F9FAFB',
    fontSize: 13,
    fontWeight: '600',
    marginTop: 6,
  },
  subtitle: {
    color: '#9CA3AF',
    fontSize: 11,
    marginTop: 2,
  },
});
