import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  View,
  StyleSheet,
  StatusBar,
  BackHandler,
} from 'react-native';
import Video, {
  VideoRef,
  OnProgressData,
  OnLoadData,
  OnVideoErrorData,
  OnPictureInPictureStatusChangedData,
  SelectedTrackType,
} from 'react-native-video';
import {
  VideoPlaybackService,
  PlaybackStreamMode,
} from '../../services/playback/video-playback-service';
import { resolveSingleResume } from '../../core/resume/resume-resolver';
import { JellyfinItem } from '../../services/api/jellyfin-client';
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
  resolveDefaultSubtitleIndex,
  mergeTextTracks,
} from '../../services/playback/subtitle-helper';
import { useSubtitleSettingsStore } from '../../services/storage/subtitle-settings';
import { GestureOverlay } from '../../components/player/GestureOverlay';
import { AutoNextOverlay } from '../../components/player/AutoNextOverlay';
import { useToast } from '../../components/common/Toast';

export interface VideoPlayerScreenProps {
  item: JellyfinItem | UnifiedMediaItem;
  customStreamUrl?: string;
  customHeaders?: Record<string, string>;
  previousEpisode?: JellyfinItem | UnifiedMediaItem;
  nextEpisode?: JellyfinItem | UnifiedMediaItem;
  seriesEpisodes?: (JellyfinItem | UnifiedMediaItem)[];
  onClose: () => void;
  onPlayPreviousEpisode?: (prevEp: JellyfinItem | UnifiedMediaItem) => void;
  onPlayNextEpisode?: (nextEp: JellyfinItem | UnifiedMediaItem) => void;
}

