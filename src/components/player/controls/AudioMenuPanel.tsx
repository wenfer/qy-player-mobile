import React from 'react';
import { View, Text, TouchableOpacity, ScrollView } from 'react-native';
import { EdgeInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { colors } from '../../../theme';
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
    nightMode,
    audioDelay,
    setAudioBoost,
    setNightMode,
    setAudioDelay,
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

        <View style={styles.danmakuSettingSection}>
          <Text style={styles.danmakuSectionLabel}>音量增益</Text>
          <View style={styles.danmakuOptionRow}>
            {[1.0, 1.25, 1.5, 2.0].map((b) => (
              <TouchableOpacity
                key={b}
                style={[
                  styles.danmakuOptionPill,
                  audioBoost === b && styles.danmakuOptionPillActive,
                ]}
                onPress={() => {
                  setAudioBoost(b);
                  resetHideTimer();
                }}
                activeOpacity={0.7}
              >
                <Text
                  style={[
                    styles.danmakuOptionText,
                    audioBoost === b && styles.danmakuOptionTextActive,
                  ]}
                >
                  {b === 1.0 ? '正常' : `${Math.round(b * 100)}%`}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        <View style={styles.danmakuSettingSection}>
          <View style={styles.danmakuRowBetween}>
            <Text style={styles.danmakuSectionLabel}>夜间模式 (DRC)</Text>
            <TouchableOpacity
              style={[
                styles.danmakuToggleBtn,
                nightMode && styles.danmakuToggleBtnActive,
              ]}
              onPress={() => {
                setNightMode(!nightMode);
                resetHideTimer();
              }}
              activeOpacity={0.7}
            >
              <Text
                style={[
                  styles.danmakuToggleText,
                  nightMode && styles.danmakuToggleTextActive,
                ]}
              >
                {nightMode ? '开启' : '关闭'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.danmakuSettingSection}>
          <View style={styles.delayHeaderRow}>
            <Text style={styles.danmakuSectionLabel}>音频延迟</Text>
            {audioDelay !== 0 && (
              <TouchableOpacity
                onPress={() => {
                  setAudioDelay(0);
                  resetHideTimer();
                }}
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              >
                <Text style={styles.delayResetText}>复位 0s</Text>
              </TouchableOpacity>
            )}
          </View>

          <View style={styles.delayRow}>
            <TouchableOpacity
              style={[styles.delayBtn, audioDelay <= -5.0 && { opacity: 0.4 }]}
              disabled={audioDelay <= -5.0}
              onPress={() => {
                setAudioDelay(Math.max(-5.0, Math.round((audioDelay - 0.1) * 10) / 10));
                resetHideTimer();
              }}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            >
              <Text style={styles.delayBtnText}>-0.1s</Text>
            </TouchableOpacity>

            <Text style={styles.delayValueText}>
              {audioDelay === 0
                ? '0.0s (已对齐)'
                : `${audioDelay > 0 ? '+' : ''}${audioDelay.toFixed(1)}s (${Math.round(
                    audioDelay * 1000
                  )}ms)`}
            </Text>

            <TouchableOpacity
              style={[styles.delayBtn, audioDelay >= 5.0 && { opacity: 0.4 }]}
              disabled={audioDelay >= 5.0}
              onPress={() => {
                setAudioDelay(Math.min(5.0, Math.round((audioDelay + 0.1) * 10) / 10));
                resetHideTimer();
              }}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            >
              <Text style={styles.delayBtnText}>+0.1s</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.delayPresetRow}>
            {[-0.5, -0.2, 0.0, 0.2, 0.5].map((presetVal) => {
              const isSel = Math.abs(audioDelay - presetVal) < 0.05;
              return (
                <TouchableOpacity
                  key={presetVal}
                  style={[
                    styles.delayPresetChip,
                    isSel && styles.delayPresetChipActive,
                  ]}
                  onPress={() => {
                    setAudioDelay(presetVal);
                    resetHideTimer();
                  }}
                  activeOpacity={0.7}
                >
                  <Text
                    style={[
                      styles.delayPresetChipText,
                      isSel && styles.delayPresetChipTextActive,
                    ]}
                  >
                    {presetVal === 0 ? '0s' : `${presetVal > 0 ? '+' : ''}${presetVal}s`}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </ScrollView>
    </View>
  );
};
