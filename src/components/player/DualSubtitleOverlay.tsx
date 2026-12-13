import React, { useMemo } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { SubtitleCue, findActiveSubtitleCue } from '../../services/playback/srt-parser';
import {
  SubtitleBackgroundStyle,
  resolveSubtitleBackgroundColor,
} from '../../services/storage/subtitle-settings';

export interface DualSubtitleOverlayProps {
  cues: SubtitleCue[];
  currentTimeSeconds: number;
  delaySeconds?: number;
  fontSize?: number;
  bottomPadding?: number;
  opacity?: number;
  backgroundStyle?: SubtitleBackgroundStyle;
  visible?: boolean;
  variant?: 'primary' | 'secondary';
}

/**
 * Subtitle Overlay (Primary fallback & Secondary Dual Subtitle Stacking)
 * Renders synchronized subtitle cues above the video surface.
 */
export const DualSubtitleOverlay: React.FC<DualSubtitleOverlayProps> = ({
  cues,
  currentTimeSeconds,
  delaySeconds = 0,
  fontSize = 18,
  bottomPadding = 24,
  opacity = 1,
  backgroundStyle = 'none',
  visible = true,
  variant = 'secondary',
}) => {
  const activeCue = useMemo(() => {
    if (!visible || !cues || cues.length === 0) return null;
    return findActiveSubtitleCue(cues, currentTimeSeconds + delaySeconds);
  }, [visible, cues, currentTimeSeconds, delaySeconds]);

  if (!activeCue || !activeCue.text) {
    return null;
  }

  const isPrimary = variant === 'primary';
  // Secondary track offsets vertically above the primary subtitle zone so both tracks stay cleanly stacked
  const bottomOffset = isPrimary
    ? Math.max(16, bottomPadding)
    : Math.max(48, bottomPadding + fontSize * 2.2);
  const resolvedFontSize = isPrimary ? fontSize : Math.max(12, Math.round(fontSize * 0.85));
  const backgroundColor = resolveSubtitleBackgroundColor(backgroundStyle);
  const hasBackground = backgroundStyle !== 'none';

  return (
    <View
      pointerEvents="none"
      style={[
        styles.container,
        {
          bottom: bottomOffset,
          opacity,
        },
      ]}
    >
      <View
        style={[
          hasBackground ? styles.pillBox : styles.transparentBox,
          { backgroundColor },
        ]}
      >
        <Text
          style={[
            styles.subtitleText,
            isPrimary && styles.primarySubtitleText,
            {
              fontSize: resolvedFontSize,
              lineHeight: Math.round(resolvedFontSize * 1.35),
            },
          ]}
        >
          {activeCue.text}
        </Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    left: 28,
    right: 28,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 5,
  },
  transparentBox: {
    paddingHorizontal: 4,
    paddingVertical: 1,
    maxWidth: '94%',
  },
  pillBox: {
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 3,
    maxWidth: '92%',
  },
  subtitleText: {
    color: '#FDE68A',
    fontWeight: '600',
    textAlign: 'center',
    textShadowColor: 'rgba(0, 0, 0, 0.95)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 6,
  },
  primarySubtitleText: {
    color: '#FFFFFF',
  },
});