export const VideoPlayerScreen: React.FC<VideoPlayerScreenProps> = ({
  item,
  customStreamUrl,
  customHeaders,
  previousEpisode,
  nextEpisode,
  seriesEpisodes,
  onClose,
  onPlayPreviousEpisode,
  onPlayNextEpisode,
}) => {
  const { showError, showInfo } = useToast();
  const client = clientManager.getActiveClient();

  const videoRef = useRef<VideoRef | null>(null);
  const playbackServiceRef = useRef<VideoPlaybackService | null>(null);
  const currentTimeRef = useRef(0);

  // Playback state
  const [streamMode, setStreamMode] = useState<PlaybackStreamMode>('direct');
  const [isPlaying, setIsPlaying] = useState(true);
  const [isBuffering, setIsBuffering] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1.0);
  const [normalRate, setNormalRate] = useState(1.0);
  const [volume, setVolume] = useState(1.0);
  const [brightness, setBrightness] = useState(0.5);
  const [isFullScreen, setIsFullScreen] = useState(true);
  const [resizeMode, setResizeMode] = useState<'contain' | 'cover'>('contain');
  const [isInPiP, setIsInPiP] = useState(false);

  const itemId = 'Id' in item ? item.Id : item.id;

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

  const handlePlayNext = useCallback(() => {
    if (resolvedNextEpisode && onPlayNextEpisode) {
      const epLabel =
        'IndexNumber' in resolvedNextEpisode && resolvedNextEpisode.IndexNumber
          ? `第 ${resolvedNextEpisode.IndexNumber} 集`
          : ('Name' in resolvedNextEpisode ? resolvedNextEpisode.Name : resolvedNextEpisode.title);
      showInfo(`正在播放下一集: ${epLabel}`);
      onPlayNextEpisode(resolvedNextEpisode);
    }
  }, [resolvedNextEpisode, onPlayNextEpisode, showInfo]);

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

  // AutoNext state (AC-VIDEO-04)
  const [autoNextActiveForId, setAutoNextActiveForId] = useState<string | null>(null);
  const showAutoNext = autoNextActiveForId === itemId;
  const autoNextDismissedRef = useRef(false);

  // Stable deterministic playSessionId per item
  const playSessionId = `qy_session_${itemId}`;

  // Subtitle settings & auto-selection (T-16 & Default Subtitle)
  const { autoLoadSubtitles, preferChinese, preferBilingual } = useSubtitleSettingsStore();
  const subtitleSettings = useMemo(
    () => ({ autoLoadSubtitles, preferChinese, preferBilingual }),
    [autoLoadSubtitles, preferChinese, preferBilingual]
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
    return resolveDefaultSubtitleIndex(itemSubtitles, subtitleSettings);
  });

  // Re-resolve default subtitle when active media item changes (e.g. next episode)
  useEffect(() => {
    if (lastItemIdRef.current !== itemId) {
      lastItemIdRef.current = itemId;
      userSelectedSubtitleRef.current = false;
      setDynamicTextTracks([]);
      const defaultIdx = resolveDefaultSubtitleIndex(itemSubtitles, subtitleSettings);
      setSelectedSubtitleIndex(defaultIdx);
    }
  }, [itemId, itemSubtitles, subtitleSettings]);

  const handleSelectSubtitle = useCallback((index: number) => {
    userSelectedSubtitleRef.current = true;
    setSelectedSubtitleIndex(index);
  }, []);

  // 1. Calculate Resume position using pure business logic (AC-VIDEO-01)
  const calculateInitialSeekPosition = useCallback((): number => {
    if ('UserData' in item) {
      const rawPosTicks = item.UserData?.PlaybackPositionTicks ?? 0;
      const rawDurTicks = item.RunTimeTicks ?? 0;
      const posSecs = rawPosTicks / 10000000;
      const durSecs = rawDurTicks / 10000000;

      const resumeDecision = resolveSingleResume({
        position: posSecs,
        duration: durSecs,
        isFinished: item.UserData?.Played ?? false,
      });

      return resumeDecision.position;
    }
    if ('playbackPositionSeconds' in item && item.playbackPositionSeconds) {
      return resolveSingleResume({
        position: item.playbackPositionSeconds,
        duration: item.durationSeconds || 0,
        isFinished: false,
      }).position;
    }
    return 0;
  }, [item]);

  const handleExit = useCallback(() => {
    if (brightnessTimerRef.current) clearTimeout(brightnessTimerRef.current);
    if (volumeTimerRef.current) clearTimeout(volumeTimerRef.current);
    if (seekTimerRef.current) clearTimeout(seekTimerRef.current);
    playbackMetrics.endSession(playSessionId, currentTimeRef.current, false);
    if (playbackServiceRef.current) {
      playbackServiceRef.current.destroy();
    }
    VideoPlaybackService.lockPortrait();
    onClose();
  }, [onClose, playSessionId]);

  const handleExitRef = useRef(handleExit);
  useEffect(() => {
    handleExitRef.current = handleExit;
  }, [handleExit]);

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
      handleExitRef.current();
      return true;
    });
    return () => {
      backSubscription.remove();
    };
  }, []);

  // 2. Initialize Playback Service & KeepAwake
  useEffect(() => {
    // Start QoS session
    playbackMetrics.startSession(playSessionId, itemId, streamMode === 'direct');

    // Query initial brightness
    VideoPlaybackService.getBrightness().then(setBrightness);

    if (client && !customStreamUrl && 'MediaSources' in item) {
      // Pick media source ID (or fallback to item.Id)
      const mediaSourceId = item.MediaSources?.[0]?.Id || item.Id;
      const initialSeekSec = calculateInitialSeekPosition();

      const service = new VideoPlaybackService({
        client,
        item: item as JellyfinItem,
        mediaSourceId,
        initialPositionSeconds: initialSeekSec,
        mode: streamMode,
        playSessionId,
      });

      playbackServiceRef.current = service;
      service.initialize();

      return () => {
        service.destroy();
        playbackMetrics.endSession(playSessionId, currentTimeRef.current, false);
      };
    }

    return () => {
      playbackMetrics.endSession(playSessionId, currentTimeRef.current, false);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, itemId, streamMode, playSessionId, customStreamUrl]);

  const resolvedCustomUrl = customStreamUrl || ('streamInfo' in item ? item.streamInfo?.url : undefined);
  const resolvedCustomHeaders = customHeaders || ('streamInfo' in item ? item.streamInfo?.headers : undefined);

  // Video stream source URL
  const mediaSourceId = 'MediaSources' in item ? (item.MediaSources?.[0]?.Id || item.Id) : itemId;
  const streamUrl = resolvedCustomUrl || (client && 'Id' in item
    ? client.getStreamingUrl(
        item.Id,
        mediaSourceId,
        streamMode,
        playSessionId
      )
    : '');

  // Player callbacks
  const handleLoad = (data: OnLoadData) => {
    setDuration(data.duration);
    setIsBuffering(false);
    playbackMetrics.recordFirstFrame(playSessionId);

    // Auto-discover embedded text tracks from playback engine if available
    if (data.textTracks && data.textTracks.length > 0) {
      const merged = mergeTextTracks(data.textTracks, itemSubtitles);
      setDynamicTextTracks(merged);
      if (!userSelectedSubtitleRef.current) {
        const bestIdx = resolveDefaultSubtitleIndex(merged, subtitleSettings);
        if (bestIdx >= 0) {
          setSelectedSubtitleIndex(bestIdx);
        }
      }
    }

    // Apply resume position if > 0 (AC-VIDEO-01)
    const initialSeekSec = calculateInitialSeekPosition();
    if (initialSeekSec > 0 && videoRef.current) {
      videoRef.current.seek(initialSeekSec);
      showInfo(`已续播至 ${Math.floor(initialSeekSec / 60)} 分钟`);
    }
  };

  const handleProgress = (data: OnProgressData) => {
    currentTimeRef.current = data.currentTime;
    setCurrentTime(data.currentTime);
    const totalDuration = data.seekableDuration || duration;
    if (playbackServiceRef.current) {
      playbackServiceRef.current.updateProgress(
        data.currentTime,
        totalDuration,
        !isPlaying
      );
    }

    // Trigger auto-next overlay 5 seconds before end if resolvedNextEpisode exists (AC-VIDEO-04)
    if (
      resolvedNextEpisode &&
      totalDuration > 10 &&
      totalDuration - data.currentTime <= 5 &&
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
    if (playbackServiceRef.current) {
      playbackServiceRef.current.handlePlaybackFinished();
    }
    if (resolvedNextEpisode && !autoNextDismissedRef.current) {
      if (!showAutoNext) {
        setAutoNextActiveForId(itemId);
      }
    } else {
      showInfo('播放已完成');
      setIsPlaying(false);
    }
  };

  // Error handling: Auto fallback state machine (T-12)
  const handleError = (error: OnVideoErrorData) => {
    const errorMsg = error.error?.errorString || '';
    playbackMetrics.recordError(playSessionId, errorMsg, false);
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
  }, []);

  const handleVolumeChange = useCallback((val: number | null) => {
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
  }, []);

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
    if (videoRef.current) {
      videoRef.current.seek(targetTime);
      setCurrentTime(targetTime);
      currentTimeRef.current = targetTime;
    }
  }, []);

  const handleSeekRelative = (delta: number) => {
    const target = Math.max(0, Math.min(duration, currentTime + delta));
    handleSeekCommit(target);
  };

  // Long press 2.0x playback speed
  const handleLongPressStart = () => {
    setIsFastForwarding(true);
    setNormalRate(playbackRate);
    setPlaybackRate(2.0);
  };

  const handleLongPressEnd = () => {
    setIsFastForwarding(false);
    setPlaybackRate(normalRate);
  };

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

  const handleToggleStreamMode = () => {
    const nextMode = streamMode === 'direct' ? 'transcode' : 'direct';
    setStreamMode(nextMode);
    if (playbackServiceRef.current) {
      playbackServiceRef.current.setMode(nextMode);
    }
    showInfo(nextMode === 'direct' ? '已切换至直链播放' : '已切换至转码播放');
  };

  const handleToggleResizeMode = () => {
    setResizeMode((prev) => (prev === 'contain' ? 'cover' : 'contain'));
  };

  const handleEnterPiP = useCallback(() => {
    if (videoRef.current && 'enterPictureInPicture' in videoRef.current) {
      try {
        (videoRef.current as { enterPictureInPicture?: () => void }).enterPictureInPicture?.();
      } catch {
        showError('当前设备暂不支持画中画');
      }
    } else {
      showError('画中画组件未就绪');
    }
  }, [showError]);

  const titleText = 'SeriesName' in item && item.SeriesName
    ? item.SeriesName
    : ('Name' in item ? item.Name : item.title);
  const subtitleText = 'SeriesName' in item && item.SeriesName
    ? `S${item.ParentIndexNumber ?? 1} E${item.IndexNumber ?? 1} · ${item.Name}`
    : ('overview' in item ? item.overview : undefined);

  return (
    <View style={styles.container}>
      <StatusBar hidden />

      {/* Video Surface */}
      {streamUrl ? (
        <Video
          ref={videoRef}
          source={{
            uri: streamUrl,
            headers: resolvedCustomHeaders || (client?.accessToken ? {
              'X-Emby-Token': client.accessToken,
            } : undefined),
          }}
          style={StyleSheet.absoluteFill}
          resizeMode={resizeMode}
          paused={!isPlaying}
          rate={playbackRate}
          volume={volume}
          onLoad={handleLoad}
          onProgress={handleProgress}
          onBuffer={handleBuffer}
          onEnd={handleEnd}
          onError={handleError}
          progressUpdateInterval={500}
          selectedTextTrack={
            selectedSubtitleIndex >= 0
              ? { type: SelectedTrackType.INDEX, value: selectedSubtitleIndex }
              : { type: SelectedTrackType.DISABLED }
          }
          enterPictureInPictureOnLeave={true}
          onPictureInPictureStatusChanged={(e: OnPictureInPictureStatusChangedData) => {
            setIsInPiP(e.isActive);
          }}
        />
      ) : null}

      {/* Gesture Detection Layer & Controls (Hidden when in PiP) */}
      {!isInPiP && (
        <GestureOverlay
          currentBrightness={brightness}
          currentVolume={volume}
          currentTime={currentTime}
          duration={duration}
          onBrightnessChange={handleBrightnessChange}
          onVolumeChange={handleVolumeChange}
          onSeekPreview={handleSeekPreview}
          onSeekCommit={handleSeekCommit}
          onDoubleTapRewind={() => handleSeekRelative(-10)}
          onDoubleTapForward={() => handleSeekRelative(10)}
          onDoubleTapCenter={() => setIsPlaying((p) => !p)}
          onLongPressStart={handleLongPressStart}
          onLongPressEnd={handleLongPressEnd}
          onSingleTap={() => {
            controlsRef.current?.toggleVisibility();
          }}
        >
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
            subtitles={subtitles}
            selectedSubtitleIndex={selectedSubtitleIndex}
            onSelectSubtitle={handleSelectSubtitle}
            isSeries={isSeries}
            hasPreviousEpisode={hasPreviousEpisode}
            hasNextEpisode={hasNextEpisode}
            onPlayPreviousEpisode={handlePlayPrevious}
            onPlayNextEpisode={handlePlayNext}
            brightnessHud={brightnessHud}
            volumeHud={volumeHud}
            seekHud={seekHud}
            isFastForwarding={isFastForwarding}
            onTogglePlay={() => setIsPlaying((p) => !p)}
            onSeek={handleSeekCommit}
            onSeekRelative={handleSeekRelative}
            onToggleFullScreen={handleToggleFullScreen}
            onToggleStreamMode={handleToggleStreamMode}
            onToggleResizeMode={handleToggleResizeMode}
            onSelectRate={(r) => {
              setPlaybackRate(r);
              setNormalRate(r);
            }}
            onEnterPictureInPicture={handleEnterPiP}
            onBack={handleExit}
          />

          {/* AutoNext Countdown Overlay (AC-VIDEO-04) */}
          {showAutoNext && resolvedNextEpisode && (
            <AutoNextOverlay
              nextEpisode={resolvedNextEpisode}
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
        </GestureOverlay>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
});
