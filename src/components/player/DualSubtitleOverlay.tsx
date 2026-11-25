import React, { useMemo } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { SubtitleCue, findActiveSubtitleCue } from '../../services/playback/srt-parser';

export interface DualSubtitleOverlayProps {
  cues: SubtitleCue[];
  currentTimeSeconds: number;
  delaySeconds?: number;
  fontSize?: number;
  bottomPadding?: number;
  opacity?: number;
  visible?: boolean;
}

/**
 * Dual Subtitle Stacking Overlay
 * Renders a synchronized secondary subtitle line just above the native primary subtitle zone,
 * enabling side-by-side / top-and-bottom bilingual watching without UI collision.
 */
export const DualSubtitleOverlay: React.FC<DualSubtitleOverlayProps> = ({
  cues,
  currentTimeSeconds,
  delaySeconds = 0,
  fontSize = 18,
  bottomPadding = 24,
  opacity = 1,
  visible = true,
}) => {
  const activeCue = useMemo(() => {
    if (!visible || !cues || cues.length === 0) return null;
    return findActiveSubtitleCue(cues, currentTimeSeconds + delaySeconds);
  }, [visible, cues, currentTimeSeconds, delaySeconds]);

  if (!activeCue || !activeCue.text) {
    return null;
  }

  // Offset vertically above the primary subtitle track so both tracks stay cleanly stacked
  const stackedBottomOffset = Math.max(48, bottomPadding + fontSize * 2.2);
  const secondaryFontSize = Math.max(12, Math.round(fontSize * 0.85));

  return (
    <View
      pointerEvents="none"
      style={[
        styles.container,
        {
          bottom: stackedBottomOffset,
          opacity,
        },
      ]}
    >
      <View style={styles.pillBox}>
        <Text
          style={[
            styles.subtitleText,
            {
              fontSize: secondaryFontSize,
              lineHeight: Math.round(secondaryFontSize * 1.35),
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
    zIndex: 18,
  },
  pillBox: {
    backgroundColor: 'rgba(0, 0, 0, 0.42)',
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 3,
    maxWidth: '92%',
  },
  subtitleText: {
    color: '#FDE68A',
    fontWeight: '600',
    textAlign: 'center',
    textShadowColor: 'rgba(0, 0, 0, 0.92)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
});
