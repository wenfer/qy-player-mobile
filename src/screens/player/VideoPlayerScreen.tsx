import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  AppState,
  View,
  Text,
  StyleSheet,
  StatusBar,
  BackHandler,
  TouchableOpacity,
  useWindowDimensions,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Video, {
  VideoRef,
  OnProgressData,
  OnLoadData,
  OnSeekData,
  OnVideoErrorData,
  OnPictureInPictureStatusChangedData,
  SelectedTrackType,
} from 'react-native-video';
import {
  VideoPlaybackService,
  PlaybackStreamMode,
} from '../../services/playback/video-playback-service';
import {
  resolveInitialPlaybackTarget,
  evaluateInitialSeekProgressWithTimestamp,
} from '../../services/playback/resume-seek-helper';
import { JellyfinItem, JellyfinMediaSource } from '../../services/api/jellyfin-client';
import { UnifiedMediaItem } from '../../services/media-source/types';
import { PlaybackStrategyEngine } from '../../services/playback/playback-strategy';
import { playbackMetrics } from '../../services/metrics/playback-metrics';
import { clientManager } from '../../services/api/client-manager';
import {
  PlayerControls,
  PlayerControlsRef,
  SubtitleTrackOption,
} from '../../components/player/PlayerControls';
import {
  extractSubtitlesFromMediaItem,
  mergeTextTracks,
} from '../../services/playback/subtitle-helper';
import {
  extractAudioTracksFromMediaItem,
  AudioTrackOption,
} from '../../services/playback/audio-helper';
import {
  resolveSmartAudioTrack,
  resolveSmartSubtitleTrack,
} from '../../services/playback/track-matcher';
import { useTrackMemoryStore } from '../../services/storage/track-memory-store';
import { useSubtitleSettingsStore } from '../../services/storage/subtitle-settings';
import { useSkipSettingsStore } from '../../services/storage/skip-settings';
import { useAudioSettingsStore } from '../../services/storage/audio-settings';
import { useGestureSettingsStore } from '../../services/storage/gesture-settings';
import {
  useWatchHistoryStore,
  setRecentPlaybackProgress,
  getRecentPlaybackProgress,
} from '../../services/storage/watch-history-store';
import { usePlaybackSettingsStore } from '../../services/storage/playback-settings';
import { SleepTimerService } from '../../services/storage/sleep-timer-store';
import { GestureOverlay } from '../../components/player/GestureOverlay';
import { DanmakuOverlay } from '../../components/player/DanmakuOverlay';
import { DualSubtitleOverlay } from '../../components/player/DualSubtitleOverlay';
import { SubtitleCue, parseSubtitleCues } from '../../services/playback/srt-parser';
import { resolveScrubPreview, ScrubPreviewResult } from '../../services/playback/trickplay-helper';
import { OnlineSubtitleModal } from '../../components/player/OnlineSubtitleModal';
import { CastModal } from '../../components/player/CastModal';
import { ExternalPlayerModal } from '../../components/player/ExternalPlayerModal';
import { StatsForNerdsModal, StatsForNerdsData } from '../../components/player/StatsForNerdsModal';
import { BookmarkDrawer } from '../../components/player/BookmarkDrawer';
import { KeyboardShortcutsModal } from '../../components/player/KeyboardShortcutsModal';
import { useBookmarkStore } from '../../services/storage/bookmark-store';
import { extractMediaSpecs, formatSourceLabel } from '../../services/playback/media-spec-helper';
import { QualityPreset, getQualityPresetById } from '../../services/playback/quality-preset-helper';
import { DanmakuComment } from '../../services/danmaku/danmaku-types';
import { fetchOnlineDanmaku, useDanmakuSettingsStore } from '../../services/danmaku/danmaku-service';
import { AutoNextOverlay } from '../../components/player/AutoNextOverlay';
import {
  ChapterOption,
  extractChaptersFromMediaItem,
  findCurrentChapter,
  getNextChapter,
  getPreviousChapter,
} from '../../services/playback/chapter-helper';
import { useToast } from '../../components/common/Toast';
import { debugLogger } from '../../services/diagnostics/debug-logger';
import { traktService } from '../../services/sync/trakt-service';
import { guardProFeature, useLicenseStore } from '../../stores/license-store';
import {
  ABRepeatState,
  INITIAL_AB_REPEAT_STATE,
  setPointA,
  setPointB,
  clearABRepeat,
  adjustPointA,
  adjustPointB,
  shouldLoopBack,
  formatABTime,
} from '../../services/playback/ab-repeat-helper';
import {
  getVideoFilterOverlayStyle,
  VIDEO_FILTER_OPTIONS,
} from '../../services/playback/video-filter-helper';
import { useVideoFilterStore } from '../../services/storage/video-filter-store';
import { pickLocalSubtitleFile, readLocalSubtitleContent } from '../../services/playback/local-subtitle-helper';
import {
  useBufferSettingsStore,
  BUFFER_PRESET_OPTIONS,
} from '../../services/storage/buffer-settings';
import { usePiPStore } from '../../stores/pip-store';

export interface VideoPlayerScreenProps {
  item: JellyfinItem | UnifiedMediaItem;
  customStreamUrl?: string;
  customHeaders?: Record<string, string>;
  previousEpisode?: JellyfinItem | UnifiedMediaItem;
  nextEpisode?: JellyfinItem | UnifiedMediaItem;
  seriesEpisodes?: (JellyfinItem | UnifiedMediaItem)[];
  initialStartTimeSeconds?: number;
  onClose: () => void;
  onPlayPreviousEpisode?: (prevEp: JellyfinItem | UnifiedMediaItem) => void;
  onPlayNextEpisode?: (nextEp: JellyfinItem | UnifiedMediaItem) => void;
  onSelectEpisode?: (ep: JellyfinItem | UnifiedMediaItem) => void;
}

