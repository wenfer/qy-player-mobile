import React, { useMemo } from 'react';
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
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useMusicStore } from '../../stores/music-player-store';
import { clientManager } from '../../services/api/client-manager';
import { ThemeColors, useAppTheme } from '../../theme';


const MiniPlayerContent: React.FC = () => {
  const { colors, isDark, reduceTransparency } = useAppTheme();
  const insets = useSafeAreaInsets();
  const useGlass = Platform.OS === 'ios' && !reduceTransparency;
  const styles = useMemo(() => createStyles(colors, isDark, useGlass), [colors, isDark, useGlass]);
  const currentTrack = useMusicStore((s) => s.currentTrack);
  const isPlaying = useMusicStore((s) => s.isPlaying);
  const currentTime = useMusicStore((s) => s.currentTime);
  const duration = useMusicStore((s) => s.duration);
  const togglePlay = useMusicStore((s) => s.togglePlay);
  const next = useMusicStore((s) => s.next);
  const openPlayerModal = useMusicStore((s) => s.openPlayerModal);

  if (!currentTrack) return null;

  const client = clientManager.getActiveClient();
  const artworkUrl =
    currentTrack.ExternalArtworkUrl ||
    (client
      ? client.getImageUrl(currentTrack.AlbumId || currentTrack.Id, 'Primary', 150)
      : undefined);

  const progressPercent =
    duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;

  const artistName =
    currentTrack.Artists?.join(', ') || currentTrack.AlbumArtist || '未知歌手';

  const bottomOffset = Math.max(insets.bottom, 12) + 72;

  return (
    <View style={[styles.outerContainer, { bottom: bottomOffset }]}>
      <TouchableOpacity
        style={styles.container}
        onPress={openPlayerModal}
        activeOpacity={0.9}
        accessibilityRole="button"
        accessibilityLabel={`打开播放器：${currentTrack.Name}`}
      >
        {useGlass && (
          <BlurView
            intensity={isDark ? 72 : 90}
            tint={isDark ? 'dark' : 'systemThinMaterialLight'}
            style={StyleSheet.absoluteFill}
          />
        )}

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
                recyclingKey={artworkUrl}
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
              accessibilityRole="button"
              accessibilityLabel={isPlaying ? '暂停音乐' : '播放音乐'}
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
              accessibilityRole="button"
              accessibilityLabel="下一首"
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

export const MiniPlayer: React.FC = () => {
  const hasTrack = useMusicStore((s) => Boolean(s.currentTrack));
  if (!hasTrack) return null;
  return <MiniPlayerContent />;
};

const createStyles = (colors: ThemeColors, isDark: boolean, useGlass: boolean) =>
  StyleSheet.create({
  outerContainer: {
    position: 'absolute',
    bottom: 84,
    left: 16,
    right: 16,
    zIndex: 90,
  },
  container: {
    backgroundColor: useGlass
      ? isDark
        ? 'rgba(28, 28, 30, 0.72)'
        : 'rgba(255, 255, 255, 0.72)'
      : colors.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: isDark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(15, 23, 42, 0.08)',
    overflow: 'hidden',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: isDark ? 0.35 : 0.1,
    shadowRadius: 14,
    elevation: 6,
  },
  progressBarBackground: {
    width: '100%',
    height: 2.5,
    backgroundColor: colors.border,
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
    borderColor: colors.border,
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
