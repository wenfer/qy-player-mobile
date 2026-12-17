import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  StatusBar,
  TouchableOpacity,
  Platform,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type {
  OnProgressData,
  OnLoadData,
  OnSeekData,
  OnVideoErrorData,
  OnPictureInPictureStatusChangedData,
} from 'react-native-video';
import {
  PlatformVideoView,
  PlatformVideoRef,
  SelectedTrackType,
} from '../../components/player/PlatformVideoView';
import {
  VideoPlaybackService,
  PlaybackStreamMode,
} from '../../services/playback/video-playback-service';
import {
  buildWatchHistoryEntry,
  resolveFallbackDecision,
  resolveMediaDisplayMeta,
  resolvePlaybackStreamConfig,
} from '../../services/playback/playback-session-controller';
import { formatPlaybackErrorMessage } from '../../services/playback/playback-error-helper';
import { usePlaybackLifecycle } from './usePlaybackLifecycle';
import { usePlaybackTracks } from './usePlaybackTracks';
import { usePlayerGestures } from './usePlayerGestures';
import {
  resolveInitialPlaybackTarget,
  evaluateInitialSeekProgressWithTimestamp,
} from '../../services/playback/resume-seek-helper';
import { JellyfinItem, JellyfinMediaSource } from '../../services/api/jellyfin-client';
import { UnifiedMediaItem } from '../../services/media-source/types';
import { playbackMetrics } from '../../services/metrics/playback-metrics';
import { clientManager } from '../../services/api/client-manager';
import {
  PlayerControls,
  PlayerControlsRef,
} from '../../components/player/PlayerControls';
import { useSkipSettingsStore } from '../../services/storage/skip-settings';
import { useAudioSettingsStore } from '../../services/storage/audio-settings';
import {
  useWatchHistoryStore,
  setRecentPlaybackProgress,
  getRecentPlaybackProgress,
} from '../../services/storage/watch-history-store';
import { usePlaybackSettingsStore } from '../../services/storage/playback-settings';
import { SleepTimerService } from '../../services/storage/sleep-timer-store';
import { GestureOverlay } from '../../components/player/GestureOverlay';
import { DualSubtitleOverlay } from '../../components/player/DualSubtitleOverlay';
import { resolveScrubPreview, ScrubPreviewResult } from '../../services/playback/trickplay-helper';
import { OnlineSubtitleModal } from '../../components/player/OnlineSubtitleModal';
import { ExternalPlayerModal } from '../../components/player/ExternalPlayerModal';
import { StatsForNerdsModal, StatsForNerdsData } from '../../components/player/StatsForNerdsModal';
import { BookmarkDrawer } from '../../components/player/BookmarkDrawer';
import { useBookmarkStore } from '../../services/storage/bookmark-store';
import { extractMediaSpecs, formatSourceLabel } from '../../services/playback/media-spec-helper';
import { QualityPreset, getQualityPresetById } from '../../services/playback/quality-preset-helper';
import {
  invalidateStreamUrlCache,
  resolveEffectiveStreamUrl,
  shouldPreResolveStreamUrl,
  stripCrossOriginAuthHeaders,
} from '../../services/playback/stream-url-resolver';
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

