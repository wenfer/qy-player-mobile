import React, { useEffect, useState } from 'react';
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

  const latestBrightness = useSharedValue(currentBrightness);
  const latestVolume = useSharedValue(currentVolume);
  const latestTime = useSharedValue(currentTime);
  const latestDuration = useSharedValue(duration);
  const latestWidth = useSharedValue(effectiveWidth);
  const latestHeight = useSharedValue(effectiveHeight);
  const latestInvert = useSharedValue(invertEdgeGestures);
  const latestEnableSwipe = useSharedValue(enableSwipeSeek);
  const latestSensitivity = useSharedValue(seekSensitivity);

  const dragType = useSharedValue<DragType | null>(null);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const startBrightness = useSharedValue(0.5);
  const startVolume = useSharedValue(1.0);
  const startTime = useSharedValue(0);
  const seekTarget = useSharedValue(0);
  const panActivated = useSharedValue(false);
  const longPressActive = useSharedValue(false);

  // 1. Pan Gesture for Seek (Horizontal anywhere), Brightness (Left vertical), Volume (Right vertical)
  const panGesture = Gesture.Pan()
    .enabled(!isLocked)
    .runOnJS(true)
    .activeOffsetX([-15, 15])
    .activeOffsetY([-15, 15])
    .onBegin((e) => {
      startX.value = e.x;
      startY.value = e.y;
      startBrightness.value = latestBrightness.value;
      startVolume.value = latestVolume.value;
      startTime.value = latestTime.value;
      dragType.value = null;
      panActivated.value = false;
    })
    .onUpdate((e) => {
      const width = latestWidth.value;
      const height = latestHeight.value;

      if (!dragType.value) {
        dragType.value = resolveDragType({
          startX: startX.value,
          screenWidth: width,
          translationX: e.translationX,
          translationY: e.translationY,
          invertEdgeGestures: latestInvert.value,
          enableSwipeSeek: latestEnableSwipe.value,
        });
      }

      if (dragType.value) {
        panActivated.value = true;
      }

      if (dragType.value === 'brightness') {
        const newB = calculateGestureValue(startBrightness.value, e.translationY, height);
        onBrightnessChange(newB);
      } else if (dragType.value === 'volume') {
        const newV = calculateGestureValue(startVolume.value, e.translationY, height);
        onVolumeChange(newV);
      } else if (dragType.value === 'seek' && latestDuration.value > 0) {
        const { targetTime, deltaSec } = calculateSeekTarget({
          currentTime: startTime.value,
          duration: latestDuration.value,
          translationX: e.translationX,
          screenWidth: width,
          sensitivity: latestSensitivity.value,
        });
        seekTarget.value = targetTime;
        onSeekPreview({ targetTime, delta: deltaSec });
      }
    })
    .onFinalize(() => {
      if (panActivated.value) {
        if (dragType.value === 'seek' && latestDuration.value > 0) {
          onSeekCommit(seekTarget.value);
        }
        onBrightnessChange(null);
        onVolumeChange(null);
        onSeekPreview(null);
      }
      panActivated.value = false;
      dragType.value = null;
    });

  // 2. Double Tap gesture (Left: -10s, Right: +10s, Center: play/pause)
  const doubleTapGesture = Gesture.Tap()
    .enabled(!isLocked)
    .numberOfTaps(2)
    .maxDuration(280)
    .maxDistance(12)
    .runOnJS(true)
    .onEnd((e) => {
      const action = resolveDoubleTapAction(e.x, latestWidth.value);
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
    .maxDistance(30)
    .runOnJS(true)
    .onStart(() => {
      longPressActive.value = true;
      onLongPressStart();
    })
    .onFinalize(() => {
      if (longPressActive.value) {
        longPressActive.value = false;
        onLongPressEnd();
      }
    });

  // Compose gestures with Race so pan/long-press cancel taps, preventing swipe-seek from toggling controls
  const composedGestures = Gesture.Race(
    panGesture,
    longPressGesture,
    Gesture.Exclusive(doubleTapGesture, singleTapGesture)
  );

  useEffect(() => {
    latestBrightness.value = currentBrightness;
    latestVolume.value = currentVolume;
    latestTime.value = currentTime;
    latestDuration.value = duration;
    latestWidth.value = effectiveWidth;
    latestHeight.value = effectiveHeight;
    latestInvert.value = invertEdgeGestures;
    latestEnableSwipe.value = enableSwipeSeek;
    latestSensitivity.value = seekSensitivity;
  }, [
    currentBrightness,
    currentVolume,
    currentTime,
    duration,
    effectiveWidth,
    effectiveHeight,
    invertEdgeGestures,
    enableSwipeSeek,
    seekSensitivity,
    latestBrightness,
    latestVolume,
    latestTime,
    latestDuration,
    latestWidth,
    latestHeight,
    latestInvert,
    latestEnableSwipe,
    latestSensitivity,
  ]);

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
