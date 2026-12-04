import React from 'react';
import { View, Text, TouchableOpacity, ScrollView } from 'react-native';
import { EdgeInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { PlaybackStreamMode } from '../../../services/playback/video-playback-service';
import { QualityPreset } from '../../../services/playback/quality-preset-helper';
import { ABRepeatState, formatABTime } from '../../../services/playback/ab-repeat-helper';
import { PlaybackBookmark } from '../../../services/storage/bookmark-store';
import { playerControlsStyles as styles } from './player-controls-styles';

interface MoreControlsDrawerProps {
  insets: EdgeInsets;
  streamMode: PlaybackStreamMode;
  currentQualityPreset?: QualityPreset;
  onSelectQualityPreset?: (preset: QualityPreset) => void;
  onToggleStreamMode: () => void;
  resizeMode: 'contain' | 'cover' | 'stretch';
  onToggleResizeMode: () => void;
  isMirrored: boolean;
  onToggleMirror?: () => void;
  isPortrait: boolean;
  onToggleOrientation?: () => void;
  onEnterInAppPiP?: () => void;
  onEnterPictureInPicture?: () => void;
  repeatMode: 'off' | 'one' | 'all';
  onToggleRepeatMode?: () => void;
  sleepOption: number | null;
  sleepRemainingSecs: number | null;
  abRepeatState?: ABRepeatState;
  showABBar: boolean;
  onSetPointA?: () => void;
  onToggleABBar: () => void;
  isAudioOnly: boolean;
  onToggleAudioOnly?: () => void;
  bookmarks: PlaybackBookmark[];
  onOpenBookmarks?: () => void;
  onCast?: () => void;
  onOpenExternalPlayer?: () => void;
  onToggleStats?: () => void;
  onOpenQualityMenu: () => void;
  onOpenSleepMenu: () => void;
  onClose: () => void;
  resetHideTimer: () => void;
}

export const MoreControlsDrawer: React.FC<MoreControlsDrawerProps> = ({
  insets,
  streamMode,
  currentQualityPreset,
  onSelectQualityPreset,
  onToggleStreamMode,
  resizeMode,
  onToggleResizeMode,
  isMirrored,
  onToggleMirror,
  isPortrait,
  onToggleOrientation,
  onEnterInAppPiP,
  onEnterPictureInPicture,
  repeatMode,
  onToggleRepeatMode,
  sleepOption,
  sleepRemainingSecs,
  abRepeatState,
  showABBar,
  onSetPointA,
  onToggleABBar,
  isAudioOnly,
  onToggleAudioOnly,
  bookmarks,
  onOpenBookmarks,
  onCast,
  onOpenExternalPlayer,
  onToggleStats,
  onOpenQualityMenu,
  onOpenSleepMenu,
  onClose,
  resetHideTimer,
}) => (
  <View
    style={[
      styles.moreDrawer,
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
        <MaterialCommunityIcons name="tune-variant" size={18} color="#93C5FD" />
        <Text style={styles.episodeDrawerTitle}>更多控制</Text>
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
      contentContainerStyle={styles.moreDrawerScrollContent}
      showsVerticalScrollIndicator={false}
    >
      <Text style={styles.moreDrawerSectionTitle}>画面与比例</Text>
      <View style={styles.moreDrawerGrid}>
        <TouchableOpacity
          style={styles.moreDrawerTile}
          onPress={() => {
            if (onSelectQualityPreset) {
              onOpenQualityMenu();
            } else {
              onClose();
              onToggleStreamMode();
            }
            resetHideTimer();
          }}
          activeOpacity={0.75}
        >
          <MaterialCommunityIcons name="high-definition" size={18} color="#93C5FD" />
          <Text style={styles.moreDrawerTileLabel} numberOfLines={1}>
            {currentQualityPreset?.shortLabel || (streamMode === 'direct' ? '直链' : '转码')}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.moreDrawerTile}
          onPress={() => {
            onToggleResizeMode();
            resetHideTimer();
          }}
          activeOpacity={0.75}
        >
          <MaterialCommunityIcons name="aspect-ratio" size={18} color="#E5E7EB" />
          <Text style={styles.moreDrawerTileLabel} numberOfLines={1}>
            {resizeMode === 'contain' ? '适应' : resizeMode === 'cover' ? '去黑边' : '拉伸'}
          </Text>
        </TouchableOpacity>

        {onToggleMirror && (
          <TouchableOpacity
            style={[styles.moreDrawerTile, isMirrored && styles.moreDrawerTileActive]}
            onPress={() => {
              onToggleMirror();
              resetHideTimer();
            }}
            activeOpacity={0.75}
          >
            <MaterialCommunityIcons
              name="flip-horizontal"
              size={18}
              color={isMirrored ? '#93C5FD' : '#E5E7EB'}
            />
            <Text style={styles.moreDrawerTileLabel} numberOfLines={1}>
              镜像
            </Text>
          </TouchableOpacity>
        )}

        {onToggleOrientation && (
          <TouchableOpacity
            style={[styles.moreDrawerTile, isPortrait && styles.moreDrawerTileActive]}
            onPress={() => {
              onToggleOrientation();
              resetHideTimer();
            }}
            activeOpacity={0.75}
          >
            <MaterialCommunityIcons
              name="screen-rotation"
              size={18}
              color={isPortrait ? '#93C5FD' : '#E5E7EB'}
            />
            <Text style={styles.moreDrawerTileLabel} numberOfLines={1}>
              {isPortrait ? '竖屏' : '横屏'}
            </Text>
          </TouchableOpacity>
        )}

        {onEnterInAppPiP && (
          <TouchableOpacity
            style={styles.moreDrawerTile}
            onPress={() => {
              onClose();
              onEnterInAppPiP();
            }}
            activeOpacity={0.75}
          >
            <MaterialCommunityIcons
              name="picture-in-picture-bottom-right"
              size={18}
              color="#E5E7EB"
            />
            <Text style={styles.moreDrawerTileLabel} numberOfLines={1}>
              应用内小窗
            </Text>
          </TouchableOpacity>
        )}

        {onEnterPictureInPicture && (
          <TouchableOpacity
            style={styles.moreDrawerTile}
            onPress={() => {
              onClose();
              onEnterPictureInPicture();
            }}
            activeOpacity={0.75}
          >
            <MaterialCommunityIcons
              name="picture-in-picture-top-right"
              size={18}
              color="#93C5FD"
            />
            <Text style={styles.moreDrawerTileLabel} numberOfLines={1}>
              系统画中画
            </Text>
          </TouchableOpacity>
        )}
      </View>

      <Text style={styles.moreDrawerSectionTitle}>播放设置</Text>
      <View style={styles.moreDrawerGrid}>
        {onToggleRepeatMode && (
          <TouchableOpacity
            style={[styles.moreDrawerTile, repeatMode !== 'off' && styles.moreDrawerTileActive]}
            onPress={() => {
              onToggleRepeatMode();
              resetHideTimer();
            }}
            activeOpacity={0.75}
          >
            <MaterialCommunityIcons
              name={
                repeatMode === 'one'
                  ? 'repeat-once'
                  : repeatMode === 'all'
                  ? 'repeat'
                  : 'repeat-off'
              }
              size={18}
              color={repeatMode !== 'off' ? '#93C5FD' : '#E5E7EB'}
            />
            <Text style={styles.moreDrawerTileLabel} numberOfLines={1}>
              {repeatMode === 'one' ? '单集循环' : repeatMode === 'all' ? '列表循环' : '顺序播放'}
            </Text>
          </TouchableOpacity>
        )}

        <TouchableOpacity
          style={[styles.moreDrawerTile, sleepOption !== null && styles.moreDrawerTileActive]}
          onPress={() => {
            onOpenSleepMenu();
            resetHideTimer();
          }}
          activeOpacity={0.75}
        >
          <MaterialCommunityIcons
            name={sleepOption !== null ? 'clock-check-outline' : 'clock-outline'}
            size={18}
            color={sleepOption !== null ? '#93C5FD' : '#E5E7EB'}
          />
          <Text style={styles.moreDrawerTileLabel} numberOfLines={1}>
            {sleepOption === null
              ? '定时关闭'
              : sleepOption === -1
              ? '播完本集'
              : `${Math.ceil((sleepRemainingSecs ?? sleepOption * 60) / 60)}分后`}
          </Text>
        </TouchableOpacity>

        {onSetPointA && (
          <TouchableOpacity
            style={[
              styles.moreDrawerTile,
              (abRepeatState?.isActive || abRepeatState?.pointA !== null || showABBar) &&
                styles.moreDrawerTileActive,
            ]}
            onPress={() => {
              onToggleABBar();
              onClose();
              resetHideTimer();
            }}
            activeOpacity={0.75}
          >
            <MaterialCommunityIcons
              name="repeat"
              size={18}
              color={
                abRepeatState?.isActive
                  ? '#34D399'
                  : abRepeatState?.pointA !== null
                  ? '#FBBF24'
                  : '#E5E7EB'
              }
            />
            <Text style={styles.moreDrawerTileLabel} numberOfLines={1}>
              {abRepeatState?.isActive
                ? 'AB循环'
                : abRepeatState?.pointA !== null && abRepeatState?.pointA !== undefined
                ? `A: ${formatABTime(abRepeatState.pointA)}`
                : 'AB循环'}
            </Text>
          </TouchableOpacity>
        )}

        {onToggleAudioOnly && (
          <TouchableOpacity
            style={[styles.moreDrawerTile, isAudioOnly && styles.moreDrawerTileActive]}
            onPress={() => {
              onToggleAudioOnly();
              resetHideTimer();
            }}
            activeOpacity={0.75}
          >
            <MaterialCommunityIcons
              name="headphones"
              size={18}
              color={isAudioOnly ? '#34D399' : '#E5E7EB'}
            />
            <Text style={styles.moreDrawerTileLabel} numberOfLines={1}>
              {isAudioOnly ? '仅音频 开' : '仅音频'}
            </Text>
          </TouchableOpacity>
        )}

        {onOpenBookmarks && (
          <TouchableOpacity
            style={[
              styles.moreDrawerTile,
              bookmarks.length > 0 && styles.moreDrawerTileActive,
            ]}
            onPress={() => {
              onClose();
              onOpenBookmarks();
              resetHideTimer();
            }}
            activeOpacity={0.75}
          >
            <MaterialCommunityIcons
              name={bookmarks.length > 0 ? 'bookmark-check' : 'bookmark-outline'}
              size={18}
              color={bookmarks.length > 0 ? '#FBBF24' : '#E5E7EB'}
            />
            <Text style={styles.moreDrawerTileLabel} numberOfLines={1}>
              {bookmarks.length > 0 ? `书签 (${bookmarks.length})` : '书签'}
            </Text>
          </TouchableOpacity>
        )}
      </View>

      <Text style={styles.moreDrawerSectionTitle}>扩展工具</Text>
      <View style={styles.moreDrawerGrid}>
        {onCast && (
          <TouchableOpacity
            style={styles.moreDrawerTile}
            onPress={() => {
              onClose();
              onCast();
            }}
            activeOpacity={0.75}
          >
            <MaterialCommunityIcons name="share-variant-outline" size={18} color="#E5E7EB" />
            <Text style={styles.moreDrawerTileLabel} numberOfLines={1}>
              分享直链
            </Text>
          </TouchableOpacity>
        )}

        {onOpenExternalPlayer && (
          <TouchableOpacity
            style={styles.moreDrawerTile}
            onPress={() => {
              onClose();
              onOpenExternalPlayer();
            }}
            activeOpacity={0.75}
          >
            <MaterialCommunityIcons name="open-in-app" size={18} color="#E5E7EB" />
            <Text style={styles.moreDrawerTileLabel} numberOfLines={1}>
              外部播放
            </Text>
          </TouchableOpacity>
        )}

        {onToggleStats && (
          <TouchableOpacity
            style={styles.moreDrawerTile}
            onPress={() => {
              onClose();
              onToggleStats();
            }}
            activeOpacity={0.75}
          >
            <MaterialCommunityIcons
              name="chart-timeline-variant"
              size={18}
              color="#E5E7EB"
            />
            <Text style={styles.moreDrawerTileLabel} numberOfLines={1}>
              播放信息
            </Text>
          </TouchableOpacity>
        )}
      </View>
    </ScrollView>
  </View>
);
