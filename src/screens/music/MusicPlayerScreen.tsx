import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  Modal,
  useWindowDimensions,
  StatusBar,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withTiming,
  Easing,
  cancelAnimation,
} from 'react-native-reanimated';
import { RepeatMode } from 'react-native-track-player';
import { useMusicStore } from '../../stores/music-player-store';
import { clientManager } from '../../services/api/client-manager';
import { LrcLine } from '../../core/lrc/lrc-parser';
import { darkColors, useAppTheme } from '../../theme';
import { resolveSeekBarRatio } from '../../services/playback/gesture-helper';

const MusicPlayerModalContent: React.FC = () => {
  const { width: windowWidth } = useWindowDimensions();
  const { reduceMotion } = useAppTheme();
  const discSize = Math.min(windowWidth * 0.76, 300);
  const styles = useMemo(() => createStyles(discSize), [discSize]);
  const currentTrack = useMusicStore((s) => s.currentTrack);
  const playlist = useMusicStore((s) => s.playlist);
  const currentIndex = useMusicStore((s) => s.currentIndex);
  const isPlaying = useMusicStore((s) => s.isPlaying);
  const currentTime = useMusicStore((s) => s.currentTime);
  const duration = useMusicStore((s) => s.duration);
  const repeatMode = useMusicStore((s) => s.repeatMode);
  const isShuffle = useMusicStore((s) => s.isShuffle);
  const lyrics = useMusicStore((s) => s.lyrics);
  const currentLyricIndex = useMusicStore((s) => s.currentLyricIndex);
  const isPlayerModalVisible = useMusicStore((s) => s.isPlayerModalVisible);
  const togglePlay = useMusicStore((s) => s.togglePlay);
  const next = useMusicStore((s) => s.next);
  const previous = useMusicStore((s) => s.previous);
  const seekTo = useMusicStore((s) => s.seekTo);
  const toggleRepeatMode = useMusicStore((s) => s.toggleRepeatMode);
  const toggleShuffle = useMusicStore((s) => s.toggleShuffle);
  const closePlayerModal = useMusicStore((s) => s.closePlayerModal);
  const seekToLyric = useMusicStore((s) => s.seekToLyric);
  const playSong = useMusicStore((s) => s.playSong);

  const [activeTab, setActiveTab] = useState<'vinyl' | 'lyrics'>('vinyl');
  const [showPlaylistDrawer, setShowPlaylistDrawer] = useState(false);

  // FlatList ref for lyric auto-scroll
  const lyricsListRef = useRef<FlatList<LrcLine> | null>(null);
  const progressBarWidthRef = useRef<number>(0);

  // Vinyl Rotation Animation (UI Thread driven via Reanimated)
  const rotation = useSharedValue(0);

  useEffect(() => {
    if (isPlaying && !reduceMotion && activeTab === 'vinyl') {
      rotation.value = withRepeat(
        withTiming(rotation.value + 360, {
          duration: 18000, // 18s per full rotation
          easing: Easing.linear,
        }),
        -1,
        false
      );
    } else {
      cancelAnimation(rotation);
    }
    return () => {
      cancelAnimation(rotation);
    };
  }, [isPlaying, reduceMotion, activeTab, rotation]);

  const discAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rotation.value % 360}deg` }],
  }));

  // Auto-scroll lyrics to keep active line centered
  useEffect(() => {
    if (activeTab === 'lyrics' && currentLyricIndex >= 0 && lyrics?.lines?.length) {
      try {
        lyricsListRef.current?.scrollToIndex({
          index: currentLyricIndex,
          viewPosition: 0.5,
          animated: true,
        });
      } catch {
        // Index out of bounds or list not ready
      }
    }
  }, [activeTab, currentLyricIndex, lyrics?.lines?.length]);

  if (!currentTrack || !isPlayerModalVisible) return null;

  const client = clientManager.getActiveClient();
  const artworkUrl =
    currentTrack.ExternalArtworkUrl ||
    (client
      ? client.getImageUrl(currentTrack.AlbumId || currentTrack.Id, 'Primary', 600)
      : undefined);

  const artistName =
    currentTrack.Artists?.join(', ') || currentTrack.AlbumArtist || '未知歌手';

  const formatTime = (secs: number) => {
    const s = Math.max(0, Math.floor(secs));
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return `${m.toString().padStart(2, '0')}:${rem.toString().padStart(2, '0')}`;
  };

  const progressPercent =
    duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;

  // Handle scrubber tap / seek
  const handleSeekPress = (e: { nativeEvent: { locationX: number } }) => {
    if (duration <= 0) return;
    const barWidth =
      progressBarWidthRef.current > 0
        ? progressBarWidthRef.current
        : Math.max(1, windowWidth - 48);
    const clickRatio = resolveSeekBarRatio({
      locationX: e.nativeEvent.locationX,
      barWidth,
    });
    if (clickRatio === null) return;
    seekTo(clickRatio * duration);
  };

  return (
    <Modal
      visible={isPlayerModalVisible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={() => {
        if (showPlaylistDrawer) {
          setShowPlaylistDrawer(false);
        } else {
          closePlayerModal();
        }
      }}
    >
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
        <StatusBar barStyle="light-content" />

        {/* 1. Top Header Bar */}
        <View style={styles.headerBar}>
          <TouchableOpacity
            style={styles.iconBtn}
            onPress={closePlayerModal}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            activeOpacity={0.7}
          >
            <MaterialCommunityIcons name="chevron-down" size={28} color="#F3F4F6" />
          </TouchableOpacity>

          {/* Tab Switcher: Vinyl vs Lyrics */}
          <View style={styles.tabSwitcher}>
            <TouchableOpacity
              style={[styles.tabButton, activeTab === 'vinyl' && styles.tabButtonActive]}
              onPress={() => setActiveTab('vinyl')}
              activeOpacity={0.7}
            >
              <Text
                style={[
                  styles.tabText,
                  activeTab === 'vinyl' && styles.tabTextActive,
                ]}
              >
                封面
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.tabButton, activeTab === 'lyrics' && styles.tabButtonActive]}
              onPress={() => setActiveTab('lyrics')}
              activeOpacity={0.7}
            >
              <Text
                style={[
                  styles.tabText,
                  activeTab === 'lyrics' && styles.tabTextActive,
                ]}
              >
                歌词
              </Text>
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            style={styles.iconBtn}
            onPress={() => setShowPlaylistDrawer(true)}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            activeOpacity={0.7}
          >
            <MaterialCommunityIcons name="playlist-music" size={26} color="#F3F4F6" />
          </TouchableOpacity>
        </View>

        {/* 2. Main Middle Area: Vinyl Record or Lyrics */}
        <View style={styles.centerArea}>
          {activeTab === 'vinyl' ? (
            /* Vinyl Disc with Tonearm (黑胶唱片) */
            <View style={styles.vinylContainer}>
              {/* Tonearm */}
              <View
                style={[
                  styles.tonearmWrapper,
                  isPlaying ? styles.tonearmPlaying : styles.tonearmPaused,
                ]}
              >
                <View style={styles.tonearmPivot} />
                <View style={styles.tonearmArm} />
                <View style={styles.tonearmHead} />
              </View>

              {/* Rotating Vinyl Disc */}
              <Animated.View style={[styles.vinylDisc, discAnimatedStyle]}>
                {/* Vinyl Grooves (环形纹路) */}
                <View style={styles.grooveRing1} />
                <View style={styles.grooveRing2} />
                <View style={styles.grooveRing3} />

                {/* Center Label (Album Art) */}
                <View style={styles.centerLabel}>
                  {artworkUrl ? (
                    <Image
                      source={{ uri: artworkUrl }}
                      style={styles.centerArtwork}
                      contentFit="cover"
                      cachePolicy="memory-disk"
                    />
                  ) : (
                    <View style={styles.placeholderArtwork}>
                      <MaterialCommunityIcons name="music-circle" size={60} color={darkColors.primary} />
                    </View>
                  )}
                  {/* Center Spindle Hole */}
                  <View style={styles.spindleHole} />
                </View>
              </Animated.View>
            </View>
          ) : (
            /* LRC Lyrics List (歌词列表) */
            <View style={styles.lyricsContainer}>
              {lyrics && lyrics.lines.length > 0 ? (
                <FlatList
                  ref={lyricsListRef}
                  data={lyrics.lines}
                  keyExtractor={(_, index) => index.toString()}
                  showsVerticalScrollIndicator={false}
                  contentContainerStyle={styles.lyricsScrollContent}
                  getItemLayout={(_, index) => ({
                    length: 48,
                    offset: 48 * index,
                    index,
                  })}
                  onScrollToIndexFailed={() => {}}
                  renderItem={({ item: line, index }) => {
                    const isActive = index === currentLyricIndex;
                    return (
                      <TouchableOpacity
                        style={[styles.lyricRow, isActive && styles.lyricRowActive]}
                        onPress={() => seekToLyric(index)}
                        activeOpacity={0.7}
                      >
                        <Text
                          style={[
                            styles.lyricText,
                            isActive && styles.lyricTextActive,
                          ]}
                          numberOfLines={2}
                        >
                          {line.text}
                        </Text>
                      </TouchableOpacity>
                    );
                  }}
                />
              ) : (
                <View style={styles.noLyricsBox}>
                  <MaterialCommunityIcons name="music-note-off" size={48} color="#4B5563" />
                  <Text style={styles.noLyricsText}>暂无歌词或纯音乐伴奏</Text>
                </View>
              )}
            </View>
          )}
        </View>

        {/* 3. Track Info (Title & Artist) */}
        <View style={styles.trackInfoSection}>
          <Text style={styles.mainTitle} numberOfLines={1}>
            {currentTrack.Name}
          </Text>
          <Text style={styles.mainArtist} numberOfLines={1}>
            {artistName}
          </Text>
        </View>

        {/* 4. Seek Scrubber Progress Bar */}
        <View style={styles.progressSection}>
          <TouchableOpacity
            style={styles.progressBarWrapper}
            onLayout={(e) => {
              progressBarWidthRef.current = e.nativeEvent.layout.width;
            }}
            onPress={handleSeekPress}
            activeOpacity={1}
            accessibilityRole="adjustable"
            accessibilityLabel="播放进度条"
          >
            <View style={styles.progressTrackBackground} pointerEvents="none">
              <View
                style={[
                  styles.progressTrackFill,
                  { width: `${progressPercent}%` },
                ]}
                pointerEvents="none"
              />
              <View
                style={[
                  styles.scrubberThumb,
                  { left: `${Math.max(0, Math.min(97, progressPercent))}%` },
                ]}
                pointerEvents="none"
              />
            </View>
          </TouchableOpacity>

          <View style={styles.timeRow}>
            <Text style={styles.timeLabel}>{formatTime(currentTime)}</Text>
            <Text style={styles.timeLabel}>{formatTime(duration)}</Text>
          </View>
        </View>

        {/* 5. Bottom Controls Matrix */}
        <View style={styles.controlsRow}>
          {/* Repeat Mode */}
          <TouchableOpacity
            style={styles.iconActionBtn}
            onPress={toggleRepeatMode}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            activeOpacity={0.7}
          >
            <MaterialCommunityIcons
              name={
                repeatMode === RepeatMode.Track
                  ? 'repeat-once'
                  : repeatMode === RepeatMode.Queue
                  ? 'repeat'
                  : 'repeat-off'
              }
              size={24}
              color={repeatMode !== RepeatMode.Off ? darkColors.primary : '#9CA3AF'}
            />
          </TouchableOpacity>

          {/* Previous Track */}
          <TouchableOpacity
            style={styles.iconActionBtn}
            onPress={previous}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            activeOpacity={0.7}
          >
            <MaterialCommunityIcons name="skip-previous" size={36} color="#F3F4F6" />
          </TouchableOpacity>

          {/* Big Play / Pause Circle */}
          <TouchableOpacity
            style={styles.playPauseCircle}
            onPress={togglePlay}
            activeOpacity={0.8}
          >
            <MaterialCommunityIcons
              name={isPlaying ? 'pause' : 'play'}
              size={32}
              color="#0b0d14"
            />
          </TouchableOpacity>

          {/* Next Track */}
          <TouchableOpacity
            style={styles.iconActionBtn}
            onPress={next}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            activeOpacity={0.7}
          >
            <MaterialCommunityIcons name="skip-next" size={36} color="#F3F4F6" />
          </TouchableOpacity>

          {/* Shuffle Mode */}
          <TouchableOpacity
            style={styles.iconActionBtn}
            onPress={toggleShuffle}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            activeOpacity={0.7}
          >
            <MaterialCommunityIcons
              name="shuffle"
              size={24}
              color={isShuffle ? darkColors.primary : '#9CA3AF'}
            />
          </TouchableOpacity>
        </View>

        {/* 6. Playlist Drawer Bottom Sheet Overlay (avoids nested Modal on iOS) */}
        {showPlaylistDrawer && (
          <View style={[StyleSheet.absoluteFill, styles.drawerBackdrop, { zIndex: 50 }]}>
            <TouchableOpacity
              style={StyleSheet.absoluteFill}
              onPress={() => setShowPlaylistDrawer(false)}
              activeOpacity={1}
            />

            <View style={styles.drawerCard}>
              <View style={styles.drawerHeader}>
                <View style={styles.drawerHeaderTitleRow}>
                  <MaterialCommunityIcons name="playlist-music" size={22} color={darkColors.primary} />
                  <Text style={styles.drawerTitle}>
                    当前播放队列 ({playlist.length} 首)
                  </Text>
                </View>

                <TouchableOpacity
                  onPress={() => setShowPlaylistDrawer(false)}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                  <MaterialCommunityIcons name="close" size={22} color="#9CA3AF" />
                </TouchableOpacity>
              </View>

              <FlatList
                data={playlist}
                keyExtractor={(item) => item.Id}
                showsVerticalScrollIndicator={false}
                renderItem={({ item, index }) => {
                  const isCurrent = index === currentIndex;
                  const itemArtist =
                    item.Artists?.join(', ') || item.AlbumArtist || '未知歌手';

                  return (
                    <TouchableOpacity
                      style={[
                        styles.drawerItem,
                        isCurrent && styles.drawerItemActive,
                      ]}
                      onPress={() => {
                        playSong(item, playlist);
                        setShowPlaylistDrawer(false);
                      }}
                      activeOpacity={0.7}
                    >
                      <Text style={[styles.drawerItemIndex, isCurrent && styles.accentText]}>
                        {(index + 1).toString().padStart(2, '0')}
                      </Text>

                      <View style={styles.drawerItemInfo}>
                        <Text
                          style={[
                            styles.drawerItemName,
                            isCurrent && styles.drawerItemNameActive,
                          ]}
                          numberOfLines={1}
                        >
                          {item.Name}
                        </Text>
                        <Text style={styles.drawerItemArtist} numberOfLines={1}>
                          {itemArtist}
                        </Text>
                      </View>

                      {isCurrent ? (
                        <MaterialCommunityIcons
                          name="volume-high"
                          size={20}
                          color={darkColors.primary}
                        />
                      ) : null}
                    </TouchableOpacity>
                  );
                }}
              />
            </View>
          </View>
        )}
      </SafeAreaView>
    </Modal>
  );
};

export const MusicPlayerScreen: React.FC = () => {
  const isPlayerModalVisible = useMusicStore((s) => s.isPlayerModalVisible);
  const hasTrack = useMusicStore((s) => Boolean(s.currentTrack));
  if (!isPlayerModalVisible || !hasTrack) return null;
  return <MusicPlayerModalContent />;
};

const createStyles = (discSize: number) =>
  StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0B0E14',
    justifyContent: 'space-between',
    paddingBottom: 16,
  },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 12,
  },
  iconBtn: {
    padding: 6,
  },
  tabSwitcher: {
    flexDirection: 'row',
    backgroundColor: '#151A22',
    borderRadius: 20,
    padding: 3,
    borderWidth: 1,
    borderColor: '#263449',
  },
  tabButton: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 16,
  },
  tabButtonActive: {
    backgroundColor: '#263449',
  },
  tabText: {
    color: '#9CA3AF',
    fontSize: 13,
    fontWeight: '500',
  },
  tabTextActive: {
    color: '#F9FAFB',
    fontWeight: '700',
  },
  centerArea: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Vinyl styles
  vinylContainer: {
    width: discSize + 40,
    height: discSize + 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tonearmWrapper: {
    position: 'absolute',
    top: -24,
    right: 20,
    zIndex: 10,
    transformOrigin: 'top right',
  },
  tonearmPlaying: {
    transform: [{ rotate: '25deg' }],
  },
  tonearmPaused: {
    transform: [{ rotate: '0deg' }],
  },
  tonearmPivot: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#374151',
    borderWidth: 3,
    borderColor: '#6B7280',
  },
  tonearmArm: {
    width: 5,
    height: 80,
    backgroundColor: '#D1D5DB',
    marginLeft: 11,
  },
  tonearmHead: {
    width: 14,
    height: 20,
    borderRadius: 3,
    backgroundColor: '#1E293B',
    marginLeft: 7,
    borderWidth: 1,
    borderColor: '#9CA3AF',
  },
  vinylDisc: {
    width: discSize,
    height: discSize,
    borderRadius: discSize / 2,
    backgroundColor: '#111827',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 6,
    borderColor: '#1F2937',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.5,
    shadowRadius: 20,
    elevation: 16,
  },
  grooveRing1: {
    position: 'absolute',
    width: discSize - 24,
    height: discSize - 24,
    borderRadius: (discSize - 24) / 2,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  grooveRing2: {
    position: 'absolute',
    width: discSize - 50,
    height: discSize - 50,
    borderRadius: (discSize - 50) / 2,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  grooveRing3: {
    position: 'absolute',
    width: discSize - 80,
    height: discSize - 80,
    borderRadius: (discSize - 80) / 2,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  centerLabel: {
    width: discSize * 0.56,
    height: discSize * 0.56,
    borderRadius: (discSize * 0.56) / 2,
    overflow: 'hidden',
    backgroundColor: '#1E293B',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: '#374151',
  },
  centerArtwork: {
    width: '100%',
    height: '100%',
  },
  placeholderArtwork: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#1F2937',
  },
  spindleHole: {
    position: 'absolute',
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: '#0B0E14',
    borderWidth: 2,
    borderColor: '#4B5563',
  },
  // Lyrics styles
  lyricsContainer: {
    flex: 1,
    width: '100%',
    paddingHorizontal: 24,
  },
  lyricsScrollContent: {
    paddingVertical: 140,
    alignItems: 'center',
  },
  lyricRow: {
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  lyricRowActive: {
    transform: [{ scale: 1.05 }],
  },
  lyricText: {
    color: '#7a8296',
    fontSize: 15,
    textAlign: 'center',
  },
  lyricTextActive: {
    color: '#eef0f5',
    fontSize: 18,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  noLyricsBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  noLyricsText: {
    color: '#7a8296',
    fontSize: 14,
  },
  // Track info
  trackInfoSection: {
    alignItems: 'center',
    paddingHorizontal: 24,
    marginBottom: 16,
  },
  mainTitle: {
    color: '#eef0f5',
    fontSize: 20,
    fontWeight: '600',
    textAlign: 'center',
  },
  mainArtist: {
    color: '#a3a9b8',
    fontSize: 14,
    marginTop: 4,
    textAlign: 'center',
  },
  // Progress
  progressSection: {
    paddingHorizontal: 24,
    marginBottom: 12,
  },
  progressBarWrapper: {
    height: 44,
    justifyContent: 'center',
  },
  progressTrackBackground: {
    height: 3,
    borderRadius: 1.5,
    backgroundColor: 'rgba(238, 240, 245, 0.12)',
    position: 'relative',
  },
  progressTrackFill: {
    height: '100%',
    borderRadius: 1.5,
    backgroundColor: darkColors.primary,
  },
  scrubberThumb: {
    position: 'absolute',
    top: -4,
    width: 11,
    height: 11,
    borderRadius: 5.5,
    backgroundColor: '#eef0f5',
    borderWidth: 2,
    borderColor: darkColors.primary,
  },
  timeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 6,
  },
  timeLabel: {
    color: '#7a8296',
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  // Controls
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 32,
    marginBottom: 8,
  },
  iconActionBtn: {
    padding: 8,
  },
  playPauseCircle: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: '#eef0f5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Drawer
  drawerBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    justifyContent: 'flex-end',
  },
  drawerCard: {
    backgroundColor: '#11141c',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(238, 240, 245, 0.08)',
    maxHeight: '60%',
    paddingBottom: 24,
  },
  drawerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(238, 240, 245, 0.08)',
  },
  drawerHeaderTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  drawerTitle: {
    color: '#eef0f5',
    fontSize: 15,
    fontWeight: '500',
  },
  drawerItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(238, 240, 245, 0.04)',
  },
  drawerItemActive: {
    backgroundColor: 'rgba(238, 240, 245, 0.05)',
  },
  drawerItemIndex: {
    color: '#7a8296',
    fontSize: 13,
    fontVariant: ['tabular-nums'],
    width: 28,
  },
  drawerItemInfo: {
    flex: 1,
    paddingHorizontal: 8,
  },
  drawerItemName: {
    color: '#eef0f5',
    fontSize: 14,
    fontWeight: '400',
  },
  drawerItemNameActive: {
    color: darkColors.primary,
    fontWeight: '500',
  },
  drawerItemArtist: {
    color: '#7a8296',
    fontSize: 12,
    marginTop: 2,
  },
  accentText: {
    color: darkColors.primary,
    fontWeight: '500',
  },
});
