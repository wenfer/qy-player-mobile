import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import type { OnLoadData, OnProgressData } from 'react-native-video';
import { PlatformVideoView } from './PlatformVideoView';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { PiPSession, usePiPStore } from '../../stores/pip-store';

interface FloatingPiPPlayerProps {
  onExpand: (session: PiPSession) => void;
}

const PIP_WIDTH = 224;
const PIP_HEIGHT = 126;
const EDGE_MARGIN = 12;

const PiPProgressBar: React.FC = () => {
  const positionSeconds = usePiPStore((s) => s.session?.positionSeconds ?? 0);
  const durationSeconds = usePiPStore((s) => s.session?.durationSeconds ?? 0);
  const progressRatio =
    durationSeconds > 0
      ? Math.max(0, Math.min(1, positionSeconds / durationSeconds))
      : 0;
  return (
    <View style={styles.progressTrack}>
      <View style={[styles.progressFill, { width: `${progressRatio * 100}%` }]} />
    </View>
  );
};

interface FloatingPiPInnerProps {
  streamUrl: string;
  headers?: Record<string, string>;
  title: string;
  isPlaying: boolean;
  playbackRate: number;
  initialPositionSeconds: number;
  onExpand: (session: PiPSession) => void;
}

const FloatingPiPInner: React.FC<FloatingPiPInnerProps> = ({
  streamUrl,
  headers,
  title,
  isPlaying,
  playbackRate,
  initialPositionSeconds,
  onExpand,
}) => {
  const autoEnterSystemPiP = usePiPStore((s) => s.autoEnterSystemPiP);
  const updateProgress = usePiPStore((s) => s.updateProgress);
  const setIsPlaying = usePiPStore((s) => s.setIsPlaying);
  const closePiP = usePiPStore((s) => s.closePiP);

  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [showOverlay, setShowOverlay] = useState(true);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const minX = EDGE_MARGIN;
  const maxX = Math.max(EDGE_MARGIN, screenWidth - PIP_WIDTH - EDGE_MARGIN);
  const minY = insets.top + EDGE_MARGIN;
  const maxY = Math.max(minY, screenHeight - PIP_HEIGHT - insets.bottom - 72);

  const translateX = useSharedValue(maxX);
  const translateY = useSharedValue(maxY);
  const startX = useSharedValue(maxX);
  const startY = useSharedValue(maxY);
  const boundsWidth = useSharedValue(screenWidth);
  const boundsMinX = useSharedValue(minX);
  const boundsMaxX = useSharedValue(maxX);
  const boundsMinY = useSharedValue(minY);
  const boundsMaxY = useSharedValue(maxY);

  useEffect(() => {
    boundsWidth.value = screenWidth;
    boundsMinX.value = minX;
    boundsMaxX.value = maxX;
    boundsMinY.value = minY;
    boundsMaxY.value = maxY;
  }, [
    screenWidth,
    minX,
    maxX,
    minY,
    maxY,
    boundsWidth,
    boundsMinX,
    boundsMaxX,
    boundsMinY,
    boundsMaxY,
  ]);

  useEffect(() => {
    if (!showOverlay) return;
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    hideTimerRef.current = setTimeout(() => {
      setShowOverlay(false);
    }, 3000);
    return () => {
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    };
  }, [showOverlay]);

  const panGesture = Gesture.Pan()
    .activeOffsetX([-6, 6])
    .activeOffsetY([-6, 6])
    .onStart(() => {
      startX.value = translateX.value;
      startY.value = translateY.value;
    })
    .onUpdate((e) => {
      translateX.value = startX.value + e.translationX;
      translateY.value = startY.value + e.translationY;
    })
    .onEnd(() => {
      const snapLeft = translateX.value + PIP_WIDTH / 2 < boundsWidth.value / 2;
      const targetX = snapLeft ? boundsMinX.value : boundsMaxX.value;
      const targetY = Math.min(
        Math.max(translateY.value, boundsMinY.value),
        boundsMaxY.value
      );
      translateX.value = withSpring(targetX, { damping: 18, stiffness: 180 });
      translateY.value = withSpring(targetY, { damping: 18, stiffness: 180 });
    });

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: Math.min(Math.max(translateX.value, boundsMinX.value), boundsMaxX.value) },
      { translateY: Math.min(Math.max(translateY.value, boundsMinY.value), boundsMaxY.value) },
    ],
  }));

  const [initialStartPosMs] = useState(() =>
    initialPositionSeconds > 0 ? Math.round(initialPositionSeconds * 1000) : 0
  );

  const videoSource = useMemo(
    () => ({
      uri: streamUrl,
      headers,
      ...(initialStartPosMs > 0 ? { startPosition: initialStartPosMs } : {}),
    }),
    [streamUrl, headers, initialStartPosMs]
  );

  return (
    <GestureDetector gesture={panGesture}>
      <Animated.View style={[styles.container, animatedStyle]}>
        <TouchableOpacity
          style={styles.videoTouch}
          activeOpacity={1}
          onPress={() => setShowOverlay((prev) => !prev)}
        >
          <PlatformVideoView
            source={videoSource}
            style={StyleSheet.absoluteFill}
            resizeMode="contain"
            paused={!isPlaying}
            rate={playbackRate || 1}
            useTextureView={true}
            playInBackground={autoEnterSystemPiP}
            playWhenInactive={autoEnterSystemPiP}
            enterPictureInPictureOnLeave={autoEnterSystemPiP}
            ignoreSilentSwitch="ignore"
            progressUpdateInterval={500}
            onLoad={(data: OnLoadData) => {
              if (data.duration > 0) {
                const latestPos = usePiPStore.getState().session?.positionSeconds ?? 0;
                updateProgress(latestPos, data.duration);
              }
            }}
            onProgress={(data: OnProgressData) => {
              updateProgress(data.currentTime);
            }}
            onEnd={() => {
              setIsPlaying(false);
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

          {showOverlay && (
            <View style={styles.overlay}>
              <View style={styles.topRow}>
                <Text style={styles.title} numberOfLines={1}>
                  {title}
                </Text>
                <View style={styles.topActions}>
                  <TouchableOpacity
                    style={styles.iconBtn}
                    onPress={() => {
                      const currentSession = usePiPStore.getState().session;
                      if (currentSession) onExpand(currentSession);
                    }}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <MaterialCommunityIcons name="arrow-expand" size={16} color="#FFFFFF" />
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.iconBtn}
                    onPress={() => closePiP({ syncProgress: true })}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <MaterialCommunityIcons name="close" size={16} color="#FFFFFF" />
                  </TouchableOpacity>
                </View>
              </View>

              <TouchableOpacity
                style={styles.playPauseBtn}
                onPress={() => setIsPlaying(!isPlaying)}
              >
                <MaterialCommunityIcons
                  name={isPlaying ? 'pause' : 'play'}
                  size={24}
                  color="#FFFFFF"
                />
              </TouchableOpacity>
            </View>
          )}

          <PiPProgressBar />
        </TouchableOpacity>
      </Animated.View>
    </GestureDetector>
  );
};

