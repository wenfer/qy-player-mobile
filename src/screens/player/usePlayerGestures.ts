import { useState, useEffect, useCallback, useRef } from 'react';
import { VideoPlaybackService } from '../../services/playback/video-playback-service';
import { useGestureSettingsStore } from '../../services/storage/gesture-settings';

export interface UsePlayerGesturesParams {
  playbackRate: number;
  setPlaybackRate: (rate: number) => void;
  setBrightness: (brightness: number) => void;
  setVolume: (volume: number) => void;
  handleSeekRelative: (delta: number) => void;
}

/**
 * Manages edge-swipe brightness/volume, horizontal seek preview, double-tap seek,
 * and long-press speed HUD timers/handlers for VideoPlayerScreen.
 */
export function usePlayerGestures({
  playbackRate,
  setPlaybackRate,
  setBrightness,
  setVolume,
  handleSeekRelative,
}: UsePlayerGesturesParams) {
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

  const brightnessTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const volumeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seekTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const doubleTapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const normalRateRef = useRef(playbackRate);

  const [brightnessHud, setBrightnessHud] = useState<number | null>(null);
  const [volumeHud, setVolumeHud] = useState<number | null>(null);
  const [seekHud, setSeekHud] = useState<{ targetTime: number; delta: number } | null>(null);
  const [isFastForwarding, setIsFastForwarding] = useState(false);
  const [doubleTapFeedback, setDoubleTapFeedback] = useState<'rewind' | 'forward' | null>(null);

  const clearGestureTimers = useCallback(() => {
    if (brightnessTimerRef.current) {
      clearTimeout(brightnessTimerRef.current);
      brightnessTimerRef.current = null;
    }
    if (volumeTimerRef.current) {
      clearTimeout(volumeTimerRef.current);
      volumeTimerRef.current = null;
    }
    if (seekTimerRef.current) {
      clearTimeout(seekTimerRef.current);
      seekTimerRef.current = null;
    }
    if (doubleTapTimerRef.current) {
      clearTimeout(doubleTapTimerRef.current);
      doubleTapTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearGestureTimers();
    };
  }, [clearGestureTimers]);

  const setNormalRate = useCallback((rate: number) => {
    normalRateRef.current = rate;
  }, []);

  const handleBrightnessChange = useCallback(
    (val: number | null) => {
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
        brightnessTimerRef.current = setTimeout(() => {
          setBrightnessHud(null);
        }, 500);
      }
    },
    [enableEdgeGestures, setBrightness]
  );

  const handleVolumeChange = useCallback(
    (val: number | null) => {
      if (!enableEdgeGestures) return;
      if (volumeTimerRef.current) {
        clearTimeout(volumeTimerRef.current);
        volumeTimerRef.current = null;
      }
      if (val !== null) {
        setVolumeHud(val);
        setVolume(val);
      } else {
        volumeTimerRef.current = setTimeout(() => {
          setVolumeHud(null);
        }, 500);
      }
    },
    [enableEdgeGestures, setVolume]
  );

  const handleSeekPreview = useCallback(
    (data: { targetTime: number; delta: number } | null) => {
      if (seekTimerRef.current) {
        clearTimeout(seekTimerRef.current);
        seekTimerRef.current = null;
      }
      if (data !== null) {
        setSeekHud(data);
      } else {
        seekTimerRef.current = setTimeout(() => {
          setSeekHud(null);
        }, 400);
      }
    },
    []
  );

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

  const handleLongPressStart = useCallback(() => {
    if (!enableLongPressSpeed) return;
    normalRateRef.current = playbackRate;
    setIsFastForwarding(true);
    setPlaybackRate(longPressRate);
  }, [enableLongPressSpeed, longPressRate, playbackRate, setPlaybackRate]);

  const handleLongPressEnd = useCallback(() => {
    if (!enableLongPressSpeed) return;
    setIsFastForwarding(false);
    setPlaybackRate(normalRateRef.current);
  }, [enableLongPressSpeed, setPlaybackRate]);

  return {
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
  };
}
