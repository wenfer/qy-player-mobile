import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Animated,
  ActivityIndicator,
  LayoutChangeEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { PlaybackStreamMode } from '../../services/playback/video-playback-service';

export interface PlayerControlsProps {
  title: string;
  subtitle?: string;
  isPlaying: boolean;
  isBuffering: boolean;
  currentTime: number; // in seconds
  duration: number; // in seconds
  streamMode: PlaybackStreamMode;
  playbackRate: number;
  isFullScreen: boolean;
  resizeMode: 'contain' | 'cover';

  // HUD states from gestures
  brightnessHud?: number | null; // 0..1
  volumeHud?: number | null; // 0..1
  seekHud?: { targetTime: number; delta: number } | null;
  isFastForwarding?: boolean;

  // Event callbacks
  onTogglePlay: () => void;
  onSeek: (seconds: number) => void;
  onSeekRelative: (deltaSeconds: number) => void;
  onToggleFullScreen: () => void;
  onToggleStreamMode: () => void;
  onToggleResizeMode: () => void;
  onSelectRate: (rate: number) => void;
  onEnterPictureInPicture?: () => void;
  onBack: () => void;
}

export const PlayerControls: React.FC<PlayerControlsProps> = ({
  title,
  subtitle,
  isPlaying,
  isBuffering,
  currentTime,
  duration,
  streamMode,
  playbackRate,
  isFullScreen,
  resizeMode,
  brightnessHud,
  volumeHud,
  seekHud,
  isFastForwarding,
  onTogglePlay,
  onSeek,
  onSeekRelative,
  onToggleFullScreen,
  onToggleStreamMode,
  onToggleResizeMode,
  onSelectRate,
  onEnterPictureInPicture,
  onBack,
}) => {
  const insets = useSafeAreaInsets();
  const [visible, setVisible] = useState(true);
  const [showSpeedMenu, setShowSpeedMenu] = useState(false);
  const [controlsOpacity] = useState(() => new Animated.Value(1));
  const [seekBarWidth, setSeekBarWidth] = useState(0);

  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const resetHideTimer = useCallback(() => {
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
    }
    hideTimerRef.current = setTimeout(() => {
      if (isPlaying) {
        Animated.timing(controlsOpacity, {
          toValue: 0,
          duration: 300,
          useNativeDriver: true,
        }).start(() => {
          setVisible(false);
          setShowSpeedMenu(false);
        });
      }
    }, 3500);
  }, [controlsOpacity, isPlaying]);

  const toggleVisibility = useCallback(() => {
    if (visible) {
      Animated.timing(controlsOpacity, {
        toValue: 0,
        duration: 250,
        useNativeDriver: true,
      }).start(() => {
        setVisible(false);
        setShowSpeedMenu(false);
      });
    } else {
      setVisible(true);
      Animated.timing(controlsOpacity, {
        toValue: 1,
        duration: 250,
        useNativeDriver: true,
      }).start(() => {
        resetHideTimer();
      });
    }
  }, [controlsOpacity, resetHideTimer, visible]);

  useEffect(() => {
    if (visible) {
      resetHideTimer();
    }
    return () => {
      if (hideTimerRef.current) {
        clearTimeout(hideTimerRef.current);
      }
    };
  }, [visible, resetHideTimer]);

  // Format seconds to HH:MM:SS or MM:SS
  const formatTime = (secs: number) => {
    if (!secs || isNaN(secs) || secs < 0) return '00:00';
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    const s = Math.floor(secs % 60);
    if (h > 0) {
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    }
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const progressPercent = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;

  const handleSeekTouch = (e: any) => {
    resetHideTimer();
    if (seekBarWidth <= 0 || duration <= 0) return;
    const clickX = e.nativeEvent.locationX;
    const ratio = Math.max(0, Math.min(1, clickX / seekBarWidth));
    onSeek(ratio * duration);
  };

  const handleBarLayout = (e: LayoutChangeEvent) => {
    setSeekBarWidth(e.nativeEvent.layout.width);
  };

  const rates = [0.5, 0.75, 1.0, 1.25, 1.5, 2.0];

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {/* HUD Floating Overlays (Always visible even if controls are hidden) */}
      {/* 1. Brightness HUD */}
      {brightnessHud !== null && brightnessHud !== undefined && (
        <View style={styles.hudBox}>
          <MaterialCommunityIcons name="brightness-6" size={28} color="#FBBF24" />
          <Text style={styles.hudTitle}>亮度 {Math.round(brightnessHud * 100)}%</Text>
          <View style={styles.hudBarBg}>
            <View
              style={[
                styles.hudBarFill,
                { width: `${Math.round(brightnessHud * 100)}%` },
              ]}
            />
          </View>
        </View>
      )}

      {/* 2. Volume HUD */}
      {volumeHud !== null && volumeHud !== undefined && (
        <View style={styles.hudBox}>
          <MaterialCommunityIcons
            name={volumeHud === 0 ? 'volume-mute' : 'volume-high'}
            size={28}
            color="#60A5FA"
          />
          <Text style={styles.hudTitle}>音量 {Math.round(volumeHud * 100)}%</Text>
          <View style={styles.hudBarBg}>
            <View
              style={[
                styles.hudBarFill,
                { width: `${Math.round(volumeHud * 100)}%` },
              ]}
            />
          </View>
        </View>
      )}

      {/* 3. Fast Seek HUD */}
      {seekHud && (
        <View style={styles.seekHudBox}>
          <MaterialCommunityIcons
            name={seekHud.delta >= 0 ? 'fast-forward' : 'rewind'}
            size={32}
            color="#3B82F6"
          />
          <Text style={styles.seekHudTarget}>
            {formatTime(seekHud.targetTime)} / {formatTime(duration)}
          </Text>
          <Text style={styles.seekHudDelta}>
            {seekHud.delta >= 0 ? `+${Math.round(seekHud.delta)}s` : `${Math.round(seekHud.delta)}s`}
          </Text>
        </View>
      )}

      {/* 4. Fast Forward 2.0x HUD */}
      {isFastForwarding && (
        <View style={styles.fastForwardHud}>
          <MaterialCommunityIcons name="play-speed" size={22} color="#FBBF24" />
          <Text style={styles.fastForwardText}>2.0X 倍速快进中</Text>
        </View>
      )}

      {/* Tap overlay to toggle controls */}
      <TouchableOpacity
        style={StyleSheet.absoluteFill}
        activeOpacity={1}
        onPress={toggleVisibility}
      />

      {/* Controls Container */}
      {visible && (
        <Animated.View
          style={[styles.controlsOverlay, { opacity: controlsOpacity }]}
          pointerEvents="box-none"
        >
          {/* Top Bar */}
          <View
            style={[
              styles.topBar,
              {
                paddingTop: Math.max(insets.top, 16),
                paddingLeft: Math.max(insets.left, 16),
                paddingRight: Math.max(insets.right, 16),
              },
            ]}
          >
            <TouchableOpacity
              style={styles.iconBtn}
              onPress={onBack}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <MaterialCommunityIcons name="arrow-left" size={24} color="#F3F4F6" />
            </TouchableOpacity>

            <View style={styles.titleColumn}>
              <Text style={styles.videoTitle} numberOfLines={1}>
                {title}
              </Text>
              {subtitle && (
                <Text style={styles.videoSubtitle} numberOfLines={1}>
                  {subtitle}
                </Text>
              )}
            </View>

            <View style={styles.topRightActions}>
              {/* Picture in Picture */}
              {onEnterPictureInPicture && (
                <TouchableOpacity
                  style={styles.modePill}
                  onPress={onEnterPictureInPicture}
                  activeOpacity={0.8}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <MaterialCommunityIcons
                    name="picture-in-picture-bottom-right"
                    size={16}
                    color="#93C5FD"
                  />
                </TouchableOpacity>
              )}

              {/* Quality mode toggle pill */}
              <TouchableOpacity
                style={styles.modePill}
                onPress={onToggleStreamMode}
                activeOpacity={0.8}
              >
                <Text style={styles.modePillText}>
                  {streamMode === 'direct' ? '直链' : '转码流'}
                </Text>
              </TouchableOpacity>

              {/* Resize mode toggle */}
              <TouchableOpacity
                style={styles.modePill}
                onPress={onToggleResizeMode}
                activeOpacity={0.8}
              >
                <Text style={styles.modePillText}>
                  {resizeMode === 'contain' ? '适应' : '拉伸'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Center Play/Buffering/Skip Buttons */}
          <View style={styles.centerContainer} pointerEvents="box-none">
            {isBuffering ? (
              <View style={styles.bufferingCircle}>
                <ActivityIndicator size="large" color="#3B82F6" />
                <Text style={styles.bufferingText}>缓冲中...</Text>
              </View>
            ) : (
              <View style={styles.playbackButtonsRow}>
                {/* 10s Rewind */}
                <TouchableOpacity
                  style={styles.skipButton}
                  onPress={() => {
                    resetHideTimer();
                    onSeekRelative(-10);
                  }}
                  activeOpacity={0.7}
                >
                  <MaterialCommunityIcons name="rewind-10" size={32} color="#F3F4F6" />
                </TouchableOpacity>

                {/* Play/Pause */}
                <TouchableOpacity
                  style={styles.playPauseCircle}
                  onPress={() => {
                    resetHideTimer();
                    onTogglePlay();
                  }}
                  activeOpacity={0.8}
                >
                  <MaterialCommunityIcons
                    name={isPlaying ? 'pause' : 'play'}
                    size={40}
                    color="#FFFFFF"
                  />
                </TouchableOpacity>

                {/* 10s Forward */}
                <TouchableOpacity
                  style={styles.skipButton}
                  onPress={() => {
                    resetHideTimer();
                    onSeekRelative(10);
                  }}
                  activeOpacity={0.7}
                >
                  <MaterialCommunityIcons name="fast-forward-10" size={32} color="#F3F4F6" />
                </TouchableOpacity>
              </View>
            )}
          </View>

          {/* Bottom Bar: Seekbar, Time, Speed, Fullscreen */}
          <View
            style={[
              styles.bottomBar,
              {
                paddingBottom: Math.max(insets.bottom, 20),
                paddingLeft: Math.max(insets.left, 16),
                paddingRight: Math.max(insets.right, 16),
              },
            ]}
          >
            {/* Interactive Progress Bar */}
            <TouchableOpacity
              style={styles.seekBarTouch}
              activeOpacity={1}
              onPress={handleSeekTouch}
              onLayout={handleBarLayout}
            >
              <View style={styles.seekBarTrack}>
                <View
                  style={[styles.seekBarFill, { width: `${progressPercent}%` }]}
                />
                <View
                  style={[
                    styles.seekBarThumb,
                    { left: `${progressPercent}%` },
                  ]}
                />
              </View>
            </TouchableOpacity>

            <View style={styles.bottomRow}>
              {/* Time display */}
              <Text style={styles.timeText}>
                {formatTime(currentTime)} / {formatTime(duration)}
              </Text>

              <View style={styles.bottomRightActions}>
                {/* Speed selector */}
                <TouchableOpacity
                  style={styles.speedBtn}
                  onPress={() => {
                    resetHideTimer();
                    setShowSpeedMenu((prev) => !prev);
                  }}
                >
                  <Text style={styles.speedBtnText}>{playbackRate}x</Text>
                </TouchableOpacity>

                {/* Fullscreen toggle */}
                <TouchableOpacity
                  style={styles.iconBtn}
                  onPress={() => {
                    resetHideTimer();
                    onToggleFullScreen();
                  }}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <MaterialCommunityIcons
                    name={isFullScreen ? 'fullscreen-exit' : 'fullscreen'}
                    size={24}
                    color="#F3F4F6"
                  />
                </TouchableOpacity>
              </View>
            </View>

            {/* Speed selection popup */}
            {showSpeedMenu && (
              <View style={styles.speedMenu}>
                {rates.map((r) => (
                  <TouchableOpacity
                    key={r}
                    style={[
                      styles.speedMenuItem,
                      playbackRate === r && styles.speedMenuItemActive,
                    ]}
                    onPress={() => {
                      onSelectRate(r);
                      setShowSpeedMenu(false);
                      resetHideTimer();
                    }}
                  >
                    <Text
                      style={[
                        styles.speedMenuItemText,
                        playbackRate === r && styles.speedMenuItemTextActive,
                      ]}
                    >
                      {r}x
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}
          </View>
        </Animated.View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  controlsOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'space-between',
    zIndex: 10,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 8,
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleColumn: {
    flex: 1,
    marginLeft: 8,
  },
  videoTitle: {
    color: '#F9FAFB',
    fontSize: 16,
    fontWeight: '700',
  },
  videoSubtitle: {
    color: '#9CA3AF',
    fontSize: 12,
    marginTop: 2,
  },
  topRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  modePill: {
    backgroundColor: 'rgba(30, 41, 59, 0.8)',
    borderWidth: 1,
    borderColor: '#374151',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
    marginLeft: 8,
  },
  modePillText: {
    color: '#93C5FD',
    fontSize: 11,
    fontWeight: '600',
  },
  centerContainer: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  playbackButtonsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  skipButton: {
    padding: 12,
    marginHorizontal: 16,
  },
  playPauseCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: 'rgba(37, 99, 235, 0.9)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#2563EB',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 8,
    elevation: 6,
  },
  bufferingCircle: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  bufferingText: {
    color: '#E5E7EB',
    fontSize: 12,
    marginTop: 8,
  },
  bottomBar: {
    paddingHorizontal: 16,
    paddingBottom: 20,
    position: 'relative',
  },
  seekBarTouch: {
    paddingVertical: 10,
    width: '100%',
  },
  seekBarTrack: {
    height: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.3)',
    borderRadius: 2,
    position: 'relative',
  },
  seekBarFill: {
    height: '100%',
    backgroundColor: '#3B82F6',
    borderRadius: 2,
  },
  seekBarThumb: {
    position: 'absolute',
    top: -5,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: '#FFFFFF',
    marginLeft: -7,
  },
  bottomRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 4,
  },
  timeText: {
    color: '#E5E7EB',
    fontSize: 12,
    fontWeight: '500',
  },
  bottomRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  speedBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: 'rgba(30, 41, 59, 0.8)',
    marginRight: 10,
    borderWidth: 1,
    borderColor: '#374151',
  },
  speedBtnText: {
    color: '#F9FAFB',
    fontSize: 12,
    fontWeight: '700',
  },
  speedMenu: {
    position: 'absolute',
    bottom: 56,
    right: 50,
    backgroundColor: '#1E293B',
    borderRadius: 8,
    padding: 6,
    borderWidth: 1,
    borderColor: '#374151',
    flexDirection: 'row',
    zIndex: 20,
  },
  speedMenuItem: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 4,
  },
  speedMenuItemActive: {
    backgroundColor: '#2563EB',
  },
  speedMenuItemText: {
    color: '#9CA3AF',
    fontSize: 12,
    fontWeight: '600',
  },
  speedMenuItemTextActive: {
    color: '#FFFFFF',
  },
  hudBox: {
    position: 'absolute',
    top: '35%',
    alignSelf: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.9)',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#334155',
    paddingVertical: 14,
    paddingHorizontal: 20,
    alignItems: 'center',
    zIndex: 90,
    width: 140,
  },
  hudTitle: {
    color: '#F9FAFB',
    fontSize: 13,
    fontWeight: '700',
    marginTop: 6,
    marginBottom: 8,
  },
  hudBarBg: {
    width: '100%',
    height: 4,
    backgroundColor: '#334155',
    borderRadius: 2,
    overflow: 'hidden',
  },
  hudBarFill: {
    height: '100%',
    backgroundColor: '#3B82F6',
  },
  seekHudBox: {
    position: 'absolute',
    top: '35%',
    alignSelf: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.92)',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#3B82F6',
    paddingVertical: 14,
    paddingHorizontal: 24,
    alignItems: 'center',
    zIndex: 90,
  },
  seekHudTarget: {
    color: '#F9FAFB',
    fontSize: 15,
    fontWeight: '700',
    marginTop: 6,
  },
  seekHudDelta: {
    color: '#60A5FA',
    fontSize: 13,
    fontWeight: '600',
    marginTop: 2,
  },
  fastForwardHud: {
    position: 'absolute',
    top: 50,
    alignSelf: 'center',
    backgroundColor: 'rgba(245, 158, 11, 0.25)',
    borderWidth: 1,
    borderColor: '#F59E0B',
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 6,
    flexDirection: 'row',
    alignItems: 'center',
    zIndex: 90,
  },
  fastForwardText: {
    color: '#FDE68A',
    fontSize: 12,
    fontWeight: '700',
    marginLeft: 6,
  },
});
