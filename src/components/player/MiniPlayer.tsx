import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
} from 'react-native';
import { Image } from 'expo-image';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useMusicStore } from '../../stores/music-player-store';
import { clientManager } from '../../services/api/client-manager';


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
                <MaterialCommunityIcons name="music" size={20} color="#60A5FA" />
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
                color="#F3F4F6"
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
                color="#9CA3AF"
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
    bottom: 56, // Sits right above the Bottom Tab Bar
    left: 8,
    right: 8,
    zIndex: 90,
  },
  container: {
    backgroundColor: 'rgba(21, 26, 34, 0.95)',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#263449',
    overflow: 'hidden',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 8,
  },
  progressBarBackground: {
    width: '100%',
    height: 2.5,
    backgroundColor: '#1E293B',
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: '#3B82F6',
  },
  contentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  albumWrapper: {
    width: 44,
    height: 44,
    borderRadius: 8,
    overflow: 'hidden',
    backgroundColor: '#0F172A',
    borderWidth: 1,
    borderColor: '#1E293B',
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
    backgroundColor: '#1E293B',
  },
  infoCol: {
    flex: 1,
    justifyContent: 'center',
  },
  songTitle: {
    color: '#F9FAFB',
    fontSize: 14,
    fontWeight: '600',
  },
  artistName: {
    color: '#9CA3AF',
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
