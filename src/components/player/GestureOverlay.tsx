import React from 'react';
import { View, StyleSheet, Dimensions } from 'react-native';
import {
  Gesture,
  GestureDetector,
} from 'react-native-gesture-handler';
import { useSharedValue } from 'react-native-reanimated';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

export interface GestureOverlayProps {
  currentBrightness: number; // 0..1
  currentVolume: number; // 0..1
  currentTime: number; // in seconds
  duration: number; // in seconds
  onBrightnessChange: (val: number | null) => void;
  onVolumeChange: (val: number | null) => void;
  onSeekPreview: (data: { targetTime: number; delta: number } | null) => void;
  onSeekCommit: (targetTime: number) => void;
  onDoubleTapRewind: () => void;
  onDoubleTapForward: () => void;
  onDoubleTapCenter: () => void;
  onLongPressStart: () => void;
  onLongPressEnd: () => void;
  onSingleTap: () => void;
  children?: React.ReactNode;
}

export const GestureOverlay: React.FC<GestureOverlayProps> = ({
  currentBrightness,
  currentVolume,
  currentTime,
  duration,
  onBrightnessChange,
  onVolumeChange,
  onSeekPreview,
  onSeekCommit,
  onDoubleTapRewind,
  onDoubleTapForward,
  onDoubleTapCenter,
  onLongPressStart,
  onLongPressEnd,
  onSingleTap,
  children,
}) => {
  const dragType = useSharedValue<'brightness' | 'volume' | 'seek' | null>(null);
  const startBrightness = useSharedValue(0.5);
  const startVolume = useSharedValue(1.0);
  const startTime = useSharedValue(0);
  const seekTarget = useSharedValue(0);

  // 1. Pan Gesture for Brightness (Left vertical), Volume (Right vertical), Seek (Horizontal)
  const panGesture = Gesture.Pan()
    .runOnJS(true)
    .onBegin(() => {
      startBrightness.value = currentBrightness;
      startVolume.value = currentVolume;
      startTime.value = currentTime;
      dragType.value = null;
    })
    .onUpdate((e) => {
      const isHorizontal = Math.abs(e.translationX) > Math.abs(e.translationY);

      if (!dragType.value) {
        if (isHorizontal && Math.abs(e.translationX) > 10) {
          dragType.value = 'seek';
        } else if (!isHorizontal && Math.abs(e.translationY) > 10) {
          const isLeft = e.x < SCREEN_WIDTH / 2;
          dragType.value = isLeft ? 'brightness' : 'volume';
        }
      }

      if (dragType.value === 'brightness') {
        const delta = -e.translationY / 200;
        const newB = Math.max(0, Math.min(1, startBrightness.value + delta));
        onBrightnessChange(newB);
      } else if (dragType.value === 'volume') {
        const delta = -e.translationY / 200;
        const newV = Math.max(0, Math.min(1, startVolume.value + delta));
        onVolumeChange(newV);
      } else if (dragType.value === 'seek' && duration > 0) {
        const deltaSec = (e.translationX / (SCREEN_WIDTH * 0.75)) * 90; // ±90s span
        const target = Math.max(0, Math.min(duration, startTime.value + deltaSec));
        seekTarget.value = target;
        onSeekPreview({ targetTime: target, delta: deltaSec });
      }
    })
    .onFinalize(() => {
      if (dragType.value === 'seek' && duration > 0) {
        onSeekCommit(seekTarget.value);
      }
      onBrightnessChange(null);
      onVolumeChange(null);
      onSeekPreview(null);
      dragType.value = null;
    });

  // 2. Double Tap gesture (Left: -10s, Right: +10s, Center: play/pause)
  const doubleTapGesture = Gesture.Tap()
    .numberOfTaps(2)
    .maxDuration(280)
    .onEnd((e) => {
      const tapX = e.x;
      const leftThird = SCREEN_WIDTH / 3;
      const rightThird = (SCREEN_WIDTH * 2) / 3;

      if (tapX < leftThird) {
        onDoubleTapRewind();
      } else if (tapX > rightThird) {
        onDoubleTapForward();
      } else {
        onDoubleTapCenter();
      }
    });

  // 3. Single Tap gesture (toggle controls)
  const singleTapGesture = Gesture.Tap()
    .numberOfTaps(1)
    .onEnd(() => {
      onSingleTap();
    });

  // 4. Long Press gesture (2.0x playback speed)
  const longPressGesture = Gesture.LongPress()
    .minDuration(400)
    .onStart(() => {
      onLongPressStart();
    })
    .onFinalize(() => {
      onLongPressEnd();
    });

  // Compose gestures: tap gestures require double tap to fail before single tap fires
  const composedGestures = Gesture.Simultaneous(
    panGesture,
    Gesture.Exclusive(doubleTapGesture, singleTapGesture),
    longPressGesture
  );

  return (
    <GestureDetector gesture={composedGestures}>
      <View style={styles.container}>{children}</View>
    </GestureDetector>
  );
};

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFill,
  },
});