export const FloatingPiPPlayer: React.FC<FloatingPiPPlayerProps> = ({ onExpand }) => {
  const streamUrl = usePiPStore((s) => s.session?.streamUrl);
  const headers = usePiPStore((s) => s.session?.headers);
  const title = usePiPStore((s) => s.session?.title ?? '');
  const isPlaying = usePiPStore((s) => s.session?.isPlaying ?? false);
  const playbackRate = usePiPStore((s) => s.session?.playbackRate ?? 1);
  const initialPositionSeconds = usePiPStore((s) => s.session?.positionSeconds ?? 0);

  if (!streamUrl) {
    return null;
  }
  return (
    <FloatingPiPInner
      key={streamUrl}
      streamUrl={streamUrl}
      headers={headers}
      title={title}
      isPlaying={isPlaying}
      playbackRate={playbackRate}
      initialPositionSeconds={initialPositionSeconds}
      onExpand={onExpand}
    />
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: PIP_WIDTH,
    height: PIP_HEIGHT,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: '#000000',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.45,
    shadowRadius: 12,
    elevation: 16,
    zIndex: 999,
  },
  videoTouch: {
    flex: 1,
  },
  overlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0,0,0,0.38)',
    justifyContent: 'space-between',
    padding: 8,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  title: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '600',
  },
  topActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  iconBtn: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  playPauseBtn: {
    alignSelf: 'center',
    marginBottom: 14,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressTrack: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 3,
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#3B82F6',
  },
});
