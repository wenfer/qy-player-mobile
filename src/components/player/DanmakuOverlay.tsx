import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, Animated, Easing } from 'react-native';
import { DanmakuComment, DanmakuDisplayArea } from '../../services/danmaku/danmaku-types';
import {
  useDanmakuSettingsStore,
  filterVisibleDanmaku,
} from '../../services/danmaku/danmaku-service';

interface DanmakuOverlayProps {
  comments?: DanmakuComment[];
  currentTime: number;
  width: number;
  height: number;
  isPlaying?: boolean;
  playbackRate?: number;
}

function hashCode(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  return hash;
}

const AREA_MULTIPLIERS: Record<DanmakuDisplayArea, number> = {
  '1/4': 0.25,
  '1/2': 0.5,
  '3/4': 0.75,
  full: 0.9,
};

interface ScrollDanmakuItemProps {
  comment: DanmakuComment;
  top: number;
  fontSize: number;
  width: number;
  estimatedWidth: number;
  speed: number;
  effectiveCurrentTime: number;
  isPlaying: boolean;
  playbackRate: number;
}

const ScrollDanmakuItemBase: React.FC<ScrollDanmakuItemProps> = ({
  comment,
  top,
  fontSize,
  width,
  estimatedWidth,
  speed,
  effectiveCurrentTime,
  isPlaying,
  playbackRate,
}) => {
  const initialElapsed = Math.max(0, Math.min(speed, effectiveCurrentTime - comment.time));
  const initialX = width - (initialElapsed / speed) * (width + estimatedWidth);
  const [translateX] = useState(() => new Animated.Value(initialX));
  const lastSyncRef = useRef<{ mediaTime: number; wallTime: number }>({
    mediaTime: 0,
    wallTime: 0,
  });
  const currentTimeRef = useRef(effectiveCurrentTime);
  const animRef = useRef<Animated.CompositeAnimation | null>(null);

  useEffect(() => {
    currentTimeRef.current = effectiveCurrentTime;
  }, [effectiveCurrentTime]);

  useEffect(() => {
    const rate = Math.max(0.25, playbackRate || 1);
    const elapsed = Math.max(0, Math.min(speed, currentTimeRef.current - comment.time));
    const startX = width - (elapsed / speed) * (width + estimatedWidth);
    const remainingSeconds = Math.max(0, speed - elapsed);
    const durationMs = Math.max(16, (remainingSeconds / rate) * 1000);

    if (animRef.current) {
      animRef.current.stop();
      animRef.current = null;
    }
    translateX.setValue(startX);
    lastSyncRef.current = {
      mediaTime: currentTimeRef.current,
      wallTime: Date.now(),
    };

    if (!isPlaying || remainingSeconds <= 0) {
      return;
    }

    const anim = Animated.timing(translateX, {
      toValue: -estimatedWidth,
      duration: durationMs,
      easing: Easing.linear,
      useNativeDriver: true,
    });
    animRef.current = anim;
    anim.start();

    return () => {
      anim.stop();
      if (animRef.current === anim) {
        animRef.current = null;
      }
    };
  }, [comment.id, comment.time, width, estimatedWidth, speed, isPlaying, playbackRate, translateX]);

  // Detect large seek/timeOffset jumps while playing and resync animation
  useEffect(() => {
    if (!isPlaying || lastSyncRef.current.wallTime === 0) return;
    const rate = Math.max(0.25, playbackRate || 1);
    const wallDeltaSec = (Date.now() - lastSyncRef.current.wallTime) / 1000;
    const expectedMediaTime = lastSyncRef.current.mediaTime + wallDeltaSec * rate;
    if (Math.abs(effectiveCurrentTime - expectedMediaTime) > 1.2) {
      const elapsed = Math.max(0, Math.min(speed, effectiveCurrentTime - comment.time));
      const startX = width - (elapsed / speed) * (width + estimatedWidth);
      const remainingSeconds = Math.max(0, speed - elapsed);
      const durationMs = Math.max(16, (remainingSeconds / rate) * 1000);

      if (animRef.current) {
        animRef.current.stop();
        animRef.current = null;
      }
      translateX.setValue(startX);
      lastSyncRef.current = {
        mediaTime: effectiveCurrentTime,
        wallTime: Date.now(),
      };

      if (remainingSeconds > 0) {
        const anim = Animated.timing(translateX, {
          toValue: -estimatedWidth,
          duration: durationMs,
          easing: Easing.linear,
          useNativeDriver: true,
        });
        animRef.current = anim;
        anim.start();
      }
    }
  }, [effectiveCurrentTime, isPlaying, playbackRate, speed, comment.time, width, estimatedWidth, translateX]);

  return (
    <Animated.View
      style={[
        styles.scrollItemWrapper,
        {
          top,
          transform: [{ translateX }],
        },
      ]}
    >
      <Text
        numberOfLines={1}
        style={[
          styles.commentText,
          {
            fontSize,
            color: comment.color,
          },
        ]}
      >
        {comment.text}
      </Text>
    </Animated.View>
  );
};

