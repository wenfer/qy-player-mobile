import React, { useState, useEffect, useRef, useCallback, useImperativeHandle, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Animated,
  ActivityIndicator,
  LayoutChangeEvent,
  PanResponder,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { PlaybackStreamMode } from '../../services/playback/video-playback-service';
import { darkColors as colors } from '../../theme';
import { SubtitleTrackOption } from '../../services/playback/subtitle-helper';
import { ScrubPreviewResult } from '../../services/playback/trickplay-helper';
import { AudioTrackOption } from '../../services/playback/audio-helper';
import { useSleepTimer } from '../../services/storage/sleep-timer-store';
import { useGestureSettingsStore } from '../../services/storage/gesture-settings';
import {
  resolveSeekBarRatio,
  calculateScrubBarTime,
} from '../../services/playback/gesture-helper';
import { JellyfinItem, JellyfinMediaSource } from '../../services/api/jellyfin-client';
import { UnifiedMediaItem } from '../../services/media-source/types';
import { ChapterOption } from '../../services/playback/chapter-helper';
import { PlaybackBookmark } from '../../services/storage/bookmark-store';
import { QualityPreset } from '../../services/playback/quality-preset-helper';
import { playerControlsStyles as styles } from './controls/player-controls-styles';
import { SubtitleMenuPanel } from './controls/SubtitleMenuPanel';
import { AudioMenuPanel } from './controls/AudioMenuPanel';
import {
  VersionMenuPanel,
  SleepMenuPanel,
  QualityMenuPanel,
  EpisodeDrawerPanel,
} from './controls/PlayerSelectionPanels';
import { MoreControlsDrawer } from './controls/MoreControlsDrawer';

export type { SubtitleTrackOption, AudioTrackOption, ChapterOption, QualityPreset };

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
  bufferingPercent?: number; // 0..100 pre-buffer completion percentage
  bufferedSeconds?: number; // ahead buffer in seconds
  loadingSpeedText?: string; // formatted loading/buffering speed
  currentTime: number; // in seconds
  duration: number; // in seconds
  streamMode: PlaybackStreamMode;
  playbackRate: number;
  isFullScreen: boolean;
  resizeMode: 'contain' | 'cover' | 'stretch';
  repeatMode?: 'off' | 'one' | 'all';
  onToggleRepeatMode?: () => void;
  isMirrored?: boolean;
  onToggleMirror?: () => void;
  isPortrait?: boolean;
  onToggleOrientation?: () => void;
  onToggleStats?: () => void;
  strategyBadge?: string;

  // Subtitle support (T-16 & Dual Subtitles)
  subtitles?: SubtitleTrackOption[];
  selectedSubtitleIndex?: number; // -1 for disabled
  onSelectSubtitle?: (index: number) => void;
  selectedSecondarySubtitleIndex?: number; // -1 for disabled
  secondarySubtitleLabel?: string;
  onSelectSecondarySubtitle?: (index: number) => void;
  onImportLocalSecondarySubtitle?: () => void;
  subtitleDelay?: number; // In seconds
  onAdjustSubtitleDelay?: (delta: number) => void;
  onSetSubtitleDelay?: (seconds: number) => void;
  onOpenOnlineSubtitles?: () => void;
  onImportLocalSubtitle?: () => void;

  // Multi-version media source support
  mediaSources?: JellyfinMediaSource[];
  activeMediaSourceId?: string;
  onSelectMediaSource?: (sourceId: string) => void;

  // Audio track support
  audioTracks?: AudioTrackOption[];
  selectedAudioTrackIndex?: number;
  onSelectAudioTrack?: (index: number) => void;

  // Screen lock
  isLocked?: boolean;
  onToggleLock?: () => void;

  // Chapters support
  chapters?: ChapterOption[];
  currentChapter?: ChapterOption | null;
  onSelectChapter?: (chapter: ChapterOption) => void;
  onNextChapter?: () => void;
  onPreviousChapter?: () => void;

  // Skip Intro / Outro support
  skipIntroSeconds?: number;
  skipOutroSeconds?: number;
  onSkipIntro?: () => void;
  onSkipOutro?: () => void;

  // Series / Episode navigation support
  isSeries?: boolean;
  hasPreviousEpisode?: boolean;
  hasNextEpisode?: boolean;
  onPlayPreviousEpisode?: () => void;
  onPlayNextEpisode?: () => void;
  seriesEpisodes?: (JellyfinItem | UnifiedMediaItem)[];
  currentEpisodeId?: string;
  onSelectEpisode?: (ep: JellyfinItem | UnifiedMediaItem) => void;

  // HUD states from gestures
  brightnessHud?: number | null; // 0..1
  volumeHud?: number | null; // 0..1
  seekHud?: { targetTime: number; delta: number } | null;
  isFastForwarding?: boolean;
  fastForwardSpeed?: number;
  onResolveScrubPreview?: (timeSeconds: number) => ScrubPreviewResult | null;

  // Event callbacks
  onTogglePlay: () => void;
  onSeek: (seconds: number) => void;
  onSeekRelative: (deltaSeconds: number) => void;
  onToggleFullScreen: () => void;
  onToggleStreamMode: () => void;
  currentQualityPreset?: QualityPreset;
  onSelectQualityPreset?: (preset: QualityPreset) => void;
  onToggleResizeMode: () => void;
  onSelectRate: (rate: number) => void;
  onEnterPictureInPicture?: () => void;
  onEnterInAppPiP?: () => void;
  onOpenExternalPlayer?: () => void;
  bookmarks?: PlaybackBookmark[];
  onOpenBookmarks?: () => void;
  isAudioOnly?: boolean;
  onToggleAudioOnly?: () => void;
  onBack: () => void;
}

