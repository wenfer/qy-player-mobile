import React, { useMemo } from 'react';
import { View, Text, StyleSheet } from 'react-native';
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

export const DanmakuOverlay: React.FC<DanmakuOverlayProps> = ({
  comments = [],
  currentTime,
  width,
  height,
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
        const elapsed = effectiveCurrentTime - comment.time;
        const progress = Math.max(0, Math.min(1, elapsed / speed));
        const estimatedWidth = comment.text.length * fontSize + 24;

        if (comment.mode === 'top') {
          return (
            <View key={comment.id} style={styles.topFixedWrapper}>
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
          return (
            <View key={comment.id} style={styles.bottomFixedWrapper}>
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

        // Scroll mode
        const track = Math.abs(hashCode(comment.id)) % numTracks;
        const top = track * trackHeight + 10;
        // Start from right (width), move across to -estimatedWidth
        const translateX = width - progress * (width + estimatedWidth);

        return (
          <View
            key={comment.id}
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
          </View>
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
