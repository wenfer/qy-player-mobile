import React, { useState, useEffect, useRef, useCallback, useImperativeHandle, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Animated,
  ActivityIndicator,
  LayoutChangeEvent,
  ScrollView,
  PanResponder,
} from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { PlaybackStreamMode } from '../../services/playback/video-playback-service';
import { colors } from '../../theme';
import { SubtitleTrackOption } from '../../services/playback/subtitle-helper';
import { ScrubPreviewResult } from '../../services/playback/trickplay-helper';
import {
  useSubtitleSettingsStore,
  SubtitleFontSize,
  SubtitleBottomPadding,
  SubtitleOpacity,
} from '../../services/storage/subtitle-settings';
import {
  AudioTrackOption,
  formatAudioCodec,
  formatAudioChannels,
} from '../../services/playback/audio-helper';
import {
  useDanmakuSettingsStore,
} from '../../services/danmaku/danmaku-service';
import { DanmakuDisplayArea } from '../../services/danmaku/danmaku-types';
import { useAudioSettingsStore } from '../../services/storage/audio-settings';
import { useSleepTimer, SLEEP_TIMER_PRESETS } from '../../services/storage/sleep-timer-store';
import { useGestureSettingsStore } from '../../services/storage/gesture-settings';
import { JellyfinItem, JellyfinMediaSource } from '../../services/api/jellyfin-client';
import { UnifiedMediaItem } from '../../services/media-source/types';
import { ChapterOption } from '../../services/playback/chapter-helper';
import { ChapterDrawer } from './ChapterDrawer';
import { PlaybackBookmark } from '../../services/storage/bookmark-store';
import {
  extractSourceSpecs,
  formatSourceLabel,
} from '../../services/playback/media-spec-helper';
import { formatBytes } from '../../services/storage/download-store';
import {
  ABRepeatState,
  formatABTime,
  calculateABPercent,
} from '../../services/playback/ab-repeat-helper';
import {
  VideoFilterMode,
  VIDEO_FILTER_OPTIONS,
} from '../../services/playback/video-filter-helper';

import {
  QualityPreset,
  QUALITY_PRESETS,
} from '../../services/playback/quality-preset-helper';