export const PlayerControls = React.forwardRef<PlayerControlsRef, PlayerControlsProps>(({
  title,
  subtitle,
  isPlaying,
  isBuffering,
  bufferingPercent,
  bufferedSeconds = 0,
  loadingSpeedText,
  currentTime,
  duration,
  streamMode,
  playbackRate,
  isFullScreen,
  resizeMode,
  repeatMode = 'off',
  onToggleRepeatMode,
  isMirrored = false,
  onToggleMirror,
  isPortrait = false,
  onToggleOrientation,
  onToggleStats,
  strategyBadge,
  subtitles,
  selectedSubtitleIndex,
  onSelectSubtitle,
  selectedSecondarySubtitleIndex = -1,
  secondarySubtitleLabel,
  onSelectSecondarySubtitle,
  onImportLocalSecondarySubtitle,
  subtitleDelay = 0,
  onAdjustSubtitleDelay,
  onSetSubtitleDelay,
  onOpenOnlineSubtitles,
  onImportLocalSubtitle,
  audioTracks,
  selectedAudioTrackIndex,
  onSelectAudioTrack,
  isLocked = false,
  onToggleLock,
  chapters,
  currentChapter,
  onSelectChapter,
  onNextChapter,
  onPreviousChapter,
  skipIntroSeconds = 90,
  skipOutroSeconds = 120,
  onSkipIntro,
  onSkipOutro,
  isSeries = false,
  hasPreviousEpisode = false,
  hasNextEpisode = false,
  onPlayPreviousEpisode,
  onPlayNextEpisode,
  seriesEpisodes,
  currentEpisodeId,
  onSelectEpisode,
  brightnessHud,
  volumeHud,
  seekHud,
  isFastForwarding,
  fastForwardSpeed = 2.0,
  onResolveScrubPreview,
  onTogglePlay,
  onSeek,
  onSeekRelative,
  onToggleFullScreen,
  onToggleStreamMode,
  currentQualityPreset,
  onSelectQualityPreset,
  onToggleResizeMode,
  onSelectRate,
  onEnterPictureInPicture,
  onEnterInAppPiP,
  onOpenExternalPlayer,
  bookmarks = [],
  onOpenBookmarks,
  mediaSources,
  activeMediaSourceId,
  onSelectMediaSource,
  isAudioOnly = false,
  onToggleAudioOnly,
  onBack,
}, ref) => {
  type PlayerMenuKey =
    | 'speed'
    | 'subtitle'
    | 'audio'
    | 'sleep'
    | 'episode'
    | 'version'
    | 'quality'
    | 'more';

  const insets = useSafeAreaInsets();
  const [visible, setVisible] = useState(true);
  const [activeMenu, setActiveMenu] = useState<PlayerMenuKey | null>(null);

  const toggleMenu = useCallback((menu: PlayerMenuKey) => {
    setActiveMenu((prev) => (prev === menu ? null : menu));
  }, []);

  const {
    option: sleepOption,
    remainingSeconds: sleepRemainingSecs,
  } = useSleepTimer();

  const { doubleTapSeekSeconds } = useGestureSettingsStore();
  const seekSeconds = doubleTapSeekSeconds || 10;
  const rewindIconName: 'rewind-5' | 'rewind-10' | 'rewind-15' | 'rewind-30' =
    seekSeconds === 5
      ? 'rewind-5'
      : seekSeconds === 15
      ? 'rewind-15'
      : seekSeconds === 30
      ? 'rewind-30'
      : 'rewind-10';
  const forwardIconName: 'fast-forward-5' | 'fast-forward-10' | 'fast-forward-15' | 'fast-forward-30' =
    seekSeconds === 5
      ? 'fast-forward-5'
      : seekSeconds === 15
      ? 'fast-forward-15'
      : seekSeconds === 30
      ? 'fast-forward-30'
      : 'fast-forward-10';

  const [controlsOpacity] = useState(() => new Animated.Value(1));

  // Screen lock UI states
  const [showUnlockBtn, setShowUnlockBtn] = useState(true);
  const [unlockOpacity] = useState(() => new Animated.Value(1));
  const unlockTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const hasOpenMenuRef = useRef(false);
  hasOpenMenuRef.current = activeMenu !== null;
  const isScrubbingRef = useRef<boolean>(false);

  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const resetUnlockTimer = useCallback(() => {
    if (unlockTimerRef.current) {
      clearTimeout(unlockTimerRef.current);
    }
    unlockTimerRef.current = setTimeout(() => {
      Animated.timing(unlockOpacity, {
        toValue: 0,
        duration: 300,
        useNativeDriver: true,
      }).start(() => {
        setShowUnlockBtn(false);
      });
    }, 3000);
  }, [unlockOpacity]);

  useEffect(() => {
    if (isLocked) {
      setShowUnlockBtn(true);
      unlockOpacity.setValue(1);
      resetUnlockTimer();
    }
    return () => {
      if (unlockTimerRef.current) {
        clearTimeout(unlockTimerRef.current);
      }
    };
  }, [isLocked, unlockOpacity, resetUnlockTimer]);

  const resetHideTimer = useCallback(() => {
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
    }
    hideTimerRef.current = setTimeout(() => {
      if (isPlaying && !hasOpenMenuRef.current && !isScrubbingRef.current) {
        controlsOpacity.stopAnimation();
        Animated.timing(controlsOpacity, {
          toValue: 0,
          duration: 300,
          useNativeDriver: true,
        }).start(({ finished }) => {
          if (!finished) return;
          setVisible(false);
          setActiveMenu(null);
        });
      }
    }, 3500);
  }, [controlsOpacity, isPlaying]);

  const toggleVisibility = useCallback(() => {
    if (isLocked) {
      if (showUnlockBtn) {
        Animated.timing(unlockOpacity, {
          toValue: 0,
          duration: 250,
          useNativeDriver: true,
        }).start(({ finished }) => {
          if (finished) setShowUnlockBtn(false);
        });
      } else {
        setShowUnlockBtn(true);
        Animated.timing(unlockOpacity, {
          toValue: 1,
          duration: 250,
          useNativeDriver: true,
        }).start(() => resetUnlockTimer());
      }
      return;
    }

    if (visible) {
      if (hideTimerRef.current) {
        clearTimeout(hideTimerRef.current);
      }
      controlsOpacity.stopAnimation();
      Animated.timing(controlsOpacity, {
        toValue: 0,
        duration: 250,
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (!finished) return;
        setVisible(false);
        setActiveMenu(null);
      });
    } else {
      controlsOpacity.stopAnimation();
      setVisible(true);
      Animated.timing(controlsOpacity, {
        toValue: 1,
        duration: 250,
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished) resetHideTimer();
      });
    }
  }, [controlsOpacity, isLocked, resetHideTimer, resetUnlockTimer, showUnlockBtn, unlockOpacity, visible]);

  useImperativeHandle(ref, () => ({
    toggleVisibility,
    showControls: () => {
      controlsOpacity.stopAnimation();
      setVisible(true);
      Animated.timing(controlsOpacity, {
        toValue: 1,
        duration: 250,
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished) resetHideTimer();
      });
    },
    hideControls: () => {
      if (hideTimerRef.current) {
        clearTimeout(hideTimerRef.current);
      }
      controlsOpacity.stopAnimation();
      Animated.timing(controlsOpacity, {
        toValue: 0,
        duration: 250,
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (!finished) return;
        setVisible(false);
        setActiveMenu(null);
      });
    },
    isVisible: () => visible,
  }), [toggleVisibility, controlsOpacity, resetHideTimer, visible]);

  // When gesture swipe-seeking starts while controls are visible, switch cleanly to bottom seek HUD
  // so controls do not pop back up after the 400ms feedback timer clears seekHud
  useEffect(() => {
    if (seekHud && visible) {
      if (hideTimerRef.current) {
        clearTimeout(hideTimerRef.current);
      }
      controlsOpacity.stopAnimation();
      controlsOpacity.setValue(0);
      setVisible(false);
    }
  }, [seekHud, visible, controlsOpacity]);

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

  const [scrubTime, setScrubTime] = useState<number | null>(null);
  const seekBarWidthRef = useRef<number>(0);
  const durationRef = useRef<number>(duration);
  const onSeekRef = useRef(onSeek);
  const isLockedRef = useRef(isLocked);
  const scrubStartRatioRef = useRef<number>(0);
  const resetHideTimerRef = useRef(resetHideTimer);

  useEffect(() => {
    durationRef.current = duration;
    onSeekRef.current = onSeek;
    isLockedRef.current = isLocked;
    resetHideTimerRef.current = resetHideTimer;
  }, [duration, onSeek, isLocked, resetHideTimer]);

  const seekPanResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => !isLockedRef.current && durationRef.current > 0,
        onMoveShouldSetPanResponder: () => !isLockedRef.current && durationRef.current > 0,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (e) => {
          isScrubbingRef.current = false;
          resetHideTimerRef.current();
          const ratio = resolveSeekBarRatio({
            locationX: e.nativeEvent.locationX,
            barWidth: seekBarWidthRef.current,
          });
          const dur = durationRef.current;
          if (ratio === null || dur <= 0) return;
          isScrubbingRef.current = true;
          scrubStartRatioRef.current = ratio;
          setScrubTime(ratio * dur);
        },
        onPanResponderMove: (_e, gestureState) => {
          if (!isScrubbingRef.current) return;
          resetHideTimerRef.current();
          const nextTime = calculateScrubBarTime({
            startRatio: scrubStartRatioRef.current,
            dx: gestureState.dx,
            barWidth: seekBarWidthRef.current,
            duration: durationRef.current,
          });
          if (nextTime !== null) {
            setScrubTime(nextTime);
          }
        },
        onPanResponderRelease: (_e, gestureState) => {
          resetHideTimerRef.current();
          if (isScrubbingRef.current) {
            isScrubbingRef.current = false;
            const finalTime = calculateScrubBarTime({
              startRatio: scrubStartRatioRef.current,
              dx: gestureState.dx,
              barWidth: seekBarWidthRef.current,
              duration: durationRef.current,
            });
            if (finalTime !== null) {
              onSeekRef.current(finalTime);
            }
          }
          setScrubTime(null);
        },
        onPanResponderTerminate: () => {
          isScrubbingRef.current = false;
          setScrubTime(null);
        },
      }),
    []
  );

  const isDraggingProgress = scrubTime !== null || Boolean(seekHud);
  const isControlsShown = visible && !isLocked;
  const isSwipeSeekHudOnly = !isControlsShown && Boolean(seekHud) && !isLocked;
  const showPlayerOverlay = isControlsShown || isSwipeSeekHudOnly;
  const showFullControls = isControlsShown && !isDraggingProgress;
  const activeTimeForBar =
    scrubTime !== null ? scrubTime : seekHud ? seekHud.targetTime : currentTime;
  const progressPercent = duration > 0 ? Math.min(100, Math.max(0, (activeTimeForBar / duration) * 100)) : 0;
  const bufferedPosition = Math.min(
    duration,
    Math.max(activeTimeForBar, currentTime + Math.max(0, bufferedSeconds))
  );
  const bufferedPercent =
    duration > 0 ? Math.min(100, Math.max(progressPercent, (bufferedPosition / duration) * 100)) : 0;

  const scrubPreview = useMemo(() => {
    if (scrubTime === null || !onResolveScrubPreview) return null;
    return onResolveScrubPreview(scrubTime);
  }, [scrubTime, onResolveScrubPreview]);

  const seekHudPreview = useMemo(() => {
    if (!seekHud || !onResolveScrubPreview) return null;
    return onResolveScrubPreview(seekHud.targetTime);
  }, [seekHud, onResolveScrubPreview]);

  const activePreview = scrubPreview ?? seekHudPreview;

  const progressTimeRowNode = (
    <View style={styles.timeAndChapterRow}>
      <Text style={[styles.timeText, isDraggingProgress && styles.timeTextScrubbing]} numberOfLines={1}>
        {formatTime(activeTimeForBar)} / {formatTime(duration)}
      </Text>
      {seekHud ? (
        <Text style={styles.seekDeltaInlineText}>
          {seekHud.delta >= 0 ? `+${Math.round(seekHud.delta)}s` : `${Math.round(seekHud.delta)}s`}
        </Text>
      ) : null}
      {isDraggingProgress && activePreview?.chapterName ? (
        <Text style={styles.scrubChapterInlineText} numberOfLines={1}>
          · {activePreview.chapterName}
        </Text>
      ) : null}
    </View>
  );

  const handleBarLayout = (e: LayoutChangeEvent) => {
    seekBarWidthRef.current = e.nativeEvent.layout.width;
  };

  const rates = [0.5, 0.75, 1.0, 1.25, 1.5, 2.0, 2.5, 3.0];

  const isLandscapeDrawer = !isPortrait;

  const renderVerticalHud = (
    value: number,
    iconName: React.ComponentProps<typeof MaterialCommunityIcons>['name'],
    accentColor: string,
    sideStyle: { left: number } | { right: number }
  ) => {
    const percent = Math.round(Math.max(0, Math.min(1, value)) * 100);
    return (
      <View pointerEvents="none" style={[styles.verticalHudWrapper, sideStyle]}>
        <View style={styles.verticalHudBox}>
          <MaterialCommunityIcons name={iconName} size={20} color={accentColor} />
          <View style={styles.verticalHudBarBg}>
            <View
              style={[
                styles.verticalHudBarFill,
                {
                  height: `${percent}%`,
                  backgroundColor: accentColor,
                },
              ]}
            />
          </View>
          <Text style={styles.verticalHudPercent}>{percent}%</Text>
        </View>
      </View>
    );
  };

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {/* HUD Floating Overlays (Always visible even if controls are hidden) */}
      {/* 1. Brightness HUD (Left side, vertical) */}
      {brightnessHud !== null &&
        brightnessHud !== undefined &&
        renderVerticalHud(
          brightnessHud,
          brightnessHud >= 0.7
            ? 'brightness-7'
            : brightnessHud >= 0.3
            ? 'brightness-6'
            : 'brightness-5',
          '#FBBF24',
          { left: Math.max(insets.left, 20) + 16 }
        )}

      {/* 2. Volume HUD (Right side, vertical) */}
      {volumeHud !== null &&
        volumeHud !== undefined &&
        renderVerticalHud(
          volumeHud,
          volumeHud === 0
            ? 'volume-mute'
            : volumeHud < 0.35
            ? 'volume-low'
            : volumeHud < 0.7
            ? 'volume-medium'
            : 'volume-high',
          '#60A5FA',
          { right: Math.max(insets.right, 20) + 16 }
        )}

      {/* Fast Forward Dynamic Speed HUD */}
      {isFastForwarding && (
        <View style={styles.fastForwardHud} pointerEvents="none">
          <MaterialCommunityIcons name="play-speed" size={22} color="#FBBF24" />
          <Text style={styles.fastForwardText}>{`${fastForwardSpeed.toFixed(1)}x 快进`}</Text>
        </View>
      )}

      {/* 4. Independent Center Buffering Indicator (Visible even when controls & seekbar are hidden) */}
      {isBuffering && (
        <View style={styles.independentBufferingContainer} pointerEvents="none">
          <View style={styles.bufferingCircle}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={styles.bufferingText}>
              {typeof bufferingPercent === 'number'
                ? `缓冲中 ${Math.max(0, Math.min(100, Math.round(bufferingPercent)))}%`
                : '缓冲中...'}
            </Text>
            {loadingSpeedText ? (
              <Text style={styles.bufferingSpeedText}>{loadingSpeedText}</Text>
            ) : null}
          </View>
        </View>
      )}

      {/* Unified Controls & Bottom Seek Bar Container */}
      {showPlayerOverlay && (
        <Animated.View
          style={[
            styles.controlsOverlay,
            (isDraggingProgress || isSwipeSeekHudOnly) && styles.controlsOverlayScrubbing,
            { opacity: isSwipeSeekHudOnly ? 1 : controlsOpacity },
          ]}
          pointerEvents={isSwipeSeekHudOnly ? 'none' : 'box-none'}
        >
          {showFullControls && (
            <>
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
              {/* Multi-version switcher button */}
              {onSelectMediaSource && mediaSources && mediaSources.length > 1 && (
                <TouchableOpacity
                  style={[styles.modePill, activeMenu === 'version' && styles.modePillActive]}
                  onPress={() => {
                    toggleMenu('version');
                    resetHideTimer();
                  }}
                  activeOpacity={0.8}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <MaterialCommunityIcons
                    name="layers-triple-outline"
                    size={16}
                    color={activeMenu === 'version' ? '#93C5FD' : '#C5C9D3'}
                  />
                  <Text style={[styles.versionBtnText, activeMenu === 'version' && { color: '#93C5FD' }]}>
                    版本 ({mediaSources.length})
                  </Text>
                </TouchableOpacity>
              )}

              {/* Audio track toggle button */}
              {onSelectAudioTrack && (
                <TouchableOpacity
                  style={[
                    styles.modePill,
                    selectedAudioTrackIndex !== undefined &&
                      selectedAudioTrackIndex >= 0 &&
                      styles.modePillActive,
                  ]}
                  onPress={() => {
                    toggleMenu('audio');
                    resetHideTimer();
                  }}
                  activeOpacity={0.8}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <MaterialCommunityIcons
                    name="waveform"
                    size={16}
                    color={
                      selectedAudioTrackIndex !== undefined && selectedAudioTrackIndex >= 0
                        ? '#93c5fd'
                        : '#c5c9d3'
                    }
                  />
                </TouchableOpacity>
              )}

              {/* Subtitle toggle button */}
              {onSelectSubtitle && (
                <TouchableOpacity
                  style={[
                    styles.modePill,
                    ((selectedSubtitleIndex !== undefined && selectedSubtitleIndex >= 0) ||
                      selectedSecondarySubtitleIndex >= 0) &&
                      styles.modePillActive,
                  ]}
                  onPress={() => {
                    toggleMenu('subtitle');
                    resetHideTimer();
                  }}
                  activeOpacity={0.8}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <MaterialCommunityIcons
                    name="subtitles-outline"
                    size={16}
                    color={
                      (selectedSubtitleIndex !== undefined && selectedSubtitleIndex >= 0) ||
                      selectedSecondarySubtitleIndex >= 0
                        ? '#93c5fd'
                        : '#c5c9d3'
                    }
                  />
                  {selectedSecondarySubtitleIndex >= 0 && (
                    <Text style={styles.dualBadgeMini}>双语</Text>
                  )}
                </TouchableOpacity>
              )}

              {/* Screen Lock toggle */}
              {onToggleLock && (
                <TouchableOpacity
                  style={styles.modePill}
                  onPress={onToggleLock}
                  activeOpacity={0.8}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <MaterialCommunityIcons
                    name="lock-open-outline"
                    size={16}
                    color="#c5c9d3"
                  />
                </TouchableOpacity>
              )}

              {/* More Settings Drawer Toggle */}
              <TouchableOpacity
                style={[
                  styles.modePill,
                  (activeMenu === 'more' ||
                    sleepOption !== null ||
                    isMirrored ||
                    isAudioOnly) &&
                    styles.modePillActive,
                ]}
                onPress={() => {
                  toggleMenu('more');
                  resetHideTimer();
                }}
                activeOpacity={0.8}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                accessibilityLabel="更多播放设置"
              >
                <MaterialCommunityIcons
                  name="dots-horizontal"
                  size={16}
                  color={activeMenu === 'more' ? '#93C5FD' : '#E5E7EB'}
                />
              </TouchableOpacity>
            </View>
          </View>

          {/* Subtitle selection popup / landscape side sheet */}
          {activeMenu === 'subtitle' && (
            <SubtitleMenuPanel
              isLandscapeDrawer={isLandscapeDrawer}
              insets={insets}
              subtitles={subtitles}
              selectedSubtitleIndex={selectedSubtitleIndex}
              onSelectSubtitle={onSelectSubtitle}
              selectedSecondarySubtitleIndex={selectedSecondarySubtitleIndex}
              secondarySubtitleLabel={secondarySubtitleLabel}
              onSelectSecondarySubtitle={onSelectSecondarySubtitle}
              onImportLocalSecondarySubtitle={onImportLocalSecondarySubtitle}
              subtitleDelay={subtitleDelay}
              onAdjustSubtitleDelay={onAdjustSubtitleDelay}
              onSetSubtitleDelay={onSetSubtitleDelay}
              onOpenOnlineSubtitles={onOpenOnlineSubtitles}
              onImportLocalSubtitle={onImportLocalSubtitle}
              onClose={() => setActiveMenu(null)}
              resetHideTimer={resetHideTimer}
            />
          )}

          {/* Media Version Selector Menu */}
          {activeMenu === 'version' && mediaSources && mediaSources.length > 1 && (
            <VersionMenuPanel
              isLandscapeDrawer={isLandscapeDrawer}
              insets={insets}
              mediaSources={mediaSources}
              activeMediaSourceId={activeMediaSourceId}
              onSelectMediaSource={onSelectMediaSource}
              onClose={() => setActiveMenu(null)}
              resetHideTimer={resetHideTimer}
            />
          )}

          {/* Audio Track & Sound Effect Menu */}
          {activeMenu === 'audio' && (
            <AudioMenuPanel
              isLandscapeDrawer={isLandscapeDrawer}
              insets={insets}
              audioTracks={audioTracks}
              selectedAudioTrackIndex={selectedAudioTrackIndex}
              onSelectAudioTrack={onSelectAudioTrack}
              onClose={() => setActiveMenu(null)}
              resetHideTimer={resetHideTimer}
            />
          )}

          {/* Sleep Timer Menu */}
          {activeMenu === 'sleep' && (
            <SleepMenuPanel
              isLandscapeDrawer={isLandscapeDrawer}
              insets={insets}
              onClose={() => setActiveMenu(null)}
              resetHideTimer={resetHideTimer}
            />
          )}

          {/* Quality Preset Menu */}
          {activeMenu === 'quality' && onSelectQualityPreset && (
            <QualityMenuPanel
              isLandscapeDrawer={isLandscapeDrawer}
              insets={insets}
              streamMode={streamMode}
              currentQualityPreset={currentQualityPreset}
              onSelectQualityPreset={onSelectQualityPreset}
              onClose={() => setActiveMenu(null)}
              resetHideTimer={resetHideTimer}
            />
          )}

          {/* More Controls Menu — Landscape: Right Side Drawer; Portrait: Bottom Sheet */}
          {activeMenu === 'more' && (
            <MoreControlsDrawer
              insets={insets}
              streamMode={streamMode}
              currentQualityPreset={currentQualityPreset}
              onSelectQualityPreset={onSelectQualityPreset}
              onToggleStreamMode={onToggleStreamMode}
              resizeMode={resizeMode}
              onToggleResizeMode={onToggleResizeMode}
              isMirrored={isMirrored}
              onToggleMirror={onToggleMirror}
              isPortrait={isPortrait}
              onToggleOrientation={onToggleOrientation}
              onEnterInAppPiP={onEnterInAppPiP}
              onEnterPictureInPicture={onEnterPictureInPicture}
              repeatMode={repeatMode}
              onToggleRepeatMode={onToggleRepeatMode}
              sleepOption={sleepOption}
              sleepRemainingSecs={sleepRemainingSecs}
              isAudioOnly={isAudioOnly}
              onToggleAudioOnly={onToggleAudioOnly}
              bookmarks={bookmarks}
              onOpenBookmarks={onOpenBookmarks}
              onOpenExternalPlayer={onOpenExternalPlayer}
              onToggleStats={onToggleStats}
              onOpenQualityMenu={() => setActiveMenu('quality')}
              onOpenSleepMenu={() => setActiveMenu('sleep')}
              onClose={() => setActiveMenu(null)}
              resetHideTimer={resetHideTimer}
            />
          )}

          {/* Episode Drawer Modal Sheet */}
          {activeMenu === 'episode' && seriesEpisodes && (
            <EpisodeDrawerPanel
              insets={insets}
              seriesEpisodes={seriesEpisodes}
              currentEpisodeId={currentEpisodeId}
              onSelectEpisode={onSelectEpisode}
              onClose={() => setActiveMenu(null)}
              resetHideTimer={resetHideTimer}
            />
          )}
            </>
          )}

          {/* Unified Bottom Bar: Seekbar + Single Compact Control Row */}
          <View
            style={[
              styles.bottomBar,
              {
                paddingBottom: Math.max(insets.bottom, 16),
                paddingLeft: Math.max(insets.left, 16),
                paddingRight: Math.max(insets.right, 16),
              },
            ]}
            pointerEvents={isSwipeSeekHudOnly ? 'none' : 'box-none'}
          >
            {/* Quick Skip Intro & Outro Action Buttons */}
            {showFullControls && isSeries && !isBuffering && (
              <View style={styles.skipActionsRow} pointerEvents="box-none">
                {currentTime < (skipIntroSeconds || 90) && (skipIntroSeconds || 90) > 0 && onSkipIntro && (
                  <TouchableOpacity
                    style={styles.skipPromptBtn}
                    onPress={onSkipIntro}
                    activeOpacity={0.8}
                  >
                    <MaterialCommunityIcons name="fast-forward" size={15} color="#FFFFFF" />
                    <Text style={styles.skipPromptText}>跳过片头</Text>
                  </TouchableOpacity>
                )}

                {duration > 0 &&
                  currentTime >= duration - (skipOutroSeconds || 120) &&
                  hasNextEpisode &&
                  onSkipOutro && (
                    <TouchableOpacity
                      style={styles.skipPromptBtn}
                      onPress={onSkipOutro}
                      activeOpacity={0.8}
                    >
                      <MaterialCommunityIcons name="skip-next" size={15} color="#FFFFFF" />
                      <Text style={styles.skipPromptText}>跳过片尾 · 下一集</Text>
                    </TouchableOpacity>
                  )}
              </View>
            )}

            {/* Unified Progress Bar (Shared by controls, scrubbing, and swipe-seek HUD) */}
            <View
              style={styles.seekBarTouch}
              pointerEvents={isSwipeSeekHudOnly ? 'none' : 'box-only'}
              onLayout={handleBarLayout}
              {...(isSwipeSeekHudOnly ? {} : seekPanResponder.panHandlers)}
            >
              <View
                style={[styles.seekBarTrack, isDraggingProgress && styles.seekBarTrackActive]}
                pointerEvents="none"
              >
                {/* Timeline Bookmarks Markers */}
                {bookmarks.length > 0 && duration > 0 && bookmarks.map((bm) => {
                  const leftPct = Math.max(0, Math.min(100, (bm.timeSeconds / duration) * 100));
                  return (
                    <View
                      key={bm.id}
                      style={[
                        styles.seekBarBookmarkMarker,
                        { left: `${leftPct}%` },
                      ]}
                      pointerEvents="none"
                    />
                  );
                })}

                {/* Buffered Progress Fill */}
                {bufferedPercent > 0 && (
                  <View
                    style={[styles.seekBarBuffered, { width: `${bufferedPercent}%` }]}
                    pointerEvents="none"
                  />
                )}

                <View
                  style={[styles.seekBarFill, { width: `${progressPercent}%` }]}
                  pointerEvents="none"
                />
                <View
                  style={[
                    styles.seekBarThumb,
                    isDraggingProgress && styles.seekBarThumbActive,
                    { left: `${progressPercent}%` },
                  ]}
                  pointerEvents="none"
                />
              </View>
            </View>

            {/* Fixed-Height Single Bottom Row (Playback buttons integrated inline so bar stays at bottom) */}
            <View style={styles.bottomRow}>
              <View style={styles.bottomLeftControls}>
                {showFullControls && (
                  <View style={styles.bottomPlaybackControls}>
                    {!isPortrait && isSeries && (
                      <TouchableOpacity
                        style={[
                          styles.bottomControlBtn,
                          !hasPreviousEpisode && styles.bottomControlBtnDisabled,
                        ]}
                        onPress={() => {
                          if (hasPreviousEpisode && onPlayPreviousEpisode) {
                            resetHideTimer();
                            onPlayPreviousEpisode();
                          }
                        }}
                        disabled={!hasPreviousEpisode}
                        activeOpacity={0.7}
                        hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                      >
                        <MaterialCommunityIcons
                          name="skip-previous"
                          size={20}
                          color={hasPreviousEpisode ? '#F3F4F6' : 'rgba(243, 244, 246, 0.25)'}
                        />
                      </TouchableOpacity>
                    )}

                    {!isPortrait && (
                      <TouchableOpacity
                        style={styles.bottomControlBtn}
                        onPress={() => {
                          resetHideTimer();
                          onSeekRelative(-seekSeconds);
                        }}
                        activeOpacity={0.7}
                        hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                      >
                        <MaterialCommunityIcons name={rewindIconName} size={20} color="#F3F4F6" />
                      </TouchableOpacity>
                    )}

                    <TouchableOpacity
                      style={styles.bottomPlayBtn}
                      onPress={() => {
                        resetHideTimer();
                        onTogglePlay();
                      }}
                      activeOpacity={0.75}
                      hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                    >
                      <MaterialCommunityIcons
                        name={isPlaying ? 'pause' : 'play'}
                        size={24}
                        color="#F3F4F6"
                      />
                    </TouchableOpacity>

                    {!isPortrait && (
                      <TouchableOpacity
                        style={styles.bottomControlBtn}
                        onPress={() => {
                          resetHideTimer();
                          onSeekRelative(seekSeconds);
                        }}
                        activeOpacity={0.7}
                        hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                      >
                        <MaterialCommunityIcons name={forwardIconName} size={20} color="#F3F4F6" />
                      </TouchableOpacity>
                    )}

                    {!isPortrait && isSeries && (
                      <TouchableOpacity
                        style={[
                          styles.bottomControlBtn,
                          !hasNextEpisode && styles.bottomControlBtnDisabled,
                        ]}
                        onPress={() => {
                          if (hasNextEpisode && onPlayNextEpisode) {
                            resetHideTimer();
                            onPlayNextEpisode();
                          }
                        }}
                        disabled={!hasNextEpisode}
                        activeOpacity={0.7}
                        hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                      >
                        <MaterialCommunityIcons
                          name="skip-next"
                          size={20}
                          color={hasNextEpisode ? '#F3F4F6' : 'rgba(243, 244, 246, 0.25)'}
                        />
                      </TouchableOpacity>
                    )}
                  </View>
                )}

                {progressTimeRowNode}
              </View>

              {showFullControls && (
                <View style={styles.bottomRightActions}>
                  {/* Quick next episode pill button in portrait (landscape uses inline skip-next icon) */}
                  {isPortrait && isSeries && hasNextEpisode && onPlayNextEpisode && (
                    <TouchableOpacity
                      style={styles.bottomNextEpBtn}
                      onPress={() => {
                        resetHideTimer();
                        onPlayNextEpisode();
                      }}
                      activeOpacity={0.8}
                      hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
                    >
                      <MaterialCommunityIcons name="skip-next" size={14} color="#FFFFFF" />
                      <Text style={styles.bottomNextEpText}>下一集</Text>
                    </TouchableOpacity>
                  )}

                  {/* Episodes drawer pill button in bottom bar */}
                  {seriesEpisodes && seriesEpisodes.length > 1 && onSelectEpisode && (
                    <TouchableOpacity
                      style={styles.bottomEpisodeBtn}
                      onPress={() => {
                        toggleMenu('episode');
                        resetHideTimer();
                      }}
                      activeOpacity={0.8}
                      hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
                    >
                      <MaterialCommunityIcons name="format-list-numbered" size={14} color="#FFFFFF" />
                      <Text style={styles.bottomNextEpText}>选集</Text>
                    </TouchableOpacity>
                  )}

                  {/* Speed selector */}
                  <TouchableOpacity
                    style={styles.speedBtn}
                    onPress={() => {
                      toggleMenu('speed');
                      resetHideTimer();
                    }}
                  >
                    <Text style={styles.speedBtnText}>{playbackRate}x</Text>
                  </TouchableOpacity>

                  {/* Fullscreen toggle */}
                  <TouchableOpacity
                    style={styles.bottomPlayBtn}
                    onPress={() => {
                      resetHideTimer();
                      onToggleFullScreen();
                    }}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <MaterialCommunityIcons
                      name={isFullScreen ? 'fullscreen-exit' : 'fullscreen'}
                      size={22}
                      color="#F3F4F6"
                    />
                  </TouchableOpacity>
                </View>
              )}
            </View>

            {/* Speed selection popup */}
            {showFullControls && activeMenu === 'speed' && (
              <View style={[styles.speedMenu, { bottom: Math.max(insets.bottom, 16) + 68 }]}>
                {/* Header row: Title + Current Speed indicator + Reset button */}
                <View style={styles.speedMenuHeader}>
                  <View style={styles.speedMenuTitleRow}>
                    <MaterialCommunityIcons name="speedometer" size={16} color={colors.primary} />
                    <Text style={styles.speedMenuTitle}>倍速播放</Text>
                    <View style={styles.speedCurrentBadge}>
                      <Text style={styles.speedCurrentBadgeText}>
                        {Number(playbackRate.toFixed(2))}x
                      </Text>
                    </View>
                  </View>
                  {playbackRate !== 1.0 && (
                    <TouchableOpacity
                      style={styles.speedResetBtn}
                      onPress={() => {
                        onSelectRate(1.0);
                        resetHideTimer();
                      }}
                      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                    >
                      <Text style={styles.speedResetText}>复位 1.0x</Text>
                    </TouchableOpacity>
                  )}
                </View>

                {/* Fine-pitch Stepper Row */}
                <View style={styles.speedStepperRow}>
                  <TouchableOpacity
                    style={[styles.speedStepperBtn, playbackRate <= 0.2 && styles.speedStepperBtnDisabled]}
                    disabled={playbackRate <= 0.2}
                    onPress={() => {
                      const next = Math.max(0.2, Math.round((playbackRate - 0.1) * 10) / 10);
                      onSelectRate(next);
                      resetHideTimer();
                    }}
                    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  >
                    <MaterialCommunityIcons
                      name="minus"
                      size={16}
                      color={playbackRate <= 0.2 ? '#4B5563' : '#F3F4F6'}
                    />
                    <Text
                      style={[
                        styles.speedStepperBtnText,
                        playbackRate <= 0.2 && styles.speedStepperBtnTextDisabled,
                      ]}
                    >
                      -0.1x
                    </Text>
                  </TouchableOpacity>

                  <Text style={styles.speedStepperCenterLabel}>微调步进 ±0.1x</Text>

                  <TouchableOpacity
                    style={[styles.speedStepperBtn, playbackRate >= 4.0 && styles.speedStepperBtnDisabled]}
                    disabled={playbackRate >= 4.0}
                    onPress={() => {
                      const next = Math.min(4.0, Math.round((playbackRate + 0.1) * 10) / 10);
                      onSelectRate(next);
                      resetHideTimer();
                    }}
                    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  >
                    <Text
                      style={[
                        styles.speedStepperBtnText,
                        playbackRate >= 4.0 && styles.speedStepperBtnTextDisabled,
                      ]}
                    >
                      +0.1x
                    </Text>
                    <MaterialCommunityIcons
                      name="plus"
                      size={16}
                      color={playbackRate >= 4.0 ? '#4B5563' : '#F3F4F6'}
                    />
                  </TouchableOpacity>
                </View>

                {/* Preset Rates Grid */}
                <View style={styles.speedPresetsRow}>
                  {rates.map((r) => (
                    <TouchableOpacity
                      key={r}
                      style={[
                        styles.speedMenuItem,
                        playbackRate === r && styles.speedMenuItemActive,
                      ]}
                      onPress={() => {
                        onSelectRate(r);
                        setActiveMenu(null);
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
              </View>
            )}
          </View>
        </Animated.View>
      )}

      {/* Screen Lock Floating Unlock Button */}
      {isLocked && showUnlockBtn && (
        <Animated.View
          style={[
            styles.lockedOverlay,
            {
              opacity: unlockOpacity,
              left: Math.max(insets.left, 24),
              top: '45%',
            },
          ]}
          pointerEvents="box-none"
        >
          <TouchableOpacity
            style={styles.lockedUnlockBtn}
            onPress={onToggleLock}
            activeOpacity={0.8}
          >
            <MaterialCommunityIcons name="lock" size={24} color="#FBBF24" />
            <Text style={styles.lockedUnlockText}>点击解锁</Text>
          </TouchableOpacity>
        </Animated.View>
      )}
    </View>
  );
});

PlayerControls.displayName = 'PlayerControls';

