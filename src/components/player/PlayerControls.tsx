import React, { useState, useEffect, useRef, useCallback, useImperativeHandle } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Animated,
  ActivityIndicator,
  LayoutChangeEvent,
  ScrollView,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { PlaybackStreamMode } from '../../services/playback/video-playback-service';
import { colors } from '../../theme';
import { SubtitleTrackOption } from '../../services/playback/subtitle-helper';

export type { SubtitleTrackOption };

export interface PlayerControlsRef {
  toggleVisibility: () => void;
  showControls: () => void;
  hideControls: () => void;
  isVisible: () => boolean;
}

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
  strategyBadge?: string;

  // Subtitle support (T-16)
  subtitles?: SubtitleTrackOption[];
  selectedSubtitleIndex?: number; // -1 for disabled
  onSelectSubtitle?: (index: number) => void;

  // Series / Episode navigation support
  isSeries?: boolean;
  hasPreviousEpisode?: boolean;
  hasNextEpisode?: boolean;
  onPlayPreviousEpisode?: () => void;
  onPlayNextEpisode?: () => void;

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

export const PlayerControls = React.forwardRef<PlayerControlsRef, PlayerControlsProps>(({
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
  strategyBadge,
  subtitles,
  selectedSubtitleIndex,
  onSelectSubtitle,
  isSeries = false,
  hasPreviousEpisode = false,
  hasNextEpisode = false,
  onPlayPreviousEpisode,
  onPlayNextEpisode,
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
}, ref) => {
  const insets = useSafeAreaInsets();
  const [visible, setVisible] = useState(true);
  const [showSpeedMenu, setShowSpeedMenu] = useState(false);
  const [showSubtitleMenu, setShowSubtitleMenu] = useState(false);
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
          setShowSubtitleMenu(false);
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
        setShowSubtitleMenu(false);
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

  useImperativeHandle(ref, () => ({
    toggleVisibility,
    showControls: () => {
      setVisible(true);
      Animated.timing(controlsOpacity, {
        toValue: 1,
        duration: 250,
        useNativeDriver: true,
      }).start(() => {
        resetHideTimer();
      });
    },
    hideControls: () => {
      Animated.timing(controlsOpacity, {
        toValue: 0,
        duration: 250,
        useNativeDriver: true,
      }).start(() => {
        setVisible(false);
        setShowSpeedMenu(false);
        setShowSubtitleMenu(false);
      });
    },
    isVisible: () => visible,
  }), [toggleVisibility, controlsOpacity, resetHideTimer, visible]);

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
      {/* 1. Brightness HUD (Left side) */}
      {brightnessHud !== null && brightnessHud !== undefined && (
        <View
          style={[
            styles.brightnessHudBox,
            { left: Math.max(insets.left, 20) + 16 },
          ]}
        >
          <MaterialCommunityIcons
            name={
              brightnessHud >= 0.7
                ? 'brightness-7'
                : brightnessHud >= 0.3
                ? 'brightness-6'
                : 'brightness-5'
            }
            size={28}
            color="#FBBF24"
          />
          <Text style={styles.hudTitle}>亮度 {Math.round(brightnessHud * 100)}%</Text>
          <View style={styles.hudBarBg}>
            <View
              style={[
                styles.hudBarFill,
                {
                  width: `${Math.round(brightnessHud * 100)}%`,
                  backgroundColor: '#FBBF24',
                },
              ]}
            />
          </View>
        </View>
      )}

      {/* 2. Volume HUD (Right side) */}
      {volumeHud !== null && volumeHud !== undefined && (
        <View
          style={[
            styles.volumeHudBox,
            { right: Math.max(insets.right, 20) + 16 },
          ]}
        >
          <MaterialCommunityIcons
            name={
              volumeHud === 0
                ? 'volume-mute'
                : volumeHud < 0.35
                ? 'volume-low'
                : volumeHud < 0.7
                ? 'volume-medium'
                : 'volume-high'
            }
            size={28}
            color="#60A5FA"
          />
          <Text style={styles.hudTitle}>音量 {Math.round(volumeHud * 100)}%</Text>
          <View style={styles.hudBarBg}>
            <View
              style={[
                styles.hudBarFill,
                {
                  width: `${Math.round(volumeHud * 100)}%`,
                  backgroundColor: '#60A5FA',
                },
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
            size={30}
            color={colors.primary}
          />
          <Text style={styles.seekHudTarget}>
            <Text style={styles.seekHudTargetCurrent}>
              {formatTime(seekHud.targetTime)}
            </Text>
            {' / '}
            <Text style={styles.seekHudTargetTotal}>
              {formatTime(duration)}
            </Text>
          </Text>
          <Text style={styles.seekHudDelta}>
            [ {seekHud.delta >= 0 ? `+${Math.round(seekHud.delta)}s` : `${Math.round(seekHud.delta)}s`} ]
          </Text>
          <View style={styles.seekHudBarBg}>
            <View
              style={[
                styles.seekHudBarFill,
                {
                  width: `${duration > 0 ? Math.max(0, Math.min(100, (seekHud.targetTime / duration) * 100)) : 0}%`,
                },
              ]}
            />
          </View>
        </View>
      )}

      {/* 4. Fast Forward 2.0x HUD */}
      {isFastForwarding && (
        <View style={styles.fastForwardHud}>
          <MaterialCommunityIcons name="play-speed" size={22} color="#FBBF24" />
          <Text style={styles.fastForwardText}>2.0X 倍速快进中</Text>
        </View>
      )}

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

              {/* Strategy Badge (HDR, Dolby Vision, SDR etc.) */}
              {strategyBadge ? (
                <View style={styles.strategyPill}>
                  <Text style={styles.strategyPillText}>{strategyBadge}</Text>
                </View>
              ) : null}

              {/* Subtitle toggle button */}
              {onSelectSubtitle && (
                <TouchableOpacity
                  style={[
                    styles.modePill,
                    selectedSubtitleIndex !== undefined &&
                      selectedSubtitleIndex >= 0 &&
                      styles.modePillActive,
                  ]}
                  onPress={() => {
                    setShowSubtitleMenu((prev) => !prev);
                    resetHideTimer();
                  }}
                  activeOpacity={0.8}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <MaterialCommunityIcons
                    name="subtitles-outline"
                    size={16}
                    color={
                      selectedSubtitleIndex !== undefined && selectedSubtitleIndex >= 0
                        ? '#93c5fd'
                        : '#c5c9d3'
                    }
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

          {/* Subtitle selection popup */}
          {showSubtitleMenu && (
            <View
              style={[
                styles.subtitleMenu,
                {
                  top: Math.max(insets.top, 16) + 48,
                  right: Math.max(insets.right, 16),
                },
              ]}
            >
              <Text style={styles.menuHeaderTitle}>字幕轨选择</Text>
              <ScrollView
                style={styles.subtitleScroll}
                contentContainerStyle={{ paddingVertical: 2 }}
                showsVerticalScrollIndicator={false}
              >
                <TouchableOpacity
                  style={[
                    styles.subtitleMenuItem,
                    selectedSubtitleIndex === -1 && styles.subtitleMenuItemActive,
                  ]}
                  onPress={() => {
                    onSelectSubtitle?.(-1);
                    setShowSubtitleMenu(false);
                    resetHideTimer();
                  }}
                  activeOpacity={0.7}
                >
                  <MaterialCommunityIcons
                    name="close-circle-outline"
                    size={16}
                    color={selectedSubtitleIndex === -1 ? colors.primary : '#7a8296'}
                  />
                  <Text
                    style={[
                      styles.subtitleMenuItemText,
                      selectedSubtitleIndex === -1 && styles.subtitleMenuItemTextActive,
                    ]}
                  >
                    关闭字幕
                  </Text>
                </TouchableOpacity>

                {(!subtitles || subtitles.length === 0) ? (
                  <View style={styles.subtitleEmptyBox}>
                    <Text style={styles.subtitleEmptyText}>无可用字幕轨</Text>
                  </View>
                ) : (
                  subtitles.map((track) => {
                    const isSelected = selectedSubtitleIndex === track.index;
                    return (
                      <TouchableOpacity
                        key={track.index}
                        style={[
                          styles.subtitleMenuItem,
                          isSelected && styles.subtitleMenuItemActive,
                        ]}
                        onPress={() => {
                          onSelectSubtitle?.(track.index);
                          setShowSubtitleMenu(false);
                          resetHideTimer();
                        }}
                        activeOpacity={0.7}
                      >
                        <MaterialCommunityIcons
                          name="subtitles-outline"
                          size={16}
                          color={isSelected ? colors.primary : '#7a8296'}
                        />
                        <Text
                          style={[
                            styles.subtitleMenuItemText,
                            isSelected && styles.subtitleMenuItemTextActive,
                          ]}
                          numberOfLines={1}
                        >
                          {track.title || track.language || `字幕轨 #${track.index + 1}`}
                        </Text>
                        {track.isDefault && (
                          <View style={styles.trackBadge}>
                            <Text style={styles.trackBadgeText}>默认</Text>
                          </View>
                        )}
                        {track.isForced && (
                          <View style={styles.trackBadge}>
                            <Text style={styles.trackBadgeText}>强制</Text>
                          </View>
                        )}
                      </TouchableOpacity>
                    );
                  })
                )}
              </ScrollView>
            </View>
          )}

          {/* Center Play/Buffering/Skip Buttons */}
          <View style={styles.centerContainer} pointerEvents="box-none">
            {isBuffering ? (
              <View style={styles.bufferingCircle}>
                <ActivityIndicator size="large" color={colors.primary} />
                <Text style={styles.bufferingText}>缓冲中...</Text>
              </View>
            ) : (
              <View style={styles.playbackButtonsRow}>
                {/* Previous Episode (上一集) */}
                {isSeries && (
                  <TouchableOpacity
                    style={[
                      styles.episodeSkipBtn,
                      !hasPreviousEpisode && styles.episodeSkipBtnDisabled,
                    ]}
                    onPress={() => {
                      if (hasPreviousEpisode && onPlayPreviousEpisode) {
                        resetHideTimer();
                        onPlayPreviousEpisode();
                      }
                    }}
                    disabled={!hasPreviousEpisode}
                    activeOpacity={0.7}
                    hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                  >
                    <MaterialCommunityIcons
                      name="skip-previous"
                      size={32}
                      color={hasPreviousEpisode ? '#F3F4F6' : 'rgba(243, 244, 246, 0.25)'}
                    />
                  </TouchableOpacity>
                )}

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
                    size={36}
                    color="#0b0d14"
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

                {/* Next Episode (下一集) */}
                {isSeries && (
                  <TouchableOpacity
                    style={[
                      styles.episodeSkipBtn,
                      !hasNextEpisode && styles.episodeSkipBtnDisabled,
                    ]}
                    onPress={() => {
                      if (hasNextEpisode && onPlayNextEpisode) {
                        resetHideTimer();
                        onPlayNextEpisode();
                      }
                    }}
                    disabled={!hasNextEpisode}
                    activeOpacity={0.7}
                    hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                  >
                    <MaterialCommunityIcons
                      name="skip-next"
                      size={32}
                      color={hasNextEpisode ? '#F3F4F6' : 'rgba(243, 244, 246, 0.25)'}
                    />
                  </TouchableOpacity>
                )}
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
                {/* Quick next episode pill button in bottom bar */}
                {isSeries && hasNextEpisode && onPlayNextEpisode && (
                  <TouchableOpacity
                    style={styles.bottomNextEpBtn}
                    onPress={() => {
                      resetHideTimer();
                      onPlayNextEpisode();
                    }}
                    activeOpacity={0.8}
                    hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
                  >
                    <MaterialCommunityIcons name="skip-next" size={15} color="#FFFFFF" />
                    <Text style={styles.bottomNextEpText}>下一集</Text>
                  </TouchableOpacity>
                )}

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
});

PlayerControls.displayName = 'PlayerControls';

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
    backgroundColor: 'rgba(17, 20, 28, 0.85)',
    borderWidth: 1,
    borderColor: 'rgba(238, 240, 245, 0.12)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    marginLeft: 8,
  },
  modePillActive: {
    borderColor: colors.primary,
    backgroundColor: 'rgba(0, 113, 227, 0.16)',
  },
  subtitleMenu: {
    position: 'absolute',
    backgroundColor: '#11141c',
    borderRadius: 8,
    padding: 10,
    borderWidth: 1,
    borderColor: 'rgba(238, 240, 245, 0.12)',
    width: 220,
    maxHeight: 240,
    zIndex: 40,
  },
  menuHeaderTitle: {
    color: '#9ca3af',
    fontSize: 11,
    fontWeight: '600',
    marginBottom: 8,
    paddingHorizontal: 4,
    letterSpacing: 0.2,
  },
  subtitleScroll: {
    maxHeight: 180,
  },
  subtitleMenuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 7,
    borderRadius: 6,
    gap: 8,
  },
  subtitleMenuItemActive: {
    backgroundColor: 'rgba(0, 113, 227, 0.14)',
  },
  subtitleMenuItemText: {
    color: '#c5c9d3',
    fontSize: 12,
    fontWeight: '400',
    flex: 1,
  },
  subtitleMenuItemTextActive: {
    color: colors.primary,
    fontWeight: '600',
  },
  subtitleEmptyBox: {
    paddingVertical: 12,
    alignItems: 'center',
  },
  subtitleEmptyText: {
    color: '#6b7280',
    fontSize: 12,
  },
  trackBadge: {
    marginLeft: 6,
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 4,
    backgroundColor: 'rgba(96, 165, 250, 0.16)',
  },
  trackBadgeText: {
    color: '#93c5fd',
    fontSize: 10,
    fontWeight: '600',
  },
  strategyPill: {
    backgroundColor: 'rgba(59, 130, 246, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(59, 130, 246, 0.25)',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
    marginLeft: 8,
  },
  strategyPillText: {
    color: '#93c5fd',
    fontSize: 10,
    fontWeight: '600',
    letterSpacing: -0.1,
  },
  modePillText: {
    color: '#eef0f5',
    fontSize: 11,
    fontWeight: '500',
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
    padding: 10,
    marginHorizontal: 12,
  },
  episodeSkipBtn: {
    padding: 10,
    marginHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  episodeSkipBtnDisabled: {
    opacity: 0.35,
  },
  playPauseCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#eef0f5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bufferingCircle: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  bufferingText: {
    color: '#a3a9b8',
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
    height: 3,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    borderRadius: 1.5,
    position: 'relative',
  },
  seekBarFill: {
    height: '100%',
    backgroundColor: colors.primary,
    borderRadius: 1.5,
  },
  seekBarThumb: {
    position: 'absolute',
    top: -4.5,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#eef0f5',
    marginLeft: -6,
  },
  bottomRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 4,
  },
  timeText: {
    color: '#eef0f5',
    fontSize: 12,
    fontWeight: '400',
    fontVariant: ['tabular-nums'],
  },
  bottomRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  bottomNextEpBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    marginRight: 10,
    gap: 3,
  },
  bottomNextEpText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },
  speedBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: 'rgba(17, 20, 28, 0.85)',
    marginRight: 10,
    borderWidth: 1,
    borderColor: 'rgba(238, 240, 245, 0.12)',
  },
  speedBtnText: {
    color: '#eef0f5',
    fontSize: 12,
    fontWeight: '500',
  },
  speedMenu: {
    position: 'absolute',
    bottom: 56,
    right: 50,
    backgroundColor: '#11141c',
    borderRadius: 8,
    padding: 4,
    borderWidth: 1,
    borderColor: 'rgba(238, 240, 245, 0.08)',
    flexDirection: 'row',
    zIndex: 20,
  },
  speedMenuItem: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
  },
  speedMenuItemActive: {
    backgroundColor: '#1a1e28',
  },
  speedMenuItemText: {
    color: '#7a8296',
    fontSize: 12,
    fontWeight: '400',
  },
  speedMenuItemTextActive: {
    color: colors.primary,
    fontWeight: '500',
  },
  brightnessHudBox: {
    position: 'absolute',
    top: '35%',
    backgroundColor: 'rgba(11, 13, 20, 0.92)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(238, 240, 245, 0.14)',
    paddingVertical: 14,
    paddingHorizontal: 18,
    alignItems: 'center',
    zIndex: 90,
    width: 130,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 8,
  },
  volumeHudBox: {
    position: 'absolute',
    top: '35%',
    backgroundColor: 'rgba(11, 13, 20, 0.92)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(238, 240, 245, 0.14)',
    paddingVertical: 14,
    paddingHorizontal: 18,
    alignItems: 'center',
    zIndex: 90,
    width: 130,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 8,
  },
  hudBox: {
    position: 'absolute',
    top: '35%',
    alignSelf: 'center',
    backgroundColor: 'rgba(11, 13, 20, 0.92)',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(238, 240, 245, 0.12)',
    paddingVertical: 14,
    paddingHorizontal: 20,
    alignItems: 'center',
    zIndex: 90,
    width: 140,
  },
  hudTitle: {
    color: '#eef0f5',
    fontSize: 12,
    fontWeight: '500',
    marginTop: 6,
    marginBottom: 8,
  },
  hudBarBg: {
    width: '100%',
    height: 3,
    backgroundColor: 'rgba(238, 240, 245, 0.12)',
    borderRadius: 1.5,
    overflow: 'hidden',
  },
  hudBarFill: {
    height: '100%',
    backgroundColor: colors.primary,
  },
  seekHudBox: {
    position: 'absolute',
    top: '35%',
    alignSelf: 'center',
    backgroundColor: 'rgba(11, 13, 20, 0.94)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(238, 240, 245, 0.16)',
    paddingVertical: 14,
    paddingHorizontal: 22,
    alignItems: 'center',
    zIndex: 90,
    minWidth: 175,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 8,
  },
  seekHudTarget: {
    fontSize: 15,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
    marginTop: 6,
    color: '#9ca3af',
  },
  seekHudTargetCurrent: {
    color: '#ffffff',
    fontWeight: '600',
  },
  seekHudTargetTotal: {
    color: '#9ca3af',
  },
  seekHudDelta: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: '600',
    marginTop: 3,
    marginBottom: 8,
    fontVariant: ['tabular-nums'],
  },
  seekHudBarBg: {
    width: '100%',
    height: 3.5,
    backgroundColor: 'rgba(238, 240, 245, 0.14)',
    borderRadius: 2,
    overflow: 'hidden',
  },
  seekHudBarFill: {
    height: '100%',
    backgroundColor: colors.primary,
    borderRadius: 2,
  },
  fastForwardHud: {
    position: 'absolute',
    top: 50,
    alignSelf: 'center',
    backgroundColor: 'rgba(11, 13, 20, 0.92)',
    borderWidth: 1,
    borderColor: 'rgba(238, 240, 245, 0.16)',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
    flexDirection: 'row',
    alignItems: 'center',
    zIndex: 90,
  },
  fastForwardText: {
    color: '#eef0f5',
    fontSize: 12,
    fontWeight: '500',
    marginLeft: 6,
  },
});
