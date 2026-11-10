import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Animated,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { JellyfinItem } from '../../services/api/jellyfin-client';

interface AutoNextOverlayProps {
  nextEpisode: JellyfinItem;
  countdownSeconds?: number;
  onPlayNext: () => void;
  onCancel: () => void;
}

export const AutoNextOverlay: React.FC<AutoNextOverlayProps> = ({
  nextEpisode,
  countdownSeconds = 5,
  onPlayNext,
  onCancel,
}) => {
  const [secondsLeft, setSecondsLeft] = useState(countdownSeconds);
  const [fadeAnim] = useState(() => new Animated.Value(0));

  useEffect(() => {
    Animated.timing(fadeAnim, {
      toValue: 1,
      duration: 300,
      useNativeDriver: true,
    }).start();

    const interval = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          onPlayNext();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => {
      clearInterval(interval);
    };
  }, [fadeAnim, onPlayNext]);

  const episodeLabel = nextEpisode.IndexNumber
    ? `第 ${nextEpisode.IndexNumber} 集`
    : '';

  return (
    <Animated.View style={[styles.container, { opacity: fadeAnim }]}>
      <View style={styles.card}>
        <View style={styles.headerRow}>
          <MaterialCommunityIcons name="motion-play" size={24} color="#3B82F6" />
          <Text style={styles.countdownTitle}>
            即将连播下一集 ({secondsLeft}s)
          </Text>
        </View>

        <Text style={styles.episodeTitle} numberOfLines={1}>
          {episodeLabel} {nextEpisode.Name}
        </Text>

        <View style={styles.actionsRow}>
          <TouchableOpacity
            style={styles.cancelBtn}
            onPress={onCancel}
            activeOpacity={0.8}
          >
            <Text style={styles.cancelBtnText}>取消</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.playNowBtn}
            onPress={onPlayNext}
            activeOpacity={0.8}
          >
            <MaterialCommunityIcons name="play" size={18} color="#FFFFFF" />
            <Text style={styles.playNowBtnText}>立即播放</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    bottom: 80,
    right: 24,
    zIndex: 99,
  },
  card: {
    backgroundColor: 'rgba(21, 26, 34, 0.95)',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#3B82F6',
    padding: 16,
    width: 280,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.5,
    shadowRadius: 10,
    elevation: 8,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  countdownTitle: {
    color: '#93C5FD',
    fontSize: 13,
    fontWeight: '700',
    marginLeft: 8,
  },
  episodeTitle: {
    color: '#F9FAFB',
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 14,
  },
  actionsRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  cancelBtn: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 8,
    backgroundColor: '#1E293B',
    marginRight: 10,
  },
  cancelBtnText: {
    color: '#9CA3AF',
    fontSize: 13,
    fontWeight: '600',
  },
  playNowBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 8,
    backgroundColor: '#2563EB',
  },
  playNowBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
    marginLeft: 4,
  },
});
