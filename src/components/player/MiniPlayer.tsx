import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Platform,
} from 'react-native';
import { Image } from 'expo-image';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { useMusicStore } from '../../stores/music-player-store';
import { clientManager } from '../../services/api/client-manager';
import { colors } from '../../theme';


export const MiniPlayer: React.FC = () => {
  const {
    currentTrack,
    isPlaying,
    currentTime,
    duration,
    togglePlay,
    next,
    openPlayerModal,
  } = useMusicStore();

  if (!currentTrack) return null;

  const client = clientManager.getActiveClient();
  const artworkUrl = client
    ? client.getImageUrl(currentTrack.AlbumId || currentTrack.Id, 'Primary', 150)
    : undefined;

  const progressPercent =
    duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;

  const artistName =
    currentTrack.Artists?.join(', ') || currentTrack.AlbumArtist || '未知歌手';

  return (
    <View style={styles.outerContainer}>
      <TouchableOpacity
        style={styles.container}
        onPress={openPlayerModal}
        activeOpacity={0.9}
      >
        <BlurView
          intensity={90}
          tint="systemThinMaterialLight"
          style={StyleSheet.absoluteFill}
        />

        {/* Top Mini Progress Bar */}
        <View style={styles.progressBarBackground}>
          <View style={[styles.progressBarFill, { width: `${progressPercent}%` }]} />
        </View>

        <View style={styles.contentRow}>
          {/* Album Cover Thumbnail */}
          <View style={styles.albumWrapper}>
            {artworkUrl ? (
              <Image
                source={{ uri: artworkUrl }}
                style={styles.albumCover}
                contentFit="cover"
                cachePolicy="memory-disk"
              />
            ) : (
              <View style={styles.placeholderCover}>
                <MaterialCommunityIcons name="music" size={20} color={colors.primary} />
              </View>
            )}
          </View>

          {/* Title & Artist */}
          <View style={styles.infoCol}>
            <Text style={styles.songTitle} numberOfLines={1}>
              {currentTrack.Name}
            </Text>
            <Text style={styles.artistName} numberOfLines={1}>
              {artistName}
            </Text>
          </View>

          {/* Action Buttons */}
          <View style={styles.actionsRow}>
            <TouchableOpacity
              style={styles.controlBtn}
              onPress={(e) => {
                e.stopPropagation();
                togglePlay();
              }}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              activeOpacity={0.7}
            >
              <MaterialCommunityIcons
                name={isPlaying ? 'pause' : 'play'}
                size={28}
                color={colors.primary}
              />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.controlBtn}
              onPress={(e) => {
                e.stopPropagation();
                next();
              }}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              activeOpacity={0.7}
            >
              <MaterialCommunityIcons
                name="skip-next"
                size={28}
                color={colors.textSecondary}
              />
            </TouchableOpacity>
          </View>
        </View>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  outerContainer: {
    position: 'absolute',
    bottom: Platform.OS === 'ios' ? 96 : 88,
    left: 16,
    right: 16,
    zIndex: 90,
  },
  container: {
    backgroundColor: 'rgba(255, 255, 255, 0.76)',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.85)',
    overflow: 'hidden',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 14,
    elevation: 6,
  },
  progressBarBackground: {
    width: '100%',
    height: 2.5,
    backgroundColor: 'rgba(0, 0, 0, 0.05)',
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: colors.primary,
  },
  contentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  albumWrapper: {
    width: 42,
    height: 42,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: colors.surfaceSub,
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.06)',
    marginRight: 12,
  },
  albumCover: {
    width: '100%',
    height: '100%',
  },
  placeholderCover: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceSub,
  },
  infoCol: {
    flex: 1,
    justifyContent: 'center',
  },
  songTitle: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  artistName: {
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginLeft: 8,
  },
  controlBtn: {
    padding: 6,
  },
});
