import React, { useState } from 'react';
import { View, StyleSheet, useWindowDimensions, LayoutChangeEvent } from 'react-native';
import {
  Gesture,
  GestureDetector,
} from 'react-native-gesture-handler';
import { useSharedValue } from 'react-native-reanimated';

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
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const [layoutSize, setLayoutSize] = useState({ width: 0, height: 0 });

  // Dynamic layout size (prioritize onLayout, fallback to window dimensions)
  const effectiveWidth = layoutSize.width > 0 ? layoutSize.width : windowWidth;
  const effectiveHeight = layoutSize.height > 0 ? layoutSize.height : windowHeight;

  const dragType = useSharedValue<'brightness' | 'volume' | 'seek' | null>(null);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const startBrightness = useSharedValue(0.5);
  const startVolume = useSharedValue(1.0);
  const startTime = useSharedValue(0);
  const seekTarget = useSharedValue(0);

  // 1. Pan Gesture for Brightness (Left vertical), Volume (Right vertical), Seek (Horizontal)
  const panGesture = Gesture.Pan()
    .runOnJS(true)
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
      const isLeftZone = startX.value < width * 0.45;
      const isRightZone = startX.value > width * 0.55;

      const absX = Math.abs(e.translationX);
      const absY = Math.abs(e.translationY);

      if (!dragType.value) {
        if (isLeftZone) {
          // Left side swipe: prioritize brightness adjustment
          if (absY > 8 && absY >= absX) {
            dragType.value = 'brightness';
          } else if (absX > 25 && absX > absY * 1.5) {
            dragType.value = 'seek';
          }
        } else if (isRightZone) {
          // Right side swipe: prioritize volume adjustment
          if (absY > 8 && absY >= absX) {
            dragType.value = 'volume';
          } else if (absX > 25 && absX > absY * 1.5) {
            dragType.value = 'seek';
          }
        } else {
          // Center zone: horizontal progress seeking
          if (absX > 10) {
            dragType.value = 'seek';
          }
        }
      }

      // Smooth vertical sensitivity proportional to screen height
      const swipeSpan = Math.max(160, height * 0.72);

      if (dragType.value === 'brightness') {
        const delta = -e.translationY / swipeSpan;
        const newB = Math.max(0, Math.min(1, startBrightness.value + delta));
        onBrightnessChange(newB);
      } else if (dragType.value === 'volume') {
        const delta = -e.translationY / swipeSpan;
        const newV = Math.max(0, Math.min(1, startVolume.value + delta));
        onVolumeChange(newV);
      } else if (dragType.value === 'seek' && duration > 0) {
        const deltaSec = (e.translationX / (width * 0.75)) * 90; // ±90s span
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
      const leftThird = effectiveWidth / 3;
      const rightThird = (effectiveWidth * 2) / 3;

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