const ScrollDanmakuItem = React.memo(
  ScrollDanmakuItemBase,
  (prev, next) =>
    prev.comment.id === next.comment.id &&
    prev.top === next.top &&
    prev.fontSize === next.fontSize &&
    prev.width === next.width &&
    prev.estimatedWidth === next.estimatedWidth &&
    prev.speed === next.speed &&
    prev.isPlaying === next.isPlaying &&
    prev.playbackRate === next.playbackRate &&
    Math.abs(prev.effectiveCurrentTime - next.effectiveCurrentTime) <= 1.2
);

export const DanmakuOverlay: React.FC<DanmakuOverlayProps> = ({
  comments = [],
  currentTime,
  width,
  height,
  isPlaying = true,
  playbackRate = 1,
}) => {
  const {
    enabled,
    opacity,
    fontSize,
    speed,
    displayArea,
    blockTopBottom,
    timeOffset,
  } = useDanmakuSettingsStore();

  const effectiveCurrentTime = currentTime + (timeOffset || 0);

  const visibleComments = useMemo(() => {
    if (!enabled || comments.length === 0) return [];
    return filterVisibleDanmaku(comments, effectiveCurrentTime, speed, blockTopBottom);
  }, [enabled, comments, effectiveCurrentTime, speed, blockTopBottom]);

  if (!enabled || visibleComments.length === 0) {
    return null;
  }

  const trackHeight = fontSize + 10;
  const areaHeight = height * (AREA_MULTIPLIERS[displayArea] || 0.5);
  const numTracks = Math.max(1, Math.floor(areaHeight / trackHeight));

  let topFixedSlot = 0;
  let bottomFixedSlot = 0;

  return (
    <View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        styles.container,
        { opacity },
      ]}
    >
      {visibleComments.map((comment) => {
        const estimatedWidth = comment.text.length * fontSize + 24;

        if (comment.mode === 'top') {
          if (topFixedSlot >= 5) return null;
          const topOffset = 14 + topFixedSlot * (fontSize + 8);
          topFixedSlot++;
          return (
            <View key={comment.id} style={[styles.topFixedWrapper, { top: topOffset }]}>
              <Text
                numberOfLines={1}
                style={[
                  styles.commentText,
                  {
                    fontSize,
                    color: comment.color,
                  },
                ]}
              >
                {comment.text}
              </Text>
            </View>
          );
        }

        if (comment.mode === 'bottom') {
          if (bottomFixedSlot >= 5) return null;
          const bottomOffset = 26 + bottomFixedSlot * (fontSize + 8);
          bottomFixedSlot++;
          return (
            <View key={comment.id} style={[styles.bottomFixedWrapper, { bottom: bottomOffset }]}>
              <Text
                numberOfLines={1}
                style={[
                  styles.commentText,
                  {
                    fontSize,
                    color: comment.color,
                  },
                ]}
              >
                {comment.text}
              </Text>
            </View>
          );
        }

        const track = Math.abs(hashCode(comment.id)) % numTracks;
        const top = track * trackHeight + 10;

        return (
          <ScrollDanmakuItem
            key={comment.id}
            comment={comment}
            top={top}
            fontSize={fontSize}
            width={width}
            estimatedWidth={estimatedWidth}
            speed={speed}
            effectiveCurrentTime={effectiveCurrentTime}
            isPlaying={isPlaying}
            playbackRate={playbackRate}
          />
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    overflow: 'hidden',
    zIndex: 5,
  },
  scrollItemWrapper: {
    position: 'absolute',
    left: 0,
    flexDirection: 'row',
  },
  topFixedWrapper: {
    position: 'absolute',
    top: 16,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  bottomFixedWrapper: {
    position: 'absolute',
    bottom: 30,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  commentText: {
    fontWeight: '600',
    textShadowColor: 'rgba(0, 0, 0, 0.85)',
    textShadowOffset: { width: 1, height: 1 },
    textShadowRadius: 2,
  },
});
