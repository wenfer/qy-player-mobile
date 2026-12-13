import { MutableRefObject, useEffect, useRef } from 'react';
import { AppState, BackHandler } from 'react-native';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { JellyfinClient, JellyfinItem } from '../../services/api/jellyfin-client';
import { UnifiedMediaItem } from '../../services/media-source/types';
import { debugLogger } from '../../services/diagnostics/debug-logger';
import { playbackMetrics } from '../../services/metrics/playback-metrics';
import {
  PlaybackStreamMode,
  VideoPlaybackService,
} from '../../services/playback/video-playback-service';
import { setRecentPlaybackProgress } from '../../services/storage/watch-history-store';
import { usePiPStore } from '../../stores/pip-store';

function persistExitProgressIfNeeded(
  itemId: string,
  currentTimeRef: MutableRefObject<number>,
  durationRef: MutableRefObject<number>,
  hasPersistedExitRef: MutableRefObject<boolean>
): void {
  if (!hasPersistedExitRef.current && currentTimeRef.current > 0) {
    setRecentPlaybackProgress(itemId, currentTimeRef.current, durationRef.current);
  }
}

export interface UsePlaybackLifecycleParams {
  client: JellyfinClient | null;
  item: JellyfinItem | UnifiedMediaItem;
  itemId: string;
  mediaSourceId: string;
  initialStartPositionSec: number;
  streamMode: PlaybackStreamMode;
  playSessionId: string;
  hasCustomStreamUrl: boolean;
  duration: number;
  isScreenLocked: boolean;
  isAudioOnly: boolean;
  isInPiP: boolean;
  currentTimeRef: MutableRefObject<number>;
  durationRef: MutableRefObject<number>;
  hasPersistedExitRef: MutableRefObject<boolean>;
  initialSeekSettledRef: MutableRefObject<boolean>;
  playbackServiceRef: MutableRefObject<VideoPlaybackService | null>;
  onExit: () => void;
  onPause: () => void;
  onShowInfo: (message: string) => void;
  onBrightnessLoaded: (level: number) => void;
}

export function usePlaybackLifecycle({
  client,
  item,
  itemId,
  mediaSourceId,
  initialStartPositionSec,
  streamMode,
  playSessionId,
  hasCustomStreamUrl,
  isScreenLocked,
  isAudioOnly,
  isInPiP,
  currentTimeRef,
  durationRef,
  hasPersistedExitRef,
  initialSeekSettledRef,
  playbackServiceRef,
  onExit,
  onPause,
  onShowInfo,
  onBrightnessLoaded,
}: UsePlaybackLifecycleParams): void {
  const onExitRef = useRef(onExit);
  const onPauseRef = useRef(onPause);
  const onShowInfoRef = useRef(onShowInfo);
  const onBrightnessLoadedRef = useRef(onBrightnessLoaded);
  const isScreenLockedRef = useRef(isScreenLocked);
  const isAudioOnlyRef = useRef(isAudioOnly);
  const isInPiPRef = useRef(isInPiP);
  const itemRef = useRef(item);
  const mediaSourceIdRef = useRef(mediaSourceId);
  const initialStartPositionSecRef = useRef(initialStartPositionSec);

  useEffect(() => {
    onExitRef.current = onExit;
    onPauseRef.current = onPause;
    onShowInfoRef.current = onShowInfo;
    onBrightnessLoadedRef.current = onBrightnessLoaded;
    isScreenLockedRef.current = isScreenLocked;
    isAudioOnlyRef.current = isAudioOnly;
    isInPiPRef.current = isInPiP;
    itemRef.current = item;
    mediaSourceIdRef.current = mediaSourceId;
    initialStartPositionSecRef.current = initialStartPositionSec;
  });

  // Dedicated KeepAwake & Orientation Lock Effect (runs strictly on mount & unmount for all sources)
  useEffect(() => {
    void activateKeepAwakeAsync('video-player').catch(() => {});
    VideoPlaybackService.lockLandscape();
    return () => {
      void deactivateKeepAwake('video-player').catch(() => {});
      VideoPlaybackService.lockPortrait();
    };
  }, []);

  // Hardware back button handler on Android
  useEffect(() => {
    const backSubscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (isScreenLockedRef.current) {
        onShowInfoRef.current('屏幕已锁定，请先解锁');
        return true;
      }
      onExitRef.current();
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
        onPauseRef.current();
        if (currentTimeRef.current > 0) {
          setRecentPlaybackProgress(itemId, currentTimeRef.current, durationRef.current);
        }
      }
    });
    return () => {
      sub.remove();
    };
  }, [currentTimeRef, durationRef, itemId]);

  // Initialize Playback Service, QoS metrics, and KeepAwake
  useEffect(() => {
    hasPersistedExitRef.current = false;
    const startSec = initialStartPositionSecRef.current;
    if (
      currentTimeRef.current === 0 &&
      startSec > 0 &&
      !initialSeekSettledRef.current
    ) {
      currentTimeRef.current = startSec;
    }

    playbackMetrics.startSession(playSessionId, itemId, streamMode === 'direct');
    debugLogger.info('player', 'Enter VideoPlayerScreen', {
      itemId,
      streamMode,
      hasCustomUrl: hasCustomStreamUrl,
    });

    VideoPlaybackService.getBrightness().then((level) => {
      onBrightnessLoadedRef.current(level);
    });

    const currentItem = itemRef.current;
    if (client && !hasCustomStreamUrl && 'Id' in currentItem && !('sourceType' in currentItem)) {
      const service = new VideoPlaybackService({
        client,
        item: currentItem as JellyfinItem,
        mediaSourceId: mediaSourceIdRef.current,
        initialPositionSeconds: startSec,
        mode: streamMode,
        playSessionId,
      });

      playbackServiceRef.current = service;
      service.initialize();

      return () => {
        persistExitProgressIfNeeded(itemId, currentTimeRef, durationRef, hasPersistedExitRef);
        service.destroy();
        playbackMetrics.endSession(playSessionId, currentTimeRef.current, false);
      };
    }

    return () => {
      persistExitProgressIfNeeded(itemId, currentTimeRef, durationRef, hasPersistedExitRef);
      playbackMetrics.endSession(playSessionId, currentTimeRef.current, false);
    };
  }, [
    client,
    currentTimeRef,
    durationRef,
    hasCustomStreamUrl,
    hasPersistedExitRef,
    initialSeekSettledRef,
    itemId,
    playSessionId,
    playbackServiceRef,
    streamMode,
  ]);
}