export type { SubtitleTrackOption, AudioTrackOption, ChapterOption, ABRepeatState, VideoFilterMode, QualityPreset };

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
  resizeMode: 'contain' | 'cover' | 'stretch';
  repeatMode?: 'off' | 'one' | 'all';
  onToggleRepeatMode?: () => void;
  isMirrored?: boolean;
  onToggleMirror?: () => void;
  isPortrait?: boolean;
  onToggleOrientation?: () => void;
  onToggleStats?: () => void;
  onShowKeyboardShortcuts?: () => void;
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

  // A-B Repeat Looper
  abRepeatState?: ABRepeatState;
  onSetPointA?: () => void;
  onSetPointB?: () => void;
  onClearABRepeat?: () => void;
  onAdjustPointA?: (delta: number) => void;
  onAdjustPointB?: (delta: number) => void;

  // Video Filter / Equalizer
  activeFilterMode?: VideoFilterMode;
  onSelectFilterMode?: (mode: VideoFilterMode) => void;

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
  onCast?: () => void;
  onOpenExternalPlayer?: () => void;
  onOpenShareCard?: () => void;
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
  onShowKeyboardShortcuts,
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
  abRepeatState,
  onSetPointA,
  onSetPointB,
  onClearABRepeat,
  onAdjustPointA,
  onAdjustPointB,
  activeFilterMode = 'normal',
  onSelectFilterMode,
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
  onCast,
  onOpenExternalPlayer,
  onOpenShareCard,
  bookmarks = [],
  onOpenBookmarks,
  mediaSources,
  activeMediaSourceId,
  onSelectMediaSource,
  isAudioOnly = false,
  onToggleAudioOnly,
  onBack,
}, ref) => {
  const insets = useSafeAreaInsets();
  const [visible, setVisible] = useState(true);
  const [showSpeedMenu, setShowSpeedMenu] = useState(false);
  const [showSubtitleMenu, setShowSubtitleMenu] = useState(false);
  const [subtitleTab, setSubtitleTab] = useState<'tracks' | 'style'>('tracks');
  const [showAudioMenu, setShowAudioMenu] = useState(false);
  const [showDanmakuMenu, setShowDanmakuMenu] = useState(false);
  const [showSleepMenu, setShowSleepMenu] = useState(false);
  const [showEpisodeMenu, setShowEpisodeMenu] = useState(false);
  const [showChapterDrawer, setShowChapterDrawer] = useState(false);
  const [showFilterMenu, setShowFilterMenu] = useState(false);
  const [showABBar, setShowABBar] = useState(false);
  const [showVersionMenu, setShowVersionMenu] = useState(false);
  const [showQualityMenu, setShowQualityMenu] = useState(false);
  const [showMoreDrawer, setShowMoreDrawer] = useState(false);

  const {
    fontSize: subtitleFontSize,
    bottomPadding: subtitleBottomPadding,
    opacity: subtitleOpacity,
    subtitlesFollowVideo,
    setFontSize: setSubtitleFontSize,
    setBottomPadding: setSubtitleBottomPadding,
    setOpacity: setSubtitleOpacity,
    setSubtitlesFollowVideo,
    resetAppearance: resetSubtitleAppearance,
  } = useSubtitleSettingsStore();

  const {
    option: sleepOption,
    setTimer: setSleepTimer,
    remainingSeconds: sleepRemainingSecs,
  } = useSleepTimer();

  const {
    enabled: danmakuEnabled,
    opacity: danmakuOpacity,
    fontSize: danmakuFontSize,
    displayArea: danmakuArea,
    blockTopBottom,
    timeOffset: danmakuTimeOffset,
    setEnabled: setDanmakuEnabled,
    setOpacity: setDanmakuOpacity,
    setFontSize: setDanmakuFontSize,
    setDisplayArea: setDanmakuDisplayArea,
    setBlockTopBottom,
    setTimeOffset: setDanmakuTimeOffset,
    adjustTimeOffset: adjustDanmakuTimeOffset,
  } = useDanmakuSettingsStore();

  const {
    audioBoost,
    nightMode,
    dialogueBoost,
    spatialAudio,
    bassBoost,
    audioPassThrough,
    audioDelay,
    setAudioBoost,
    setNightMode,
    setDialogueBoost,
    setSpatialAudio,
    setBassBoost,
    setAudioPassThrough,
    setAudioDelay,
  } = useAudioSettingsStore();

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
  const [seekBarWidth, setSeekBarWidth] = useState(0);

  // Screen lock UI states
  const [showUnlockBtn, setShowUnlockBtn] = useState(true);
  const [unlockOpacity] = useState(() => new Animated.Value(1));
  const unlockTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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
      if (isPlaying) {
        Animated.timing(controlsOpacity, {
          toValue: 0,
          duration: 300,
          useNativeDriver: true,
        }).start(() => {
          setVisible(false);
          setShowSpeedMenu(false);
          setShowSubtitleMenu(false);
          setShowAudioMenu(false);
          setShowMoreDrawer(false);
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
        }).start(() => setShowUnlockBtn(false));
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
      Animated.timing(controlsOpacity, {
        toValue: 0,
        duration: 250,
        useNativeDriver: true,
      }).start(() => {
        setVisible(false);
        setShowSpeedMenu(false);
        setShowSubtitleMenu(false);
        setShowAudioMenu(false);
        setShowDanmakuMenu(false);
        setShowVersionMenu(false);
        setShowQualityMenu(false);
        setShowEpisodeMenu(false);
        setShowChapterDrawer(false);
        setShowFilterMenu(false);
        setShowMoreDrawer(false);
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
  }, [controlsOpacity, isLocked, resetHideTimer, resetUnlockTimer, showUnlockBtn, unlockOpacity, visible]);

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
        setShowAudioMenu(false);
        setShowDanmakuMenu(false);
        setShowVersionMenu(false);
        setShowQualityMenu(false);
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
          resetHideTimerRef.current();
          const w = seekBarWidthRef.current;
          const dur = durationRef.current;
          if (w <= 0 || dur <= 0) return;
          const ratio = Math.max(0, Math.min(1, e.nativeEvent.locationX / w));
          scrubStartRatioRef.current = ratio;
          setScrubTime(ratio * dur);
        },
        onPanResponderMove: (_e, gestureState) => {
          resetHideTimerRef.current();
          const w = seekBarWidthRef.current;
          const dur = durationRef.current;
          if (w <= 0 || dur <= 0) return;
          const deltaRatio = gestureState.dx / w;
          const nextRatio = Math.max(0, Math.min(1, scrubStartRatioRef.current + deltaRatio));
          setScrubTime(nextRatio * dur);
        },
        onPanResponderRelease: (_e, gestureState) => {
          resetHideTimerRef.current();
          const w = seekBarWidthRef.current;
          const dur = durationRef.current;
          if (w > 0 && dur > 0) {
            const deltaRatio = gestureState.dx / w;
            const finalRatio = Math.max(0, Math.min(1, scrubStartRatioRef.current + deltaRatio));
            onSeekRef.current(finalRatio * dur);
          }
          setScrubTime(null);
        },
        onPanResponderTerminate: () => {
          setScrubTime(null);
        },
      }),
    []
  );

  const activeTimeForBar = scrubTime !== null ? scrubTime : currentTime;
  const progressPercent = duration > 0 ? Math.min(100, Math.max(0, (activeTimeForBar / duration) * 100)) : 0;
  const abHighlight = calculateABPercent(abRepeatState?.pointA ?? null, abRepeatState?.pointB ?? null, duration);

  const scrubPreview = useMemo(() => {
    if (scrubTime === null || !onResolveScrubPreview) return null;
    return onResolveScrubPreview(scrubTime);
  }, [scrubTime, onResolveScrubPreview]);

  const seekHudPreview = useMemo(() => {
    if (!seekHud || !onResolveScrubPreview) return null;
    return onResolveScrubPreview(seekHud.targetTime);
  }, [seekHud, onResolveScrubPreview]);

  const handleBarLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    setSeekBarWidth(w);
    seekBarWidthRef.current = w;
  };

  const rates = [0.5, 0.75, 1.0, 1.25, 1.5, 2.0, 2.5, 3.0];

  const isLandscapeDrawer = !isPortrait;
  const getRightMenuContainerStyle = (popoverPos: {
    top?: number;
    bottom?: number;
    right?: number;
    width?: number;
    maxHeight?: number;
  }) =>
    isLandscapeDrawer
      ? [
          styles.moreDrawer,
          {
            top: 0,
            bottom: 0,
            right: 0,
            paddingTop: Math.max(insets.top, 16),
            paddingBottom: Math.max(insets.bottom, 16),
            paddingRight: Math.max(insets.right, 16),
          },
        ]
      : [styles.subtitleMenu, popoverPos];

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {/* HUD Floating Overlays (Always visible even if controls are hidden) */}
      {/* 1. Brightness HUD (Left side) */}
      {brightnessHud !== null && brightnessHud !== undefined && (
        <View
          pointerEvents="none"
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
          pointerEvents="none"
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
        <View style={styles.seekHudBox} pointerEvents="none">
          {seekHudPreview?.mode === 'trickplay' && seekHudPreview.trickplayCrop ? (
            <View
              style={[
                styles.seekHudThumbWrap,
                {
                  width: seekHudPreview.trickplayCrop.previewWidth,
                  height: seekHudPreview.trickplayCrop.previewHeight,
                },
              ]}
            >
              <Image
                source={{ uri: seekHudPreview.trickplayCrop.sheetUrl }}
                style={{
                  width: seekHudPreview.trickplayCrop.spriteSheetWidth,
                  height: seekHudPreview.trickplayCrop.spriteSheetHeight,
                  marginLeft: seekHudPreview.trickplayCrop.offsetX,
                  marginTop: seekHudPreview.trickplayCrop.offsetY,
                }}
                contentFit="fill"
              />
            </View>
          ) : seekHudPreview?.imageUrl ? (
            <View style={styles.seekHudThumbWrap}>
              <Image
                source={{ uri: seekHudPreview.imageUrl }}
                style={styles.seekHudThumbImage}
                contentFit="cover"
              />
            </View>
          ) : (
            <MaterialCommunityIcons
              name={seekHud.delta >= 0 ? 'fast-forward' : 'rewind'}
              size={30}
              color={colors.primary}
            />
          )}
          <Text style={styles.seekHudTarget}>
            <Text style={styles.seekHudTargetCurrent}>
              {formatTime(seekHud.targetTime)}
            </Text>
            {' / '}
            <Text style={styles.seekHudTargetTotal}>
              {formatTime(duration)}
            </Text>
          </Text>
          {seekHudPreview?.chapterName ? (
            <Text style={styles.seekHudChapterText} numberOfLines={1}>
              {seekHudPreview.chapterName}
            </Text>
          ) : null}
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
        <View style={styles.fastForwardHud} pointerEvents="none">
          <MaterialCommunityIcons name="play-speed" size={22} color="#FBBF24" />
          <Text style={styles.fastForwardText}>2.0x 快进</Text>
        </View>
      )}

      {/* Controls Container */}
      {visible && !isLocked && (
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
              {/* Strategy Badge (HDR, Dolby Vision, SDR etc.) */}
              {strategyBadge ? (
                <View style={styles.strategyPill}>
                  <Text style={styles.strategyPillText}>{strategyBadge}</Text>
                </View>
              ) : null}

              {/* Multi-version switcher button */}
              {onSelectMediaSource && mediaSources && mediaSources.length > 1 && (
                <TouchableOpacity
                  style={[styles.modePill, showVersionMenu && styles.modePillActive]}
                  onPress={() => {
                    setShowVersionMenu((prev) => !prev);
                    setShowAudioMenu(false);
                    setShowSubtitleMenu(false);
                    setShowDanmakuMenu(false);
                    setShowSleepMenu(false);
                    setShowSpeedMenu(false);
                    setShowEpisodeMenu(false);
                    setShowMoreDrawer(false);
                    resetHideTimer();
                  }}
                  activeOpacity={0.8}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <MaterialCommunityIcons
                    name="layers-triple-outline"
                    size={16}
                    color={showVersionMenu ? '#93C5FD' : '#C5C9D3'}
                  />
                  <Text style={[styles.versionBtnText, showVersionMenu && { color: '#93C5FD' }]}>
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
                    setShowAudioMenu((prev) => !prev);
                    setShowSubtitleMenu(false);
                    setShowDanmakuMenu(false);
                    setShowSleepMenu(false);
                    setShowSpeedMenu(false);
                    setShowEpisodeMenu(false);
                    setShowMoreDrawer(false);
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
                    setShowSubtitleMenu((prev) => !prev);
                    setShowAudioMenu(false);
                    setShowDanmakuMenu(false);
                    setShowSleepMenu(false);
                    setShowSpeedMenu(false);
                    setShowEpisodeMenu(false);
                    setShowMoreDrawer(false);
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

              {/* Danmaku toggle and settings button */}
              <TouchableOpacity
                style={[
                  styles.modePill,
                  danmakuEnabled && styles.modePillActive,
                ]}
                onPress={() => {
                  setShowDanmakuMenu((prev) => !prev);
                  setShowSubtitleMenu(false);
                  setShowAudioMenu(false);
                  setShowSleepMenu(false);
                  setShowSpeedMenu(false);
                  setShowEpisodeMenu(false);
                  setShowMoreDrawer(false);
                  resetHideTimer();
                }}
                activeOpacity={0.8}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <MaterialCommunityIcons
                  name={danmakuEnabled ? 'comment-text-multiple' : 'comment-text-multiple-outline'}
                  size={16}
                  color={danmakuEnabled ? '#93c5fd' : '#c5c9d3'}
                />
              </TouchableOpacity>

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
                  (showMoreDrawer ||
                    sleepOption !== null ||
                    activeFilterMode !== 'normal' ||
                    isMirrored ||
                    isAudioOnly ||
                    abRepeatState?.isActive) &&
                    styles.modePillActive,
                ]}
                onPress={() => {
                  setShowMoreDrawer((prev) => !prev);
                  setShowVersionMenu(false);
                  setShowAudioMenu(false);
                  setShowSubtitleMenu(false);
                  setShowDanmakuMenu(false);
                  setShowSleepMenu(false);
                  setShowFilterMenu(false);
                  setShowQualityMenu(false);
                  setShowSpeedMenu(false);
                  setShowEpisodeMenu(false);
                  resetHideTimer();
                }}
                activeOpacity={0.8}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                accessibilityLabel="更多播放设置"
              >
                <MaterialCommunityIcons
                  name="dots-horizontal"
                  size={17}
                  color={showMoreDrawer ? '#93C5FD' : '#E5E7EB'}
                />
              </TouchableOpacity>
            </View>
          </View>

          {/* Subtitle selection popup / landscape side sheet */}
          {showSubtitleMenu && (
            <View
              style={getRightMenuContainerStyle({
                top: Math.max(insets.top, 16) + 48,
                right: Math.max(insets.right, 16),
                width: 265,
                maxHeight: 340,
              })}
            >
              {isLandscapeDrawer && (
                <View style={styles.episodeDrawerHeader}>
                  <View style={styles.episodeDrawerTitleRow}>
                    <MaterialCommunityIcons name="subtitles-outline" size={18} color="#93C5FD" />
                    <Text style={styles.episodeDrawerTitle}>字幕与外观</Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => {
                      setShowSubtitleMenu(false);
                      resetHideTimer();
                    }}
                    activeOpacity={0.7}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  >
                    <MaterialCommunityIcons name="close" size={20} color="#9CA3AF" />
                  </TouchableOpacity>
                </View>
              )}

              {/* Menu Tabs: Tracks vs Appearance */}
              <View style={styles.menuTabRow}>
                <TouchableOpacity
                  style={[styles.menuTabBtn, subtitleTab === 'tracks' && styles.menuTabBtnActive]}
                  onPress={() => {
                    setSubtitleTab('tracks');
                    resetHideTimer();
                  }}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.menuTabBtnText, subtitleTab === 'tracks' && styles.menuTabBtnTextActive]}>
                    轨道选择
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.menuTabBtn, subtitleTab === 'style' && styles.menuTabBtnActive]}
                  onPress={() => {
                    setSubtitleTab('style');
                    resetHideTimer();
                  }}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.menuTabBtnText, subtitleTab === 'style' && styles.menuTabBtnTextActive]}>
                    外观微调
                  </Text>
                </TouchableOpacity>
              </View>

              {subtitleTab === 'tracks' ? (
                <ScrollView
                  style={isLandscapeDrawer ? styles.episodeScroll : styles.popoverScroll}
                  contentContainerStyle={{ paddingVertical: 2, paddingBottom: 8 }}
                  showsVerticalScrollIndicator={false}
                >
                  <View>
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
                  </View>

                  {/* Subtitle delay calibration with reset & presets */}
                  {onAdjustSubtitleDelay && (
                    <View style={styles.delayBox}>
                      <View style={styles.delayHeaderRow}>
                        <Text style={styles.delayLabel}>时间轴同步</Text>
                        {subtitleDelay !== 0 && (
                          <TouchableOpacity
                            onPress={() => {
                              if (onSetSubtitleDelay) {
                                onSetSubtitleDelay(0);
                              } else if (onAdjustSubtitleDelay) {
                                onAdjustSubtitleDelay(-subtitleDelay);
                              }
                              resetHideTimer();
                            }}
                            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                          >
                            <Text style={styles.delayResetText}>复位 0s</Text>
                          </TouchableOpacity>
                        )}
                      </View>
                      <View style={styles.delayRow}>
                        <TouchableOpacity
                          style={styles.delayBtn}
                          onPress={() => {
                            onAdjustSubtitleDelay(-0.5);
                            resetHideTimer();
                          }}
                        >
                          <Text style={styles.delayBtnText}>-0.5s</Text>
                        </TouchableOpacity>
                        <Text style={styles.delayValueText}>
                          {subtitleDelay === 0 ? '0.0s' : `${subtitleDelay > 0 ? '+' : ''}${subtitleDelay.toFixed(1)}s`}
                        </Text>
                        <TouchableOpacity
                          style={styles.delayBtn}
                          onPress={() => {
                            onAdjustSubtitleDelay(0.5);
                            resetHideTimer();
                          }}
                        >
                          <Text style={styles.delayBtnText}>+0.5s</Text>
                        </TouchableOpacity>
                      </View>

                      {/* Quick preset chips */}
                      <View style={styles.delayPresetRow}>
                        {[-2.0, -1.0, 0.0, 1.0, 2.0].map((presetVal) => {
                          const isSel = Math.abs(subtitleDelay - presetVal) < 0.05;
                          return (
                            <TouchableOpacity
                              key={presetVal}
                              style={[
                                styles.delayPresetChip,
                                isSel && styles.delayPresetChipActive,
                              ]}
                              onPress={() => {
                                if (onSetSubtitleDelay) {
                                  onSetSubtitleDelay(presetVal);
                                } else if (onAdjustSubtitleDelay) {
                                  onAdjustSubtitleDelay(presetVal - subtitleDelay);
                                }
                                resetHideTimer();
                              }}
                              activeOpacity={0.7}
                            >
                              <Text
                                style={[
                                  styles.delayPresetChipText,
                                  isSel && styles.delayPresetChipTextActive,
                                ]}
                              >
                                {presetVal === 0 ? '0s' : `${presetVal > 0 ? '+' : ''}${presetVal}s`}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    </View>
                  )}

                  {/* Subtitle Action Buttons: Online Search & Local Import */}
                  {(onOpenOnlineSubtitles || onImportLocalSubtitle) && (
                    <View style={styles.subActionRow}>
                      {onOpenOnlineSubtitles && (
                        <TouchableOpacity
                          style={styles.onlineSubtitleSearchBtn}
                          onPress={() => {
                            setShowSubtitleMenu(false);
                            onOpenOnlineSubtitles();
                          }}
                          activeOpacity={0.8}
                        >
                          <MaterialCommunityIcons name="cloud-search-outline" size={15} color="#93C5FD" />
                          <Text style={styles.onlineSubtitleSearchText}>在线搜索</Text>
                        </TouchableOpacity>
                      )}

                      {onImportLocalSubtitle && (
                        <TouchableOpacity
                          style={styles.localSubtitleBtn}
                          onPress={() => {
                            setShowSubtitleMenu(false);
                            onImportLocalSubtitle();
                          }}
                          activeOpacity={0.8}
                        >
                          <MaterialCommunityIcons name="file-upload-outline" size={15} color="#34D399" />
                          <Text style={styles.localSubtitleBtnText}>本地导入</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  )}

                  {/* Dual Subtitle (Secondary Subtitle Track) Section */}
                  {(onSelectSecondarySubtitle || onImportLocalSecondarySubtitle) && (
                    <View style={styles.dualSubBox}>
                      <View style={styles.dualSubHeader}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                          <MaterialCommunityIcons name="subtitles" size={13} color="#FDE68A" />
                          <Text style={styles.dualSubTitle}>双语副字幕</Text>
                        </View>
                        {selectedSecondarySubtitleIndex !== undefined &&
                          selectedSecondarySubtitleIndex >= 0 &&
                          onSelectSecondarySubtitle && (
                            <TouchableOpacity
                              onPress={() => {
                                onSelectSecondarySubtitle(-1);
                                resetHideTimer();
                              }}
                              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                            >
                              <Text style={styles.delayResetText}>关闭副字幕</Text>
                            </TouchableOpacity>
                          )}
                      </View>

                      {secondarySubtitleLabel ? (
                        <Text style={styles.dualSubActiveLabel} numberOfLines={1}>
                          当前副轨: {secondarySubtitleLabel}
                        </Text>
                      ) : null}

                      <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        contentContainerStyle={styles.dualSubPillScroll}
                      >
                        {onImportLocalSecondarySubtitle && (
                          <TouchableOpacity
                            style={styles.dualSubImportPill}
                            onPress={() => {
                              setShowSubtitleMenu(false);
                              onImportLocalSecondarySubtitle();
                            }}
                            activeOpacity={0.75}
                          >
                            <MaterialCommunityIcons name="file-plus-outline" size={12} color="#FDE68A" />
                            <Text style={styles.dualSubImportPillText}>导入副字幕</Text>
                          </TouchableOpacity>
                        )}
                        {onSelectSecondarySubtitle &&
                          subtitles &&
                          subtitles
                            .filter((t) => t.streamIndex !== undefined && t.index !== selectedSubtitleIndex)
                            .map((t) => {
                              const isSecActive = selectedSecondarySubtitleIndex === t.index;
                              return (
                                <TouchableOpacity
                                  key={`sec_${t.index}`}
                                  style={[
                                    styles.dualSubTrackPill,
                                    isSecActive && styles.dualSubTrackPillActive,
                                  ]}
                                  onPress={() => {
                                    onSelectSecondarySubtitle(isSecActive ? -1 : t.index);
                                    resetHideTimer();
                                  }}
                                  activeOpacity={0.75}
                                >
                                  <Text
                                    style={[
                                      styles.dualSubTrackPillText,
                                      isSecActive && styles.dualSubTrackPillTextActive,
                                    ]}
                                    numberOfLines={1}
                                  >
                                    {t.title || t.language || `#${t.index + 1}`}
                                  </Text>
                                </TouchableOpacity>
                              );
                            })}
                      </ScrollView>
                    </View>
                  )}
                </ScrollView>
              ) : (
                <ScrollView
                  style={isLandscapeDrawer ? styles.episodeScroll : styles.popoverScroll}
                  contentContainerStyle={{ paddingVertical: 4 }}
                  showsVerticalScrollIndicator={false}
                >
                  {/* 字号微调 */}
                  <View style={styles.subAppearanceSection}>
                    <Text style={styles.subAppearanceSectionTitle}>字幕字号</Text>
                    <View style={styles.subPillGroup}>
                      {([14, 18, 22, 26] as const).map((sz: SubtitleFontSize) => {
                        const isSel = subtitleFontSize === sz;
                        const label = sz === 14 ? '小' : sz === 18 ? '中' : sz === 22 ? '大' : '特大';
                        return (
                          <TouchableOpacity
                            key={sz}
                            style={[styles.subPill, isSel && styles.subPillActive]}
                            onPress={() => {
                              setSubtitleFontSize(sz);
                              resetHideTimer();
                            }}
                            activeOpacity={0.75}
                          >
                            <Text style={[styles.subPillText, isSel && styles.subPillTextActive]}>
                              {label}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>

                  {/* 距底位置 */}
                  <View style={styles.subAppearanceSection}>
                    <Text style={styles.subAppearanceSectionTitle}>距底位置</Text>
                    <View style={styles.subPillGroup}>
                      {([12, 24, 44] as const).map((pad: SubtitleBottomPadding) => {
                        const isSel = subtitleBottomPadding === pad;
                        const label = pad === 12 ? '靠底' : pad === 24 ? '标准' : '抬高';
                        return (
                          <TouchableOpacity
                            key={pad}
                            style={[styles.subPill, isSel && styles.subPillActive]}
                            onPress={() => {
                              setSubtitleBottomPadding(pad);
                              resetHideTimer();
                            }}
                            activeOpacity={0.75}
                          >
                            <Text style={[styles.subPillText, isSel && styles.subPillTextActive]}>
                              {label}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>

                  {/* 不透明度 */}
                  <View style={styles.subAppearanceSection}>
                    <Text style={styles.subAppearanceSectionTitle}>不透明度</Text>
                    <View style={styles.subPillGroup}>
                      {([1.0, 0.85, 0.7] as const).map((op: SubtitleOpacity) => {
                        const isSel = subtitleOpacity === op;
                        const label = op === 1.0 ? '100%' : op === 0.85 ? '85%' : '70%';
                        return (
                          <TouchableOpacity
                            key={op}
                            style={[styles.subPill, isSel && styles.subPillActive]}
                            onPress={() => {
                              setSubtitleOpacity(op);
                              resetHideTimer();
                            }}
                            activeOpacity={0.75}
                          >
                            <Text style={[styles.subPillText, isSel && styles.subPillTextActive]}>
                              {label}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>

                  {/* 随画面缩放开关 */}
                  <TouchableOpacity
                    style={styles.subFollowToggle}
                    onPress={() => {
                      setSubtitlesFollowVideo(!subtitlesFollowVideo);
                      resetHideTimer();
                    }}
                    activeOpacity={0.8}
                  >
                    <Text style={styles.subFollowText}>随画面等比缩放</Text>
                    <MaterialCommunityIcons
                      name={subtitlesFollowVideo ? 'checkbox-marked-circle' : 'checkbox-blank-circle-outline'}
                      size={18}
                      color={subtitlesFollowVideo ? colors.primary : '#7a8296'}
                    />
                  </TouchableOpacity>

                  {/* 重置默认外观 */}
                  <TouchableOpacity
                    style={styles.subResetBtn}
                    onPress={() => {
                      resetSubtitleAppearance();
                      resetHideTimer();
                    }}
                    activeOpacity={0.8}
                  >
                    <MaterialCommunityIcons name="restore" size={13} color="#7a8296" />
                    <Text style={styles.subResetText}>恢复默认外观</Text>
                  </TouchableOpacity>
                </ScrollView>
              )}
            </View>
          )}

          {/* Multi-version selection popup / landscape side sheet */}
          {showVersionMenu && mediaSources && mediaSources.length > 1 && (
            <View
              style={getRightMenuContainerStyle({
                top: Math.max(insets.top, 16) + 48,
                right: Math.max(insets.right, 16),
                width: 280,
                maxHeight: 320,
              })}
            >
              <View style={isLandscapeDrawer ? styles.episodeDrawerHeader : styles.menuHeaderRow}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <MaterialCommunityIcons name="layers-triple-outline" size={17} color="#93C5FD" />
                  <Text style={isLandscapeDrawer ? styles.episodeDrawerTitle : styles.menuHeaderTitle}>切换片源版本</Text>
                </View>
                <TouchableOpacity
                  onPress={() => setShowVersionMenu(false)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <MaterialCommunityIcons name="close" size={isLandscapeDrawer ? 20 : 16} color="#8E8E93" />
                </TouchableOpacity>
              </View>

              <ScrollView
                style={isLandscapeDrawer ? styles.episodeScroll : styles.subtitleScroll}
                contentContainerStyle={{ paddingVertical: 4 }}
                showsVerticalScrollIndicator={false}
              >
                {mediaSources.map((source, index) => {
                  const isSelected = source.Id === activeMediaSourceId;
                  const label = formatSourceLabel(source, index);
                  const specs = extractSourceSpecs(source);
                  const sizeText = source.Size && source.Size > 0 ? formatBytes(source.Size) : null;

                  return (
                    <TouchableOpacity
                      key={source.Id || index}
                      style={[
                        styles.subtitleMenuItem,
                        isSelected && styles.subtitleMenuItemActive,
                        { flexDirection: 'column', alignItems: 'flex-start', paddingVertical: 8 },
                      ]}
                      onPress={() => {
                        onSelectMediaSource?.(source.Id);
                        setShowVersionMenu(false);
                        resetHideTimer();
                      }}
                      activeOpacity={0.7}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', width: '100%' }}>
                        <MaterialCommunityIcons
                          name={isSelected ? 'check-circle' : 'circle-outline'}
                          size={15}
                          color={isSelected ? '#93C5FD' : '#7a8296'}
                          style={{ marginRight: 6 }}
                        />
                        <Text
                          style={[
                            styles.subtitleMenuItemText,
                            isSelected && styles.subtitleMenuItemTextActive,
                            { flex: 1, fontWeight: '600' },
                          ]}
                          numberOfLines={1}
                        >
                          {label}
                        </Text>
                      </View>

                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 4, marginLeft: 21 }}>
                        {specs.resolution && (
                          <View style={styles.versionBadge}>
                            <Text style={styles.versionBadgeText}>{specs.resolution}</Text>
                          </View>
                        )}
                        {specs.hdr && specs.hdr !== 'SDR' && (
                          <View style={[styles.versionBadge, { backgroundColor: 'rgba(245, 158, 11, 0.15)' }]}>
                            <Text style={[styles.versionBadgeText, { color: '#F59E0B' }]}>{specs.hdr}</Text>
                          </View>
                        )}
                        {specs.videoCodec && (
                          <View style={styles.versionBadge}>
                            <Text style={styles.versionBadgeText}>{specs.videoCodec}</Text>
                          </View>
                        )}
                        {specs.bitrate && (
                          <View style={styles.versionBadge}>
                            <Text style={styles.versionBadgeText}>{specs.bitrate}</Text>
                          </View>
                        )}
                        {sizeText && (
                          <View style={styles.versionBadge}>
                            <Text style={styles.versionBadgeText}>{sizeText}</Text>
                          </View>
                        )}
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          )}

          {/* Audio track selection popup / landscape side sheet */}
          {showAudioMenu && (
            <View
              style={getRightMenuContainerStyle({
                top: Math.max(insets.top, 16) + 48,
                right: Math.max(insets.right, 16),
                width: 270,
                maxHeight: 340,
              })}
            >
              <View style={isLandscapeDrawer ? styles.episodeDrawerHeader : styles.menuHeaderRow}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <MaterialCommunityIcons name="waveform" size={17} color="#93C5FD" />
                  <Text style={isLandscapeDrawer ? styles.episodeDrawerTitle : styles.menuHeaderTitle}>音频与音效</Text>
                </View>
                <TouchableOpacity
                  onPress={() => {
                    setShowAudioMenu(false);
                    resetHideTimer();
                  }}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <MaterialCommunityIcons name="close" size={isLandscapeDrawer ? 20 : 16} color="#8E8E93" />
                </TouchableOpacity>
              </View>

              <ScrollView
                style={isLandscapeDrawer ? styles.episodeScroll : styles.popoverScroll}
                contentContainerStyle={{ paddingVertical: 2, paddingBottom: 10 }}
                showsVerticalScrollIndicator={false}
              >
                <View>
                {(!audioTracks || audioTracks.length === 0) ? (
                  <View style={styles.subtitleEmptyBox}>
                    <Text style={styles.subtitleEmptyText}>无可用独立音轨</Text>
                  </View>
                ) : (
                  audioTracks.map((track) => {
                    const isSelected = selectedAudioTrackIndex === track.index;
                    return (
                      <TouchableOpacity
                        key={track.index}
                        style={[
                          styles.subtitleMenuItem,
                          isSelected && styles.subtitleMenuItemActive,
                        ]}
                        onPress={() => {
                          onSelectAudioTrack?.(track.index);
                          setShowAudioMenu(false);
                          resetHideTimer();
                        }}
                        activeOpacity={0.7}
                      >
                        <MaterialCommunityIcons
                          name="waveform"
                          size={16}
                          color={isSelected ? colors.primary : '#7a8296'}
                        />
                        <View style={{ flex: 1, marginLeft: 4 }}>
                          <Text
                            style={[
                              styles.subtitleMenuItemText,
                              isSelected && styles.subtitleMenuItemTextActive,
                            ]}
                            numberOfLines={1}
                          >
                            {track.title}
                          </Text>
                          {(track.codec || track.channels) && (
                            <Text style={styles.audioTrackSubText} numberOfLines={1}>
                              {[
                                formatAudioCodec(track.codec),
                                formatAudioChannels(track.channels, track.channelLayout),
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </Text>
                          )}
                        </View>
                        {track.isDefault && (
                          <View style={styles.trackBadge}>
                            <Text style={styles.trackBadgeText}>默认</Text>
                          </View>
                        )}
                      </TouchableOpacity>
                    );
                  })
                )}
              </View>

              {/* Audio Boost Section */}
              <View style={styles.danmakuSettingSection}>
                <Text style={styles.danmakuSectionLabel}>音量增益</Text>
                <View style={styles.danmakuOptionRow}>
                  {[1.0, 1.25, 1.5, 2.0].map((b) => (
                    <TouchableOpacity
                      key={b}
                      style={[
                        styles.danmakuOptionPill,
                        audioBoost === b && styles.danmakuOptionPillActive,
                      ]}
                      onPress={() => {
                        setAudioBoost(b);
                        resetHideTimer();
                      }}
                      activeOpacity={0.7}
                    >
                      <Text
                        style={[
                          styles.danmakuOptionText,
                          audioBoost === b && styles.danmakuOptionTextActive,
                        ]}
                      >
                        {b === 1.0 ? '正常' : `${Math.round(b * 100)}%`}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>

              {/* Dialogue Enhancement & Night Mode DRC */}
              <View style={styles.danmakuSettingSection}>
                <View style={styles.danmakuRowBetween}>
                  <Text style={styles.danmakuSectionLabel}>人声对白增强</Text>
                  <TouchableOpacity
                    style={[
                      styles.danmakuToggleBtn,
                      dialogueBoost && styles.danmakuToggleBtnActive,
                    ]}
                    onPress={() => {
                      setDialogueBoost(!dialogueBoost);
                      resetHideTimer();
                    }}
                    activeOpacity={0.7}
                  >
                    <Text
                      style={[
                        styles.danmakuToggleText,
                        dialogueBoost && styles.danmakuToggleTextActive,
                      ]}
                    >
                      {dialogueBoost ? '开启' : '关闭'}
                    </Text>
                  </TouchableOpacity>
                </View>

                <View style={[styles.danmakuRowBetween, { marginTop: 8 }]}>
                  <Text style={styles.danmakuSectionLabel}>夜间模式 (DRC)</Text>
                  <TouchableOpacity
                    style={[
                      styles.danmakuToggleBtn,
                      nightMode && styles.danmakuToggleBtnActive,
                    ]}
                    onPress={() => {
                      setNightMode(!nightMode);
                      resetHideTimer();
                    }}
                    activeOpacity={0.7}
                  >
                    <Text
                      style={[
                        styles.danmakuToggleText,
                        nightMode && styles.danmakuToggleTextActive,
                      ]}
                    >
                      {nightMode ? '开启' : '关闭'}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>

              {/* Spatial Audio & Bass Boost Section */}
              <View style={styles.danmakuSettingSection}>
                <View style={styles.danmakuRowBetween}>
                  <Text style={styles.danmakuSectionLabel}>空间音频</Text>
                  <TouchableOpacity
                    style={[
                      styles.danmakuToggleBtn,
                      spatialAudio && styles.danmakuToggleBtnActive,
                    ]}
                    onPress={() => {
                      setSpatialAudio(!spatialAudio);
                      resetHideTimer();
                    }}
                    activeOpacity={0.7}
                  >
                    <Text
                      style={[
                        styles.danmakuToggleText,
                        spatialAudio && styles.danmakuToggleTextActive,
                      ]}
                    >
                      {spatialAudio ? '开启' : '关闭'}
                    </Text>
                  </TouchableOpacity>
                </View>

                {/* Bass Boost Selector */}
                <Text style={[styles.danmakuSectionLabel, { marginTop: 8 }]}>重低音增强</Text>
                <View style={styles.danmakuOptionRow}>
                  {([
                    { val: 'off', label: '原声' },
                    { val: 'mild', label: '微增 +3dB' },
                    { val: 'heavy', label: '强劲 +6dB' },
                  ] as const).map((it) => (
                    <TouchableOpacity
                      key={it.val}
                      style={[
                        styles.danmakuOptionPill,
                        bassBoost === it.val && styles.danmakuOptionPillActive,
                      ]}
                      onPress={() => {
                        setBassBoost(it.val);
                        resetHideTimer();
                      }}
                      activeOpacity={0.7}
                    >
                      <Text
                        style={[
                          styles.danmakuOptionText,
                          bassBoost === it.val && styles.danmakuOptionTextActive,
                        ]}
                      >
                        {it.label}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                {/* Audio Pass-Through Toggle */}
                <View style={[styles.danmakuRowBetween, { marginTop: 8 }]}>
                  <Text style={styles.danmakuSectionLabel}>源码直通</Text>
                  <TouchableOpacity
                    style={[
                      styles.danmakuToggleBtn,
                      audioPassThrough && styles.danmakuToggleBtnActive,
                    ]}
                    onPress={() => {
                      setAudioPassThrough(!audioPassThrough);
                      resetHideTimer();
                    }}
                    activeOpacity={0.7}
                  >
                    <Text
                      style={[
                        styles.danmakuToggleText,
                        audioPassThrough && styles.danmakuToggleTextActive,
                      ]}
                    >
                      {audioPassThrough ? '开启' : '关闭'}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>

              {/* Audio Lip-Sync Delay Section */}
              <View style={styles.danmakuSettingSection}>
                <View style={styles.delayHeaderRow}>
                  <Text style={styles.danmakuSectionLabel}>音频延迟</Text>
                  {audioDelay !== 0 && (
                    <TouchableOpacity
                      onPress={() => {
                        setAudioDelay(0);
                        resetHideTimer();
                      }}
                      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                    >
                      <Text style={styles.delayResetText}>复位 0s</Text>
                    </TouchableOpacity>
                  )}
                </View>

                <View style={styles.delayRow}>
                  <TouchableOpacity
                    style={[styles.delayBtn, audioDelay <= -5.0 && { opacity: 0.4 }]}
                    disabled={audioDelay <= -5.0}
                    onPress={() => {
                      setAudioDelay(Math.max(-5.0, Math.round((audioDelay - 0.1) * 10) / 10));
                      resetHideTimer();
                    }}
                    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  >
                    <Text style={styles.delayBtnText}>-0.1s</Text>
                  </TouchableOpacity>

                  <Text style={styles.delayValueText}>
                    {audioDelay === 0
                      ? '0.0s (已对齐)'
                      : `${audioDelay > 0 ? '+' : ''}${audioDelay.toFixed(1)}s (${Math.round(
                          audioDelay * 1000
                        )}ms)`}
                  </Text>

                  <TouchableOpacity
                    style={[styles.delayBtn, audioDelay >= 5.0 && { opacity: 0.4 }]}
                    disabled={audioDelay >= 5.0}
                    onPress={() => {
                      setAudioDelay(Math.min(5.0, Math.round((audioDelay + 0.1) * 10) / 10));
                      resetHideTimer();
                    }}
                    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  >
                    <Text style={styles.delayBtnText}>+0.1s</Text>
                  </TouchableOpacity>
                </View>

                {/* Quick preset chips */}
                <View style={styles.delayPresetRow}>
                  {[-0.5, -0.2, 0.0, 0.2, 0.5].map((presetVal) => {
                    const isSel = Math.abs(audioDelay - presetVal) < 0.05;
                    return (
                      <TouchableOpacity
                        key={presetVal}
                        style={[
                          styles.delayPresetChip,
                          isSel && styles.delayPresetChipActive,
                        ]}
                        onPress={() => {
                          setAudioDelay(presetVal);
                          resetHideTimer();
                        }}
                        activeOpacity={0.7}
                      >
                        <Text
                          style={[
                            styles.delayPresetChipText,
                            isSel && styles.delayPresetChipTextActive,
                          ]}
                        >
                          {presetVal === 0 ? '0s' : `${presetVal > 0 ? '+' : ''}${presetVal}s`}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
              </ScrollView>
            </View>
          )}

          {/* Danmaku settings popup / landscape side sheet */}
          {showDanmakuMenu && (
            <View
              style={getRightMenuContainerStyle({
                top: Math.max(insets.top, 16) + 48,
                right: Math.max(insets.right, 16),
                width: 275,
                maxHeight: 340,
              })}
            >
              <View style={isLandscapeDrawer ? styles.episodeDrawerHeader : styles.danmakuHeaderRow}>
                <Text style={isLandscapeDrawer ? styles.episodeDrawerTitle : styles.menuHeaderTitle}>弹幕设置</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <TouchableOpacity
                    style={[
                      styles.danmakuSwitchBtn,
                      danmakuEnabled && styles.danmakuSwitchBtnActive,
                    ]}
                    onPress={() => {
                      setDanmakuEnabled(!danmakuEnabled);
                      resetHideTimer();
                    }}
                    activeOpacity={0.7}
                  >
                    <Text
                      style={[
                        styles.danmakuSwitchText,
                        danmakuEnabled && styles.danmakuSwitchTextActive,
                      ]}
                    >
                      {danmakuEnabled ? '已开启' : '已关闭'}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => {
                      setShowDanmakuMenu(false);
                      resetHideTimer();
                    }}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <MaterialCommunityIcons name="close" size={isLandscapeDrawer ? 20 : 16} color="#8E8E93" />
                  </TouchableOpacity>
                </View>
              </View>

              <ScrollView
                style={isLandscapeDrawer ? styles.episodeScroll : styles.popoverScroll}
                contentContainerStyle={{ paddingBottom: 8 }}
                showsVerticalScrollIndicator={false}
              >

              {/* Opacity Setting */}
              <View style={styles.danmakuSettingSection}>
                <Text style={styles.danmakuSectionLabel}>不透明度</Text>
                <View style={styles.danmakuOptionRow}>
                  {[0.5, 0.75, 1.0].map((op) => (
                    <TouchableOpacity
                      key={op}
                      style={[
                        styles.danmakuOptionPill,
                        danmakuOpacity === op && styles.danmakuOptionPillActive,
                      ]}
                      onPress={() => {
                        setDanmakuOpacity(op);
                        resetHideTimer();
                      }}
                      activeOpacity={0.7}
                    >
                      <Text
                        style={[
                          styles.danmakuOptionText,
                          danmakuOpacity === op && styles.danmakuOptionTextActive,
                        ]}
                      >
                        {Math.round(op * 100)}%
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>

              {/* Font Size Setting */}
              <View style={styles.danmakuSettingSection}>
                <Text style={styles.danmakuSectionLabel}>字号大小</Text>
                <View style={styles.danmakuOptionRow}>
                  {[
                    { label: '小', size: 13 },
                    { label: '标准', size: 15 },
                    { label: '大', size: 18 },
                  ].map((item) => (
                    <TouchableOpacity
                      key={item.size}
                      style={[
                        styles.danmakuOptionPill,
                        danmakuFontSize === item.size && styles.danmakuOptionPillActive,
                      ]}
                      onPress={() => {
                        setDanmakuFontSize(item.size);
                        resetHideTimer();
                      }}
                      activeOpacity={0.7}
                    >
                      <Text
                        style={[
                          styles.danmakuOptionText,
                          danmakuFontSize === item.size && styles.danmakuOptionTextActive,
                        ]}
                      >
                        {item.label}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>

              {/* Display Area */}
              <View style={styles.danmakuSettingSection}>
                <Text style={styles.danmakuSectionLabel}>显示区域</Text>
                <View style={styles.danmakuOptionRow}>
                  {(['1/4', '1/2', '3/4', 'full'] as DanmakuDisplayArea[]).map((area) => (
                    <TouchableOpacity
                      key={area}
                      style={[
                        styles.danmakuOptionPill,
                        danmakuArea === area && styles.danmakuOptionPillActive,
                      ]}
                      onPress={() => {
                        setDanmakuDisplayArea(area);
                        resetHideTimer();
                      }}
                      activeOpacity={0.7}
                    >
                      <Text
                        style={[
                          styles.danmakuOptionText,
                          danmakuArea === area && styles.danmakuOptionTextActive,
                        ]}
                      >
                        {area === 'full' ? '全屏' : area}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>

              {/* Block Top / Bottom */}
              <View style={styles.danmakuSettingSection}>
                <View style={styles.danmakuRowBetween}>
                  <Text style={styles.danmakuSectionLabel}>屏蔽顶端/底部弹幕</Text>
                  <TouchableOpacity
                    style={[
                      styles.danmakuToggleBtn,
                      blockTopBottom && styles.danmakuToggleBtnActive,
                    ]}
                    onPress={() => {
                      setBlockTopBottom(!blockTopBottom);
                      resetHideTimer();
                    }}
                    activeOpacity={0.7}
                  >
                    <Text
                      style={[
                        styles.danmakuToggleText,
                        blockTopBottom && styles.danmakuToggleTextActive,
                      ]}
                    >
                      {blockTopBottom ? '开启' : '关闭'}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>

              {/* Danmaku Time Offset / Calibration */}
              <View style={styles.delayBox}>
                <Text style={styles.delayLabel}>弹幕同步</Text>
                <View style={styles.delayRow}>
                  <TouchableOpacity
                    style={styles.delayBtn}
                    onPress={() => {
                      adjustDanmakuTimeOffset(-0.5);
                      resetHideTimer();
                    }}
                    activeOpacity={0.7}
                  >
                    <Text style={styles.delayBtnText}>-0.5s</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => {
                      setDanmakuTimeOffset(0);
                      resetHideTimer();
                    }}
                    activeOpacity={0.7}
                  >
                    <Text style={styles.delayValueText}>
                      {danmakuTimeOffset === 0 ? '0.0s' : `${danmakuTimeOffset > 0 ? '+' : ''}${danmakuTimeOffset.toFixed(1)}s (复位)`}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.delayBtn}
                    onPress={() => {
                      adjustDanmakuTimeOffset(0.5);
                      resetHideTimer();
                    }}
                    activeOpacity={0.7}
                  >
                    <Text style={styles.delayBtnText}>+0.5s</Text>
                  </TouchableOpacity>
                </View>
              </View>
              </ScrollView>
            </View>
          )}

          {/* Sleep timer popup / landscape side sheet */}
          {showSleepMenu && (
            <View
              style={getRightMenuContainerStyle({
                top: Math.max(insets.top, 16) + 48,
                right: Math.max(insets.right, 16),
                width: 240,
                maxHeight: 300,
              })}
            >
              <View style={isLandscapeDrawer ? styles.episodeDrawerHeader : styles.menuHeaderRow}>
                <Text style={isLandscapeDrawer ? styles.episodeDrawerTitle : styles.menuHeaderTitle}>睡眠定时器</Text>
                <TouchableOpacity
                  onPress={() => {
                    setShowSleepMenu(false);
                    resetHideTimer();
                  }}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <MaterialCommunityIcons name="close" size={isLandscapeDrawer ? 20 : 16} color="#8E8E93" />
                </TouchableOpacity>
              </View>
              <ScrollView
                style={isLandscapeDrawer ? styles.episodeScroll : styles.subtitleScroll}
                contentContainerStyle={{ paddingVertical: 2 }}
                showsVerticalScrollIndicator={false}
              >
                {SLEEP_TIMER_PRESETS.map((preset) => {
                  const isSelected = sleepOption === preset.value;
                  return (
                    <TouchableOpacity
                      key={preset.label}
                      style={[
                        styles.subtitleMenuItem,
                        isSelected && styles.subtitleMenuItemActive,
                      ]}
                      onPress={() => {
                        setSleepTimer(preset.value);
                        setShowSleepMenu(false);
                        resetHideTimer();
                      }}
                      activeOpacity={0.7}
                    >
                      <MaterialCommunityIcons
                        name={
                          preset.value === null
                            ? 'timer-off-outline'
                            : preset.value === -1
                            ? 'movie-check-outline'
                            : 'clock-outline'
                        }
                        size={16}
                        color={isSelected ? colors.primary : '#7a8296'}
                      />
                      <Text
                        style={[
                          styles.subtitleMenuItemText,
                          isSelected && styles.subtitleMenuItemTextActive,
                        ]}
                      >
                        {preset.label}
                      </Text>
                      {isSelected && (
                        <MaterialCommunityIcons
                          name="check"
                          size={16}
                          color={colors.primary}
                        />
                      )}
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          )}

          {/* Video Filter / Color Equalizer Menu */}
          {showFilterMenu && (
            <View
              style={getRightMenuContainerStyle({
                top: Math.max(insets.top, 16) + 48,
                right: Math.max(insets.right, 16),
                width: 255,
                maxHeight: 310,
              })}
            >
              <View style={isLandscapeDrawer ? styles.episodeDrawerHeader : styles.menuHeaderRow}>
                <Text style={isLandscapeDrawer ? styles.episodeDrawerTitle : styles.menuHeaderTitle}>画面滤镜</Text>
                <TouchableOpacity
                  onPress={() => {
                    setShowFilterMenu(false);
                    resetHideTimer();
                  }}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <MaterialCommunityIcons name="close" size={isLandscapeDrawer ? 20 : 16} color="#8E8E93" />
                </TouchableOpacity>
              </View>
              <ScrollView
                style={isLandscapeDrawer ? styles.episodeScroll : styles.subtitleScroll}
                showsVerticalScrollIndicator={false}
              >
                {VIDEO_FILTER_OPTIONS.map((opt) => {
                  const isSelected = activeFilterMode === opt.id;
                  return (
                    <TouchableOpacity
                      key={opt.id}
                      style={[
                        styles.subtitleMenuItem,
                        isSelected && styles.subtitleMenuItemActive,
                      ]}
                      onPress={() => {
                        onSelectFilterMode?.(opt.id);
                        setShowFilterMenu(false);
                        resetHideTimer();
                      }}
                      activeOpacity={0.7}
                    >
                      <MaterialCommunityIcons
                        name={opt.icon as any}
                        size={17}
                        color={isSelected ? colors.primary : '#9CA3AF'}
                      />
                      <View style={{ flex: 1, marginLeft: 8 }}>
                        <Text
                          style={[
                            styles.subtitleMenuItemText,
                            isSelected && styles.subtitleMenuItemTextActive,
                          ]}
                        >
                          {opt.label}
                        </Text>
                        <Text style={styles.filterDescText} numberOfLines={1}>
                          {opt.desc}
                        </Text>
                      </View>
                      {isSelected && (
                        <MaterialCommunityIcons name="check" size={16} color={colors.primary} />
                      )}
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          )}

          {/* Quality & Bitrate selection popup / landscape side sheet */}
          {showQualityMenu && onSelectQualityPreset && (
            <View
              style={getRightMenuContainerStyle({
                bottom: Math.max(insets.bottom, 16) + 64,
                right: Math.max(insets.right, 16),
                width: 260,
                maxHeight: 280,
              })}
            >
              <View style={isLandscapeDrawer ? styles.episodeDrawerHeader : styles.menuHeaderRow}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <MaterialCommunityIcons name="tune-vertical" size={isLandscapeDrawer ? 18 : 16} color="#93C5FD" />
                  <Text style={isLandscapeDrawer ? styles.episodeDrawerTitle : styles.menuHeaderTitle}>画质选择</Text>
                </View>
                <TouchableOpacity
                  onPress={() => {
                    setShowQualityMenu(false);
                    resetHideTimer();
                  }}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <MaterialCommunityIcons name="close" size={isLandscapeDrawer ? 20 : 16} color="#8E8E93" />
                </TouchableOpacity>
              </View>

              <ScrollView
                style={isLandscapeDrawer ? styles.episodeScroll : styles.subtitleScroll}
                contentContainerStyle={{ paddingVertical: 4 }}
                showsVerticalScrollIndicator={false}
              >
                {QUALITY_PRESETS.map((preset) => {
                  const isSelected =
                    (currentQualityPreset?.id || (streamMode === 'direct' ? 'direct' : '1080p_6m')) ===
                    preset.id;

                  return (
                    <TouchableOpacity
                      key={preset.id}
                      style={[
                        styles.subtitleMenuItem,
                        isSelected && styles.subtitleMenuItemActive,
                      ]}
                      onPress={() => {
                        onSelectQualityPreset(preset);
                        setShowQualityMenu(false);
                        resetHideTimer();
                      }}
                      activeOpacity={0.7}
                    >
                      <MaterialCommunityIcons
                        name={isSelected ? 'check-circle' : 'circle-outline'}
                        size={15}
                        color={isSelected ? '#93C5FD' : '#7a8296'}
                        style={{ marginRight: 6 }}
                      />
                      <Text
                        style={[
                          styles.subtitleMenuItemText,
                          isSelected && styles.subtitleMenuItemTextActive,
                          { flex: 1, fontWeight: isSelected ? '600' : '400' },
                        ]}
                      >
                        {preset.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          )}

          {/* More Playback & Picture Controls Side Drawer */}
          {showMoreDrawer && (
            <View
              style={[
                styles.moreDrawer,
                {
                  top: 0,
                  bottom: 0,
                  right: 0,
                  paddingTop: Math.max(insets.top, 16),
                  paddingBottom: Math.max(insets.bottom, 16),
                  paddingRight: Math.max(insets.right, 16),
                },
              ]}
            >
              <View style={styles.episodeDrawerHeader}>
                <View style={styles.episodeDrawerTitleRow}>
                  <MaterialCommunityIcons name="tune-variant" size={18} color="#93C5FD" />
                  <Text style={styles.episodeDrawerTitle}>更多控制</Text>
                </View>
                <TouchableOpacity
                  onPress={() => {
                    setShowMoreDrawer(false);
                    resetHideTimer();
                  }}
                  activeOpacity={0.7}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                  <MaterialCommunityIcons name="close" size={20} color="#9CA3AF" />
                </TouchableOpacity>
              </View>

              <ScrollView
                style={styles.episodeScroll}
                contentContainerStyle={styles.moreDrawerScrollContent}
                showsVerticalScrollIndicator={false}
              >
                {/* 1. Picture & Display */}
                <Text style={styles.moreDrawerSectionTitle}>画面与比例</Text>
                <View style={styles.moreDrawerGrid}>
                  <TouchableOpacity
                    style={[styles.moreDrawerTile, showQualityMenu && styles.moreDrawerTileActive]}
                    onPress={() => {
                      setShowMoreDrawer(false);
                      if (onSelectQualityPreset) {
                        setShowQualityMenu(true);
                      } else {
                        onToggleStreamMode();
                      }
                      resetHideTimer();
                    }}
                    activeOpacity={0.75}
                  >
                    <MaterialCommunityIcons name="high-definition" size={18} color="#93C5FD" />
                    <Text style={styles.moreDrawerTileLabel} numberOfLines={1}>
                      {currentQualityPreset?.shortLabel || (streamMode === 'direct' ? '直链' : '转码')}
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.moreDrawerTile}
                    onPress={() => {
                      onToggleResizeMode();
                      resetHideTimer();
                    }}
                    activeOpacity={0.75}
                  >
                    <MaterialCommunityIcons name="aspect-ratio" size={18} color="#E5E7EB" />
                    <Text style={styles.moreDrawerTileLabel} numberOfLines={1}>
                      {resizeMode === 'contain' ? '适应' : resizeMode === 'cover' ? '去黑边' : '拉伸'}
                    </Text>
                  </TouchableOpacity>

                  {onSelectFilterMode && (
                    <TouchableOpacity
                      style={[
                        styles.moreDrawerTile,
                        activeFilterMode !== 'normal' && styles.moreDrawerTileActive,
                      ]}
                      onPress={() => {
                        setShowMoreDrawer(false);
                        setShowFilterMenu(true);
                        resetHideTimer();
                      }}
                      activeOpacity={0.75}
                    >
                      <MaterialCommunityIcons
                        name="image-filter-vintage"
                        size={18}
                        color={activeFilterMode !== 'normal' ? '#93C5FD' : '#E5E7EB'}
                      />
                      <Text style={styles.moreDrawerTileLabel} numberOfLines={1}>
                        {VIDEO_FILTER_OPTIONS.find((f) => f.id === activeFilterMode)?.label || '滤镜'}
                      </Text>
                    </TouchableOpacity>
                  )}

                  {onToggleMirror && (
                    <TouchableOpacity
                      style={[styles.moreDrawerTile, isMirrored && styles.moreDrawerTileActive]}
                      onPress={() => {
                        onToggleMirror();
                        resetHideTimer();
                      }}
                      activeOpacity={0.75}
                    >
                      <MaterialCommunityIcons
                        name="flip-horizontal"
                        size={18}
                        color={isMirrored ? '#93C5FD' : '#E5E7EB'}
                      />
                      <Text style={styles.moreDrawerTileLabel} numberOfLines={1}>
                        镜像
                      </Text>
                    </TouchableOpacity>
                  )}

                  {onToggleOrientation && (
                    <TouchableOpacity
                      style={[styles.moreDrawerTile, isPortrait && styles.moreDrawerTileActive]}
                      onPress={() => {
                        onToggleOrientation();
                        resetHideTimer();
                      }}
                      activeOpacity={0.75}
                    >
                      <MaterialCommunityIcons
                        name="screen-rotation"
                        size={18}
                        color={isPortrait ? '#93C5FD' : '#E5E7EB'}
                      />
                      <Text style={styles.moreDrawerTileLabel} numberOfLines={1}>
                        {isPortrait ? '竖屏' : '横屏'}
                      </Text>
                    </TouchableOpacity>
                  )}

                  {onEnterPictureInPicture && (
                    <TouchableOpacity
                      style={styles.moreDrawerTile}
                      onPress={() => {
                        setShowMoreDrawer(false);
                        onEnterPictureInPicture();
                      }}
                      activeOpacity={0.75}
                    >
                      <MaterialCommunityIcons
                        name="picture-in-picture-bottom-right"
                        size={18}
                        color="#93C5FD"
                      />
                      <Text style={styles.moreDrawerTileLabel} numberOfLines={1}>
                        画中画
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>

                {/* 2. Playback & Study */}
                <Text style={styles.moreDrawerSectionTitle}>播放与辅助</Text>
                <View style={styles.moreDrawerGrid}>
                  {onToggleRepeatMode && (
                    <TouchableOpacity
                      style={[styles.moreDrawerTile, repeatMode !== 'off' && styles.moreDrawerTileActive]}
                      onPress={() => {
                        onToggleRepeatMode();
                        resetHideTimer();
                      }}
                      activeOpacity={0.75}
                    >
                      <MaterialCommunityIcons
                        name={
                          repeatMode === 'one'
                            ? 'repeat-once'
                            : repeatMode === 'all'
                            ? 'repeat'
                            : 'repeat-off'
                        }
                        size={18}
                        color={repeatMode !== 'off' ? '#93C5FD' : '#E5E7EB'}
                      />
                      <Text style={styles.moreDrawerTileLabel} numberOfLines={1}>
                        {repeatMode === 'one' ? '单集循环' : repeatMode === 'all' ? '列表循环' : '顺序播放'}
                      </Text>
                    </TouchableOpacity>
                  )}

                  <TouchableOpacity
                    style={[styles.moreDrawerTile, sleepOption !== null && styles.moreDrawerTileActive]}
                    onPress={() => {
                      setShowMoreDrawer(false);
                      setShowSleepMenu(true);
                      resetHideTimer();
                    }}
                    activeOpacity={0.75}
                  >
                    <MaterialCommunityIcons
                      name={sleepOption !== null ? 'clock-check-outline' : 'clock-outline'}
                      size={18}
                      color={sleepOption !== null ? '#93C5FD' : '#E5E7EB'}
                    />
                    <Text style={styles.moreDrawerTileLabel} numberOfLines={1}>
                      {sleepOption === null
                        ? '定时关闭'
                        : sleepOption === -1
                        ? '播完本集'
                        : `${Math.ceil((sleepRemainingSecs ?? sleepOption * 60) / 60)}分后`}
                    </Text>
                  </TouchableOpacity>

                  {chapters && chapters.length > 0 && onSelectChapter && (
                    <TouchableOpacity
                      style={[
                        styles.moreDrawerTile,
                        showChapterDrawer && styles.moreDrawerTileActive,
                      ]}
                      onPress={() => {
                        setShowMoreDrawer(false);
                        setShowChapterDrawer(true);
                        resetHideTimer();
                      }}
                      activeOpacity={0.75}
                    >
                      <MaterialCommunityIcons
                        name="bookmark-multiple-outline"
                        size={18}
                        color="#E5E7EB"
                      />
                      <Text style={styles.moreDrawerTileLabel} numberOfLines={1}>
                        章节列表
                      </Text>
                    </TouchableOpacity>
                  )}

                  {onSetPointA && (
                    <TouchableOpacity
                      style={[
                        styles.moreDrawerTile,
                        (abRepeatState?.isActive || abRepeatState?.pointA !== null || showABBar) &&
                          styles.moreDrawerTileActive,
                      ]}
                      onPress={() => {
                        setShowABBar((prev) => !prev);
                        setShowMoreDrawer(false);
                        resetHideTimer();
                      }}
                      activeOpacity={0.75}
                    >
                      <MaterialCommunityIcons
                        name="repeat"
                        size={18}
                        color={
                          abRepeatState?.isActive
                            ? '#34D399'
                            : abRepeatState?.pointA !== null
                            ? '#FBBF24'
                            : '#E5E7EB'
                        }
                      />
                      <Text style={styles.moreDrawerTileLabel} numberOfLines={1}>
                        {abRepeatState?.isActive
                          ? 'A-B 复读'
                          : abRepeatState?.pointA !== null && abRepeatState?.pointA !== undefined
                          ? `A: ${formatABTime(abRepeatState.pointA)}`
                          : 'A-B 复读'}
                      </Text>
                    </TouchableOpacity>
                  )}

                  {onToggleAudioOnly && (
                    <TouchableOpacity
                      style={[styles.moreDrawerTile, isAudioOnly && styles.moreDrawerTileActive]}
                      onPress={() => {
                        onToggleAudioOnly();
                        resetHideTimer();
                      }}
                      activeOpacity={0.75}
                    >
                      <MaterialCommunityIcons
                        name="headphones"
                        size={18}
                        color={isAudioOnly ? '#34D399' : '#E5E7EB'}
                      />
                      <Text style={styles.moreDrawerTileLabel} numberOfLines={1}>
                        {isAudioOnly ? '听剧已开' : '听剧省电'}
                      </Text>
                    </TouchableOpacity>
                  )}

                  {onOpenBookmarks && (
                    <TouchableOpacity
                      style={[
                        styles.moreDrawerTile,
                        bookmarks.length > 0 && styles.moreDrawerTileActive,
                      ]}
                      onPress={() => {
                        setShowMoreDrawer(false);
                        onOpenBookmarks();
                        resetHideTimer();
                      }}
                      activeOpacity={0.75}
                    >
                      <MaterialCommunityIcons
                        name={bookmarks.length > 0 ? 'bookmark-check' : 'bookmark-outline'}
                        size={18}
                        color={bookmarks.length > 0 ? '#FBBF24' : '#E5E7EB'}
                      />
                      <Text style={styles.moreDrawerTileLabel} numberOfLines={1}>
                        {bookmarks.length > 0 ? `书签 (${bookmarks.length})` : '高光书签'}
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>

                {/* 3. Cast, External & Tools */}
                <Text style={styles.moreDrawerSectionTitle}>投屏与工具</Text>
                <View style={styles.moreDrawerGrid}>
                  {onCast && (
                    <TouchableOpacity
                      style={styles.moreDrawerTile}
                      onPress={() => {
                        setShowMoreDrawer(false);
                        onCast();
                      }}
                      activeOpacity={0.75}
                    >
                      <MaterialCommunityIcons name="cast-connected" size={18} color="#E5E7EB" />
                      <Text style={styles.moreDrawerTileLabel} numberOfLines={1}>
                        无线投屏
                      </Text>
                    </TouchableOpacity>
                  )}

                  {onOpenExternalPlayer && (
                    <TouchableOpacity
                      style={styles.moreDrawerTile}
                      onPress={() => {
                        setShowMoreDrawer(false);
                        onOpenExternalPlayer();
                      }}
                      activeOpacity={0.75}
                    >
                      <MaterialCommunityIcons name="open-in-app" size={18} color="#E5E7EB" />
                      <Text style={styles.moreDrawerTileLabel} numberOfLines={1}>
                        外部播放
                      </Text>
                    </TouchableOpacity>
                  )}

                  {onOpenShareCard && (
                    <TouchableOpacity
                      style={styles.moreDrawerTile}
                      onPress={() => {
                        setShowMoreDrawer(false);
                        onOpenShareCard();
                      }}
                      activeOpacity={0.75}
                    >
                      <MaterialCommunityIcons name="card-text-outline" size={18} color="#E5E7EB" />
                      <Text style={styles.moreDrawerTileLabel} numberOfLines={1}>
                        台词卡片
                      </Text>
                    </TouchableOpacity>
                  )}

                  {onToggleStats && (
                    <TouchableOpacity
                      style={styles.moreDrawerTile}
                      onPress={() => {
                        setShowMoreDrawer(false);
                        onToggleStats();
                      }}
                      activeOpacity={0.75}
                    >
                      <MaterialCommunityIcons
                        name="chart-timeline-variant"
                        size={18}
                        color="#E5E7EB"
                      />
                      <Text style={styles.moreDrawerTileLabel} numberOfLines={1}>
                        极客统计
                      </Text>
                    </TouchableOpacity>
                  )}

                  {onShowKeyboardShortcuts && (
                    <TouchableOpacity
                      style={styles.moreDrawerTile}
                      onPress={() => {
                        setShowMoreDrawer(false);
                        onShowKeyboardShortcuts();
                      }}
                      activeOpacity={0.75}
                    >
                      <MaterialCommunityIcons name="keyboard-outline" size={18} color="#E5E7EB" />
                      <Text style={styles.moreDrawerTileLabel} numberOfLines={1}>
                        键位指南
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>
              </ScrollView>
            </View>
          )}

          {/* Episode Selection Drawer */}
          {showEpisodeMenu && seriesEpisodes && (
            <View
              style={[
                styles.episodeDrawer,
                {
                  top: 0,
                  bottom: 0,
                  right: 0,
                  paddingTop: Math.max(insets.top, 16),
                  paddingBottom: Math.max(insets.bottom, 16),
                  paddingRight: Math.max(insets.right, 16),
                },
              ]}
            >
              <View style={styles.episodeDrawerHeader}>
                <View style={styles.episodeDrawerTitleRow}>
                  <MaterialCommunityIcons name="format-list-numbered" size={18} color={colors.primary} />
                  <Text style={styles.episodeDrawerTitle}>选集</Text>
                  <Text style={styles.episodeDrawerCount}>共 {seriesEpisodes.length} 集</Text>
                </View>
                <TouchableOpacity
                  onPress={() => {
                    setShowEpisodeMenu(false);
                    resetHideTimer();
                  }}
                  activeOpacity={0.7}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                  <MaterialCommunityIcons name="close" size={20} color="#9CA3AF" />
                </TouchableOpacity>
              </View>

              <ScrollView
                style={styles.episodeScroll}
                contentContainerStyle={styles.episodeScrollContent}
                showsVerticalScrollIndicator={true}
              >
                {seriesEpisodes.map((ep, idx) => {
                  const epId = 'Id' in ep ? ep.Id : ep.id;
                  const isCurrent = epId === currentEpisodeId;
                  const epIndex = 'IndexNumber' in ep ? ep.IndexNumber : idx + 1;
                  const epName = 'Name' in ep ? ep.Name : ep.title;
                  const isPlayed = 'UserData' in ep && ep.UserData?.Played;
                  const durationTicks = 'RunTimeTicks' in ep ? ep.RunTimeTicks : undefined;
                  const durationMin = durationTicks
                    ? Math.round(durationTicks / (10000 * 1000 * 60))
                    : undefined;

                  return (
                    <TouchableOpacity
                      key={epId ?? idx}
                      style={[
                        styles.episodeCard,
                        isCurrent && styles.episodeCardActive,
                      ]}
                      onPress={() => {
                        onSelectEpisode?.(ep);
                        setShowEpisodeMenu(false);
                        resetHideTimer();
                      }}
                      activeOpacity={0.75}
                    >
                      <View style={[styles.episodeNumBox, isCurrent && styles.episodeNumBoxActive]}>
                        {isCurrent ? (
                          <MaterialCommunityIcons name="play" size={13} color="#FFFFFF" />
                        ) : (
                          <Text style={[styles.episodeNumText, isPlayed && styles.episodeNumTextPlayed]}>
                            {epIndex !== undefined && epIndex < 10 ? `0${epIndex}` : epIndex}
                          </Text>
                        )}
                      </View>

                      <View style={styles.episodeInfoCol}>
                        <Text
                          style={[
                            styles.episodeTitleText,
                            isCurrent && styles.episodeTitleTextActive,
                          ]}
                          numberOfLines={1}
                        >
                          {epName}
                        </Text>
                        {durationMin ? (
                          <Text style={styles.episodeDurationText}>
                            {durationMin} 分钟
                            {isPlayed ? ' · 已看' : ''}
                          </Text>
                        ) : isPlayed ? (
                          <Text style={styles.episodeDurationText}>已看</Text>
                        ) : null}
                      </View>

                      {isCurrent && (
                        <View style={styles.playingBadge}>
                          <Text style={styles.playingBadgeText}>正在播放</Text>
                        </View>
                      )}
                    </TouchableOpacity>
                  );
                })}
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

                {/* Dynamic Rewind */}
                <TouchableOpacity
                  style={styles.skipButton}
                  onPress={() => {
                    resetHideTimer();
                    onSeekRelative(-seekSeconds);
                  }}
                  activeOpacity={0.7}
                >
                  <MaterialCommunityIcons name={rewindIconName} size={32} color="#F3F4F6" />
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

                {/* Dynamic Forward */}
                <TouchableOpacity
                  style={styles.skipButton}
                  onPress={() => {
                    resetHideTimer();
                    onSeekRelative(seekSeconds);
                  }}
                  activeOpacity={0.7}
                >
                  <MaterialCommunityIcons name={forwardIconName} size={32} color="#F3F4F6" />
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
            {/* Quick Skip Intro & Outro Action Buttons */}
            {isSeries && !isBuffering && (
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

            {/* A-B Repeat Controller Bar */}
            {(showABBar || abRepeatState?.pointA !== null || abRepeatState?.isActive) && (
              <View style={styles.abRepeatBar}>
                <View style={styles.abStatusGroup}>
                  <MaterialCommunityIcons
                    name="repeat"
                    size={16}
                    color={abRepeatState?.isActive ? '#34D399' : '#FBBF24'}
                  />
                  <Text style={styles.abBarTitle}>
                    {abRepeatState?.isActive
                      ? 'A-B 复读中'
                      : abRepeatState?.pointA !== null
                      ? '已设 A 点，请设 B 点'
                      : 'A-B 段落循环'}
                  </Text>
                </View>

                {/* Point A button & adjustments */}
                <View style={styles.abControlsRow}>
                  <TouchableOpacity
                    style={[
                      styles.abPointBtn,
                      abRepeatState?.pointA !== null && styles.abPointBtnActive,
                    ]}
                    onPress={onSetPointA}
                    activeOpacity={0.7}
                  >
                    <Text style={styles.abPointBtnText}>
                      A: {formatABTime(abRepeatState?.pointA ?? null)}
                    </Text>
                  </TouchableOpacity>

                  {abRepeatState?.pointA !== null && onAdjustPointA && (
                    <View style={styles.abFineTuneGroup}>
                      <TouchableOpacity
                        style={styles.abFineTuneBtn}
                        onPress={() => onAdjustPointA(-1)}
                      >
                        <Text style={styles.abFineTuneText}>-1s</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.abFineTuneBtn}
                        onPress={() => onAdjustPointA(1)}
                      >
                        <Text style={styles.abFineTuneText}>+1s</Text>
                      </TouchableOpacity>
                    </View>
                  )}

                  <MaterialCommunityIcons name="arrow-right-thin" size={16} color="#9CA3AF" />

                  {/* Point B button & adjustments */}
                  <TouchableOpacity
                    style={[
                      styles.abPointBtn,
                      abRepeatState?.pointB !== null && styles.abPointBtnActive,
                    ]}
                    onPress={onSetPointB}
                    activeOpacity={0.7}
                  >
                    <Text style={styles.abPointBtnText}>
                      B: {formatABTime(abRepeatState?.pointB ?? null)}
                    </Text>
                  </TouchableOpacity>

                  {abRepeatState?.pointB !== null && onAdjustPointB && (
                    <View style={styles.abFineTuneGroup}>
                      <TouchableOpacity
                        style={styles.abFineTuneBtn}
                        onPress={() => onAdjustPointB(-1)}
                      >
                        <Text style={styles.abFineTuneText}>-1s</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.abFineTuneBtn}
                        onPress={() => onAdjustPointB(1)}
                      >
                        <Text style={styles.abFineTuneText}>+1s</Text>
                      </TouchableOpacity>
                    </View>
                  )}

                  {/* Clear Button */}
                  {(abRepeatState?.pointA !== null || abRepeatState?.isActive) && onClearABRepeat && (
                    <TouchableOpacity
                      style={styles.abClearBtn}
                      onPress={onClearABRepeat}
                      activeOpacity={0.7}
                    >
                      <MaterialCommunityIcons name="close" size={14} color="#EF4444" />
                      <Text style={styles.abClearText}>清除</Text>
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            )}

            {/* Floating Scrubbing Thumbnail & Chapter Preview Card */}
            {scrubTime !== null && duration > 0 && (
              <View
                pointerEvents="none"
                style={[
                  styles.scrubPreviewCard,
                  {
                    left: Math.max(
                      8,
                      Math.min(
                        Math.max(8, seekBarWidth - 156),
                        (progressPercent / 100) * seekBarWidth - 78
                      )
                    ),
                  },
                ]}
              >
                {scrubPreview?.mode === 'trickplay' && scrubPreview.trickplayCrop ? (
                  <View
                    style={[
                      styles.scrubThumbBox,
                      {
                        width: scrubPreview.trickplayCrop.previewWidth,
                        height: scrubPreview.trickplayCrop.previewHeight,
                      },
                    ]}
                  >
                    <Image
                      source={{ uri: scrubPreview.trickplayCrop.sheetUrl }}
                      style={{
                        width: scrubPreview.trickplayCrop.spriteSheetWidth,
                        height: scrubPreview.trickplayCrop.spriteSheetHeight,
                        marginLeft: scrubPreview.trickplayCrop.offsetX,
                        marginTop: scrubPreview.trickplayCrop.offsetY,
                      }}
                      contentFit="fill"
                    />
                  </View>
                ) : scrubPreview?.imageUrl ? (
                  <View style={styles.scrubThumbBox}>
                    <Image
                      source={{ uri: scrubPreview.imageUrl }}
                      style={styles.scrubThumbImage}
                      contentFit="cover"
                    />
                  </View>
                ) : null}

                <View style={styles.scrubMetaBox}>
                  <Text style={styles.scrubTimeText}>
                    {formatTime(scrubTime)}
                  </Text>
                  {scrubPreview?.chapterName ? (
                    <Text style={styles.scrubChapterText} numberOfLines={1}>
                      {scrubPreview.chapterName}
                    </Text>
                  ) : null}
                </View>
              </View>
            )}

            {/* Interactive Scrubbing Progress Bar (Supports Both Tap & Drag) */}
            <View
              style={styles.seekBarTouch}
              onLayout={handleBarLayout}
              {...seekPanResponder.panHandlers}
            >
              <View style={[styles.seekBarTrack, scrubTime !== null && styles.seekBarTrackActive]}>
                {abHighlight && (
                  <View
                    style={[
                      styles.seekBarABHighlight,
                      {
                        left: `${abHighlight.leftPercent}%`,
                        width: `${abHighlight.widthPercent}%`,
                      },
                    ]}
                  />
                )}
                {typeof abRepeatState?.pointA === 'number' && duration > 0 && (
                  <View
                    style={[
                      styles.seekBarABMarker,
                      { left: `${(abRepeatState.pointA / duration) * 100}%` },
                    ]}
                  >
                    <Text style={styles.seekBarABMarkerText}>A</Text>
                  </View>
                )}
                {typeof abRepeatState?.pointB === 'number' && duration > 0 && (
                  <View
                    style={[
                      styles.seekBarABMarker,
                      { left: `${(abRepeatState.pointB / duration) * 100}%` },
                    ]}
                  >
                    <Text style={styles.seekBarABMarkerText}>B</Text>
                  </View>
                )}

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

                <View
                  style={[styles.seekBarFill, { width: `${progressPercent}%` }]}
                />
                <View
                  style={[
                    styles.seekBarThumb,
                    scrubTime !== null && styles.seekBarThumbActive,
                    { left: `${progressPercent}%` },
                  ]}
                />
              </View>
            </View>

            <View style={styles.bottomRow}>
              {/* Time display & Current Chapter Chip */}
              <View style={styles.timeAndChapterRow}>
                <Text style={styles.timeText}>
                  {formatTime(currentTime)} / {formatTime(duration)}
                </Text>
                {currentChapter && onSelectChapter && (
                  <TouchableOpacity
                    style={styles.currentChapterChip}
                    onPress={() => {
                      setShowChapterDrawer(true);
                      resetHideTimer();
                    }}
                    activeOpacity={0.7}
                  >
                    <MaterialCommunityIcons name="bookmark-outline" size={12} color={colors.primary} />
                    <Text style={styles.currentChapterChipText} numberOfLines={1}>
                      {currentChapter.name}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>

              <View style={styles.bottomRightActions}>
                {/* Chapters drawer pill button in bottom bar (hidden in portrait when crowded; still accessible via chapter chip & More drawer) */}
                {chapters && chapters.length > 0 && onSelectChapter && !isPortrait && (
                  <TouchableOpacity
                    style={styles.bottomEpisodeBtn}
                    onPress={() => {
                      setShowChapterDrawer(true);
                      setShowSpeedMenu(false);
                      setShowSubtitleMenu(false);
                      setShowAudioMenu(false);
                      setShowDanmakuMenu(false);
                      setShowSleepMenu(false);
                      setShowEpisodeMenu(false);
                      resetHideTimer();
                    }}
                    activeOpacity={0.8}
                    hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
                  >
                    <MaterialCommunityIcons name="bookmark-multiple-outline" size={15} color="#FFFFFF" />
                    <Text style={styles.bottomNextEpText}>章节</Text>
                  </TouchableOpacity>
                )}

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

                {/* Episodes drawer pill button in bottom bar */}
                {seriesEpisodes && seriesEpisodes.length > 1 && onSelectEpisode && (
                  <TouchableOpacity
                    style={styles.bottomEpisodeBtn}
                    onPress={() => {
                      setShowEpisodeMenu((prev) => !prev);
                      setShowSpeedMenu(false);
                      setShowSubtitleMenu(false);
                      setShowAudioMenu(false);
                      setShowDanmakuMenu(false);
                      setShowSleepMenu(false);
                      resetHideTimer();
                    }}
                    activeOpacity={0.8}
                    hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
                  >
                    <MaterialCommunityIcons name="format-list-numbered" size={15} color="#FFFFFF" />
                    <Text style={styles.bottomNextEpText}>选集</Text>
                  </TouchableOpacity>
                )}

                {/* Speed selector */}
                <TouchableOpacity
                  style={styles.speedBtn}
                  onPress={() => {
                    setShowSpeedMenu((prev) => !prev);
                    setShowEpisodeMenu(false);
                    resetHideTimer();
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

      {/* Chapter Selection Drawer */}
      {chapters && chapters.length > 0 && onSelectChapter && (
        <ChapterDrawer
          visible={showChapterDrawer}
          chapters={chapters}
          currentChapterIndex={currentChapter?.index}
          currentTime={currentTime}
          onSelectChapter={onSelectChapter}
          onClose={() => setShowChapterDrawer(false)}
        />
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
  versionBtnText: {
    color: '#C5C9D3',
    fontSize: 11,
    fontWeight: '600',
    marginLeft: 4,
  },
  versionBadge: {
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  versionBadgeText: {
    color: '#9CA3AF',
    fontSize: 10,
    fontWeight: '500',
  },
  subtitleMenu: {
    position: 'absolute',
    backgroundColor: '#11141c',
    borderRadius: 8,
    padding: 10,
    borderWidth: 1,
    borderColor: 'rgba(238, 240, 245, 0.12)',
    width: 220,
    maxHeight: 280,
    zIndex: 40,
  },
  menuTabRow: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: 8,
  },
  menuTabBtn: {
    flex: 1,
    paddingVertical: 5,
    borderRadius: 6,
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
  },
  menuTabBtnActive: {
    backgroundColor: 'rgba(0, 113, 227, 0.22)',
    borderWidth: 1,
    borderColor: colors.primary,
  },
  menuTabBtnText: {
    color: '#9ca3af',
    fontSize: 11,
    fontWeight: '500',
  },
  menuTabBtnTextActive: {
    color: '#93c5fd',
    fontWeight: '600',
  },
  subAppearanceSection: {
    marginBottom: 8,
  },
  subAppearanceSectionTitle: {
    color: '#9ca3af',
    fontSize: 10,
    fontWeight: '600',
    marginBottom: 4,
    paddingHorizontal: 2,
  },
  subPillGroup: {
    flexDirection: 'row',
    gap: 4,
  },
  subPill: {
    flex: 1,
    paddingVertical: 4,
    borderRadius: 5,
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  subPillActive: {
    backgroundColor: 'rgba(0, 113, 227, 0.22)',
    borderColor: colors.primary,
  },
  subPillText: {
    color: '#c5c9d3',
    fontSize: 10,
    fontWeight: '500',
  },
  subPillTextActive: {
    color: '#93c5fd',
    fontWeight: '600',
  },
  subFollowToggle: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 4,
    marginTop: 2,
  },
  subFollowText: {
    color: '#c5c9d3',
    fontSize: 11,
  },
  subResetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 5,
    marginTop: 4,
    gap: 4,
  },
  subResetText: {
    color: '#7a8296',
    fontSize: 10,
  },
  menuHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
    paddingHorizontal: 4,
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
  popoverScroll: {
    maxHeight: 270,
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
  timeAndChapterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  currentChapterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 113, 227, 0.16)',
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(0, 113, 227, 0.3)',
    gap: 4,
    maxWidth: 160,
  },
  currentChapterChipText: {
    color: '#93c5fd',
    fontSize: 11,
    fontWeight: '500',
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
    bottom: 58,
    right: 20,
    backgroundColor: 'rgba(17, 20, 28, 0.96)',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(238, 240, 245, 0.12)',
    width: 310,
    maxWidth: '92%',
    zIndex: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 8,
    elevation: 8,
  },
  speedMenuHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
    paddingBottom: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255, 255, 255, 0.1)',
  },
  speedMenuTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  speedMenuTitle: {
    color: '#F3F4F6',
    fontSize: 13,
    fontWeight: '600',
  },
  speedCurrentBadge: {
    backgroundColor: 'rgba(0, 164, 228, 0.18)',
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  speedCurrentBadgeText: {
    color: colors.primary,
    fontSize: 11,
    fontWeight: '700',
  },
  speedResetBtn: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  speedResetText: {
    color: '#9CA3AF',
    fontSize: 11,
    fontWeight: '500',
  },
  speedStepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 6,
    marginBottom: 10,
  },
  speedStepperBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  speedStepperBtnDisabled: {
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
  },
  speedStepperBtnText: {
    color: '#F3F4F6',
    fontSize: 12,
    fontWeight: '600',
  },
  speedStepperBtnTextDisabled: {
    color: '#4B5563',
  },
  speedStepperCenterLabel: {
    color: '#9CA3AF',
    fontSize: 11,
  },
  speedPresetsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  speedMenuItem: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
  },
  speedMenuItemActive: {
    backgroundColor: colors.primary,
  },
  speedMenuItemText: {
    color: '#D1D5DB',
    fontSize: 12,
    fontWeight: '500',
  },
  speedMenuItemTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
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
  audioTrackSubText: {
    color: '#7a8296',
    fontSize: 10,
    marginTop: 2,
  },
  delayBox: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(238, 240, 245, 0.08)',
  },
  delayLabel: {
    color: '#9ca3af',
    fontSize: 11,
    fontWeight: '600',
    marginBottom: 6,
    paddingHorizontal: 4,
  },
  delayRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#181c26',
    borderRadius: 6,
    padding: 3,
  },
  delayBtn: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 4,
  },
  delayBtnText: {
    color: '#eef0f5',
    fontSize: 12,
    fontWeight: '600',
  },
  delayValueText: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  lockedOverlay: {
    position: 'absolute',
    zIndex: 100,
  },
  lockedUnlockBtn: {
    backgroundColor: 'rgba(17, 20, 28, 0.92)',
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.4)',
    borderRadius: 24,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 8,
    elevation: 8,
    gap: 8,
  },
  lockedUnlockText: {
    color: '#FBBF24',
    fontSize: 13,
    fontWeight: '600',
  },
  skipActionsRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginBottom: 8,
    gap: 10,
  },
  skipPromptBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(17, 20, 28, 0.88)',
    borderWidth: 1,
    borderColor: 'rgba(238, 240, 245, 0.2)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    gap: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 4,
  },
  skipPromptText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },
  danmakuHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  danmakuSwitchBtn: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  danmakuSwitchBtnActive: {
    backgroundColor: 'rgba(59, 130, 246, 0.25)',
    borderWidth: 1,
    borderColor: '#60A5FA',
  },
  danmakuSwitchText: {
    color: '#9ca3af',
    fontSize: 11,
    fontWeight: '600',
  },
  danmakuSwitchTextActive: {
    color: '#93C5FD',
  },
  danmakuSettingSection: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(238, 240, 245, 0.08)',
  },
  danmakuSectionLabel: {
    color: '#9ca3af',
    fontSize: 11,
    fontWeight: '600',
    marginBottom: 6,
    paddingHorizontal: 4,
  },
  danmakuOptionRow: {
    flexDirection: 'row',
    gap: 6,
  },
  danmakuOptionPill: {
    flex: 1,
    backgroundColor: '#181c26',
    paddingVertical: 5,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  danmakuOptionPillActive: {
    backgroundColor: 'rgba(59, 130, 246, 0.25)',
    borderWidth: 1,
    borderColor: '#60A5FA',
  },
  danmakuOptionText: {
    color: '#9ca3af',
    fontSize: 11,
    fontWeight: '500',
  },
  danmakuOptionTextActive: {
    color: '#93C5FD',
    fontWeight: '600',
  },
  danmakuRowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  danmakuToggleBtn: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
  },
  danmakuToggleBtnActive: {
    backgroundColor: 'rgba(59, 130, 246, 0.25)',
    borderWidth: 1,
    borderColor: '#60A5FA',
  },
  danmakuToggleText: {
    color: '#9ca3af',
    fontSize: 11,
    fontWeight: '500',
  },
  danmakuToggleTextActive: {
    color: '#93C5FD',
    fontWeight: '600',
  },
  onlineSubtitleSearchBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(59, 130, 246, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(96, 165, 250, 0.35)',
    borderRadius: 8,
    paddingVertical: 7,
    marginTop: 8,
    gap: 6,
  },
  onlineSubtitleSearchText: {
    color: '#93C5FD',
    fontSize: 12,
    fontWeight: '600',
  },
  bottomEpisodeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    marginRight: 6,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },
  episodeDrawer: {
    position: 'absolute',
    width: 290,
    backgroundColor: 'rgba(15, 18, 28, 0.96)',
    borderLeftWidth: 1,
    borderLeftColor: 'rgba(255, 255, 255, 0.1)',
    zIndex: 100,
    paddingLeft: 16,
  },
  episodeDrawerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.08)',
    marginBottom: 8,
  },
  episodeDrawerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  episodeDrawerTitle: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  episodeDrawerCount: {
    color: '#9CA3AF',
    fontSize: 12,
  },
  episodeScroll: {
    flex: 1,
  },
  episodeScrollContent: {
    paddingVertical: 4,
    gap: 8,
  },
  episodeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  episodeCardActive: {
    backgroundColor: 'rgba(0, 113, 227, 0.18)',
    borderColor: colors.primary,
  },
  episodeNumBox: {
    width: 28,
    height: 28,
    borderRadius: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  episodeNumBoxActive: {
    backgroundColor: colors.primary,
  },
  episodeNumText: {
    color: '#E5E7EB',
    fontSize: 12,
    fontWeight: '700',
  },
  episodeNumTextPlayed: {
    color: '#6B7280',
  },
  episodeInfoCol: {
    flex: 1,
  },
  episodeTitleText: {
    color: '#D1D5DB',
    fontSize: 13,
    fontWeight: '500',
  },
  episodeTitleTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  episodeDurationText: {
    color: '#9CA3AF',
    fontSize: 11,
    marginTop: 2,
  },
  playingBadge: {
    backgroundColor: colors.primary,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    marginLeft: 6,
  },
  playingBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '600',
  },
  subActionRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
  },
  localSubtitleBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: 'rgba(52, 211, 153, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(52, 211, 153, 0.35)',
    borderRadius: 8,
    paddingVertical: 8,
  },
  localSubtitleBtnText: {
    color: '#34D399',
    fontSize: 12,
    fontWeight: '600',
  },
  abRepeatBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: 'rgba(20, 24, 33, 0.92)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    marginBottom: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.15)',
  },
  abStatusGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  abBarTitle: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '600',
  },
  abControlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  abPointBtn: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 5,
  },
  abPointBtnActive: {
    backgroundColor: 'rgba(52, 211, 153, 0.25)',
    borderWidth: 1,
    borderColor: '#34D399',
  },
  abPointBtnText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '600',
  },
  abFineTuneGroup: {
    flexDirection: 'row',
    gap: 3,
  },
  abFineTuneBtn: {
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 4,
  },
  abFineTuneText: {
    color: '#c5c9d3',
    fontSize: 10,
    fontWeight: '500',
  },
  abClearBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: 'rgba(239, 68, 68, 0.15)',
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 5,
  },
  abClearText: {
    color: '#EF4444',
    fontSize: 10,
    fontWeight: '600',
  },
  seekBarABHighlight: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    backgroundColor: 'rgba(52, 211, 153, 0.45)',
    borderRadius: 2,
  },
  seekBarABMarker: {
    position: 'absolute',
    top: -5,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: '#34D399',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: -7,
    zIndex: 10,
  },
  seekBarABMarkerText: {
    color: '#000000',
    fontSize: 9,
    fontWeight: '900',
  },
  filterDescText: {
    color: '#9CA3AF',
    fontSize: 10,
    marginTop: 2,
  },
  seekBarBookmarkMarker: {
    position: 'absolute',
    top: -2,
    width: 3,
    height: 8,
    borderRadius: 1.5,
    backgroundColor: '#FBBF24',
    marginLeft: -1.5,
    zIndex: 12,
  },
  delayHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  delayResetText: {
    color: '#60A5FA',
    fontSize: 11,
    fontWeight: '600',
  },
  delayPresetRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 8,
    gap: 4,
  },
  delayPresetChip: {
    flex: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    paddingVertical: 3,
    borderRadius: 4,
    alignItems: 'center',
  },
  delayPresetChipActive: {
    backgroundColor: 'rgba(0, 113, 227, 0.25)',
    borderWidth: 1,
    borderColor: '#60A5FA',
  },
  delayPresetChipText: {
    color: '#9CA3AF',
    fontSize: 10,
    fontWeight: '500',
  },
  delayPresetChipTextActive: {
    color: '#60A5FA',
    fontWeight: '700',
  },
  dualBadgeMini: {
    color: '#FDE68A',
    fontSize: 9,
    fontWeight: '700',
    marginLeft: 3,
  },
  dualSubBox: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
  },
  dualSubHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  dualSubTitle: {
    color: '#FDE68A',
    fontSize: 11,
    fontWeight: '700',
  },
  dualSubActiveLabel: {
    color: '#D1D5DB',
    fontSize: 10,
    marginBottom: 6,
  },
  dualSubPillScroll: {
    gap: 6,
    paddingVertical: 2,
  },
  dualSubImportPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(253, 230, 138, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(253, 230, 138, 0.35)',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  dualSubImportPillText: {
    color: '#FDE68A',
    fontSize: 10,
    fontWeight: '600',
  },
  dualSubTrackPill: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    maxWidth: 120,
  },
  dualSubTrackPillActive: {
    backgroundColor: 'rgba(245, 158, 11, 0.25)',
    borderWidth: 1,
    borderColor: '#F59E0B',
  },
  dualSubTrackPillText: {
    color: '#D1D5DB',
    fontSize: 10,
  },
  dualSubTrackPillTextActive: {
    color: '#FDE68A',
    fontWeight: '700',
  },
  seekBarTrackActive: {
    height: 5,
    borderRadius: 2.5,
  },
  seekBarThumbActive: {
    width: 16,
    height: 16,
    borderRadius: 8,
    top: -5.5,
    marginLeft: -8,
    backgroundColor: '#FFFFFF',
    borderWidth: 2,
    borderColor: colors.primary,
  },
  scrubPreviewCard: {
    position: 'absolute',
    bottom: 66,
    width: 156,
    backgroundColor: 'rgba(15, 23, 42, 0.94)',
    borderRadius: 10,
    padding: 4,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.45,
    shadowRadius: 8,
    elevation: 6,
    zIndex: 35,
  },
  scrubThumbBox: {
    width: 148,
    height: 83,
    borderRadius: 7,
    overflow: 'hidden',
    backgroundColor: '#0B0F1A',
    marginBottom: 4,
  },
  scrubThumbImage: {
    width: '100%',
    height: '100%',
  },
  scrubMetaBox: {
    alignItems: 'center',
    paddingVertical: 2,
    paddingHorizontal: 4,
  },
  scrubTimeText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  scrubChapterText: {
    color: '#93C5FD',
    fontSize: 10,
    fontWeight: '500',
    marginTop: 1,
  },
  seekHudThumbWrap: {
    width: 148,
    height: 83,
    borderRadius: 8,
    overflow: 'hidden',
    backgroundColor: '#0B0F1A',
    marginBottom: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  seekHudThumbImage: {
    width: '100%',
    height: '100%',
  },
  seekHudChapterText: {
    color: '#93C5FD',
    fontSize: 11,
    fontWeight: '600',
    marginTop: 2,
    maxWidth: 180,
  },
  moreDrawer: {
    position: 'absolute',
    width: 300,
    backgroundColor: 'rgba(15, 18, 28, 0.96)',
    borderLeftWidth: 1,
    borderLeftColor: 'rgba(255, 255, 255, 0.1)',
    zIndex: 100,
    paddingLeft: 16,
  },
  moreDrawerScrollContent: {
    paddingTop: 4,
    paddingBottom: 16,
  },
  moreDrawerSectionTitle: {
    color: '#9CA3AF',
    fontSize: 11,
    fontWeight: '600',
    marginTop: 10,
    marginBottom: 8,
    letterSpacing: 0.3,
  },
  moreDrawerGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  moreDrawerTile: {
    width: '31%',
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.09)',
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  moreDrawerTileActive: {
    backgroundColor: 'rgba(0, 113, 227, 0.22)',
    borderColor: colors.primary,
  },
  moreDrawerTileLabel: {
    color: '#E5E7EB',
    fontSize: 11,
    fontWeight: '500',
    textAlign: 'center',
  },
});
