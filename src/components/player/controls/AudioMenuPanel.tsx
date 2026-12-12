import React from 'react';
import { View, Text, TouchableOpacity, ScrollView } from 'react-native';
import { EdgeInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { darkColors as colors } from '../../../theme';
import {
  AudioTrackOption,
  formatAudioCodec,
  formatAudioChannels,
} from '../../../services/playback/audio-helper';
import { useAudioSettingsStore } from '../../../services/storage/audio-settings';
import {
  playerControlsStyles as styles,
  getRightMenuContainerStyle,
} from './player-controls-styles';

interface AudioMenuPanelProps {
  isLandscapeDrawer: boolean;
  insets: EdgeInsets;
  audioTracks?: AudioTrackOption[];
  selectedAudioTrackIndex?: number;
  onSelectAudioTrack?: (index: number) => void;
  onClose: () => void;
  resetHideTimer: () => void;
}

export const AudioMenuPanel: React.FC<AudioMenuPanelProps> = ({
  isLandscapeDrawer,
  insets,
  audioTracks,
  selectedAudioTrackIndex,
  onSelectAudioTrack,
  onClose,
  resetHideTimer,
}) => {
  const {
    audioBoost,
    setAudioBoost,
  } = useAudioSettingsStore();

  return (
    <View
      style={getRightMenuContainerStyle(isLandscapeDrawer, insets, {
        top: Math.max(insets.top, 16) + 48,
        right: Math.max(insets.right, 16),
        width: 270,
        maxHeight: 340,
      })}
    >
      <View style={isLandscapeDrawer ? styles.episodeDrawerHeader : styles.menuHeaderRow}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <MaterialCommunityIcons name="waveform" size={17} color="#93C5FD" />
          <Text style={isLandscapeDrawer ? styles.episodeDrawerTitle : styles.menuHeaderTitle}>
            音频与音效
          </Text>
        </View>
        <TouchableOpacity
          onPress={() => {
            onClose();
            resetHideTimer();
          }}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <MaterialCommunityIcons
            name="close"
            size={isLandscapeDrawer ? 20 : 16}
            color="#8E8E93"
          />
        </TouchableOpacity>
      </View>

      <ScrollView
        style={isLandscapeDrawer ? styles.episodeScroll : styles.popoverScroll}
        contentContainerStyle={{ paddingVertical: 2, paddingBottom: 10 }}
        showsVerticalScrollIndicator={false}
      >
        <View>
          {!audioTracks || audioTracks.length === 0 ? (
            <View style={styles.subtitleEmptyBox}>
              <Text style={styles.subtitleEmptyText}>无可用独立音轨</Text>
            </View>
          ) : (
            audioTracks.map((track) => {
              const isSelected = selectedAudioTrackIndex === track.index;
              return (
                <TouchableOpacity
                  key={track.index}
                  style={[
                    styles.subtitleMenuItem,
                    isSelected && styles.subtitleMenuItemActive,
                  ]}
                  onPress={() => {
                    onSelectAudioTrack?.(track.index);
                    onClose();
                    resetHideTimer();
                  }}
                  activeOpacity={0.7}
                >
                  <MaterialCommunityIcons
                    name="waveform"
                    size={16}
                    color={isSelected ? colors.primary : '#7a8296'}
                  />
                  <View style={{ flex: 1, marginLeft: 4 }}>
                    <Text
                      style={[
                        styles.subtitleMenuItemText,
                        isSelected && styles.subtitleMenuItemTextActive,
                      ]}
                      numberOfLines={1}
                    >
                      {track.title}
                    </Text>
                    {(track.codec || track.channels) && (
                      <Text style={styles.audioTrackSubText} numberOfLines={1}>
                        {[
                          formatAudioCodec(track.codec),
                          formatAudioChannels(track.channels, track.channelLayout),
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </Text>
                    )}
                  </View>
                  {track.isDefault && (
                    <View style={styles.trackBadge}>
                      <Text style={styles.trackBadgeText}>默认</Text>
                    </View>
                  )}
                </TouchableOpacity>
              );
            })
          )}
        </View>

        <View style={styles.settingSection}>
          <Text style={styles.sectionLabel}>音量增益</Text>
          <View style={styles.optionRow}>
            {[1.0, 1.25, 1.5, 2.0].map((b) => (
              <TouchableOpacity
                key={b}
                style={[
                  styles.optionPill,
                  audioBoost === b && styles.optionPillActive,
                ]}
                onPress={() => {
                  setAudioBoost(b);
                  resetHideTimer();
                }}
                activeOpacity={0.7}
              >
                <Text
                  style={[
                    styles.optionText,
                    audioBoost === b && styles.optionTextActive,
                  ]}
                >
                  {b === 1.0 ? '正常' : `${Math.round(b * 100)}%`}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      </ScrollView>
    </View>
  );
};