export const VideoPlayerScreen: React.FC<VideoPlayerScreenProps> = ({
  item,
  customStreamUrl,
  customHeaders,
  previousEpisode,
  nextEpisode,
  seriesEpisodes,
  initialStartTimeSeconds,
  onClose,
  onPlayPreviousEpisode,
  onPlayNextEpisode,
  onSelectEpisode,
}) => {
  const { showError, showInfo, showSuccess } = useToast();
  const insets = useSafeAreaInsets();
  const client = clientManager.getActiveClient();

  const videoRef = useRef<VideoRef | null>(null);
  const playbackServiceRef = useRef<VideoPlaybackService | null>(null);
  const currentTimeRef = useRef(0);
  const lastHistoryRecordedRef = useRef(0);

  const {
    rememberSpeed,
    defaultSpeed,
    lastSpeed,
    setLastSpeed,
    showStatsForNerds: defaultShowStats,
    defaultQualityPreset,
  } = usePlaybackSettingsStore();

  // Playback state
  const [qualityPresetId, setQualityPresetId] = useState<string>(
    defaultQualityPreset || 'direct'
  );
  const currentQualityPreset = useMemo(
    () => getQualityPresetById(qualityPresetId),
    [qualityPresetId]
  );
  const [streamMode, setStreamMode] = useState<PlaybackStreamMode>(
    currentQualityPreset.mode
  );
  const [isPlaying, setIsPlaying] = useState(true);
  const [isBuffering, setIsBuffering] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const initialSpeed = rememberSpeed ? (lastSpeed || 1.0) : (defaultSpeed || 1.0);
  const [playbackRate, setPlaybackRate] = useState(initialSpeed);
  const normalRateRef = useRef(initialSpeed);
  const [volume, setVolume] = useState(1.0);
  const [brightness, setBrightness] = useState(0.5);
  const [bufferedSeconds, setBufferedSeconds] = useState(0);
  const [showStatsModal, setShowStatsModal] = useState(defaultShowStats);
  const [isFullScreen, setIsFullScreen] = useState(true);
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();

  // Danmaku comments fetched from online API
  const [danmakuComments, setDanmakuComments] = useState<DanmakuComment[]>([]);
  const { enabled: danmakuEnabled, timeOffset: danmakuTimeOffset } = useDanmakuSettingsStore();

  useEffect(() => {
    if (!danmakuEnabled) {
      return;
    }

    const controller = new AbortController();
    const isJellyfin = 'Id' in item;
    const seriesName = isJellyfin ? item.SeriesName : undefined;
    const seasonNumber = isJellyfin ? item.ParentIndexNumber : undefined;
    const episodeNumber = isJellyfin ? item.IndexNumber : undefined;
    const mediaTitle = isJellyfin ? item.Name : item.title;
    const mediaPath = isJellyfin ? item.MediaSources?.[0]?.Path : undefined;

    fetchOnlineDanmaku(
      {
        title: mediaTitle,
        seriesName,
        seasonNumber,
        episodeNumber,
        path: mediaPath,
      },
      { signal: controller.signal }
    )
      .then((comments) => {
        if (!controller.signal.aborted) {
          setDanmakuComments(comments);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setDanmakuComments([]);
        }
      });

    return () => {
      controller.abort();
    };
  }, [item, danmakuEnabled]);
  const [resizeMode, setResizeMode] = useState<'contain' | 'cover' | 'stretch'>('contain');
  const [repeatMode, setRepeatMode] = useState<'off' | 'one' | 'all'>('off');
  const [isMirrored, setIsMirrored] = useState(false);
  const [isPortrait, setIsPortrait] = useState(false);
  const [showKeyboardShortcuts, setShowKeyboardShortcuts] = useState(false);

  // A-B Repeat state
  const [abRepeat, setAbRepeat] = useState<ABRepeatState>(INITIAL_AB_REPEAT_STATE);

  // Video Filter / Picture Quality Equalizer
  const { activeFilter, setFilterMode } = useVideoFilterStore();
  const [isInPiP, setIsInPiP] = useState(false);

  // Playback Buffer & Preload Strategy
  const { bufferMode, getBufferConfig } = useBufferSettingsStore();
  const bufferConfig = getBufferConfig();

  // Skip Intro & Outro settings
  const {
    skipIntroSeconds,
    skipOutroSeconds,
    autoSkipIntro,
    autoSkipOutro,
    autoPlayNextEpisode,
    autoPlayCountdownSeconds,
  } = useSkipSettingsStore();

  const { audioBoost, nightMode, audioDelay } = useAudioSettingsStore();

  const itemId = 'Id' in item ? item.Id : item.id;

  // Multi-version media source resolution
  const [activeSourceId, setActiveSourceId] = useState<string | null>(null);

  const mediaSources: JellyfinMediaSource[] = useMemo(() => {
    return 'MediaSources' in item && Array.isArray(item.MediaSources) ? item.MediaSources : [];
  }, [item]);

  const effectiveMediaSourceId = useMemo(() => {
    if (activeSourceId && mediaSources.some((s) => s.Id === activeSourceId)) {
      return activeSourceId;
    }
    return mediaSources[0]?.Id || itemId;
  }, [activeSourceId, mediaSources, itemId]);

  const handleSelectMediaSource = useCallback(
    (sourceId: string) => {
      if (sourceId === effectiveMediaSourceId) return;
      const targetSource = mediaSources.find((s) => s.Id === sourceId);
      if (!targetSource) return;

      const label = formatSourceLabel(targetSource);
      showInfo(`已切换至版本「${label}」`);
      setActiveSourceId(sourceId);

      if (videoRef.current) {
        videoRef.current.seek(currentTime);
      }
    },
    [effectiveMediaSourceId, mediaSources, showInfo, currentTime]
  );

  // Series / Episode navigation resolution
  const currentEpisodeIndex = useMemo(() => {
    if (!seriesEpisodes || seriesEpisodes.length === 0) return -1;
    return seriesEpisodes.findIndex((e) => {
      const eId = 'Id' in e ? e.Id : e.id;
      return eId === itemId;
    });
  }, [seriesEpisodes, itemId]);

  const resolvedPrevEpisode = useMemo(() => {
    if (previousEpisode) return previousEpisode;
    if (currentEpisodeIndex > 0 && seriesEpisodes) {
      return seriesEpisodes[currentEpisodeIndex - 1];
    }
    return undefined;
  }, [previousEpisode, currentEpisodeIndex, seriesEpisodes]);

  const resolvedNextEpisode = useMemo(() => {
    if (nextEpisode) return nextEpisode;
    if (
      currentEpisodeIndex >= 0 &&
      seriesEpisodes &&
      currentEpisodeIndex + 1 < seriesEpisodes.length
    ) {
      return seriesEpisodes[currentEpisodeIndex + 1];
    }
    return undefined;
  }, [nextEpisode, currentEpisodeIndex, seriesEpisodes]);

  const isSeries = Boolean(
    ('Type' in item && item.Type === 'Episode') ||
    ('SeriesName' in item && Boolean(item.SeriesName)) ||
    ('type' in item && item.type === 'episode') ||
    Boolean(seriesEpisodes && seriesEpisodes.length > 0) ||
    Boolean(previousEpisode) ||
    Boolean(nextEpisode)
  );

  const seriesKey = isSeries
    ? (('SeriesId' in item && item.SeriesId) ||
       ('SeriesName' in item && item.SeriesName) ||
       ('seriesId' in item && (item as any).seriesId) ||
       ('seriesName' in item && (item as any).seriesName) ||
       'unknown_series')
    : undefined;

  const hasPreviousEpisode = Boolean(resolvedPrevEpisode);
  const hasNextEpisode = Boolean(resolvedNextEpisode);

  const handlePlayPrevious = useCallback(() => {
    if (resolvedPrevEpisode && onPlayPreviousEpisode) {
      const epLabel =
        'IndexNumber' in resolvedPrevEpisode && resolvedPrevEpisode.IndexNumber
          ? `第 ${resolvedPrevEpisode.IndexNumber} 集`
          : ('Name' in resolvedPrevEpisode ? resolvedPrevEpisode.Name : resolvedPrevEpisode.title);
      showInfo(`正在播放上一集: ${epLabel}`);
      onPlayPreviousEpisode(resolvedPrevEpisode);
    }
  }, [resolvedPrevEpisode, onPlayPreviousEpisode, showInfo]);

  const persistCurrentProgressRef = useRef<(markFinished?: boolean) => void>(() => {});

  const handlePlayNext = useCallback(() => {
    if (resolvedNextEpisode && onPlayNextEpisode) {
      persistCurrentProgressRef.current(false);
      const epLabel =
        'IndexNumber' in resolvedNextEpisode && resolvedNextEpisode.IndexNumber
          ? `第 ${resolvedNextEpisode.IndexNumber} 集`
          : ('Name' in resolvedNextEpisode ? resolvedNextEpisode.Name : resolvedNextEpisode.title);
      showInfo(`正在播放下一集: ${epLabel}`);
      onPlayNextEpisode(resolvedNextEpisode);
    }
  }, [resolvedNextEpisode, onPlayNextEpisode, showInfo]);

  const handleSelectEpisode = useCallback(
    (ep: JellyfinItem | UnifiedMediaItem) => {
      persistCurrentProgressRef.current(false);
      const epLabel =
        'IndexNumber' in ep && ep.IndexNumber
          ? `第 ${ep.IndexNumber} 集`
          : ('Name' in ep ? ep.Name : ep.title);
      showInfo(`正在切换至: ${epLabel}`);
      if (onSelectEpisode) {
        onSelectEpisode(ep);
      } else if (onPlayNextEpisode) {
        onPlayNextEpisode(ep);
      }
    },
    [onSelectEpisode, onPlayNextEpisode, showInfo]
  );

  // Compute hardware decode & HDR capability badge
  const strategyBadge = useMemo(() => {
    if ('MediaStreams' in item && item.MediaStreams) {
      const videoStream = item.MediaStreams.find((s) => s.Type === 'Video');
      const rangeType = videoStream?.VideoRangeType || '';
      const profile = videoStream?.Profile || '';
      if (rangeType.includes('DOVI') || profile.includes('Dolby Vision')) {
        return 'Dolby Vision';
      } else if (rangeType.includes('HDR10')) {
        return 'HDR10';
      } else if (rangeType.includes('HLG')) {
        return 'HLG';
      }
    }
    return undefined;
  }, [item]);

  // Gesture HUD states
  const controlsRef = useRef<PlayerControlsRef>(null);
  const brightnessTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const volumeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seekTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [brightnessHud, setBrightnessHud] = useState<number | null>(null);
  const [volumeHud, setVolumeHud] = useState<number | null>(null);
  const [seekHud, setSeekHud] = useState<{ targetTime: number; delta: number } | null>(null);
  const [isFastForwarding, setIsFastForwarding] = useState(false);

  // Gesture settings and double-tap visual feedback
  const {
    doubleTapSeekSeconds,
    longPressRate,
    enableEdgeGestures,
    invertEdgeGestures,
    enableSwipeSeek,
    seekSensitivity,
    enableDoubleTapSeek,
    enableLongPressSpeed,
  } = useGestureSettingsStore();
  const [doubleTapFeedback, setDoubleTapFeedback] = useState<'rewind' | 'forward' | null>(null);
  const doubleTapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // AutoNext state (AC-VIDEO-04)
  const [autoNextActiveForId, setAutoNextActiveForId] = useState<string | null>(null);
  const showAutoNext = autoNextActiveForId === itemId;
  const autoNextDismissedRef = useRef(false);

  // Stable deterministic playSessionId per item
  const playSessionId = `qy_session_${itemId}`;

  // Subtitle settings & auto-selection (T-16 & Default Subtitle)
  const {
    autoLoadSubtitles,
    preferChinese,
    preferBilingual,
    fontSize: subtitleFontSize,
    bottomPadding: subtitleBottomPadding,
    opacity: subtitleOpacity,
    subtitlesFollowVideo,
  } = useSubtitleSettingsStore();
  const subtitleSettings = useMemo(
    () => ({ autoLoadSubtitles, preferChinese, preferBilingual }),
    [autoLoadSubtitles, preferChinese, preferBilingual]
  );

  const subtitleStyle = useMemo(
    () => ({
      fontSize: subtitleFontSize,
      paddingBottom: subtitleBottomPadding,
      opacity: subtitleOpacity,
      subtitlesFollowVideo,
    }),
    [subtitleFontSize, subtitleBottomPadding, subtitleOpacity, subtitlesFollowVideo]
  );

  // Subtitle track extraction from item metadata
  const itemSubtitles: SubtitleTrackOption[] = useMemo(() => {
    return extractSubtitlesFromMediaItem(item);
  }, [item]);

  // Dynamic text tracks reported by player engine (e.g. embedded container tracks)
  const [dynamicTextTracks, setDynamicTextTracks] = useState<SubtitleTrackOption[]>([]);

  // Effective available subtitles
  const subtitles: SubtitleTrackOption[] = useMemo(() => {
    return dynamicTextTracks.length > 0 ? dynamicTextTracks : itemSubtitles;
  }, [dynamicTextTracks, itemSubtitles]);

  // Default subtitle track index resolution
  const userSelectedSubtitleRef = useRef(false);
  const lastItemIdRef = useRef(itemId);

  const [selectedSubtitleIndex, setSelectedSubtitleIndex] = useState<number>(() => {
    const seriesPref = seriesKey
      ? useTrackMemoryStore.getState().getSeriesPreference(seriesKey)
      : undefined;
    return resolveSmartSubtitleTrack(itemSubtitles, {
      seriesPref,
      subtitleSettings,
    });
  });

  const handleSelectSubtitle = useCallback(
    (index: number) => {
      userSelectedSubtitleRef.current = true;
      setSelectedSubtitleIndex(index);
      if (seriesKey) {
        if (index < 0) {
          useTrackMemoryStore.getState().saveSeriesSubtitlePreference(seriesKey, {
            isDisabled: true,
          });
        } else {
          const selectedTrack = subtitles.find((t) => t.index === index);
          if (selectedTrack) {
            useTrackMemoryStore.getState().saveSeriesSubtitlePreference(seriesKey, {
              language: selectedTrack.language,
              title: selectedTrack.title,
              isDisabled: false,
            });
          }
        }
      }
    },
    [seriesKey, subtitles]
  );

  const [showOnlineSubtitleModal, setShowOnlineSubtitleModal] = useState(false);
  const [showCastModal, setShowCastModal] = useState(false);
  const [showExternalPlayerModal, setShowExternalPlayerModal] = useState(false);
  const [showBookmarkDrawer, setShowBookmarkDrawer] = useState(false);
  const [isAudioOnly, setIsAudioOnly] = useState(false);

  // Playback resume banner info
  const [resumeBannerInfo, setResumeBannerInfo] = useState<{
    resumeTime: number;
    formattedTime: string;
  } | null>(null);

  useEffect(() => {
    if (resumeBannerInfo) {
      const timer = setTimeout(() => {
        setResumeBannerInfo(null);
      }, 7000);
      return () => clearTimeout(timer);
    }
  }, [resumeBannerInfo]);

  const { bookmarks: allBookmarks } = useBookmarkStore();
  const activeBookmarks = useMemo(() => allBookmarks[itemId] || [], [allBookmarks, itemId]);
  const primaryUrl = client ? client.getImageUrl(itemId, 'Primary', 400) : undefined;

  const handleApplyOnlineSubtitle = useCallback((track: SubtitleTrackOption) => {
    setDynamicTextTracks((prev) => {
      const exists = prev.some((t) => t.index === track.index);
      return exists ? prev : [...prev, track];
    });
    setSelectedSubtitleIndex(track.index);
    userSelectedSubtitleRef.current = true;
  }, []);

  // Audio track support
  const itemAudioTracks: AudioTrackOption[] = useMemo(() => {
    return extractAudioTracksFromMediaItem(item);
  }, [item]);

  // Chapters support
  const chapters: ChapterOption[] = useMemo(() => {
    return extractChaptersFromMediaItem(item);
  }, [item]);

  const currentChapter = useMemo(() => {
    return findCurrentChapter(chapters, currentTime);
  }, [chapters, currentTime]);

  const [dynamicAudioTracks, setDynamicAudioTracks] = useState<AudioTrackOption[]>([]);

  const audioTracks: AudioTrackOption[] = useMemo(() => {
    return dynamicAudioTracks.length > 0 ? dynamicAudioTracks : itemAudioTracks;
  }, [dynamicAudioTracks, itemAudioTracks]);

  const [selectedAudioTrackIndex, setSelectedAudioTrackIndex] = useState<number>(() => {
    const seriesPref = seriesKey
      ? useTrackMemoryStore.getState().getSeriesPreference(seriesKey)
      : undefined;
    const { preferAudioLanguage } = useAudioSettingsStore.getState();
    return resolveSmartAudioTrack(itemAudioTracks, {
      seriesPref,
      globalPref: preferAudioLanguage,
    });
  });

  const handleSelectAudioTrack = useCallback(
    (index: number) => {
      setSelectedAudioTrackIndex(index);
      showInfo('已切换音轨');
      if (seriesKey) {
        const selectedTrack = audioTracks.find((t) => t.index === index);
        if (selectedTrack) {
          useTrackMemoryStore.getState().saveSeriesAudioPreference(seriesKey, {
            language: selectedTrack.language,
            title: selectedTrack.title,
          });
        }
      }
    },
    [showInfo, seriesKey, audioTracks]
  );

  // Screen lock state
  const [isScreenLocked, setIsScreenLocked] = useState(false);
  const handleToggleScreenLock = useCallback(() => {
    setIsScreenLocked((prev) => {
      const next = !prev;
      showInfo(next ? '屏幕手势已锁定' : '屏幕手势已解锁');
      return next;
    });
  }, [showInfo]);

  // Subtitle delay offset
  const [subtitleDelay, setSubtitleDelay] = useState(0);
  const handleAdjustSubtitleDelay = useCallback((delta: number) => {
    setSubtitleDelay((prev) => {
      const next = Math.round((prev + delta) * 10) / 10;
      showInfo(`字幕同步: ${next > 0 ? '+' : ''}${next.toFixed(1)}s`);
      return next;
    });
  }, [showInfo]);

  // Sleep Timer countdown monitor
  useEffect(() => {
    const timer = setInterval(() => {
      if (SleepTimerService.isExpired()) {
        SleepTimerService.cancelTimer();
        setIsPlaying(false);
        showInfo('睡眠定时器已生效，已自动暂停播放');
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [showInfo]);

  // Re-resolve default subtitle & audio track when active media item changes (e.g. next episode)
  useEffect(() => {
    if (lastItemIdRef.current !== itemId) {
      lastItemIdRef.current = itemId;
      userSelectedSubtitleRef.current = false;
      setDynamicTextTracks([]);
      setDynamicAudioTracks([]);
      setSubtitleDelay(0);

      const seriesPref = seriesKey
        ? useTrackMemoryStore.getState().getSeriesPreference(seriesKey)
        : undefined;
      const { preferAudioLanguage } = useAudioSettingsStore.getState();

      const defaultIdx = resolveSmartSubtitleTrack(itemSubtitles, {
        seriesPref,
        subtitleSettings,
      });
      setSelectedSubtitleIndex(defaultIdx);

      const smartAudio = resolveSmartAudioTrack(itemAudioTracks, {
        seriesPref,
        globalPref: preferAudioLanguage,
      });
      setSelectedAudioTrackIndex(smartAudio);
    }
  }, [itemId, itemSubtitles, subtitleSettings, itemAudioTracks, seriesKey]);

  const initialSeekTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const initialSeekVerifyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const durationRef = useRef(0);
  const hasPersistedExitRef = useRef(false);

  const persistCurrentProgress = useCallback(
    (markFinished = false) => {
      hasPersistedExitRef.current = true;
      const exitPos = currentTimeRef.current;
      const effectiveDur = duration > 0 ? duration : durationRef.current;
      const isCompleted = markFinished || (effectiveDur > 0 && exitPos >= effectiveDur * 0.95);
      if (exitPos > 0 || markFinished) {
        setRecentPlaybackProgress(itemId, exitPos, effectiveDur, isCompleted);
        const exitTitle =
          'SeriesName' in item && item.SeriesName
            ? item.SeriesName
            : 'Name' in item
              ? item.Name
              : item.title;
        const exitSubtitle =
          'SeriesName' in item && item.SeriesName
            ? `S${item.ParentIndexNumber ?? 1} E${item.IndexNumber ?? 1} · ${item.Name}`
            : 'overview' in item
              ? item.overview
              : undefined;
        useWatchHistoryStore.getState().addOrUpdateRecord({
          itemId,
          title: exitTitle,
          subtitle: exitSubtitle,
          posterUrl: client && 'Id' in item ? client.getImageUrl(item.Id, 'Primary', 300) : undefined,
          type: 'Type' in item ? item.Type : 'Video',
          positionSeconds: Math.floor(exitPos),
          durationSeconds: Math.floor(effectiveDur),
          isFinished: isCompleted,
          rawItem: item,
        });
      }

      playbackMetrics.endSession(playSessionId, exitPos, markFinished);
      if ('Id' in item && 'Name' in item) {
        const dur = effectiveDur > 0 ? effectiveDur : 1;
        const progressPct = markFinished ? 100 : (exitPos / dur) * 100;
        if (useLicenseStore.getState().hasFeature('trakt-sync')) {
          traktService.scrobbleStop(item as JellyfinItem, progressPct);
        }
      }
      if (playbackServiceRef.current) {
        playbackServiceRef.current.destroy();
      }
    },
    [client, duration, item, itemId, playSessionId]
  );

  useEffect(() => {
    persistCurrentProgressRef.current = persistCurrentProgress;
  }, [persistCurrentProgress]);

  const handleExit = useCallback(() => {
    if (brightnessTimerRef.current) clearTimeout(brightnessTimerRef.current);
    if (volumeTimerRef.current) clearTimeout(volumeTimerRef.current);
    if (seekTimerRef.current) clearTimeout(seekTimerRef.current);
    if (initialSeekTimerRef.current) clearTimeout(initialSeekTimerRef.current);
    if (initialSeekVerifyTimerRef.current) clearTimeout(initialSeekVerifyTimerRef.current);

    persistCurrentProgress(false);
    VideoPlaybackService.lockPortrait();
    onClose();
  }, [onClose, persistCurrentProgress]);

  const handleExitRef = useRef(handleExit);
  const isScreenLockedRef = useRef(isScreenLocked);
  const isAudioOnlyRef = useRef(isAudioOnly);
  const isInPiPRef = useRef(isInPiP);
  const showInfoRef = useRef(showInfo);
  useEffect(() => {
    handleExitRef.current = handleExit;
    isScreenLockedRef.current = isScreenLocked;
    isAudioOnlyRef.current = isAudioOnly;
    isInPiPRef.current = isInPiP;
    showInfoRef.current = showInfo;
  }, [handleExit, isScreenLocked, isAudioOnly, isInPiP, showInfo]);

  // Dedicated Orientation Lock Effect (runs strictly on mount & unmount)
  // Prevents repeated landscape/portrait flapping during playback
  useEffect(() => {
    VideoPlaybackService.lockLandscape();
    return () => {
      VideoPlaybackService.lockPortrait();
    };
  }, []);

  // Hardware back button handler on Android
  useEffect(() => {
    const backSubscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (isScreenLockedRef.current) {
        showInfoRef.current('屏幕已锁定，请先解锁');
        return true;
      }
      handleExitRef.current();
      return true;
    });
    return () => {
      backSubscription.remove();
    };
  }, []);

  // Pause video and save progress when backgrounded unless in audio-only, PiP, or auto system PiP mode
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (
        nextState === 'background' &&
        !isAudioOnlyRef.current &&
        !isInPiPRef.current &&
        !usePiPStore.getState().autoEnterSystemPiP
      ) {
        setIsPlaying(false);
        if (currentTimeRef.current > 0) {
          setRecentPlaybackProgress(itemId, currentTimeRef.current, duration);
        }
      }
    });
    return () => {
      sub.remove();
    };
  }, [itemId, duration]);

  // Capture initial resume/skip-intro target once per itemId so source stays stable
  const initialPlaybackTarget = useMemo(() => {
    return resolveInitialPlaybackTarget({
      item,
      initialStartTimeSeconds,
      recentProgress: getRecentPlaybackProgress(itemId, 120000),
      isSeries,
      autoSkipIntro,
      skipIntroSeconds,
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemId]);

  const initialStartPositionSec = initialPlaybackTarget.positionSeconds;

  const [initialSeekDoneForId, setInitialSeekDoneForId] = useState<string | null>(null);
  const [qualityResumeSec, setQualityResumeSec] = useState<number | null>(null);
  const pendingQualitySeekRef = useRef<number | null>(null);
  const pendingInitialSeekTargetRef = useRef<number | null>(
    initialStartPositionSec > 0 ? initialStartPositionSec : null
  );
  const initialSeekSettledRef = useRef(initialStartPositionSec <= 0);
  const initialSeekAttemptsRef = useRef(0);
  const lastInitialSeekAttemptAtRef = useRef(0);
  const hasShownInitialFeedbackRef = useRef(false);

  const isInitialSeeking = initialStartPositionSec > 0 && initialSeekDoneForId !== itemId;

  const effectiveStartPositionSec = qualityResumeSec ?? initialStartPositionSec;

  const markInitialSeekSettled = useCallback(() => {
    pendingInitialSeekTargetRef.current = null;
    initialSeekSettledRef.current = true;
    if (initialSeekVerifyTimerRef.current) {
      clearTimeout(initialSeekVerifyTimerRef.current);
      initialSeekVerifyTimerRef.current = null;
    }
    if (initialSeekTimerRef.current) {
      clearTimeout(initialSeekTimerRef.current);
      initialSeekTimerRef.current = null;
    }
    setInitialSeekDoneForId(itemId);
  }, [itemId]);

  const handlePlayFromBeginning = useCallback(() => {
    pendingQualitySeekRef.current = null;
    markInitialSeekSettled();
    if (videoRef.current) {
      videoRef.current.seek(0);
    }
    currentTimeRef.current = 0;
    setCurrentTime(0);
    setResumeBannerInfo(null);
    showSuccess('已从头开始播放');
  }, [markInitialSeekSettled, showSuccess]);

  // 2. Initialize Playback Service & KeepAwake
  useEffect(() => {
    hasPersistedExitRef.current = false;
    if (
      currentTimeRef.current === 0 &&
      initialStartPositionSec > 0 &&
      !initialSeekSettledRef.current
    ) {
      currentTimeRef.current = initialStartPositionSec;
    }
    // Start QoS session
    playbackMetrics.startSession(playSessionId, itemId, streamMode === 'direct');
    debugLogger.info('player', 'Enter VideoPlayerScreen', {
      itemId,
      streamMode,
      hasCustomUrl: Boolean(customStreamUrl),
    });

    // Query initial brightness
    VideoPlaybackService.getBrightness().then(setBrightness);

    if (client && !customStreamUrl && 'MediaSources' in item) {
      // Pick media source ID (or fallback to item.Id)
      const mediaSourceId = effectiveMediaSourceId;

      const service = new VideoPlaybackService({
        client,
        item: item as JellyfinItem,
        mediaSourceId,
        initialPositionSeconds: initialStartPositionSec,
        mode: streamMode,
        playSessionId,
      });

      playbackServiceRef.current = service;
      service.initialize();

      return () => {
        if (!hasPersistedExitRef.current && currentTimeRef.current > 0) {
          setRecentPlaybackProgress(itemId, currentTimeRef.current, durationRef.current);
        }
        service.destroy();
        playbackMetrics.endSession(playSessionId, currentTimeRef.current, false);
      };
    }

    return () => {
      if (!hasPersistedExitRef.current && currentTimeRef.current > 0) {
        setRecentPlaybackProgress(itemId, currentTimeRef.current, durationRef.current);
      }
      playbackMetrics.endSession(playSessionId, currentTimeRef.current, false);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, itemId, streamMode, playSessionId, customStreamUrl]);

  const resolvedCustomUrl = customStreamUrl || ('streamInfo' in item ? item.streamInfo?.url : undefined);
  const resolvedCustomHeaders = customHeaders || ('streamInfo' in item ? item.streamInfo?.headers : undefined);

  // Video stream source URL
  const mediaSourceId = effectiveMediaSourceId;
  const streamUrl = resolvedCustomUrl || (client && 'Id' in item
    ? client.getStreamingUrl(
        item.Id,
        mediaSourceId,
        currentQualityPreset.mode,
        playSessionId,
        currentQualityPreset.maxBitrate
      )
    : '');

  const videoSource = useMemo(() => {
    if (!streamUrl) return null;
    return {
      uri: streamUrl,
      headers: resolvedCustomHeaders || (client?.accessToken ? {
        'X-Emby-Token': client.accessToken,
      } : undefined),
      bufferConfig,
      ...(effectiveStartPositionSec > 0
        ? { startPosition: Math.round(effectiveStartPositionSec * 1000) }
        : {}),
    };
  }, [streamUrl, resolvedCustomHeaders, client?.accessToken, bufferConfig, effectiveStartPositionSec]);

  // Player callbacks
  const handleLoad = (data: OnLoadData) => {
    setDuration(data.duration);
    durationRef.current = data.duration;
    setIsBuffering(false);
    playbackMetrics.recordFirstFrame(playSessionId);

    // Auto-discover embedded text tracks from playback engine if available
    if (data.textTracks && data.textTracks.length > 0) {
      const merged = mergeTextTracks(data.textTracks, itemSubtitles);
      setDynamicTextTracks(merged);
      if (!userSelectedSubtitleRef.current) {
        const seriesPref = seriesKey
          ? useTrackMemoryStore.getState().getSeriesPreference(seriesKey)
          : undefined;
        const bestIdx = resolveSmartSubtitleTrack(merged, {
          seriesPref,
          subtitleSettings,
        });
        if (bestIdx >= 0) {
          setSelectedSubtitleIndex(bestIdx);
        }
      }
    }

    // Auto-discover embedded audio tracks from playback engine if available
    if (data.audioTracks && data.audioTracks.length > 0) {
      const dynamicAudios: AudioTrackOption[] = data.audioTracks.map((t) => ({
        index: t.index,
        title: t.title || t.language || `音频轨 #${t.index + 1}`,
        language: t.language,
        codec: t.type,
      }));
      setDynamicAudioTracks(dynamicAudios);

      const seriesPref = seriesKey
        ? useTrackMemoryStore.getState().getSeriesPreference(seriesKey)
        : undefined;
      const { preferAudioLanguage } = useAudioSettingsStore.getState();
      const bestAudioIdx = resolveSmartAudioTrack(dynamicAudios, {
        seriesPref,
        globalPref: preferAudioLanguage,
      });
      if (bestAudioIdx >= 0) {
        setSelectedAudioTrackIndex(bestAudioIdx);
      }
    }

    // Preserve current position across quality/mode switch or apply initial resume target
    const qualitySeekTarget = pendingQualitySeekRef.current;
    pendingQualitySeekRef.current = null;
    const seekTarget =
      qualitySeekTarget !== null && qualitySeekTarget > 0
        ? qualitySeekTarget
        : pendingInitialSeekTargetRef.current;

    if (seekTarget !== null && seekTarget > 0) {
      const clampedTarget =
        data.duration > 0 ? Math.min(seekTarget, Math.max(0, data.duration - 1)) : seekTarget;

      if (data.currentTime >= clampedTarget - 3) {
        currentTimeRef.current = data.currentTime;
        setCurrentTime(data.currentTime);
        markInitialSeekSettled();
      } else {
        pendingInitialSeekTargetRef.current = clampedTarget;
        initialSeekSettledRef.current = false;
        // Allow native startPosition a brief window to settle before issuing an explicit seek
        // so we do not cancel an in-flight AVPlayer startPosition seek on iOS.
        if (initialSeekVerifyTimerRef.current) clearTimeout(initialSeekVerifyTimerRef.current);
        initialSeekVerifyTimerRef.current = setTimeout(() => {
          const pending = pendingInitialSeekTargetRef.current;
          if (pending !== null && !initialSeekSettledRef.current && videoRef.current) {
            initialSeekAttemptsRef.current += 1;
            lastInitialSeekAttemptAtRef.current = Date.now();
            videoRef.current.seek(pending);
          }
        }, 350);

        if (initialSeekTimerRef.current) clearTimeout(initialSeekTimerRef.current);
        initialSeekTimerRef.current = setTimeout(() => {
          markInitialSeekSettled();
        }, 5000);
      }

      if (qualitySeekTarget === null && !hasShownInitialFeedbackRef.current) {
        hasShownInitialFeedbackRef.current = true;
        if (initialPlaybackTarget.reason === 'skip-intro') {
          showInfo(`已自动跳过片头 (${skipIntroSeconds}秒)`);
        } else if (clampedTarget >= 15) {
          const mins = Math.floor(clampedTarget / 60);
          const secs = Math.floor(clampedTarget % 60);
          const formatted = mins > 0 ? `${mins}分${secs > 0 ? `${secs}秒` : ''}` : `${secs}秒`;
          setResumeBannerInfo({
            resumeTime: clampedTarget,
            formattedTime: formatted,
          });
        } else {
          showInfo(`已续播至 ${Math.floor(clampedTarget / 60)} 分钟`);
        }
      }
    } else if (initialStartPositionSec > 0 && initialSeekDoneForId !== itemId) {
      markInitialSeekSettled();
    }

    if ('Id' in item && 'Name' in item) {
      const dur = data.duration > 0 ? data.duration : 1;
      const initialProgressPct = (effectiveStartPositionSec / dur) * 100;
      if (useLicenseStore.getState().hasFeature('trakt-sync')) {
        traktService.scrobbleStart(item as JellyfinItem, initialProgressPct);
      }
    }
  };

  const handleSeek = (data: OnSeekData) => {
    const pending = pendingInitialSeekTargetRef.current;
    if (pending !== null && !initialSeekSettledRef.current && data.currentTime >= pending - 5) {
      currentTimeRef.current = data.currentTime;
      setCurrentTime(data.currentTime);
      markInitialSeekSettled();
    }
  };

  const handleProgress = (data: OnProgressData) => {
    const pendingTarget = pendingInitialSeekTargetRef.current;
    if (pendingTarget !== null && !initialSeekSettledRef.current) {
      const { action, timestampMs } = evaluateInitialSeekProgressWithTimestamp({
        targetSeconds: pendingTarget,
        reportedTimeSeconds: data.currentTime,
        attempts: initialSeekAttemptsRef.current,
        lastAttemptAtMs: lastInitialSeekAttemptAtRef.current,
      });

      if (action === 'settled') {
        markInitialSeekSettled();
      } else if (action === 'retry') {
        initialSeekAttemptsRef.current += 1;
        lastInitialSeekAttemptAtRef.current = timestampMs;
        videoRef.current?.seek(pendingTarget);
        return;
      } else if (action === 'wait') {
        return;
      } else {
        markInitialSeekSettled();
      }
    }

    // A-B Repeat loop check
    if (shouldLoopBack(abRepeat, data.currentTime) && videoRef.current && abRepeat.pointA !== null) {
      videoRef.current.seek(abRepeat.pointA);
      return;
    }

    currentTimeRef.current = data.currentTime;
    setCurrentTime(data.currentTime);
    setBufferedSeconds(Math.max(0, (data.playableDuration || 0) - data.currentTime));
    const totalDuration = data.seekableDuration || duration;
    if (totalDuration > 0) {
      durationRef.current = totalDuration;
    }

    // Record to local Watch History Store (throttled every 5s)
    if (Math.abs(data.currentTime - lastHistoryRecordedRef.current) >= 5) {
      lastHistoryRecordedRef.current = data.currentTime;
      useWatchHistoryStore.getState().addOrUpdateRecord({
        itemId,
        title: titleText,
        subtitle: subtitleText,
        posterUrl: client && 'Id' in item ? client.getImageUrl(item.Id, 'Primary', 300) : undefined,
        type: 'Type' in item ? item.Type : 'Video',
        positionSeconds: Math.floor(data.currentTime),
        durationSeconds: Math.floor(totalDuration),
        isFinished: false,
        rawItem: item,
      });
    }

    if (playbackServiceRef.current) {
      playbackServiceRef.current.updateProgress(
        data.currentTime,
        totalDuration,
        !isPlaying
      );
    }

    // Auto skip outro if enabled
    if (
      isSeries &&
      autoSkipOutro &&
      totalDuration > 0 &&
      skipOutroSeconds > 0 &&
      data.currentTime >= totalDuration - skipOutroSeconds &&
      resolvedNextEpisode &&
      !autoNextDismissedRef.current
    ) {
      autoNextDismissedRef.current = true;
      showInfo('已自动跳过片尾');
      handlePlayNext();
      return;
    }

    // Trigger auto-next overlay before end if resolvedNextEpisode exists (AC-VIDEO-04)
    if (
      autoPlayNextEpisode &&
      resolvedNextEpisode &&
      totalDuration > 10 &&
      totalDuration - data.currentTime <= autoPlayCountdownSeconds &&
      !showAutoNext &&
      !autoNextDismissedRef.current
    ) {
      setAutoNextActiveForId(itemId);
    }
  };

  const handleBuffer = ({ isBuffering: buffering }: { isBuffering: boolean }) => {
    setIsBuffering(buffering);
    if (buffering) {
      playbackMetrics.recordBufferStart(playSessionId);
    } else {
      playbackMetrics.recordBufferEnd(playSessionId);
    }
  };

  // Natural End of Playback (AC-VIDEO-04)
  const handleEnd = () => {
    playbackMetrics.endSession(playSessionId, currentTimeRef.current, true);
    if ('Id' in item && 'Name' in item) {
      if (useLicenseStore.getState().hasFeature('trakt-sync')) {
        traktService.scrobbleStop(item as JellyfinItem, 100);
      }
    }
    useWatchHistoryStore.getState().addOrUpdateRecord({
      itemId,
      title: titleText,
      subtitle: subtitleText,
      posterUrl: client && 'Id' in item ? client.getImageUrl(item.Id, 'Primary', 300) : undefined,
      type: 'Type' in item ? item.Type : 'Video',
      positionSeconds: Math.floor(currentTimeRef.current),
      durationSeconds: Math.floor(duration),
      isFinished: true,
      rawItem: item,
    });
    if (playbackServiceRef.current) {
      playbackServiceRef.current.handlePlaybackFinished();
    }
    if (SleepTimerService.shouldStopAtEnd()) {
      SleepTimerService.cancelTimer();
      showInfo('睡眠定时器已生效：已播完当前内容并停止');
      setIsPlaying(false);
      return;
    }
    if (repeatMode === 'one') {
      videoRef.current?.seek(0);
      setIsPlaying(true);
      return;
    }
    if (resolvedNextEpisode && !autoNextDismissedRef.current && autoPlayNextEpisode) {
      if (!showAutoNext) {
        setAutoNextActiveForId(itemId);
      }
    } else if (repeatMode === 'all' && seriesEpisodes && seriesEpisodes.length > 0 && onPlayNextEpisode) {
      persistCurrentProgress(true);
      showInfo('已播至最后一集，正在循环播放首集');
      onPlayNextEpisode(seriesEpisodes[0]);
    } else {
      showInfo('播放已完成');
      setIsPlaying(false);
    }
  };

  // Error handling: Auto fallback state machine (T-12)
  const handleError = (error: OnVideoErrorData) => {
    const errorMsg = error.error?.errorString || '';
    playbackMetrics.recordError(playSessionId, errorMsg, false);
    debugLogger.error('player', 'Video playback error', {
      itemId,
      streamMode,
      error: error.error,
    });
    const isDecodeError =
      errorMsg.toLowerCase().includes('decode') ||
      errorMsg.toLowerCase().includes('codec') ||
      errorMsg.toLowerCase().includes('unsupport');

    if (isDecodeError) {
      PlaybackStrategyEngine.recordDecodeFailure('video/h265');
    }

    if (streamMode === 'direct' && client && 'MediaSources' in item) {
      showInfo('正在切换兼容播放模式...');
      setStreamMode('transcode');
      if (playbackServiceRef.current) {
        playbackServiceRef.current.setMode('transcode');
      }
    } else {
      showError(errorMsg || '视频暂时无法播放，请稍后重试');
      setIsPlaying(false);
    }
  };

  // Gesture handlers
  const handleBrightnessChange = useCallback((val: number | null) => {
    if (!enableEdgeGestures) return;
    if (brightnessTimerRef.current) {
      clearTimeout(brightnessTimerRef.current);
      brightnessTimerRef.current = null;
    }
    if (val !== null) {
      setBrightnessHud(val);
      setBrightness(val);
      VideoPlaybackService.setBrightness(val);
    } else {
      // Retain HUD for 500ms after release for feedback
      brightnessTimerRef.current = setTimeout(() => {
        setBrightnessHud(null);
      }, 500);
    }
  }, [enableEdgeGestures]);

  const handleVolumeChange = useCallback((val: number | null) => {
    if (!enableEdgeGestures) return;
    if (volumeTimerRef.current) {
      clearTimeout(volumeTimerRef.current);
      volumeTimerRef.current = null;
    }
    if (val !== null) {
      setVolumeHud(val);
      setVolume(val);
    } else {
      // Retain HUD for 500ms after release for feedback
      volumeTimerRef.current = setTimeout(() => {
        setVolumeHud(null);
      }, 500);
    }
  }, [enableEdgeGestures]);

  const handleSeekPreview = useCallback((data: { targetTime: number; delta: number } | null) => {
    if (seekTimerRef.current) {
      clearTimeout(seekTimerRef.current);
      seekTimerRef.current = null;
    }
    if (data !== null) {
      setSeekHud(data);
    } else {
      // Retain Seek HUD for 400ms after release for feedback
      seekTimerRef.current = setTimeout(() => {
        setSeekHud(null);
      }, 400);
    }
  }, []);

  const handleSeekCommit = useCallback((targetTime: number) => {
    markInitialSeekSettled();
    if (videoRef.current) {
      videoRef.current.seek(targetTime);
      setCurrentTime(targetTime);
      currentTimeRef.current = targetTime;
    }
  }, [markInitialSeekSettled]);

  const handleSeekRelative = useCallback((delta: number) => {
    const target = Math.max(0, Math.min(duration, currentTime + delta));
    handleSeekCommit(target);
  }, [duration, currentTime, handleSeekCommit]);

  const handleResolveScrubPreview = useCallback(
    (timeSeconds: number): ScrubPreviewResult | null => {
      const jellyfinItem = 'Id' in item ? (item as JellyfinItem) : null;
      return resolveScrubPreview({
        item: jellyfinItem,
        mediaSourceId: effectiveMediaSourceId,
        chapters,
        timeSeconds,
        baseUrl: client?.baseUrl,
        accessToken: client?.accessToken,
      });
    },
    [item, effectiveMediaSourceId, chapters, client]
  );

  const handleSelectChapter = useCallback((chapter: ChapterOption) => {
    handleSeekCommit(chapter.startTimeSeconds);
    showInfo(`章节: ${chapter.name}`);
  }, [handleSeekCommit, showInfo]);

  const handleNextChapter = useCallback(() => {
    const next = getNextChapter(chapters, currentTime);
    if (next) {
      handleSelectChapter(next);
    }
  }, [chapters, currentTime, handleSelectChapter]);

  const handlePreviousChapter = useCallback(() => {
    const prev = getPreviousChapter(chapters, currentTime);
    if (prev) {
      handleSelectChapter(prev);
    }
  }, [chapters, currentTime, handleSelectChapter]);

  const handleDoubleTapRewind = useCallback(() => {
    if (!enableDoubleTapSeek) return;
    handleSeekRelative(-doubleTapSeekSeconds);
    setDoubleTapFeedback('rewind');
    if (doubleTapTimerRef.current) clearTimeout(doubleTapTimerRef.current);
    doubleTapTimerRef.current = setTimeout(() => {
      setDoubleTapFeedback(null);
    }, 600);
  }, [enableDoubleTapSeek, doubleTapSeekSeconds, handleSeekRelative]);

  const handleDoubleTapForward = useCallback(() => {
    if (!enableDoubleTapSeek) return;
    handleSeekRelative(doubleTapSeekSeconds);
    setDoubleTapFeedback('forward');
    if (doubleTapTimerRef.current) clearTimeout(doubleTapTimerRef.current);
    doubleTapTimerRef.current = setTimeout(() => {
      setDoubleTapFeedback(null);
    }, 600);
  }, [enableDoubleTapSeek, doubleTapSeekSeconds, handleSeekRelative]);

  // Long press configurable playback speed
  const handleLongPressStart = () => {
    if (!enableLongPressSpeed) return;
    normalRateRef.current = playbackRate;
    setIsFastForwarding(true);
    setPlaybackRate(longPressRate);
  };

  const handleLongPressEnd = () => {
    if (!enableLongPressSpeed) return;
    setIsFastForwarding(false);
    setPlaybackRate(normalRateRef.current);
  };

  const handleTogglePlay = useCallback(() => {
    setIsPlaying((prev) => {
      const next = !prev;
      if ('Id' in item && 'Name' in item) {
        const dur = duration > 0 ? duration : 1;
        const progressPct = (currentTimeRef.current / dur) * 100;
        if (useLicenseStore.getState().hasFeature('trakt-sync')) {
          if (next) {
            traktService.scrobbleStart(item as JellyfinItem, progressPct);
          } else {
            traktService.scrobblePause(item as JellyfinItem, progressPct);
          }
        }
      }
      return next;
    });
  }, [duration, item]);

  const handleToggleFullScreen = () => {
    setIsFullScreen((prev) => {
      const next = !prev;
      if (next) {
        VideoPlaybackService.lockLandscape();
      } else {
        VideoPlaybackService.lockPortrait();
      }
      return next;
    });
  };

  const handleToggleRepeatMode = useCallback(() => {
    setRepeatMode((prev) => {
      const next = prev === 'off' ? 'one' : prev === 'one' ? 'all' : 'off';
      showInfo(
        next === 'one'
          ? '已开启单集循环'
          : next === 'all'
          ? '已开启列表循环'
          : '已切换为顺序播放'
      );
      return next;
    });
  }, [showInfo]);

  const handleSelectQualityPreset = useCallback(
    (preset: QualityPreset) => {
      if (preset.id !== currentQualityPreset.id && !guardProFeature('quality-switch')) {
        return;
      }
      const resumeAt = Math.max(0, currentTimeRef.current);
      pendingQualitySeekRef.current = resumeAt;
      pendingInitialSeekTargetRef.current = resumeAt > 0 ? resumeAt : null;
      initialSeekSettledRef.current = resumeAt <= 0;
      initialSeekAttemptsRef.current = 0;
      lastInitialSeekAttemptAtRef.current = 0;
      setQualityResumeSec(resumeAt);
      setQualityPresetId(preset.id);
      setStreamMode(preset.mode);
      if (playbackServiceRef.current) {
        playbackServiceRef.current.setQuality(preset.mode, preset.maxBitrate);
      }
      showInfo(`画质已切换至「${preset.label}」`);
    },
    [currentQualityPreset.id, showInfo]
  );

  const handleToggleStreamMode = () => {
    const nextMode = streamMode === 'direct' ? 'transcode' : 'direct';
    const nextPresetId = nextMode === 'direct' ? 'direct' : '1080p_6m';
    const nextPreset = getQualityPresetById(nextPresetId);
    handleSelectQualityPreset(nextPreset);
  };

  const handleToggleResizeMode = () => {
    setResizeMode((prev) => {
      const next = prev === 'contain' ? 'cover' : prev === 'cover' ? 'stretch' : 'contain';
      const label = next === 'contain' ? '原始适应' : next === 'cover' ? '裁剪去黑边' : '拉伸铺满';
      showInfo(`画幅比例: ${label}`);
      return next;
    });
  };

  const handleToggleMirror = useCallback(() => {
    setIsMirrored((prev) => {
      const next = !prev;
      showInfo(next ? '画面已开启水平镜像翻转' : '画面已恢复正常');
      return next;
    });
  }, [showInfo]);

  const handleToggleOrientation = useCallback(() => {
    setIsPortrait((prev) => {
      const next = !prev;
      if (next) {
        VideoPlaybackService.lockPortrait();
        showInfo('画幅方向: 切换为竖屏');
      } else {
        VideoPlaybackService.lockLandscape();
        showInfo('画幅方向: 切换为横屏');
      }
      return next;
    });
  }, [showInfo]);

  const handleSkipIntro = useCallback(() => {
    if (skipIntroSeconds > 0) {
      handleSeekCommit(skipIntroSeconds);
      showInfo(`已跳过片头 (${skipIntroSeconds}秒)`);
    }
  }, [skipIntroSeconds, handleSeekCommit, showInfo]);

  const handleSkipOutro = useCallback(() => {
    if (resolvedNextEpisode && onPlayNextEpisode) {
      showInfo('已跳过片尾');
      handlePlayNext();
    }
  }, [resolvedNextEpisode, onPlayNextEpisode, showInfo, handlePlayNext]);

  const autoEnterSystemPiP = usePiPStore((s) => s.autoEnterSystemPiP);
  const setAutoEnterSystemPiP = usePiPStore((s) => s.setAutoEnterSystemPiP);

  const handleEnterPiP = useCallback(() => {
    if (videoRef.current && 'enterPictureInPicture' in videoRef.current) {
      try {
        (videoRef.current as { enterPictureInPicture?: () => void }).enterPictureInPicture?.();
      } catch {
        showError('当前设备暂不支持系统画中画');
      }
    } else {
      showError('系统画中画组件未就绪');
    }
  }, [showError]);

  const handleEnterInAppPiP = useCallback(() => {
    if (!streamUrl) {
      showError('当前播放地址不可用');
      return;
    }
    if (brightnessTimerRef.current) clearTimeout(brightnessTimerRef.current);
    if (volumeTimerRef.current) clearTimeout(volumeTimerRef.current);
    if (seekTimerRef.current) clearTimeout(seekTimerRef.current);
    if (initialSeekTimerRef.current) clearTimeout(initialSeekTimerRef.current);

    const pipHeaders =
      resolvedCustomHeaders ||
      (client?.accessToken ? { 'X-Emby-Token': client.accessToken } : undefined);

    if (playbackServiceRef.current) {
      playbackServiceRef.current.destroy();
    }

    const pipTitle =
      'SeriesName' in item && item.SeriesName
        ? item.SeriesName
        : 'Name' in item
          ? item.Name
          : item.title;
    const pipSubtitle =
      'SeriesName' in item && item.SeriesName
        ? `S${item.ParentIndexNumber ?? 1} E${item.IndexNumber ?? 1} · ${item.Name}`
        : 'overview' in item
          ? item.overview
          : undefined;

    usePiPStore.getState().startPiP({
      item,
      episode: undefined,
      previousEpisode,
      nextEpisode,
      seriesEpisodes,
      streamUrl,
      headers: pipHeaders,
      customStreamUrl: resolvedCustomUrl || customStreamUrl,
      customHeaders: resolvedCustomHeaders,
      title: pipTitle,
      subtitle: pipSubtitle,
      positionSeconds: Math.max(0, currentTimeRef.current),
      durationSeconds: duration,
      playbackRate,
      isPlaying,
    });

    VideoPlaybackService.lockPortrait();
    onClose();
  }, [
    client?.accessToken,
    customStreamUrl,
    duration,
    isPlaying,
    item,
    nextEpisode,
    onClose,
    playbackRate,
    previousEpisode,
    resolvedCustomHeaders,
    resolvedCustomUrl,
    seriesEpisodes,
    showError,
    streamUrl,
  ]);

  const handleSetPointA = useCallback(() => {
    setAbRepeat((prev) => {
      const next = setPointA(prev, currentTimeRef.current);
      showInfo(`已设定 A 点: ${formatABTime(next.pointA)}，请在目标处设定 B 点`);
      return next;
    });
  }, [showInfo]);

  const handleSetPointB = useCallback(() => {
    setAbRepeat((prev) => {
      const next = setPointB(prev, currentTimeRef.current);
      showSuccess(`已开启 A-B 循环 (${formatABTime(next.pointA)} ~ ${formatABTime(next.pointB)})`);
      return next;
    });
  }, [showSuccess]);

  const handleClearABRepeat = useCallback(() => {
    setAbRepeat(clearABRepeat());
    showInfo('已清除 A-B 复读循环');
  }, [showInfo]);

  const handleAdjustPointA = useCallback((delta: number) => {
    setAbRepeat((prev) => adjustPointA(prev, delta, duration));
  }, [duration]);

  const handleAdjustPointB = useCallback((delta: number) => {
    setAbRepeat((prev) => adjustPointB(prev, delta, duration));
  }, [duration]);

  const handleImportLocalSubtitle = useCallback(async () => {
    try {
      const file = await pickLocalSubtitleFile();
      if (!file) return;
      const newIndex = dynamicTextTracks.length;
      const newOption: SubtitleTrackOption = {
        index: newIndex,
        title: `[本地] ${file.name}`,
        language: 'chi',
        isDefault: false,
        isForced: false,
      };
      setDynamicTextTracks((prev) => [...prev, newOption]);
      setSelectedSubtitleIndex(newIndex);
      userSelectedSubtitleRef.current = true;
      showSuccess(`已载入本地字幕: ${file.name}`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '选择字幕失败';
      showError(msg);
    }
  }, [dynamicTextTracks.length, showError, showSuccess]);

  // Dual Subtitles (Secondary Subtitle Overlay) state & handlers
  const [selectedSecondarySubtitleIndex, setSelectedSecondarySubtitleIndex] = useState<number>(-1);
  const [secondarySubtitleCues, setSecondarySubtitleCues] = useState<SubtitleCue[]>([]);
  const [secondarySubtitleLabel, setSecondarySubtitleLabel] = useState<string | undefined>(undefined);

  const handleSelectSecondarySubtitle = useCallback(
    async (index: number) => {
      if (index < 0) {
        setSelectedSecondarySubtitleIndex(-1);
        setSecondarySubtitleCues([]);
        setSecondarySubtitleLabel(undefined);
        showInfo('已关闭双语副字幕');
        return;
      }
      if (!guardProFeature('dual-subtitles')) return;

      const targetTrack = subtitles.find((t) => t.index === index);
      if (!targetTrack || targetTrack.streamIndex === undefined || !client) {
        showError('该字幕轨不支持提取，请导入本地文件');
        return;
      }

      try {
        const subUrl = client.getSubtitleStreamUrl(
          itemId,
          effectiveMediaSourceId,
          targetTrack.streamIndex,
          'srt'
        );
        const resp = await fetch(subUrl, {
          headers: client.accessToken ? { 'X-Emby-Token': client.accessToken } : undefined,
        });
        if (!resp.ok) {
          throw new Error(`HTTP ${resp.status}`);
        }
        const rawText = await resp.text();
        const parsedCues = parseSubtitleCues(rawText, targetTrack.codec || 'srt');
        if (parsedCues.length === 0) {
          showError('未能解析字幕文本（可能为图形字幕）');
          return;
        }
        setSelectedSecondarySubtitleIndex(index);
        setSecondarySubtitleCues(parsedCues);
        setSecondarySubtitleLabel(targetTrack.title || targetTrack.language || `字幕轨 #${index + 1}`);
        showSuccess(`已开启双语副字幕: ${targetTrack.title} (${parsedCues.length} 条)`);
      } catch {
        showError('加载服务器副字幕文本失败');
      }
    },
    [subtitles, client, itemId, effectiveMediaSourceId, showError, showInfo, showSuccess]
  );

  const handleImportLocalSecondarySubtitle = useCallback(async () => {
    if (!guardProFeature('dual-subtitles')) return;
    try {
      const file = await pickLocalSubtitleFile();
      if (!file) return;
      const content = await readLocalSubtitleContent(file.uri);
      const parsedCues = parseSubtitleCues(content, file.name);
      if (parsedCues.length === 0) {
        showError('未能从本地字幕文件中解析出有效时间轴对白');
        return;
      }
      setSelectedSecondarySubtitleIndex(9999);
      setSecondarySubtitleCues(parsedCues);
      setSecondarySubtitleLabel(`[本地] ${file.name}`);
      showSuccess(`已开启双语副字幕: ${file.name} (${parsedCues.length} 条)`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '载入副字幕失败';
      showError(msg);
    }
  }, [showError, showSuccess]);

  const titleText = 'SeriesName' in item && item.SeriesName
    ? item.SeriesName
    : ('Name' in item ? item.Name : item.title);
  const subtitleText = 'SeriesName' in item && item.SeriesName
    ? `S${item.ParentIndexNumber ?? 1} E${item.IndexNumber ?? 1} · ${item.Name}`
    : ('overview' in item ? item.overview : undefined);

  const mediaSpecs = useMemo(() => {
    return 'Id' in item ? extractMediaSpecs(item as JellyfinItem) : {};
  }, [item]);

  const statsData: StatsForNerdsData = useMemo(() => {
    const sessionMetric = playbackMetrics.getSession(playSessionId);
    return {
      mediaTitle: titleText,
      streamMode,
      qualityLabel: currentQualityPreset.label,
      resolution: mediaSpecs.resolution,
      videoCodec: mediaSpecs.videoCodec,
      hdr: mediaSpecs.hdr,
      container: mediaSpecs.container,
      bitrate: mediaSpecs.bitrate,
      audioCodec: mediaSpecs.audioCodec,
      audioChannels: mediaSpecs.audioChannels,
      audioBoost,
      nightMode,
      audioDelay,
      bufferStrategy:
        BUFFER_PRESET_OPTIONS.find((o) => o.id === bufferMode)?.title || '均衡模式',
      playSessionId,
      ttffMs: sessionMetric?.timeToFirstFrameMs,
      bufferCount: sessionMetric?.bufferCount || 0,
      bufferedDurationSeconds: bufferedSeconds,
      currentTimeSeconds: currentTime,
      totalDurationSeconds: duration,
      playbackRate,
      subtitleDelaySeconds: subtitleDelay,
      danmakuOffsetSeconds: danmakuTimeOffset,
      isMirrored,
    };
  }, [
    titleText,
    streamMode,
    currentQualityPreset,
    mediaSpecs,
    audioBoost,
    nightMode,
    audioDelay,
    playSessionId,
    bufferedSeconds,
    currentTime,
    duration,
    playbackRate,
    subtitleDelay,
    danmakuTimeOffset,
    isMirrored,
    bufferMode,
  ]);

  return (
    <View style={styles.container}>
      <StatusBar hidden />

      {/* Video Surface */}
      {videoSource ? (
        <Video
          ref={videoRef}
          source={videoSource}
          bufferConfig={bufferConfig}
          style={[
            StyleSheet.absoluteFill,
            isMirrored && { transform: [{ scaleX: -1 }] },
          ]}
          resizeMode={resizeMode}
          repeat={repeatMode === 'one'}
          paused={!isPlaying}
          rate={playbackRate}
          volume={isInitialSeeking ? 0 : Math.min(2.0, volume * (audioBoost || 1.0))}
          onLoad={handleLoad}
          onSeek={handleSeek}
          onProgress={handleProgress}
          onBuffer={handleBuffer}
          onEnd={handleEnd}
          onError={handleError}
          progressUpdateInterval={500}
          selectedAudioTrack={
            selectedAudioTrackIndex >= 0
              ? { type: SelectedTrackType.INDEX, value: selectedAudioTrackIndex }
              : { type: SelectedTrackType.SYSTEM }
          }
          selectedTextTrack={
            selectedSubtitleIndex >= 0
              ? { type: SelectedTrackType.INDEX, value: selectedSubtitleIndex }
              : { type: SelectedTrackType.DISABLED }
          }
          subtitleStyle={subtitleStyle}
          enterPictureInPictureOnLeave={autoEnterSystemPiP}
          allowsExternalPlayback={true}
          playInBackground={true}
          playWhenInactive={true}
          ignoreSilentSwitch="ignore"
          onPictureInPictureStatusChanged={(e: OnPictureInPictureStatusChangedData) => {
            setIsInPiP(e.isActive);
          }}
        />
      ) : null}

      {/* Hide 0s frame flash while seeking to initial resume position */}
      {isInitialSeeking && !isAudioOnly && (
        <View style={styles.initialSeekMask} pointerEvents="none" />
      )}

      {/* Audio-Only Mode OLED Battery Saver Overlay */}
      {isAudioOnly && (
        <View style={styles.audioOnlyOverlay}>
          <View style={styles.audioOnlyCard}>
            <View style={styles.audioOnlyCoverBox}>
              {primaryUrl ? (
                <Image
                  source={{ uri: primaryUrl }}
                  style={styles.audioOnlyCover}
                  contentFit="cover"
                />
              ) : (
                <View style={styles.audioOnlyPlaceholder}>
                  <MaterialCommunityIcons name="headphones" size={54} color="#34D399" />
                </View>
              )}
              <View style={styles.audioOnlyPulseBadge}>
                <MaterialCommunityIcons name="waveform" size={13} color="#34D399" />
                <Text style={styles.audioOnlyPulseText}>听剧节能模式</Text>
              </View>
            </View>

            <Text style={styles.audioOnlyTitle} numberOfLines={1}>
              {titleText}
            </Text>
            {subtitleText ? (
              <Text style={styles.audioOnlySubtitle} numberOfLines={1}>
                {subtitleText}
              </Text>
            ) : null}

            <Text style={styles.audioOnlyNotice}>
              仅播放音频 · 降低功耗
            </Text>

            <TouchableOpacity
              style={styles.exitAudioOnlyBtn}
              onPress={() => setIsAudioOnly(false)}
              activeOpacity={0.8}
            >
              <MaterialCommunityIcons name="television-play" size={16} color="#FFFFFF" />
              <Text style={styles.exitAudioOnlyBtnText}>恢复视频画面</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* Video Filter Overlay (Eye comfort, Night Boost, Vivid, B&W) */}
      {!isInPiP && getVideoFilterOverlayStyle(activeFilter) && (
        <View
          style={[StyleSheet.absoluteFill, getVideoFilterOverlayStyle(activeFilter)]}
          pointerEvents="none"
        />
      )}

      {/* Danmaku Layer (Hidden when in PiP) */}
      {!isInPiP && (
        <DanmakuOverlay
          comments={danmakuComments}
          currentTime={currentTime}
          width={windowWidth}
          height={windowHeight}
          isPlaying={isPlaying}
          playbackRate={playbackRate}
        />
      )}

      {/* Gesture Detection Layer & Controls (Hidden when in PiP) */}
      {!isInPiP && (
        <>
          <GestureOverlay
            isLocked={isScreenLocked}
            invertEdgeGestures={invertEdgeGestures}
            enableSwipeSeek={enableSwipeSeek}
            seekSensitivity={seekSensitivity}
            currentBrightness={brightness}
            currentVolume={volume}
            currentTime={currentTime}
            duration={duration}
            onBrightnessChange={handleBrightnessChange}
            onVolumeChange={handleVolumeChange}
            onSeekPreview={handleSeekPreview}
            onSeekCommit={handleSeekCommit}
            onDoubleTapRewind={handleDoubleTapRewind}
            onDoubleTapForward={handleDoubleTapForward}
            onDoubleTapCenter={handleTogglePlay}
            onLongPressStart={handleLongPressStart}
            onLongPressEnd={handleLongPressEnd}
            onSingleTap={() => {
              controlsRef.current?.toggleVisibility();
            }}
          />

          {/* Dual Subtitles (Secondary Subtitle Overlay) */}
          <DualSubtitleOverlay
            cues={secondarySubtitleCues}
            currentTimeSeconds={currentTime}
            delaySeconds={subtitleDelay}
            fontSize={subtitleFontSize}
            bottomPadding={subtitleBottomPadding}
            opacity={subtitleOpacity}
            visible={selectedSecondarySubtitleIndex >= 0 && !isAudioOnly}
          />

          {/* Player Controls & HUD */}
          <PlayerControls
            ref={controlsRef}
            title={titleText}
            subtitle={subtitleText}
            isPlaying={isPlaying}
            isBuffering={isBuffering}
            currentTime={currentTime}
            duration={duration}
            streamMode={streamMode}
            playbackRate={playbackRate}
            isFullScreen={isFullScreen}
            resizeMode={resizeMode}
            strategyBadge={strategyBadge}
            onShowKeyboardShortcuts={() => setShowKeyboardShortcuts(true)}
            subtitles={subtitles}
            selectedSubtitleIndex={selectedSubtitleIndex}
            onSelectSubtitle={handleSelectSubtitle}
            selectedSecondarySubtitleIndex={selectedSecondarySubtitleIndex}
            secondarySubtitleLabel={secondarySubtitleLabel}
            onSelectSecondarySubtitle={handleSelectSecondarySubtitle}
            onImportLocalSecondarySubtitle={handleImportLocalSecondarySubtitle}
            subtitleDelay={subtitleDelay}
            onAdjustSubtitleDelay={handleAdjustSubtitleDelay}
            onSetSubtitleDelay={(sec) => {
              setSubtitleDelay(sec);
              showInfo(`字幕同步: ${sec > 0 ? '+' : ''}${sec.toFixed(1)}s`);
            }}
            onOpenOnlineSubtitles={() => {
              if (!guardProFeature('online-subtitles')) return;
              setShowOnlineSubtitleModal(true);
            }}
            audioTracks={audioTracks}
            selectedAudioTrackIndex={selectedAudioTrackIndex}
            onSelectAudioTrack={handleSelectAudioTrack}
            mediaSources={mediaSources}
            activeMediaSourceId={effectiveMediaSourceId}
            onSelectMediaSource={mediaSources.length > 1 ? handleSelectMediaSource : undefined}
            isLocked={isScreenLocked}
            onToggleLock={handleToggleScreenLock}
            chapters={chapters}
            currentChapter={currentChapter}
            onSelectChapter={handleSelectChapter}
            onNextChapter={handleNextChapter}
            onPreviousChapter={handlePreviousChapter}
            isSeries={isSeries}
            hasPreviousEpisode={hasPreviousEpisode}
            hasNextEpisode={hasNextEpisode}
            skipIntroSeconds={skipIntroSeconds}
            skipOutroSeconds={skipOutroSeconds}
            onSkipIntro={handleSkipIntro}
            onSkipOutro={handleSkipOutro}
            onPlayPreviousEpisode={handlePlayPrevious}
            onPlayNextEpisode={handlePlayNext}
            seriesEpisodes={seriesEpisodes}
            currentEpisodeId={itemId}
            onSelectEpisode={handleSelectEpisode}
            brightnessHud={brightnessHud}
            volumeHud={volumeHud}
            seekHud={seekHud}
            isFastForwarding={isFastForwarding}
            onResolveScrubPreview={handleResolveScrubPreview}
            onTogglePlay={handleTogglePlay}
            onSeek={handleSeekCommit}
            onSeekRelative={handleSeekRelative}
            onToggleFullScreen={handleToggleFullScreen}
            onToggleStreamMode={handleToggleStreamMode}
            currentQualityPreset={currentQualityPreset}
            onSelectQualityPreset={handleSelectQualityPreset}
            onToggleResizeMode={handleToggleResizeMode}
            repeatMode={repeatMode}
            onToggleRepeatMode={handleToggleRepeatMode}
            isMirrored={isMirrored}
            onToggleMirror={handleToggleMirror}
            isPortrait={isPortrait}
            onToggleOrientation={handleToggleOrientation}
            abRepeatState={abRepeat}
            onSetPointA={handleSetPointA}
            onSetPointB={handleSetPointB}
            onClearABRepeat={handleClearABRepeat}
            onAdjustPointA={handleAdjustPointA}
            onAdjustPointB={handleAdjustPointB}
            activeFilterMode={activeFilter}
            onSelectFilterMode={(mode) => {
              setFilterMode(mode);
              const opt = VIDEO_FILTER_OPTIONS.find((f) => f.id === mode);
              showInfo(`画面滤镜: ${opt?.label || '标准'}`);
            }}
            onImportLocalSubtitle={handleImportLocalSubtitle}
            onSelectRate={(r) => {
              setLastSpeed(r);
              normalRateRef.current = r;
              setPlaybackRate(r);
            }}
            onToggleStats={() => setShowStatsModal((s) => !s)}
            onEnterPictureInPicture={handleEnterPiP}
            onEnterInAppPiP={handleEnterInAppPiP}
            autoEnterSystemPiP={autoEnterSystemPiP}
            onToggleAutoEnterSystemPiP={() => {
              const next = !autoEnterSystemPiP;
              setAutoEnterSystemPiP(next);
              showInfo(next ? '已开启切后台自动系统画中画' : '已关闭切后台自动系统画中画');
            }}
            onCast={() => {
              if (!guardProFeature('dlna-cast')) return;
              setShowCastModal(true);
            }}
            onOpenExternalPlayer={() => {
              setIsPlaying(false);
              setShowExternalPlayerModal(true);
            }}
            bookmarks={activeBookmarks}
            onOpenBookmarks={() => setShowBookmarkDrawer(true)}
            isAudioOnly={isAudioOnly}
            onToggleAudioOnly={() => {
              if (!isAudioOnly && !guardProFeature('audio-only')) return;
              setIsAudioOnly((prev) => {
                const next = !prev;
                showInfo(next ? '已开启听剧节能模式 (仅播放声音)' : '已恢复视频画面播放');
                return next;
              });
            }}
            onBack={handleExit}
          />

          {/* AutoNext Countdown Overlay (AC-VIDEO-04) */}
          {showAutoNext && resolvedNextEpisode && autoPlayNextEpisode && (
            <AutoNextOverlay
              nextEpisode={resolvedNextEpisode}
              countdownSeconds={autoPlayCountdownSeconds}
              onPlayNext={() => {
                setAutoNextActiveForId(null);
                handlePlayNext();
              }}
              onCancel={() => {
                autoNextDismissedRef.current = true;
                setAutoNextActiveForId(null);
              }}
            />
          )}

          {/* Resume Playback Banner Overlay */}
          {resumeBannerInfo && (
            <View
              style={[
                styles.resumeBannerContainer,
                {
                  left: Math.max(insets.left, 20) + 16,
                  bottom: Math.max(insets.bottom, 16) + 84,
                },
              ]}
              pointerEvents="box-none"
            >
              <View style={styles.resumeBannerPill}>
                <MaterialCommunityIcons name="history" size={16} color="#60A5FA" />
                <Text style={styles.resumeBannerText}>
                  已继续上次播放 ({resumeBannerInfo.formattedTime})
                </Text>
                <View style={styles.resumeBannerDivider} />
                <TouchableOpacity
                  style={styles.resumeBannerActionBtn}
                  onPress={handlePlayFromBeginning}
                  activeOpacity={0.7}
                  accessibilityLabel="从头播放"
                >
                  <MaterialCommunityIcons name="restart" size={15} color="#93C5FD" />
                  <Text style={styles.resumeBannerActionText}>从头播放</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.resumeBannerCloseBtn}
                  onPress={() => setResumeBannerInfo(null)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  accessibilityLabel="关闭提示"
                >
                  <MaterialCommunityIcons name="close" size={13} color="#9CA3AF" />
                </TouchableOpacity>
              </View>
            </View>
          )}

          {/* Double Tap Visual Ripple Feedback */}
          {doubleTapFeedback && (
            <View
              pointerEvents="none"
              style={[
                styles.doubleTapFeedbackBox,
                doubleTapFeedback === 'rewind'
                  ? styles.doubleTapFeedbackLeft
                  : styles.doubleTapFeedbackRight,
              ]}
            >
              <View style={styles.doubleTapInner}>
                <MaterialCommunityIcons
                  name={
                    doubleTapFeedback === 'rewind'
                      ? 'rewind'
                      : 'fast-forward'
                  }
                  size={36}
                  color="#FFFFFF"
                />
                <Text style={styles.doubleTapFeedbackText}>
                  {doubleTapFeedback === 'rewind'
                    ? `-${doubleTapSeekSeconds}秒`
                    : `+${doubleTapSeekSeconds}秒`}
                </Text>
              </View>
            </View>
          )}
        </>
      )}

      {/* Online Subtitle Search Modal */}
      <OnlineSubtitleModal
        visible={showOnlineSubtitleModal}
        itemId={itemId}
        mediaTitle={titleText}
        onClose={() => setShowOnlineSubtitleModal(false)}
        onApplySubtitle={handleApplyOnlineSubtitle}
      />

      {/* Wireless Cast (AirPlay / DLNA) Modal */}
      <CastModal
        visible={showCastModal}
        mediaTitle={titleText}
        streamUrl={streamUrl}
        onClose={() => setShowCastModal(false)}
      />

      {/* External Player Launcher Modal */}
      <ExternalPlayerModal
        visible={showExternalPlayerModal}
        mediaTitle={titleText}
        streamUrl={streamUrl}
        onClose={() => setShowExternalPlayerModal(false)}
      />

      {/* Stats for Nerds (Technical HUD) Modal */}
      <StatsForNerdsModal
        visible={showStatsModal}
        onClose={() => setShowStatsModal(false)}
        data={statsData}
      />

      {/* Playback Bookmarks Drawer Modal */}
      <BookmarkDrawer
        visible={showBookmarkDrawer}
        itemId={itemId}
        mediaTitle={titleText}
        currentTime={currentTime}
        duration={duration}
        onSeek={handleSeekCommit}
        onClose={() => setShowBookmarkDrawer(false)}
      />

      {/* Hardware Keyboard & Remote Shortcuts Modal */}
      <KeyboardShortcutsModal
        visible={showKeyboardShortcuts}
        onClose={() => setShowKeyboardShortcuts(false)}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  doubleTapFeedbackBox: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: '35%',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 95,
  },
  doubleTapFeedbackLeft: {
    left: 0,
    borderTopRightRadius: 100,
    borderBottomRightRadius: 100,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  doubleTapFeedbackRight: {
    right: 0,
    borderTopLeftRadius: 100,
    borderBottomLeftRadius: 100,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  doubleTapInner: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  doubleTapFeedbackText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  audioOnlyOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#05070B',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 40,
  },
  audioOnlyCard: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    maxWidth: 360,
  },
  audioOnlyCoverBox: {
    width: 140,
    height: 140,
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: '#1E293B',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#34D399',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.25,
    shadowRadius: 16,
    elevation: 8,
    marginBottom: 20,
    position: 'relative',
  },
  audioOnlyCover: {
    width: '100%',
    height: '100%',
  },
  audioOnlyPlaceholder: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(52, 211, 153, 0.1)',
  },
  audioOnlyPulseBadge: {
    position: 'absolute',
    bottom: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(5, 7, 11, 0.85)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(52, 211, 153, 0.3)',
  },
  audioOnlyPulseText: {
    color: '#34D399',
    fontSize: 10,
    fontWeight: '700',
  },
  audioOnlyTitle: {
    color: '#F9FAFB',
    fontSize: 17,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 4,
  },
  audioOnlySubtitle: {
    color: '#9CA3AF',
    fontSize: 13,
    textAlign: 'center',
    marginBottom: 12,
  },
  audioOnlyNotice: {
    color: '#6B7280',
    fontSize: 11,
    textAlign: 'center',
    lineHeight: 16,
    marginBottom: 20,
  },
  exitAudioOnlyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 12,
  },
  exitAudioOnlyBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  resumeBannerContainer: {
    position: 'absolute',
    zIndex: 40,
  },
  resumeBannerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.92)',
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.35,
    shadowRadius: 4,
    elevation: 4,
  },
  resumeBannerText: {
    color: '#F3F4F6',
    fontSize: 12,
    fontWeight: '500',
    marginLeft: 6,
  },
  resumeBannerDivider: {
    width: 1,
    height: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    marginHorizontal: 10,
  },
  resumeBannerActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(59, 130, 246, 0.25)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
  },
  resumeBannerActionText: {
    color: '#93C5FD',
    fontSize: 12,
    fontWeight: '700',
  },
  resumeBannerCloseBtn: {
    marginLeft: 8,
    padding: 2,
  },
  initialSeekMask: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#000000',
    zIndex: 2,
  },
});
