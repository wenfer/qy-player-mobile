import React, { useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView } from 'react-native';
import { EdgeInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { darkColors as colors } from '../../../theme';
import { SubtitleTrackOption } from '../../../services/playback/subtitle-helper';
import {
  useSubtitleSettingsStore,
  SubtitleFontSize,
  SubtitleBottomPadding,
  SubtitleOpacity,
  SubtitleBackgroundStyle,
} from '../../../services/storage/subtitle-settings';
import {
  playerControlsStyles as styles,
  getRightMenuContainerStyle,
} from './player-controls-styles';

interface SubtitleMenuPanelProps {
  isLandscapeDrawer: boolean;
  insets: EdgeInsets;
  subtitles?: SubtitleTrackOption[];
  selectedSubtitleIndex?: number;
  onSelectSubtitle?: (index: number) => void;
  selectedSecondarySubtitleIndex: number;
  secondarySubtitleLabel?: string;
  onSelectSecondarySubtitle?: (index: number) => void;
  onImportLocalSecondarySubtitle?: () => void;
  subtitleDelay: number;
  onAdjustSubtitleDelay?: (delta: number) => void;
  onSetSubtitleDelay?: (seconds: number) => void;
  onOpenOnlineSubtitles?: () => void;
  onImportLocalSubtitle?: () => void;
  onClose: () => void;
  resetHideTimer: () => void;
}

export const SubtitleMenuPanel: React.FC<SubtitleMenuPanelProps> = ({
  isLandscapeDrawer,
  insets,
  subtitles,
  selectedSubtitleIndex,
  onSelectSubtitle,
  selectedSecondarySubtitleIndex,
  secondarySubtitleLabel,
  onSelectSecondarySubtitle,
  onImportLocalSecondarySubtitle,
  subtitleDelay,
  onAdjustSubtitleDelay,
  onSetSubtitleDelay,
  onOpenOnlineSubtitles,
  onImportLocalSubtitle,
  onClose,
  resetHideTimer,
}) => {
  const [subtitleTab, setSubtitleTab] = useState<'tracks' | 'style'>('tracks');

  const {
    fontSize: subtitleFontSize,
    bottomPadding: subtitleBottomPadding,
    opacity: subtitleOpacity,
    backgroundStyle: subtitleBackgroundStyle,
    subtitlesFollowVideo,
    setFontSize: setSubtitleFontSize,
    setBottomPadding: setSubtitleBottomPadding,
    setOpacity: setSubtitleOpacity,
    setBackgroundStyle: setSubtitleBackgroundStyle,
    setSubtitlesFollowVideo,
    resetAppearance: resetSubtitleAppearance,
  } = useSubtitleSettingsStore();

  return (
    <View
      style={getRightMenuContainerStyle(isLandscapeDrawer, insets, {
        top: Math.max(insets.top, 16) + 48,
        right: Math.max(insets.right, 16),
        width: 265,
        maxHeight: 340,
      })}
    >
      {isLandscapeDrawer && (
        <View style={styles.episodeDrawerHeader}>
          <View style={styles.episodeDrawerTitleRow}>
            <MaterialCommunityIcons name="subtitles-outline" size={18} color="#93C5FD" />
            <Text style={styles.episodeDrawerTitle}>字幕与外观</Text>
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
      )}

      <View style={styles.menuTabRow}>
        <TouchableOpacity
          style={[styles.menuTabBtn, subtitleTab === 'tracks' && styles.menuTabBtnActive]}
          onPress={() => {
            setSubtitleTab('tracks');
            resetHideTimer();
          }}
          activeOpacity={0.8}
        >
          <Text style={[styles.menuTabBtnText, subtitleTab === 'tracks' && styles.menuTabBtnTextActive]}>
            轨道选择
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.menuTabBtn, subtitleTab === 'style' && styles.menuTabBtnActive]}
          onPress={() => {
            setSubtitleTab('style');
            resetHideTimer();
          }}
          activeOpacity={0.8}
        >
          <Text style={[styles.menuTabBtnText, subtitleTab === 'style' && styles.menuTabBtnTextActive]}>
            外观微调
          </Text>
        </TouchableOpacity>
      </View>

      {subtitleTab === 'tracks' ? (
        <ScrollView
          style={isLandscapeDrawer ? styles.episodeScroll : styles.popoverScroll}
          contentContainerStyle={{ paddingVertical: 2, paddingBottom: 8 }}
          showsVerticalScrollIndicator={false}
        >
          <View>
            <TouchableOpacity
              style={[
                styles.subtitleMenuItem,
                selectedSubtitleIndex === -1 && styles.subtitleMenuItemActive,
              ]}
              onPress={() => {
                onSelectSubtitle?.(-1);
                onClose();
                resetHideTimer();
              }}
              activeOpacity={0.7}
            >
              <MaterialCommunityIcons
                name="close-circle-outline"
                size={16}
                color={selectedSubtitleIndex === -1 ? colors.primary : '#7a8296'}
              />
              <Text
                style={[
                  styles.subtitleMenuItemText,
                  selectedSubtitleIndex === -1 && styles.subtitleMenuItemTextActive,
                ]}
              >
                关闭字幕
              </Text>
            </TouchableOpacity>

            {!subtitles || subtitles.length === 0 ? (
              <View style={styles.subtitleEmptyBox}>
                <Text style={styles.subtitleEmptyText}>无可用字幕轨</Text>
              </View>
            ) : (
              subtitles.map((track) => {
                const isSelected = selectedSubtitleIndex === track.index;
                return (
                  <TouchableOpacity
                    key={track.index}
                    style={[
                      styles.subtitleMenuItem,
                      isSelected && styles.subtitleMenuItemActive,
                    ]}
                    onPress={() => {
                      onSelectSubtitle?.(track.index);
                      onClose();
                      resetHideTimer();
                    }}
                    activeOpacity={0.7}
                  >
                    <MaterialCommunityIcons
                      name="subtitles-outline"
                      size={16}
                      color={isSelected ? colors.primary : '#7a8296'}
                    />
                    <Text
                      style={[
                        styles.subtitleMenuItemText,
                        isSelected && styles.subtitleMenuItemTextActive,
                      ]}
                      numberOfLines={1}
                    >
                      {track.title || track.language || `字幕轨 #${track.index + 1}`}
                    </Text>
                    {track.isDefault && (
                      <View style={styles.trackBadge}>
                        <Text style={styles.trackBadgeText}>默认</Text>
                      </View>
                    )}
                    {track.isForced && (
                      <View style={styles.trackBadge}>
                        <Text style={styles.trackBadgeText}>强制</Text>
                      </View>
                    )}
                  </TouchableOpacity>
                );
              })
            )}
          </View>

          {onAdjustSubtitleDelay && (
            <View style={styles.delayBox}>
              <View style={styles.delayCompactRow}>
                <Text style={styles.delayLabel}>时间轴同步</Text>
                <View style={styles.delayRow}>
                  <TouchableOpacity
                    style={styles.delayBtn}
                    onPress={() => {
                      onAdjustSubtitleDelay(-0.5);
                      resetHideTimer();
                    }}
                    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  >
                    <MaterialCommunityIcons name="minus" size={16} color="#FFFFFF" />
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => {
                      if (onSetSubtitleDelay) {
                        onSetSubtitleDelay(0);
                      } else {
                        onAdjustSubtitleDelay(-subtitleDelay);
                      }
                      resetHideTimer();
                    }}
                    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  >
                    <Text style={styles.delayValueText}>
                      {subtitleDelay === 0
                        ? '0.0s'
                        : `${subtitleDelay > 0 ? '+' : ''}${subtitleDelay.toFixed(1)}s`}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.delayBtn}
                    onPress={() => {
                      onAdjustSubtitleDelay(0.5);
                      resetHideTimer();
                    }}
                    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  >
                    <MaterialCommunityIcons name="plus" size={16} color="#FFFFFF" />
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          )}

          {(onOpenOnlineSubtitles || onImportLocalSubtitle) && (
            <View style={styles.subActionRow}>
              {onOpenOnlineSubtitles && (
                <TouchableOpacity
                  style={styles.onlineSubtitleSearchBtn}
                  onPress={() => {
                    onClose();
                    onOpenOnlineSubtitles();
                  }}
                  activeOpacity={0.8}
                >
                  <MaterialCommunityIcons name="cloud-search-outline" size={15} color="#E5E7EB" />
                  <Text style={styles.onlineSubtitleSearchText}>在线搜索</Text>
                </TouchableOpacity>
              )}

              {onImportLocalSubtitle && (
                <TouchableOpacity
                  style={styles.localSubtitleBtn}
                  onPress={() => {
                    onClose();
                    onImportLocalSubtitle();
                  }}
                  activeOpacity={0.8}
                >
                  <MaterialCommunityIcons name="file-upload-outline" size={15} color="#E5E7EB" />
                  <Text style={styles.localSubtitleBtnText}>本地导入</Text>
                </TouchableOpacity>
              )}
            </View>
          )}

          {(onSelectSecondarySubtitle || onImportLocalSecondarySubtitle) && (
            <View style={styles.dualSubBox}>
              <View style={styles.dualSubHeader}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <MaterialCommunityIcons name="subtitles" size={13} color="#FDE68A" />
                  <Text style={styles.dualSubTitle}>双语副字幕</Text>
                </View>
                {selectedSecondarySubtitleIndex >= 0 && onSelectSecondarySubtitle && (
                  <TouchableOpacity
                    onPress={() => {
                      onSelectSecondarySubtitle(-1);
                      resetHideTimer();
                    }}
                    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  >
                    <Text style={styles.delayResetText}>关闭副字幕</Text>
                  </TouchableOpacity>
                )}
              </View>

              {secondarySubtitleLabel ? (
                <Text style={styles.dualSubActiveLabel} numberOfLines={1}>
                  当前副轨: {secondarySubtitleLabel}
                </Text>
              ) : null}

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.dualSubPillScroll}
              >
                {onImportLocalSecondarySubtitle && (
                  <TouchableOpacity
                    style={styles.dualSubImportPill}
                    onPress={() => {
                      onClose();
                      onImportLocalSecondarySubtitle();
                    }}
                    activeOpacity={0.75}
                  >
                    <MaterialCommunityIcons name="file-plus-outline" size={12} color="#E5E7EB" />
                    <Text style={styles.dualSubImportPillText}>导入副字幕</Text>
                  </TouchableOpacity>
                )}
                {onSelectSecondarySubtitle &&
                  subtitles &&
                  subtitles
                    .filter((t) => t.streamIndex !== undefined && t.index !== selectedSubtitleIndex)
                    .map((t) => {
                      const isSecActive = selectedSecondarySubtitleIndex === t.index;
                      return (
                        <TouchableOpacity
                          key={`sec_${t.index}`}
                          style={[
                            styles.dualSubTrackPill,
                            isSecActive && styles.dualSubTrackPillActive,
                          ]}
                          onPress={() => {
                            onSelectSecondarySubtitle(isSecActive ? -1 : t.index);
                            resetHideTimer();
                          }}
                          activeOpacity={0.75}
                        >
                          <Text
                            style={[
                              styles.dualSubTrackPillText,
                              isSecActive && styles.dualSubTrackPillTextActive,
                            ]}
                            numberOfLines={1}
                          >
                            {t.title || t.language || `轨#${t.index + 1}`}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
              </ScrollView>
            </View>
          )}
        </ScrollView>
      ) : (
        <ScrollView
          style={isLandscapeDrawer ? styles.episodeScroll : styles.popoverScroll}
          contentContainerStyle={{ paddingVertical: 4 }}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.subAppearanceSection}>
            <Text style={styles.subAppearanceSectionTitle}>字幕字号</Text>
            <View style={styles.subPillGroup}>
              {([14, 18, 22, 26] as const).map((sz: SubtitleFontSize) => {
                const isSel = subtitleFontSize === sz;
                const label = sz === 14 ? '小' : sz === 18 ? '中' : sz === 22 ? '大' : '特大';
                return (
                  <TouchableOpacity
                    key={sz}
                    style={[styles.subPill, isSel && styles.subPillActive]}
                    onPress={() => {
                      setSubtitleFontSize(sz);
                      resetHideTimer();
                    }}
                    activeOpacity={0.75}
                  >
                    <Text style={[styles.subPillText, isSel && styles.subPillTextActive]}>
                      {label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          <View style={styles.subAppearanceSection}>
            <Text style={styles.subAppearanceSectionTitle}>距底位置</Text>
            <View style={styles.subPillGroup}>
              {([12, 24, 44] as const).map((pad: SubtitleBottomPadding) => {
                const isSel = subtitleBottomPadding === pad;
                const label = pad === 12 ? '靠底' : pad === 24 ? '标准' : '抬高';
                return (
                  <TouchableOpacity
                    key={pad}
                    style={[styles.subPill, isSel && styles.subPillActive]}
                    onPress={() => {
                      setSubtitleBottomPadding(pad);
                      resetHideTimer();
                    }}
                    activeOpacity={0.75}
                  >
                    <Text style={[styles.subPillText, isSel && styles.subPillTextActive]}>
                      {label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          <View style={styles.subAppearanceSection}>
            <Text style={styles.subAppearanceSectionTitle}>字幕背景</Text>
            <View style={styles.subPillGroup}>
              {([
                { value: 'none', label: '无背景' },
                { value: 'subtle', label: '轻透' },
                { value: 'translucent', label: '半透' },
              ] as const).map((item: { value: SubtitleBackgroundStyle; label: string }) => {
                const isSel = subtitleBackgroundStyle === item.value;
                return (
                  <TouchableOpacity
                    key={item.value}
                    style={[styles.subPill, isSel && styles.subPillActive]}
                    onPress={() => {
                      setSubtitleBackgroundStyle(item.value);
                      resetHideTimer();
                    }}
                    activeOpacity={0.75}
                  >
                    <Text style={[styles.subPillText, isSel && styles.subPillTextActive]}>
                      {item.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          <View style={styles.subAppearanceSection}>
            <Text style={styles.subAppearanceSectionTitle}>不透明度</Text>
            <View style={styles.subPillGroup}>
              {([1.0, 0.85, 0.7, 0.55] as const).map((op: SubtitleOpacity) => {
                const isSel = subtitleOpacity === op;
                const label =
                  op === 1.0 ? '100%' : op === 0.85 ? '85%' : op === 0.7 ? '70%' : '55%';
                return (
                  <TouchableOpacity
                    key={op}
                    style={[styles.subPill, isSel && styles.subPillActive]}
                    onPress={() => {
                      setSubtitleOpacity(op);
                      resetHideTimer();
                    }}
                    activeOpacity={0.75}
                  >
                    <Text style={[styles.subPillText, isSel && styles.subPillTextActive]}>
                      {label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          <TouchableOpacity
            style={styles.subFollowToggle}
            onPress={() => {
              setSubtitlesFollowVideo(!subtitlesFollowVideo);
              resetHideTimer();
            }}
            activeOpacity={0.8}
          >
            <Text style={styles.subFollowText}>随画面等比缩放</Text>
            <MaterialCommunityIcons
              name={subtitlesFollowVideo ? 'checkbox-marked-circle' : 'checkbox-blank-circle-outline'}
              size={18}
              color={subtitlesFollowVideo ? colors.primary : '#7a8296'}
            />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.subResetBtn}
            onPress={() => {
              resetSubtitleAppearance();
              resetHideTimer();
            }}
            activeOpacity={0.8}
          >
            <MaterialCommunityIcons name="restore" size={13} color="#7a8296" />
            <Text style={styles.subResetText}>恢复默认外观</Text>
          </TouchableOpacity>
        </ScrollView>
      )}
    </View>
  );
};