function formatBufferSpeed(bytesPerSec: number): string {
  if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0) {
    return '0 KB/s';
  }
  if (bytesPerSec >= 1024 * 1024) {
    return `${(bytesPerSec / (1024 * 1024)).toFixed(1)} MB/s`;
  }
  if (bytesPerSec >= 1024) {
    return `${Math.round(bytesPerSec / 1024)} KB/s`;
  }
  return `${Math.round(bytesPerSec)} B/s`;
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
  const { showToast, showError, showInfo, showSuccess } = useToast();
  const insets = useSafeAreaInsets();
  const client = clientManager.getActiveClient();

  const videoRef = useRef<PlatformVideoRef | null>(null);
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
  const [volume, setVolume] = useState(1.0);
  const [brightness, setBrightness] = useState(0.5);
  const [showStatsModal, setShowStatsModal] = useState(defaultShowStats);
  const [isFullScreen, setIsFullScreen] = useState(true);
  const [resizeMode, setResizeMode] = useState<'contain' | 'cover' | 'stretch'>('contain');
  const [repeatMode, setRepeatMode] = useState<'off' | 'one' | 'all'>('off');
  const [isMirrored, setIsMirrored] = useState(false);
  const [isPortrait, setIsPortrait] = useState(false);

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

  const { audioBoost } = useAudioSettingsStore();

  const mediaMeta = useMemo(
    () => resolveMediaDisplayMeta(item, client),
    [item, client]
  );
  const itemId = mediaMeta.itemId;
  const titleText = mediaMeta.title;
  const subtitleText = mediaMeta.subtitle;

  const [bufferedState, setBufferedState] = useState<{ itemId: string; seconds: number }>({
    itemId,
    seconds: 0,
  });
  const [speedState, setSpeedState] = useState<{ itemId: string; text?: string }>({
    itemId,
    text: undefined,
  });
  const [bufferingPercentState, setBufferingPercentState] = useState<{
    itemId: string;
    percent?: number;
  }>({
    itemId,
    percent: undefined,
  });
  const bandwidthUpdatedAtRef = useRef<number>(0);
  const speedUpdatedAtRef = useRef<number>(0);
  const lastPlayableSampleRef = useRef<{ timeMs: number; playableSec: number } | null>(null);
  const smoothedBytesPerSecRef = useRef<number>(0);

  const applySpeedSample = useCallback((bytesPerSec: number, weight = 0.45) => {
    if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0) return;
    speedUpdatedAtRef.current = Date.now();
    const smoothed =
      smoothedBytesPerSecRef.current > 0
        ? smoothedBytesPerSecRef.current * (1 - weight) + bytesPerSec * weight
        : bytesPerSec;
    smoothedBytesPerSecRef.current = smoothed;
    setSpeedState({ itemId, text: formatBufferSpeed(smoothed) });
  }, [itemId]);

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

  // Controls ref
  const controlsRef = useRef<PlayerControlsRef>(null);

  // AutoNext state (AC-VIDEO-04)
  const [autoNextActiveForId, setAutoNextActiveForId] = useState<string | null>(null);
  const showAutoNext = autoNextActiveForId === itemId;
  const autoNextDismissedRef = useRef(false);

  // Stable deterministic playSessionId per item
  const playSessionId = `qy_session_${itemId}`;

  const hasAttemptedTranscodeFallbackRef = useRef(false);
  const lastFallbackResetItemIdRef = useRef(itemId);

  const [showOnlineSubtitleModal, setShowOnlineSubtitleModal] = useState(false);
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
  const primaryUrl =
    'posterUrl' in item && item.posterUrl
      ? item.posterUrl
      : client
        ? client.getImageUrl(itemId, 'Primary', 400)
        : undefined;

  // Chapters support
  const chapters: ChapterOption[] = useMemo(() => {
    return extractChaptersFromMediaItem(item);
  }, [item]);

  const currentChapter = useMemo(() => {
    return findCurrentChapter(chapters, currentTime);
  }, [chapters, currentTime]);

  // Screen lock state
  const [isScreenLocked, setIsScreenLocked] = useState(false);
  const handleToggleScreenLock = useCallback(() => {
    setIsScreenLocked((prev) => {
      const next = !prev;
      showInfo(next ? '屏幕手势已锁定' : '屏幕手势已解锁');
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

  useEffect(() => {
    if (lastFallbackResetItemIdRef.current !== itemId) {
      lastFallbackResetItemIdRef.current = itemId;
      hasAttemptedTranscodeFallbackRef.current = false;
    }
  }, [itemId]);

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
        useWatchHistoryStore.getState().addOrUpdateRecord(
          buildWatchHistoryEntry({
            item,
            meta: mediaMeta,
            positionSeconds: exitPos,
            durationSeconds: effectiveDur,
            isFinished: isCompleted,
          })
        );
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
    [duration, item, itemId, mediaMeta, playSessionId]
  );

  useEffect(() => {
    persistCurrentProgressRef.current = persistCurrentProgress;
  }, [persistCurrentProgress]);

  useEffect(() => {
    return () => {
      if (initialSeekTimerRef.current) clearTimeout(initialSeekTimerRef.current);
      if (initialSeekVerifyTimerRef.current) clearTimeout(initialSeekVerifyTimerRef.current);
    };
  }, []);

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

  const handlePrepareReloadResume = useCallback((resumeAt: number) => {
    pendingQualitySeekRef.current = resumeAt;
    pendingInitialSeekTargetRef.current = resumeAt;
    initialSeekSettledRef.current = false;
    setQualityResumeSec(resumeAt);
  }, []);

  const handleSelectMediaSource = useCallback(
    (sourceId: string) => {
      if (sourceId === effectiveMediaSourceId) return;
      const targetSource = mediaSources.find((s) => s.Id === sourceId);
      if (!targetSource) return;

      const label = formatSourceLabel(targetSource);
      showToast(`已切换至版本「${label}」`, { type: 'info', duration: 1800 });
      handlePrepareReloadResume(currentTimeRef.current);
      setActiveSourceId(sourceId);
    },
    [effectiveMediaSourceId, mediaSources, showToast, handlePrepareReloadResume]
  );

  const mediaSourceId = effectiveMediaSourceId;
  const {
    subtitleStyle,
    subtitleFontSize,
    subtitleBottomPadding,
    subtitleOpacity,
    subtitleBackgroundStyle,
    subtitles,
    selectedSubtitleIndex,
    selectedSubtitleTrack,
    primarySubtitleCues,
    handleSelectSubtitle,
    subtitleDelay,
    setSubtitleDelay,
    handleAdjustSubtitleDelay,
    audioTracks,
    selectedAudioTrackIndex,
    handleSelectAudioTrack,
    selectedSecondarySubtitleIndex,
    secondarySubtitleCues,
    secondarySubtitleLabel,
    syncEngineTracksOnLoad,
    syncEngineTextTracks,
    handleApplyOnlineSubtitle,
    handleImportLocalSubtitle,
    handleSelectSecondarySubtitle,
    handleImportLocalSecondarySubtitle,
  } = usePlaybackTracks({
    item,
    itemId,
    seriesKey,
    client,
    effectiveMediaSourceId: mediaSourceId,
    customHeaders: customHeaders || ('streamInfo' in item ? item.streamInfo?.headers : undefined),
    currentTimeRef,
    onPrepareReloadResume: handlePrepareReloadResume,
    showInfo,
    showSuccess,
    showError,
  });

  const streamConfig = useMemo(
    () =>
      resolvePlaybackStreamConfig({
        item,
        client,
        mediaSourceId,
        qualityPreset: currentQualityPreset,
        playSessionId,
        customStreamUrl,
        customHeaders,
      }),
    [
      item,
      client,
      mediaSourceId,
      currentQualityPreset,
      playSessionId,
      customStreamUrl,
      customHeaders,
    ]
  );

  const resolvedCustomUrl = streamConfig.customStreamUrl;
  const resolvedCustomHeaders = streamConfig.customHeaders;
  const streamUrl = streamConfig.streamUrl;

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

  const {
    doubleTapSeekSeconds,
    longPressRate,
    invertEdgeGestures,
    enableSwipeSeek,
    seekSensitivity,
    brightnessHud,
    volumeHud,
    seekHud,
    isFastForwarding,
    doubleTapFeedback,
    clearGestureTimers,
    setNormalRate,
    handleBrightnessChange,
    handleVolumeChange,
    handleSeekPreview,
    handleDoubleTapRewind,
    handleDoubleTapForward,
    handleLongPressStart,
    handleLongPressEnd,
  } = usePlayerGestures({
    playbackRate,
    setPlaybackRate,
    setBrightness,
    setVolume,
    handleSeekRelative,
  });

  const handleExit = useCallback(() => {
    clearGestureTimers();
    if (initialSeekTimerRef.current) clearTimeout(initialSeekTimerRef.current);
    if (initialSeekVerifyTimerRef.current) clearTimeout(initialSeekVerifyTimerRef.current);

    persistCurrentProgress(false);
    VideoPlaybackService.lockPortrait();
    onClose();
  }, [clearGestureTimers, onClose, persistCurrentProgress]);

  const handlePauseFromLifecycle = useCallback(() => {
    setIsPlaying(false);
  }, []);

  usePlaybackLifecycle({
    client,
    item,
    itemId,
    mediaSourceId,
    initialStartPositionSec,
    streamMode,
    playSessionId,
    hasCustomStreamUrl: Boolean(resolvedCustomUrl),
    duration,
    isScreenLocked,
    isAudioOnly,
    isInPiP,
    currentTimeRef,
    durationRef,
    hasPersistedExitRef,
    initialSeekSettledRef,
    playbackServiceRef,
    onExit: handleExit,
    onPause: handlePauseFromLifecycle,
    onShowInfo: showInfo,
    onBrightnessLoaded: setBrightness,
  });

  const [resolvedStreamInfo, setResolvedStreamInfo] = useState<{
    sourceKey: string;
    url: string;
    stripEmbyAuthHeader: boolean;
  } | null>(null);

  const needsPreResolve = Boolean(
    Platform.OS !== 'android' && streamUrl && shouldPreResolveStreamUrl(streamUrl)
  );

  useEffect(() => {
    if (!streamUrl || !needsPreResolve) {
      return;
    }

    let cancelled = false;
    const baseHeaders = resolvedCustomHeaders || (client?.accessToken ? {
      'X-Emby-Token': client.accessToken,
    } : undefined);

    resolveEffectiveStreamUrl(streamUrl, baseHeaders, 800).then((res) => {
      if (cancelled) return;
      setResolvedStreamInfo({
        sourceKey: streamUrl,
        url: res.url,
        stripEmbyAuthHeader: res.stripEmbyAuthHeader,
      });
    });

    return () => {
      cancelled = true;
    };
  }, [streamUrl, needsPreResolve, resolvedCustomHeaders, client?.accessToken]);

  const videoSource = useMemo(() => {
    if (!streamUrl) return null;
    if (needsPreResolve && resolvedStreamInfo?.sourceKey !== streamUrl) {
      return null;
    }

    const effectiveUrl =
      needsPreResolve && resolvedStreamInfo?.sourceKey === streamUrl
        ? resolvedStreamInfo.url
        : streamUrl;
    const stripAuth =
      needsPreResolve &&
      resolvedStreamInfo?.sourceKey === streamUrl &&
      resolvedStreamInfo.stripEmbyAuthHeader;

    const rawHeaders = resolvedCustomHeaders || (client?.accessToken ? {
      'X-Emby-Token': client.accessToken,
    } : undefined);

    const effectiveHeaders = stripAuth ? stripCrossOriginAuthHeaders(rawHeaders) : rawHeaders;

    return {
      uri: effectiveUrl,
      headers: effectiveHeaders,
      bufferConfig,
      ...(effectiveStartPositionSec > 0
        ? { startPosition: Math.round(effectiveStartPositionSec * 1000) }
        : {}),
    };
  }, [
    streamUrl,
    needsPreResolve,
    resolvedStreamInfo,
    resolvedCustomHeaders,
    client?.accessToken,
    bufferConfig,
    effectiveStartPositionSec,
  ]);

  // Suggest switching to a lower-bitrate source or transcoded stream if direct stream stalls for > 6s
  const lowerBitrateSource = useMemo(() => {
    if (mediaSources.length <= 1) return undefined;
    const activeSource = mediaSources.find((s) => s.Id === mediaSourceId) || mediaSources[0];
    const currentBitrate = activeSource?.Bitrate || 0;
    const candidates = mediaSources
      .filter(
        (s) =>
          s.Id !== mediaSourceId &&
          (s.Bitrate || 0) > 0 &&
          (currentBitrate <= 0 || (s.Bitrate || 0) < currentBitrate)
      )
      .sort((a, b) => (a.Bitrate || 0) - (b.Bitrate || 0));
    return candidates[0];
  }, [mediaSources, mediaSourceId]);

  const supportsServerTranscoding = useMemo(() => {
    const activeSource = mediaSources.find((s) => s.Id === mediaSourceId) || mediaSources[0];
    return activeSource?.SupportsTranscoding === true;
  }, [mediaSources, mediaSourceId]);

  const [slowBufferState, setSlowBufferState] = useState<{
    itemId: string;
    triggered: boolean;
    dismissed: boolean;
  }>({ itemId, triggered: false, dismissed: false });

  const bufferedSeconds = bufferedState.itemId === itemId ? bufferedState.seconds : 0;
  const loadingSpeedText = speedState.itemId === itemId ? speedState.text : undefined;
  const bufferingPercent =
    bufferingPercentState.itemId === itemId ? bufferingPercentState.percent : undefined;
  const isSlowBufferDismissed =
    slowBufferState.itemId === itemId && slowBufferState.dismissed;
  const isRemoteJellyfinDirect =
    streamMode === 'direct' && Boolean(client && 'Id' in item) && !resolvedCustomUrl;
  const hasActionableAlternative = Boolean(lowerBitrateSource) || supportsServerTranscoding;
  const showSlowBufferHint =
    slowBufferState.itemId === itemId &&
    slowBufferState.triggered &&
    !isSlowBufferDismissed &&
    isBuffering &&
    isRemoteJellyfinDirect &&
    hasActionableAlternative;

  useEffect(() => {
    if (
      !isBuffering ||
      !isRemoteJellyfinDirect ||
      !hasActionableAlternative ||
      isSlowBufferDismissed
    ) {
      return;
    }

    const timer = setTimeout(() => {
      setSlowBufferState((prev) =>
        prev.itemId === itemId && prev.dismissed
          ? prev
          : { itemId, triggered: true, dismissed: false }
      );
    }, 6000);

    return () => clearTimeout(timer);
  }, [
    itemId,
    isBuffering,
    isRemoteJellyfinDirect,
    hasActionableAlternative,
    isSlowBufferDismissed,
  ]);

  // Player callbacks
  const handleLoad = (data: OnLoadData) => {
    setDuration(data.duration);
    durationRef.current = data.duration;
    setIsBuffering(false);
    setBufferingPercentState({ itemId, percent: undefined });
    playbackMetrics.recordFirstFrame(playSessionId);

    // Auto-discover embedded text & audio tracks from playback engine if available
    syncEngineTracksOnLoad(data);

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

    currentTimeRef.current = data.currentTime;
    setCurrentTime(data.currentTime);
    const playableSec = data.playableDuration || 0;
    setBufferedState({ itemId, seconds: Math.max(0, playableSec - data.currentTime) });

    // Fallback buffer speed estimation when native onBandwidthUpdate isn't firing recently
    const nowMs = Date.now();
    if (nowMs - bandwidthUpdatedAtRef.current > 2500) {
      const prevSample = lastPlayableSampleRef.current;
      if (prevSample && playableSec > prevSample.playableSec && nowMs > prevSample.timeMs) {
        const dtSec = (nowMs - prevSample.timeMs) / 1000;
        const dPlayable = playableSec - prevSample.playableSec;
        if (dtSec >= 0.25 && dPlayable > 0) {
          const activeSourceBitrate =
            ('MediaSources' in item &&
              item.MediaSources?.find((s) => s.Id === mediaSourceId)?.Bitrate) ||
            currentQualityPreset.maxBitrate ||
            4_000_000;
          const instantBytesPerSec = (dPlayable / dtSec) * (activeSourceBitrate / 8);
          applySpeedSample(instantBytesPerSec, 0.4);
          lastPlayableSampleRef.current = { timeMs: nowMs, playableSec };
        }
      } else {
        if (!prevSample || playableSec < prevSample.playableSec) {
          lastPlayableSampleRef.current = { timeMs: nowMs, playableSec };
        } else if (nowMs - prevSample.timeMs > 4000 && nowMs - speedUpdatedAtRef.current > 4000) {
          smoothedBytesPerSecRef.current = 0;
          setSpeedState({ itemId, text: undefined });
          lastPlayableSampleRef.current = { timeMs: nowMs, playableSec };
        }
      }
    }
    const totalDuration = data.seekableDuration || duration;
    if (totalDuration > 0) {
      durationRef.current = totalDuration;
      if (duration <= 0) {
        setDuration(totalDuration);
      }
    }

    // Record to local Watch History Store (throttled every 5s)
    if (Math.abs(data.currentTime - lastHistoryRecordedRef.current) >= 5) {
      lastHistoryRecordedRef.current = data.currentTime;
      useWatchHistoryStore.getState().addOrUpdateRecord(
        buildWatchHistoryEntry({
          item,
          meta: mediaMeta,
          positionSeconds: data.currentTime,
          durationSeconds: totalDuration,
          isFinished: false,
        })
      );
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

  const handleBuffer = ({
    isBuffering: buffering,
    bufferingPercent: percent,
  }: {
    isBuffering: boolean;
    bufferingPercent?: number;
  }) => {
    setIsBuffering(buffering);
    if (buffering) {
      if (typeof percent === 'number' && Number.isFinite(percent)) {
        setBufferingPercentState({
          itemId,
          percent: Math.max(0, Math.min(100, Math.round(percent))),
        });
      }
      lastPlayableSampleRef.current = null;
      if (Date.now() - bandwidthUpdatedAtRef.current > 1500) {
        smoothedBytesPerSecRef.current = 0;
        setSpeedState({ itemId, text: undefined });
      }
      playbackMetrics.recordBufferStart(playSessionId);
    } else {
      setBufferingPercentState({ itemId, percent: undefined });
      setSlowBufferState((prev) =>
        prev.itemId === itemId ? { ...prev, triggered: false } : prev
      );
      playbackMetrics.recordBufferEnd(playSessionId);
    }
  };

  const handleBandwidthUpdate = useCallback((data: { bitrate?: number }) => {
    const bps = data?.bitrate ?? -1;
    if (bps < 0) return;
    bandwidthUpdatedAtRef.current = Date.now();
    if (bps === 0) {
      smoothedBytesPerSecRef.current = 0;
      setSpeedState({ itemId, text: '0 KB/s' });
      return;
    }
    applySpeedSample(bps / 8, 0.55);
  }, [applySpeedSample, itemId]);

  // Natural End of Playback (AC-VIDEO-04)
  const handleEnd = () => {
    playbackMetrics.endSession(playSessionId, currentTimeRef.current, true);
    if ('Id' in item && 'Name' in item) {
      if (useLicenseStore.getState().hasFeature('trakt-sync')) {
        traktService.scrobbleStop(item as JellyfinItem, 100);
      }
    }
    useWatchHistoryStore.getState().addOrUpdateRecord(
      buildWatchHistoryEntry({
        item,
        meta: mediaMeta,
        positionSeconds: currentTimeRef.current,
        durationSeconds: duration,
        isFinished: true,
      })
    );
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
    const rawErrorMsg = error.error?.errorString || '';
    const formatted = formatPlaybackErrorMessage(error);
    playbackMetrics.recordError(
      playSessionId,
      formatted.httpStatusCode
        ? `HTTP ${formatted.httpStatusCode}: ${rawErrorMsg || formatted.message}`
        : rawErrorMsg || formatted.message,
      false
    );
    debugLogger.error('player', 'Video playback error', {
      itemId,
      streamMode,
      httpStatusCode: formatted.httpStatusCode,
      error: error.error,
    });

    if (streamUrl) {
      invalidateStreamUrlCache(streamUrl);
    }

    const decision = resolveFallbackDecision({
      streamMode,
      hasClient: Boolean(client),
      hasMediaSources: 'Id' in item && !('sourceType' in item),
      hasCustomStreamUrl: Boolean(resolvedCustomUrl),
      hasAttemptedFallback: hasAttemptedTranscodeFallbackRef.current,
      currentTimeSeconds: currentTimeRef.current,
      httpStatusCode: formatted.httpStatusCode,
    });

    if (decision.action === 'fallback_transcode') {
      hasAttemptedTranscodeFallbackRef.current = true;
      const fallbackPreset = decision.preset;
      const resumeAt = decision.resumeAtSeconds;
      if (resumeAt > 0) {
        pendingQualitySeekRef.current = resumeAt;
        pendingInitialSeekTargetRef.current = resumeAt;
        initialSeekSettledRef.current = false;
        initialSeekAttemptsRef.current = 0;
        lastInitialSeekAttemptAtRef.current = 0;
        setQualityResumeSec(resumeAt);
      }
      showInfo('正在切换兼容播放模式...');
      setQualityPresetId(fallbackPreset.id);
      setStreamMode(fallbackPreset.mode);
      if (playbackServiceRef.current) {
        playbackServiceRef.current.setQuality(fallbackPreset.mode, fallbackPreset.maxBitrate);
      }
    } else {
      setIsBuffering(false);
      setBufferingPercentState({ itemId, percent: undefined });
      setIsPlaying(false);
      showToast(formatted.message, { type: 'error', duration: 4200 });
    }
  };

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
    setRepeatMode((prev) => (prev === 'off' ? 'one' : prev === 'one' ? 'all' : 'off'));
  }, []);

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
    setResizeMode((prev) => (prev === 'contain' ? 'cover' : prev === 'cover' ? 'stretch' : 'contain'));
  };

  const handleToggleMirror = useCallback(() => {
    setIsMirrored((prev) => !prev);
  }, []);

  const handleToggleOrientation = useCallback(() => {
    setIsPortrait((prev) => {
      const next = !prev;
      if (next) {
        VideoPlaybackService.lockPortrait();
      } else {
        VideoPlaybackService.lockLandscape();
      }
      return next;
    });
  }, []);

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

  const handleEnterPiP = useCallback(() => {
    if (videoRef.current) {
      try {
        videoRef.current.enterPictureInPicture();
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
    clearGestureTimers();
    if (initialSeekTimerRef.current) clearTimeout(initialSeekTimerRef.current);

    if (playbackServiceRef.current) {
      playbackServiceRef.current.destroy();
    }

    usePiPStore.getState().startPiP({
      item,
      episode: undefined,
      previousEpisode,
      nextEpisode,
      seriesEpisodes,
      streamUrl,
      headers: streamConfig.headers,
      customStreamUrl: resolvedCustomUrl || customStreamUrl,
      customHeaders: resolvedCustomHeaders,
      title: titleText,
      subtitle: subtitleText,
      positionSeconds: Math.max(0, currentTimeRef.current),
      durationSeconds: duration,
      playbackRate,
      isPlaying,
    });

    VideoPlaybackService.lockPortrait();
    onClose();
  }, [
    clearGestureTimers,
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
    streamConfig.headers,
    streamUrl,
    subtitleText,
    titleText,
  ]);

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
      isMirrored,
    };
  }, [
    titleText,
    streamMode,
    currentQualityPreset,
    mediaSpecs,
    audioBoost,
    playSessionId,
    bufferedSeconds,
    currentTime,
    duration,
    playbackRate,
    subtitleDelay,
    isMirrored,
    bufferMode,
  ]);

  return (
    <View style={styles.container}>
      <StatusBar hidden />

      {/* Video Surface */}
      {videoSource ? (
        <PlatformVideoView
          ref={videoRef}
          source={videoSource}
          style={StyleSheet.absoluteFill}
          resizeMode={resizeMode}
          mirrored={isMirrored}
          repeat={repeatMode === 'one'}
          paused={!isPlaying}
          rate={playbackRate}
          volume={isInitialSeeking ? 0 : Math.min(2.0, volume * (audioBoost || 1.0))}
          onLoad={handleLoad}
          onTextTracks={(e) => syncEngineTextTracks(e.textTracks)}
          reportBandwidth={true}
          onBandwidthUpdate={handleBandwidthUpdate}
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
            selectedSubtitleTrack?.nativeIndex !== undefined
              ? { type: SelectedTrackType.INDEX, value: selectedSubtitleTrack.nativeIndex }
              : { type: SelectedTrackType.DISABLED }
          }
          subtitleDelay={subtitleDelay}
          subtitleStyle={subtitleStyle}
          useTextureView={false}
          enterPictureInPictureOnLeave={autoEnterSystemPiP}
          allowsExternalPlayback={true}
          playInBackground={true}
          playWhenInactive={true}
          ignoreSilentSwitch="ignore"
          onPictureInPictureStatusChanged={(e: OnPictureInPictureStatusChangedData) => {
            setIsInPiP(e.isActive);
          }}
          onAudioBecomingNoisy={() => {
            setIsPlaying(false);
          }}
          onAudioFocusChanged={(e) => {
            if (!e.hasAudioFocus) {
              setIsPlaying(false);
            }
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

          {/* Primary Subtitle Overlay (for external/fallback text subtitles) */}
          <DualSubtitleOverlay
            variant="primary"
            cues={primarySubtitleCues}
            currentTimeSeconds={currentTime}
            delaySeconds={subtitleDelay}
            fontSize={subtitleFontSize}
            bottomPadding={subtitleBottomPadding}
            opacity={subtitleOpacity}
            backgroundStyle={subtitleBackgroundStyle}
            visible={selectedSubtitleIndex >= 0 && primarySubtitleCues.length > 0 && !isAudioOnly}
          />

          {/* Dual Subtitles (Secondary Subtitle Overlay) */}
          <DualSubtitleOverlay
            variant="secondary"
            cues={secondarySubtitleCues}
            currentTimeSeconds={currentTime}
            delaySeconds={subtitleDelay}
            fontSize={subtitleFontSize}
            bottomPadding={subtitleBottomPadding}
            opacity={subtitleOpacity}
            backgroundStyle={subtitleBackgroundStyle}
            visible={selectedSecondarySubtitleIndex >= 0 && !isAudioOnly}
          />

          {/* Player Controls & HUD */}
          <PlayerControls
            ref={controlsRef}
            title={titleText}
            subtitle={subtitleText}
            isPlaying={isPlaying}
            isBuffering={isBuffering}
            bufferingPercent={bufferingPercent}
            bufferedSeconds={bufferedSeconds}
            loadingSpeedText={loadingSpeedText}
            currentTime={currentTime}
            duration={duration}
            streamMode={streamMode}
            playbackRate={playbackRate}
            isFullScreen={isFullScreen}
            resizeMode={resizeMode}
            strategyBadge={strategyBadge}
            subtitles={subtitles}
            selectedSubtitleIndex={selectedSubtitleIndex}
            onSelectSubtitle={handleSelectSubtitle}
            selectedSecondarySubtitleIndex={selectedSecondarySubtitleIndex}
            secondarySubtitleLabel={secondarySubtitleLabel}
            onSelectSecondarySubtitle={handleSelectSecondarySubtitle}
            onImportLocalSecondarySubtitle={handleImportLocalSecondarySubtitle}
            subtitleDelay={subtitleDelay}
            onAdjustSubtitleDelay={handleAdjustSubtitleDelay}
            onSetSubtitleDelay={(sec) => setSubtitleDelay(sec)}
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
            fastForwardSpeed={longPressRate}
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
            onImportLocalSubtitle={handleImportLocalSubtitle}
            onSelectRate={(r) => {
              setLastSpeed(r);
              setNormalRate(r);
              setPlaybackRate(r);
            }}
            onToggleStats={() => setShowStatsModal((s) => !s)}
            onEnterPictureInPicture={handleEnterPiP}
            onEnterInAppPiP={handleEnterInAppPiP}
            onOpenExternalPlayer={() => {
              setIsPlaying(false);
              setShowExternalPlayerModal(true);
            }}
            bookmarks={activeBookmarks}
            onOpenBookmarks={() => setShowBookmarkDrawer(true)}
            isAudioOnly={isAudioOnly}
            onToggleAudioOnly={() => {
              if (!isAudioOnly && !guardProFeature('audio-only')) return;
              setIsAudioOnly((prev) => !prev);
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

          {/* Slow Public Network Suggestion Banner (only when lower-bitrate source or server transcoding is available) */}
          {showSlowBufferHint && !resumeBannerInfo && (lowerBitrateSource || supportsServerTranscoding) && (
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
                <MaterialCommunityIcons name="speedometer-slow" size={16} color="#FBBF24" />
                <Text style={styles.resumeBannerText}>
                  公网直连加载较慢
                </Text>
                <View style={styles.resumeBannerDivider} />
                <TouchableOpacity
                  style={styles.resumeBannerActionBtn}
                  onPress={() => {
                    setSlowBufferState({ itemId, triggered: false, dismissed: true });
                    if (lowerBitrateSource) {
                      handleSelectMediaSource(lowerBitrateSource.Id);
                    } else {
                      handleToggleStreamMode();
                    }
                  }}
                  activeOpacity={0.7}
                  accessibilityLabel={lowerBitrateSource ? '切换低码率版本' : '切换流畅转码'}
                >
                  <MaterialCommunityIcons name="tune-variant" size={15} color="#93C5FD" />
                  <Text style={styles.resumeBannerActionText}>
                    {lowerBitrateSource ? '切换低码率版' : '切换流畅转码'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.resumeBannerCloseBtn}
                  onPress={() => {
                    setSlowBufferState({ itemId, triggered: false, dismissed: true });
                  }}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  accessibilityLabel="关闭提示"
                >
                  <MaterialCommunityIcons name="close" size={13} color="#9CA3AF" />
                </TouchableOpacity>
              </View>
            </View>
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
    fontSize: 11,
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
