import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { colors } from '../../theme';

interface AudioSpectrumVisualizerProps {
  isPlaying: boolean;
  artworkUrl?: string;
  trackTitle?: string;
}

interface SpectrumBarConfig {
  id: number;
  baseHeight: number;
  peakHeight: number;
  durationMs: number;
  delayMs: number;
}

const BAR_COUNT = 26;
const BAR_CONFIGS: SpectrumBarConfig[] = Array.from({ length: BAR_COUNT }, (_, idx) => {
  // Bell-curve envelope so center bars reach taller peaks than edges
  const centerDist = Math.abs(idx - (BAR_COUNT - 1) / 2) / ((BAR_COUNT - 1) / 2);
  const envelope = 1 - centerDist * 0.55;
  const harmonic = ((idx * 7) % 5) / 4;
  return {
    id: idx,
    baseHeight: Math.round(10 + (1 - centerDist) * 10),
    peakHeight: Math.round((46 + harmonic * 74) * envelope),
    durationMs: 260 + ((idx * 53) % 240),
    delayMs: (idx * 35) % 210,
  };
});

const SpectrumBar: React.FC<{ config: SpectrumBarConfig; isPlaying: boolean }> = ({
  config,
  isPlaying,
}) => {
  const heightVal = useSharedValue(config.baseHeight);

  useEffect(() => {
    if (isPlaying) {
      heightVal.value = withDelay(
        config.delayMs,
        withRepeat(
          withSequence(
            withTiming(config.peakHeight, {
              duration: config.durationMs,
              easing: Easing.inOut(Easing.ease),
            }),
            withTiming(config.baseHeight, {
              duration: Math.round(config.durationMs * 1.15),
              easing: Easing.inOut(Easing.ease),
            })
          ),
          -1,
          false
        )
      );
    } else {
      cancelAnimation(heightVal);
      heightVal.value = withTiming(config.baseHeight, {
        duration: 240,
        easing: Easing.out(Easing.ease),
      });
    }
  }, [config.baseHeight, config.delayMs, config.durationMs, config.peakHeight, heightVal, isPlaying]);

  const barStyle = useAnimatedStyle(() => ({
    height: heightVal.value,
  }));

  return <Animated.View style={[styles.bar, isPlaying && styles.barActive, barStyle]} />;
};

export const AudioSpectrumVisualizer: React.FC<AudioSpectrumVisualizerProps> = ({
  isPlaying,
  artworkUrl,
  trackTitle,
}) => {
  return (
    <View style={styles.container}>
      <View style={styles.artworkCard}>
        {artworkUrl ? (
          <Image
            source={{ uri: artworkUrl }}
            style={styles.artworkImage}
            contentFit="cover"
            cachePolicy="memory-disk"
          />
        ) : (
          <View style={styles.artworkPlaceholder}>
            <MaterialCommunityIcons name="waveform" size={44} color={colors.primary} />
          </View>
        )}
      </View>

      <View style={styles.barsStage}>
        {BAR_CONFIGS.map((cfg) => (
          <SpectrumBar key={cfg.id} config={cfg} isPlaying={isPlaying} />
        ))}
      </View>

      <View style={styles.baseline} />
      <Text style={styles.statusText} numberOfLines={1}>
        {isPlaying ? '实时音频频谱' : trackTitle ? '已暂停' : '等待播放'}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  artworkCard: {
    width: 112,
    height: 112,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: '#161B26',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    marginBottom: 28,
  },
  artworkImage: {
    width: '100%',
    height: '100%',
  },
  artworkPlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  barsStage: {
    height: 130,
    width: '100%',
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: 5,
  },
  bar: {
    width: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(148, 163, 184, 0.35)',
  },
  barActive: {
    backgroundColor: colors.primary,
  },
  baseline: {
    width: '88%',
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.12)',
    marginTop: 8,
  },
  statusText: {
    color: 'rgba(255,255,255,0.45)',
    fontSize: 11.5,
    fontWeight: '500',
    marginTop: 10,
  },
});
