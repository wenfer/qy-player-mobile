import React, { useState } from 'react';
import { View, StyleSheet, useWindowDimensions, LayoutChangeEvent } from 'react-native';
import {
  Gesture,
  GestureDetector,
} from 'react-native-gesture-handler';
import { useSharedValue } from 'react-native-reanimated';
import {
  resolveDragType,
  calculateGestureValue,
  calculateSeekTarget,
  resolveDoubleTapAction,
  calculateSeekSpan,
  DragType,
} from '../../services/playback/gesture-helper';

export { calculateSeekSpan };

export interface GestureOverlayProps {
  isLocked?: boolean;
  invertEdgeGestures?: boolean;
  enableSwipeSeek?: boolean;
  seekSensitivity?: number;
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
  isLocked = false,
  invertEdgeGestures = false,
  enableSwipeSeek = true,
  seekSensitivity = 1.0,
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
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const [layoutSize, setLayoutSize] = useState({ width: 0, height: 0 });

  // Dynamic layout size (prioritize onLayout, fallback to window dimensions)
  const effectiveWidth = layoutSize.width > 0 ? layoutSize.width : windowWidth;
  const effectiveHeight = layoutSize.height > 0 ? layoutSize.height : windowHeight;

  const dragType = useSharedValue<DragType | null>(null);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const startBrightness = useSharedValue(0.5);
  const startVolume = useSharedValue(1.0);
  const startTime = useSharedValue(0);
  const seekTarget = useSharedValue(0);

  // 1. Pan Gesture for Seek (Horizontal anywhere), Brightness (Left vertical), Volume (Right vertical)
  // Set 15px deadzone to prevent micro-jitter from canceling taps/long press
  const panGesture = Gesture.Pan()
    .enabled(!isLocked)
    .runOnJS(true)
    .activeOffsetX([-15, 15])
    .activeOffsetY([-15, 15])
    .onBegin((e) => {
      startX.value = e.x;
      startY.value = e.y;
      startBrightness.value = currentBrightness;
      startVolume.value = currentVolume;
      startTime.value = currentTime;
      dragType.value = null;
    })
    .onUpdate((e) => {
      const width = effectiveWidth;
      const height = effectiveHeight;

      if (!dragType.value) {
        dragType.value = resolveDragType({
          startX: startX.value,
          screenWidth: width,
          translationX: e.translationX,
          translationY: e.translationY,
          invertEdgeGestures,
          enableSwipeSeek,
        });
      }

      if (dragType.value === 'brightness') {
        const newB = calculateGestureValue(startBrightness.value, e.translationY, height);
        onBrightnessChange(newB);
      } else if (dragType.value === 'volume') {
        const newV = calculateGestureValue(startVolume.value, e.translationY, height);
        onVolumeChange(newV);
      } else if (dragType.value === 'seek' && duration > 0) {
        const { targetTime, deltaSec } = calculateSeekTarget({
          currentTime: startTime.value,
          duration,
          translationX: e.translationX,
          screenWidth: width,
          sensitivity: seekSensitivity,
        });
        seekTarget.value = targetTime;
        onSeekPreview({ targetTime, delta: deltaSec });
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
  // Restrict travel distance so swipe gestures cannot trigger taps
  const doubleTapGesture = Gesture.Tap()
    .enabled(!isLocked)
    .numberOfTaps(2)
    .maxDuration(280)
    .maxDistance(12)
    .runOnJS(true)
    .onEnd((e) => {
      const action = resolveDoubleTapAction(e.x, effectiveWidth);
      if (action === 'rewind') {
        onDoubleTapRewind();
      } else if (action === 'forward') {
        onDoubleTapForward();
      } else {
        onDoubleTapCenter();
      }
    });

  // 3. Single Tap gesture (toggle controls)
  const singleTapGesture = Gesture.Tap()
    .numberOfTaps(1)
    .maxDistance(12)
    .runOnJS(true)
    .onEnd(() => {
      onSingleTap();
    });

  // 4. Long Press gesture (2.0x playback speed)
  const longPressGesture = Gesture.LongPress()
    .enabled(!isLocked)
    .minDuration(400)
    .runOnJS(true)
    .onStart(() => {
      onLongPressStart();
    })
    .onFinalize(() => {
      onLongPressEnd();
    });

  // Compose gestures with Race so pan/long-press cancel taps, preventing swipe-seek from toggling controls
  const composedGestures = Gesture.Race(
    panGesture,
    longPressGesture,
    Gesture.Exclusive(doubleTapGesture, singleTapGesture)
  );

  const handleLayout = (e: LayoutChangeEvent) => {
    const { width: w, height: h } = e.nativeEvent.layout;
    if (w > 0 && h > 0) {
      setLayoutSize({ width: w, height: h });
    }
  };

  return (
    <GestureDetector gesture={composedGestures}>
      <View style={styles.container} onLayout={handleLayout}>
        {children}
      </View>
    </GestureDetector>
  );
};

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFill,
  },
});
