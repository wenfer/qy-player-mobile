import React from 'react';
import { View, Text, TouchableOpacity, ScrollView } from 'react-native';
import { EdgeInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { darkColors as colors } from '../../../theme';
import { JellyfinItem, JellyfinMediaSource } from '../../../services/api/jellyfin-client';
import { UnifiedMediaItem } from '../../../services/media-source/types';
import { PlaybackStreamMode } from '../../../services/playback/video-playback-service';
import { extractSourceSpecs, formatSourceLabel } from '../../../services/playback/media-spec-helper';
import { formatBytes } from '../../../services/storage/download-store';
import { useSleepTimer, SLEEP_TIMER_PRESETS } from '../../../services/storage/sleep-timer-store';
import { QualityPreset, QUALITY_PRESETS } from '../../../services/playback/quality-preset-helper';
import {
  playerControlsStyles as styles,
  getRightMenuContainerStyle,
} from './player-controls-styles';

interface VersionMenuPanelProps {
  isLandscapeDrawer: boolean;
  insets: EdgeInsets;
  mediaSources: JellyfinMediaSource[];
  activeMediaSourceId?: string;
  onSelectMediaSource?: (sourceId: string) => void;
  onClose: () => void;
  resetHideTimer: () => void;
}

export const VersionMenuPanel: React.FC<VersionMenuPanelProps> = ({
  isLandscapeDrawer,
  insets,
  mediaSources,
  activeMediaSourceId,
  onSelectMediaSource,
  onClose,
  resetHideTimer,
}) => (
  <View
    style={getRightMenuContainerStyle(isLandscapeDrawer, insets, {
      top: Math.max(insets.top, 16) + 48,
      right: Math.max(insets.right, 16),
      width: 280,
      maxHeight: 320,
    })}
  >
    <View style={isLandscapeDrawer ? styles.episodeDrawerHeader : styles.menuHeaderRow}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <MaterialCommunityIcons name="layers-triple-outline" size={17} color="#93C5FD" />
        <Text style={isLandscapeDrawer ? styles.episodeDrawerTitle : styles.menuHeaderTitle}>
          切换片源版本
        </Text>
      </View>
      <TouchableOpacity
        onPress={onClose}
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
      style={isLandscapeDrawer ? styles.episodeScroll : styles.subtitleScroll}
      contentContainerStyle={{ paddingVertical: 4 }}
      showsVerticalScrollIndicator={false}
    >
      {mediaSources.map((source, index) => {
        const isSelected = source.Id === activeMediaSourceId;
        const label = formatSourceLabel(source, index);
        const specs = extractSourceSpecs(source);
        const sizeText = source.Size && source.Size > 0 ? formatBytes(source.Size) : null;

        return (
          <TouchableOpacity
            key={source.Id || index}
            style={[
              styles.subtitleMenuItem,
              isSelected && styles.subtitleMenuItemActive,
              { flexDirection: 'column', alignItems: 'flex-start', paddingVertical: 8 },
            ]}
            onPress={() => {
              onSelectMediaSource?.(source.Id);
              onClose();
              resetHideTimer();
            }}
            activeOpacity={0.7}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', width: '100%' }}>
              <MaterialCommunityIcons
                name={isSelected ? 'check-circle' : 'circle-outline'}
                size={15}
                color={isSelected ? '#93C5FD' : '#7a8296'}
                style={{ marginRight: 6 }}
              />
              <Text
                style={[
                  styles.subtitleMenuItemText,
                  isSelected && styles.subtitleMenuItemTextActive,
                  { flex: 1, fontWeight: '600' },
                ]}
                numberOfLines={1}
              >
                {label}
              </Text>
            </View>

            <View
              style={{
                flexDirection: 'row',
                flexWrap: 'wrap',
                gap: 4,
                marginTop: 4,
                marginLeft: 21,
              }}
            >
              {specs.resolution && (
                <View style={styles.versionBadge}>
                  <Text style={styles.versionBadgeText}>{specs.resolution}</Text>
                </View>
              )}
              {specs.hdr && specs.hdr !== 'SDR' && (
                <View style={[styles.versionBadge, { backgroundColor: 'rgba(245, 158, 11, 0.15)' }]}>
                  <Text style={[styles.versionBadgeText, { color: '#F59E0B' }]}>{specs.hdr}</Text>
                </View>
              )}
              {specs.videoCodec && (
                <View style={styles.versionBadge}>
                  <Text style={styles.versionBadgeText}>{specs.videoCodec}</Text>
                </View>
              )}
              {specs.bitrate && (
                <View style={styles.versionBadge}>
                  <Text style={styles.versionBadgeText}>{specs.bitrate}</Text>
                </View>
              )}
              {sizeText && (
                <View style={styles.versionBadge}>
                  <Text style={styles.versionBadgeText}>{sizeText}</Text>
                </View>
              )}
            </View>
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  </View>
);

interface SleepMenuPanelProps {
  isLandscapeDrawer: boolean;
  insets: EdgeInsets;
  onClose: () => void;
  resetHideTimer: () => void;
}

export const SleepMenuPanel: React.FC<SleepMenuPanelProps> = ({
  isLandscapeDrawer,
  insets,
  onClose,
  resetHideTimer,
}) => {
  const { option: sleepOption, setTimer: setSleepTimer } = useSleepTimer();

  return (
    <View
      style={getRightMenuContainerStyle(isLandscapeDrawer, insets, {
        top: Math.max(insets.top, 16) + 48,
        right: Math.max(insets.right, 16),
        width: 240,
        maxHeight: 300,
      })}
    >
      <View style={isLandscapeDrawer ? styles.episodeDrawerHeader : styles.menuHeaderRow}>
        <Text style={isLandscapeDrawer ? styles.episodeDrawerTitle : styles.menuHeaderTitle}>
          睡眠定时器
        </Text>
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
        style={isLandscapeDrawer ? styles.episodeScroll : styles.subtitleScroll}
        contentContainerStyle={{ paddingVertical: 2 }}
        showsVerticalScrollIndicator={false}
      >
        {SLEEP_TIMER_PRESETS.map((preset) => {
          const isSelected = sleepOption === preset.value;
          return (
            <TouchableOpacity
              key={preset.label}
              style={[
                styles.subtitleMenuItem,
                isSelected && styles.subtitleMenuItemActive,
              ]}
              onPress={() => {
                setSleepTimer(preset.value);
                onClose();
                resetHideTimer();
              }}
              activeOpacity={0.7}
            >
              <MaterialCommunityIcons
                name={
                  preset.value === null
                    ? 'timer-off-outline'
                    : preset.value === -1
                    ? 'movie-check-outline'
                    : 'clock-outline'
                }
                size={16}
                color={isSelected ? colors.primary : '#7a8296'}
              />
              <Text
                style={[
                  styles.subtitleMenuItemText,
                  isSelected && styles.subtitleMenuItemTextActive,
                ]}
              >
                {preset.label}
              </Text>
              {isSelected && (
                <MaterialCommunityIcons name="check" size={16} color={colors.primary} />
              )}
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
};

interface QualityMenuPanelProps {
  isLandscapeDrawer: boolean;
  insets: EdgeInsets;
  streamMode: PlaybackStreamMode;
  currentQualityPreset?: QualityPreset;
  onSelectQualityPreset: (preset: QualityPreset) => void;
  onClose: () => void;
  resetHideTimer: () => void;
}

export const QualityMenuPanel: React.FC<QualityMenuPanelProps> = ({
  isLandscapeDrawer,
  insets,
  streamMode,
  currentQualityPreset,
  onSelectQualityPreset,
  onClose,
  resetHideTimer,
}) => (
  <View
    style={getRightMenuContainerStyle(isLandscapeDrawer, insets, {
      bottom: Math.max(insets.bottom, 16) + 64,
      right: Math.max(insets.right, 16),
      width: 260,
      maxHeight: 280,
    })}
  >
    <View style={isLandscapeDrawer ? styles.episodeDrawerHeader : styles.menuHeaderRow}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <MaterialCommunityIcons
          name="tune-vertical"
          size={isLandscapeDrawer ? 18 : 16}
          color="#93C5FD"
        />
        <Text style={isLandscapeDrawer ? styles.episodeDrawerTitle : styles.menuHeaderTitle}>
          画质选择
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
      style={isLandscapeDrawer ? styles.episodeScroll : styles.subtitleScroll}
      contentContainerStyle={{ paddingVertical: 4 }}
      showsVerticalScrollIndicator={false}
    >
      {QUALITY_PRESETS.map((preset) => {
        const isSelected =
          (currentQualityPreset?.id || (streamMode === 'direct' ? 'direct' : '1080p_6m')) ===
          preset.id;

        return (
          <TouchableOpacity
            key={preset.id}
            style={[
              styles.subtitleMenuItem,
              isSelected && styles.subtitleMenuItemActive,
            ]}
            onPress={() => {
              onSelectQualityPreset(preset);
              onClose();
              resetHideTimer();
            }}
            activeOpacity={0.7}
          >
            <MaterialCommunityIcons
              name={isSelected ? 'check-circle' : 'circle-outline'}
              size={15}
              color={isSelected ? '#93C5FD' : '#7a8296'}
              style={{ marginRight: 6 }}
            />
            <Text
              style={[
                styles.subtitleMenuItemText,
                isSelected && styles.subtitleMenuItemTextActive,
                { flex: 1, fontWeight: isSelected ? '600' : '400' },
              ]}
            >
              {preset.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  </View>
);

interface EpisodeDrawerPanelProps {
  insets: EdgeInsets;
  seriesEpisodes: (JellyfinItem | UnifiedMediaItem)[];
  currentEpisodeId?: string;
  onSelectEpisode?: (ep: JellyfinItem | UnifiedMediaItem) => void;
  onClose: () => void;
  resetHideTimer: () => void;
}

export const EpisodeDrawerPanel: React.FC<EpisodeDrawerPanelProps> = ({
  insets,
  seriesEpisodes,
  currentEpisodeId,
  onSelectEpisode,
  onClose,
  resetHideTimer,
}) => (
  <View
    style={[
      styles.episodeDrawer,
      {
        top: 0,
        bottom: 0,
        right: 0,
        paddingTop: Math.max(insets.top, 16),
        paddingBottom: Math.max(insets.bottom, 16),
        paddingRight: Math.max(insets.right, 16),
      },
    ]}
  >
    <View style={styles.episodeDrawerHeader}>
      <View style={styles.episodeDrawerTitleRow}>
        <MaterialCommunityIcons name="format-list-numbered" size={18} color={colors.primary} />
        <Text style={styles.episodeDrawerTitle}>选集</Text>
        <Text style={styles.episodeDrawerCount}>共 {seriesEpisodes.length} 集</Text>
      </View>
      <TouchableOpacity
        onPress={() => {
          onClose();
          resetHideTimer();
        }}
        activeOpacity={0.7}
        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
      >
        <MaterialCommunityIcons name="close" size={20} color="#9CA3AF" />
      </TouchableOpacity>
    </View>

    <ScrollView
      style={styles.episodeScroll}
      contentContainerStyle={styles.episodeScrollContent}
      showsVerticalScrollIndicator={true}
    >
      {seriesEpisodes.map((ep, idx) => {
        const epId = 'Id' in ep ? ep.Id : ep.id;
        const isCurrent = epId === currentEpisodeId;
        const epIndex = 'IndexNumber' in ep ? ep.IndexNumber : idx + 1;
        const epName = 'Name' in ep ? ep.Name : ep.title;
        const isPlayed = 'UserData' in ep && ep.UserData?.Played;
        const durationTicks = 'RunTimeTicks' in ep ? ep.RunTimeTicks : undefined;
        const durationMin = durationTicks
          ? Math.round(durationTicks / (10000 * 1000 * 60))
          : undefined;

        return (
          <TouchableOpacity
            key={epId ?? idx}
            style={[styles.episodeCard, isCurrent && styles.episodeCardActive]}
            onPress={() => {
              onSelectEpisode?.(ep);
              onClose();
              resetHideTimer();
            }}
            activeOpacity={0.75}
          >
            <View style={[styles.episodeNumBox, isCurrent && styles.episodeNumBoxActive]}>
              {isCurrent ? (
                <MaterialCommunityIcons name="play" size={13} color="#FFFFFF" />
              ) : (
                <Text style={[styles.episodeNumText, isPlayed && styles.episodeNumTextPlayed]}>
                  {epIndex !== undefined && epIndex < 10 ? `0${epIndex}` : epIndex}
                </Text>
              )}
            </View>

            <View style={styles.episodeInfoCol}>
              <Text
                style={[styles.episodeTitleText, isCurrent && styles.episodeTitleTextActive]}
                numberOfLines={1}
              >
                {epName}
              </Text>
              {durationMin ? (
                <Text style={styles.episodeDurationText}>{durationMin} 分钟</Text>
              ) : null}
            </View>

            {isCurrent && (
              <View style={styles.playingBadge}>
                <Text style={styles.playingBadgeText}>正在播放</Text>
              </View>
            )}
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  </View>
);
