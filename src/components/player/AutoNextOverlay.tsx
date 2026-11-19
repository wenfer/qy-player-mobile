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
import { UnifiedMediaItem } from '../../services/media-source/types';

interface AutoNextOverlayProps {
  nextEpisode: JellyfinItem | UnifiedMediaItem;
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

  const episodeIndex = 'IndexNumber' in nextEpisode ? nextEpisode.IndexNumber : undefined;
  const episodeName = 'Name' in nextEpisode ? nextEpisode.Name : nextEpisode.title;
  const episodeLabel = episodeIndex ? `第 ${episodeIndex} 集` : '';

  return (
    <Animated.View style={[styles.container, { opacity: fadeAnim }]}>
      <View style={styles.card}>
        <View style={styles.headerRow}>
          <Text style={styles.countdownTitle}>
            即将连播下一集 ({secondsLeft}s)
          </Text>
        </View>

        <Text style={styles.episodeTitle} numberOfLines={1}>
          {episodeLabel ? `${episodeLabel} ` : ''}{episodeName}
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
            <MaterialCommunityIcons name="play" size={16} color="#0b0d14" />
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
    backgroundColor: '#11141c',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(238, 240, 245, 0.08)',
    padding: 16,
    width: 270,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
  },
  countdownTitle: {
    color: '#7a8296',
    fontSize: 12,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  episodeTitle: {
    color: '#eef0f5',
    fontSize: 14,
    fontWeight: '500',
    marginBottom: 14,
  },
  actionsRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  cancelBtn: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 6,
    backgroundColor: '#1a1e28',
    marginRight: 8,
  },
  cancelBtnText: {
    color: '#a3a9b8',
    fontSize: 12,
    fontWeight: '400',
  },
  playNowBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 6,
    backgroundColor: '#eef0f5',
  },
  playNowBtnText: {
    color: '#0b0d14',
    fontSize: 12,
    fontWeight: '500',
    marginLeft: 4,
  },
});
