import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  Modal,
  Dimensions,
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

const { width: SCREEN_WIDTH } = Dimensions.get('window');

export const MusicPlayerScreen: React.FC = () => {
  const {
    currentTrack,
    playlist,
    currentIndex,
    isPlaying,
    currentTime,
    duration,
    repeatMode,
    isShuffle,
    lyrics,
    currentLyricIndex,
    isPlayerModalVisible,
    togglePlay,
    next,
    previous,
    seekTo,
    toggleRepeatMode,
    toggleShuffle,
    closePlayerModal,
    seekToLyric,
    playSong,
  } = useMusicStore();

  const [activeTab, setActiveTab] = useState<'vinyl' | 'lyrics'>('vinyl');
  const [showPlaylistDrawer, setShowPlaylistDrawer] = useState(false);

  // FlatList ref for lyric auto-scroll
  const lyricsListRef = useRef<FlatList<LrcLine> | null>(null);

  // Vinyl Rotation Animation (UI Thread driven via Reanimated)
  const rotation = useSharedValue(0);

  useEffect(() => {
    if (isPlaying) {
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
  }, [isPlaying, rotation]);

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
  const artworkUrl = client
    ? client.getImageUrl(currentTrack.AlbumId || currentTrack.Id, 'Primary', 600)
    : undefined;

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
    const barWidth = SCREEN_WIDTH - 48;
    const clickRatio = Math.max(0, Math.min(1, e.nativeEvent.locationX / barWidth));
    const targetSeconds = clickRatio * duration;
    seekTo(targetSeconds);
  };

  return (
    <Modal
      visible={isPlayerModalVisible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={closePlayerModal}
    >
      <SafeAreaView style={styles.container}>
        <StatusBar barStyle="light-content" backgroundColor="#0B0E14" />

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
                歌曲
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
                      <MaterialCommunityIcons name="music-circle" size={60} color="#3B82F6" />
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
            onPress={handleSeekPress}
            activeOpacity={1}
          >
            <View style={styles.progressTrackBackground}>
              <View
                style={[
                  styles.progressTrackFill,
                  { width: `${progressPercent}%` },
                ]}
              />
              <View
                style={[
                  styles.scrubberThumb,
                  { left: `${Math.max(0, Math.min(97, progressPercent))}%` },
                ]}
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
              color={repeatMode !== RepeatMode.Off ? '#3B82F6' : '#9CA3AF'}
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
              size={36}
              color="#FFFFFF"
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
              color={isShuffle ? '#3B82F6' : '#9CA3AF'}
            />
          </TouchableOpacity>
        </View>

        {/* 6. Playlist Drawer Bottom Sheet Modal */}
        <Modal
          visible={showPlaylistDrawer}
          transparent
          animationType="slide"
          onRequestClose={() => setShowPlaylistDrawer(false)}
        >
          <View style={styles.drawerBackdrop}>
            <TouchableOpacity
              style={StyleSheet.absoluteFill}
              onPress={() => setShowPlaylistDrawer(false)}
              activeOpacity={1}
            />

            <View style={styles.drawerCard}>
              <View style={styles.drawerHeader}>
                <View style={styles.drawerHeaderTitleRow}>
                  <MaterialCommunityIcons name="playlist-music" size={22} color="#3B82F6" />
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
                          color="#3B82F6"
                        />
                      ) : null}
                    </TouchableOpacity>
                  );
                }}
              />
            </View>
          </View>
        </Modal>
      </SafeAreaView>
    </Modal>
  );
};

const DISC_SIZE = Math.min(SCREEN_WIDTH * 0.76, 300);

const styles = StyleSheet.create({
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
    paddingHorizontal: 18,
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
    width: DISC_SIZE + 40,
    height: DISC_SIZE + 40,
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
    width: DISC_SIZE,
    height: DISC_SIZE,
    borderRadius: DISC_SIZE / 2,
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
    width: DISC_SIZE - 24,
    height: DISC_SIZE - 24,
    borderRadius: (DISC_SIZE - 24) / 2,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  grooveRing2: {
    position: 'absolute',
    width: DISC_SIZE - 50,
    height: DISC_SIZE - 50,
    borderRadius: (DISC_SIZE - 50) / 2,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  grooveRing3: {
    position: 'absolute',
    width: DISC_SIZE - 80,
    height: DISC_SIZE - 80,
    borderRadius: (DISC_SIZE - 80) / 2,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  centerLabel: {
    width: DISC_SIZE * 0.56,
    height: DISC_SIZE * 0.56,
    borderRadius: (DISC_SIZE * 0.56) / 2,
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
    color: '#6B7280',
    fontSize: 15,
    textAlign: 'center',
  },
  lyricTextActive: {
    color: '#3B82F6',
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  noLyricsBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  noLyricsText: {
    color: '#6B7280',
    fontSize: 14,
  },
  // Track info
  trackInfoSection: {
    alignItems: 'center',
    paddingHorizontal: 24,
    marginBottom: 16,
  },
  mainTitle: {
    color: '#F9FAFB',
    fontSize: 22,
    fontWeight: '700',
    textAlign: 'center',
  },
  mainArtist: {
    color: '#9CA3AF',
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
    height: 20,
    justifyContent: 'center',
  },
  progressTrackBackground: {
    height: 4,
    borderRadius: 2,
    backgroundColor: '#1F2937',
    position: 'relative',
  },
  progressTrackFill: {
    height: '100%',
    borderRadius: 2,
    backgroundColor: '#3B82F6',
  },
  scrubberThumb: {
    position: 'absolute',
    top: -4,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#FFFFFF',
    borderWidth: 2,
    borderColor: '#3B82F6',
  },
  timeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 6,
  },
  timeLabel: {
    color: '#6B7280',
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
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#3B82F6',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#3B82F6',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 10,
    elevation: 8,
  },
  // Drawer
  drawerBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    justifyContent: 'flex-end',
  },
  drawerCard: {
    backgroundColor: '#151A22',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderWidth: 1,
    borderColor: '#263449',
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
    borderBottomColor: '#263449',
  },
  drawerHeaderTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  drawerTitle: {
    color: '#F9FAFB',
    fontSize: 16,
    fontWeight: '700',
  },
  drawerItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(38, 52, 73, 0.4)',
  },
  drawerItemActive: {
    backgroundColor: 'rgba(59, 130, 246, 0.08)',
  },
  drawerItemIndex: {
    color: '#6B7280',
    fontSize: 13,
    fontVariant: ['tabular-nums'],
    width: 28,
  },
  drawerItemInfo: {
    flex: 1,
    paddingHorizontal: 8,
  },
  drawerItemName: {
    color: '#F9FAFB',
    fontSize: 14,
    fontWeight: '500',
  },
  drawerItemNameActive: {
    color: '#3B82F6',
    fontWeight: '700',
  },
  drawerItemArtist: {
    color: '#9CA3AF',
    fontSize: 12,
    marginTop: 2,
  },
  accentText: {
    color: '#3B82F6',
    fontWeight: '700',
  },
});
