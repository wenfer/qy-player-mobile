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
} from 'react-native-video';
import {
  VideoPlaybackService,
  PlaybackStreamMode,
} from '../../services/playback/video-playback-service';
import { resolveSingleResume } from '../../core/resume/resume-resolver';
import { JellyfinItem } from '../../services/api/jellyfin-client';
import { clientManager } from '../../services/api/client-manager';
import { PlayerControls } from '../../components/player/PlayerControls';
import { GestureOverlay } from '../../components/player/GestureOverlay';
import { AutoNextOverlay } from '../../components/player/AutoNextOverlay';
import { useToast } from '../../components/common/Toast';

export interface VideoPlayerScreenProps {
  item: JellyfinItem;
  customStreamUrl?: string;
  customHeaders?: Record<string, string>;
  nextEpisode?: JellyfinItem;
  onClose: () => void;
  onPlayNextEpisode?: (nextEp: JellyfinItem) => void;
}

export const VideoPlayerScreen: React.FC<VideoPlayerScreenProps> = ({
  item,
  customStreamUrl,
  customHeaders,
  nextEpisode,
  onClose,
  onPlayNextEpisode,
}) => {
  const { showError, showInfo } = useToast();
  const client = clientManager.getActiveClient();

  const videoRef = useRef<VideoRef | null>(null);
  const playbackServiceRef = useRef<VideoPlaybackService | null>(null);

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

  // Compute hardware decode & HDR capability badge
  const strategyBadge = useMemo(() => {
    const videoStream = item.MediaStreams?.find((s) => s.Type === 'Video');
    const rangeType = videoStream?.VideoRangeType || '';
    const profile = videoStream?.Profile || '';
    if (rangeType.includes('DOVI') || profile.includes('Dolby Vision')) {
      return 'Dolby Vision';
    } else if (rangeType.includes('HDR10')) {
      return 'HDR10';
    } else if (rangeType.includes('HLG')) {
      return 'HLG';
    }
    return undefined;
  }, [item]);

  // Gesture HUD states
  const [brightnessHud, setBrightnessHud] = useState<number | null>(null);
  const [volumeHud, setVolumeHud] = useState<number | null>(null);
  const [seekHud, setSeekHud] = useState<{ targetTime: number; delta: number } | null>(null);
  const [isFastForwarding, setIsFastForwarding] = useState(false);

  // AutoNext state (AC-VIDEO-04)
  const [autoNextActiveForId, setAutoNextActiveForId] = useState<string | null>(null);
  const showAutoNext = autoNextActiveForId === item.Id;
  const autoNextDismissedRef = useRef(false);

  // Stable deterministic playSessionId per item
  const playSessionId = `qy_session_${item.Id}`;

  // 1. Calculate Resume position using pure business logic (AC-VIDEO-01)
  const calculateInitialSeekPosition = useCallback((): number => {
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
  }, [item]);

  const handleExit = useCallback(() => {
    if (playbackServiceRef.current) {
      playbackServiceRef.current.destroy();
    }
    VideoPlaybackService.lockPortrait();
    onClose();
  }, [onClose]);

  // 2. Initialize Playback Service & KeepAwake & Orientation
  useEffect(() => {
    // Lock landscape for full-screen playback (AC-VIDEO-05)
    VideoPlaybackService.lockLandscape();

    // Query initial brightness
    VideoPlaybackService.getBrightness().then(setBrightness);

    // Hardware back button handler on Android
    const backSubscription = BackHandler.addEventListener('hardwareBackPress', () => {
      handleExit();
      return true;
    });

    if (client && !customStreamUrl) {
      // Pick media source ID (or fallback to item.Id)
      const mediaSourceId = item.MediaSources?.[0]?.Id || item.Id;
      const initialSeekSec = calculateInitialSeekPosition();

      const service = new VideoPlaybackService({
        client,
        item,
        mediaSourceId,
        initialPositionSeconds: initialSeekSec,
        mode: streamMode,
        playSessionId,
      });

      playbackServiceRef.current = service;
      service.initialize();

      return () => {
        backSubscription.remove();
        service.destroy();
        VideoPlaybackService.lockPortrait();
      };
    }

    return () => {
      backSubscription.remove();
      VideoPlaybackService.lockPortrait();
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, item, handleExit, playSessionId, customStreamUrl]);

  // Video stream source URL
  const mediaSourceId = item.MediaSources?.[0]?.Id || item.Id;
  const streamUrl = customStreamUrl || (client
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

    // Apply resume position if > 0 (AC-VIDEO-01)
    const initialSeekSec = calculateInitialSeekPosition();
    if (initialSeekSec > 0 && videoRef.current) {
      videoRef.current.seek(initialSeekSec);
      showInfo(`已自动续播至 ${Math.floor(initialSeekSec / 60)} 分钟处`);
    }
  };

  const handleProgress = (data: OnProgressData) => {
    setCurrentTime(data.currentTime);
    const totalDuration = data.seekableDuration || duration;
    if (playbackServiceRef.current) {
      playbackServiceRef.current.updateProgress(
        data.currentTime,
        totalDuration,
        !isPlaying
      );
    }

    // Trigger auto-next overlay 5 seconds before end if nextEpisode exists (AC-VIDEO-04)
    if (
      nextEpisode &&
      totalDuration > 10 &&
      totalDuration - data.currentTime <= 5 &&
      !showAutoNext &&
      !autoNextDismissedRef.current
    ) {
      setAutoNextActiveForId(item.Id);
    }
  };

  const handleBuffer = ({ isBuffering: buffering }: { isBuffering: boolean }) => {
    setIsBuffering(buffering);
  };

  // Natural End of Playback (AC-VIDEO-04)
  const handleEnd = () => {
    if (playbackServiceRef.current) {
      playbackServiceRef.current.handlePlaybackFinished();
    }
    if (nextEpisode && !autoNextDismissedRef.current) {
      if (!showAutoNext) {
        setAutoNextActiveForId(item.Id);
      }
    } else {
      showInfo('播放已完成');
      setIsPlaying(false);
    }
  };

  // Error handling: Auto fallback from direct to transcode stream
  const handleError = (error: OnVideoErrorData) => {
    if (streamMode === 'direct') {
      showInfo('直链播放受限，正在自动切换转码流 (HLS)...');
      setStreamMode('transcode');
      if (playbackServiceRef.current) {
        playbackServiceRef.current.setMode('transcode');
      }
    } else {
      showError(`播放失败: ${error.error?.errorString || '媒体源无法解码'}`);
    }
  };

  // Gesture handlers
  const handleBrightnessChange = (val: number | null) => {
    setBrightnessHud(val);
    if (val !== null) {
      setBrightness(val);
      VideoPlaybackService.setBrightness(val);
    }
  };

  const handleVolumeChange = (val: number | null) => {
    setVolumeHud(val);
    if (val !== null) {
      setVolume(val);
    }
  };

  const handleSeekCommit = (targetTime: number) => {
    if (videoRef.current) {
      videoRef.current.seek(targetTime);
      setCurrentTime(targetTime);
    }
  };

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
    showInfo(nextMode === 'direct' ? '已切换至原始直链播放' : '已切换至服务端 HLS 转码流');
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

  const titleText = item.SeriesName ? item.SeriesName : item.Name;
  const subtitleText = item.SeriesName
    ? `S${item.ParentIndexNumber ?? 1} E${item.IndexNumber ?? 1} · ${item.Name}`
    : undefined;

  return (
    <View style={styles.container}>
      <StatusBar hidden />

      {/* Video Surface */}
      {streamUrl ? (
        <Video
          ref={videoRef}
          source={{
            uri: streamUrl,
            headers: customHeaders || {
              'X-Emby-Token': client?.accessToken || '',
            },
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
          onSeekPreview={setSeekHud}
          onSeekCommit={handleSeekCommit}
          onDoubleTapRewind={() => handleSeekRelative(-10)}
          onDoubleTapForward={() => handleSeekRelative(10)}
          onDoubleTapCenter={() => setIsPlaying((p) => !p)}
          onLongPressStart={handleLongPressStart}
          onLongPressEnd={handleLongPressEnd}
          onSingleTap={() => {}}
        >
          {/* Player Controls & HUD */}
          <PlayerControls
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
          {showAutoNext && nextEpisode && (
            <AutoNextOverlay
              nextEpisode={nextEpisode}
              onPlayNext={() => {
                setAutoNextActiveForId(null);
                onPlayNextEpisode?.(nextEpisode);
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
