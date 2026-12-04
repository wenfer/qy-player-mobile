import React from 'react';
import { View, Text, TouchableOpacity, ScrollView } from 'react-native';
import { EdgeInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useDanmakuSettingsStore } from '../../../services/danmaku/danmaku-service';
import { DanmakuDisplayArea } from '../../../services/danmaku/danmaku-types';
import { guardProFeature } from '../../../stores/license-store';
import {
  playerControlsStyles as styles,
  getRightMenuContainerStyle,
} from './player-controls-styles';

interface DanmakuMenuPanelProps {
  isLandscapeDrawer: boolean;
  insets: EdgeInsets;
  onClose: () => void;
  resetHideTimer: () => void;
}

export const DanmakuMenuPanel: React.FC<DanmakuMenuPanelProps> = ({
  isLandscapeDrawer,
  insets,
  onClose,
  resetHideTimer,
}) => {
  const {
    enabled: danmakuEnabled,
    opacity: danmakuOpacity,
    fontSize: danmakuFontSize,
    displayArea: danmakuArea,
    blockTopBottom,
    timeOffset: danmakuTimeOffset,
    setEnabled: setDanmakuEnabled,
    setOpacity: setDanmakuOpacity,
    setFontSize: setDanmakuFontSize,
    setDisplayArea: setDanmakuDisplayArea,
    setBlockTopBottom,
    setTimeOffset: setDanmakuTimeOffset,
    adjustTimeOffset: adjustDanmakuTimeOffset,
  } = useDanmakuSettingsStore();

  return (
    <View
      style={getRightMenuContainerStyle(isLandscapeDrawer, insets, {
        top: Math.max(insets.top, 16) + 48,
        right: Math.max(insets.right, 16),
        width: 275,
        maxHeight: 340,
      })}
    >
      <View style={isLandscapeDrawer ? styles.episodeDrawerHeader : styles.danmakuHeaderRow}>
        <Text style={isLandscapeDrawer ? styles.episodeDrawerTitle : styles.menuHeaderTitle}>
          弹幕设置
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <TouchableOpacity
            style={[
              styles.danmakuSwitchBtn,
              danmakuEnabled && styles.danmakuSwitchBtnActive,
            ]}
            onPress={() => {
              if (!danmakuEnabled && !guardProFeature('danmaku')) return;
              setDanmakuEnabled(!danmakuEnabled);
              resetHideTimer();
            }}
            activeOpacity={0.7}
          >
            <Text
              style={[
                styles.danmakuSwitchText,
                danmakuEnabled && styles.danmakuSwitchTextActive,
              ]}
            >
              {danmakuEnabled ? '已开启' : '已关闭'}
            </Text>
          </TouchableOpacity>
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
      </View>

      <ScrollView
        style={isLandscapeDrawer ? styles.episodeScroll : styles.popoverScroll}
        contentContainerStyle={{ paddingBottom: 8 }}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.danmakuSettingSection}>
          <Text style={styles.danmakuSectionLabel}>不透明度</Text>
          <View style={styles.danmakuOptionRow}>
            {[0.5, 0.75, 1.0].map((op) => (
              <TouchableOpacity
                key={op}
                style={[
                  styles.danmakuOptionPill,
                  danmakuOpacity === op && styles.danmakuOptionPillActive,
                ]}
                onPress={() => {
                  setDanmakuOpacity(op);
                  resetHideTimer();
                }}
                activeOpacity={0.7}
              >
                <Text
                  style={[
                    styles.danmakuOptionText,
                    danmakuOpacity === op && styles.danmakuOptionTextActive,
                  ]}
                >
                  {Math.round(op * 100)}%
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        <View style={styles.danmakuSettingSection}>
          <Text style={styles.danmakuSectionLabel}>字号大小</Text>
          <View style={styles.danmakuOptionRow}>
            {[
              { label: '小', size: 13 },
              { label: '标准', size: 15 },
              { label: '大', size: 18 },
            ].map((item) => (
              <TouchableOpacity
                key={item.size}
                style={[
                  styles.danmakuOptionPill,
                  danmakuFontSize === item.size && styles.danmakuOptionPillActive,
                ]}
                onPress={() => {
                  setDanmakuFontSize(item.size);
                  resetHideTimer();
                }}
                activeOpacity={0.7}
              >
                <Text
                  style={[
                    styles.danmakuOptionText,
                    danmakuFontSize === item.size && styles.danmakuOptionTextActive,
                  ]}
                >
                  {item.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        <View style={styles.danmakuSettingSection}>
          <Text style={styles.danmakuSectionLabel}>显示区域</Text>
          <View style={styles.danmakuOptionRow}>
            {(['1/4', '1/2', '3/4', 'full'] as DanmakuDisplayArea[]).map((area) => (
              <TouchableOpacity
                key={area}
                style={[
                  styles.danmakuOptionPill,
                  danmakuArea === area && styles.danmakuOptionPillActive,
                ]}
                onPress={() => {
                  setDanmakuDisplayArea(area);
                  resetHideTimer();
                }}
                activeOpacity={0.7}
              >
                <Text
                  style={[
                    styles.danmakuOptionText,
                    danmakuArea === area && styles.danmakuOptionTextActive,
                  ]}
                >
                  {area === 'full' ? '全屏' : area}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        <View style={styles.danmakuSettingSection}>
          <View style={styles.danmakuRowBetween}>
            <Text style={styles.danmakuSectionLabel}>屏蔽顶端/底部弹幕</Text>
            <TouchableOpacity
              style={[
                styles.danmakuToggleBtn,
                blockTopBottom && styles.danmakuToggleBtnActive,
              ]}
              onPress={() => {
                setBlockTopBottom(!blockTopBottom);
                resetHideTimer();
              }}
              activeOpacity={0.7}
            >
              <Text
                style={[
                  styles.danmakuToggleText,
                  blockTopBottom && styles.danmakuToggleTextActive,
                ]}
              >
                {blockTopBottom ? '开启' : '关闭'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.delayBox}>
          <Text style={styles.delayLabel}>弹幕同步</Text>
          <View style={styles.delayRow}>
            <TouchableOpacity
              style={styles.delayBtn}
              onPress={() => {
                adjustDanmakuTimeOffset(-0.5);
                resetHideTimer();
              }}
              activeOpacity={0.7}
            >
              <Text style={styles.delayBtnText}>-0.5s</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => {
                setDanmakuTimeOffset(0);
                resetHideTimer();
              }}
              activeOpacity={0.7}
            >
              <Text style={styles.delayValueText}>
                {danmakuTimeOffset === 0
                  ? '0.0s'
                  : `${danmakuTimeOffset > 0 ? '+' : ''}${danmakuTimeOffset.toFixed(1)}s (复位)`}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.delayBtn}
              onPress={() => {
                adjustDanmakuTimeOffset(0.5);
                resetHideTimer();
              }}
              activeOpacity={0.7}
            >
              <Text style={styles.delayBtnText}>+0.5s</Text>
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>
    </View>
  );
};
