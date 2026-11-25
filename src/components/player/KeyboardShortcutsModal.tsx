import React, { useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { KEYBOARD_SHORTCUTS, ShortcutItem } from '../../services/playback/keyboard-shortcuts';
import { ThemeColors, useAppTheme } from '../../theme';

interface KeyboardShortcutsModalProps {
  visible: boolean;
  onClose: () => void;
}

export const KeyboardShortcutsModal: React.FC<KeyboardShortcutsModalProps> = ({
  visible,
  onClose,
}) => {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [activeTab, setActiveTab] = useState<'all' | 'playback' | 'tracks' | 'geek' | 'remote'>(
    'all'
  );

  const tabs: { id: 'all' | 'playback' | 'tracks' | 'geek' | 'remote'; label: string }[] = [
    { id: 'all', label: '全部' },
    { id: 'playback', label: '播控' },
    { id: 'tracks', label: '音画/倍速' },
    { id: 'geek', label: '极客/弹幕' },
    { id: 'remote', label: '遥控器' },
  ];

  const filteredShortcuts =
    activeTab === 'all'
      ? KEYBOARD_SHORTCUTS
      : KEYBOARD_SHORTCUTS.filter((s) => s.category === activeTab);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <SafeAreaView style={styles.container}>
          <View style={styles.card}>
            {/* Header */}
            <View style={styles.header}>
              <View style={styles.headerTitleRow}>
                <View style={styles.iconBox}>
                  <MaterialCommunityIcons name="keyboard-outline" size={20} color={colors.primary} />
                </View>
                <View>
                  <Text style={styles.title}>快捷键与遥控器</Text>
                  <Text style={styles.subtitle}>
                    蓝牙键盘、妙控键盘及电视遥控器
                  </Text>
                </View>
              </View>
              <TouchableOpacity onPress={onClose} style={styles.closeBtn} activeOpacity={0.7}>
                <MaterialCommunityIcons name="close" size={20} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            {/* Category Tabs */}
            <View style={styles.tabsRow}>
              {tabs.map((t) => (
                <TouchableOpacity
                  key={t.id}
                  style={[styles.tabPill, activeTab === t.id && styles.tabPillActive]}
                  onPress={() => setActiveTab(t.id)}
                  activeOpacity={0.75}
                >
                  <Text
                    style={[
                      styles.tabText,
                      activeTab === t.id && styles.tabTextActive,
                    ]}
                  >
                    {t.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Shortcuts List */}
            <ScrollView
              style={styles.listScrollView}
              contentContainerStyle={styles.listContent}
              showsVerticalScrollIndicator={false}
            >
              {filteredShortcuts.map((item: ShortcutItem, idx: number) => (
                <View key={idx} style={styles.shortcutRow}>
                  <View style={styles.descCol}>
                    <Text style={styles.shortcutDesc}>{item.description}</Text>
                    <Text style={styles.shortcutCategory}>
                      {item.category === 'playback'
                        ? '核心播控'
                        : item.category === 'tracks'
                        ? '音画调优'
                        : item.category === 'geek'
                        ? '极客扩展'
                        : '电视遥控'}
                    </Text>
                  </View>
                  <View style={styles.keyCap}>
                    <Text style={styles.keyCapText}>{item.displayKey}</Text>
                  </View>
                </View>
              ))}
            </ScrollView>

            {/* Bottom Tip */}
            <View style={styles.footer}>
              <MaterialCommunityIcons name="information-outline" size={15} color={colors.textSecondary} />
              <Text style={styles.footerText}>
                全屏播放时可直接使用键盘或遥控器控制
              </Text>
            </View>
          </View>
        </SafeAreaView>
      </View>
    </Modal>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    overlay: {
      flex: 1,
      backgroundColor: 'rgba(0, 0, 0, 0.65)',
      justifyContent: 'center',
      alignItems: 'center',
      padding: 20,
    },
    container: {
      width: '100%',
      maxWidth: 520,
      maxHeight: '85%',
    },
    card: {
      backgroundColor: colors.surface,
      borderRadius: 20,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      overflow: 'hidden',
      padding: 20,
    },
    header: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 16,
    },
    headerTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      flex: 1,
    },
    iconBox: {
      width: 38,
      height: 38,
      borderRadius: 10,
      backgroundColor: colors.primaryLight,
      alignItems: 'center',
      justifyContent: 'center',
    },
    title: {
      color: colors.textPrimary,
      fontSize: 16,
      fontWeight: '700',
    },
    subtitle: {
      color: colors.textSecondary,
      fontSize: 11,
      marginTop: 2,
      maxWidth: 320,
    },
    closeBtn: {
      padding: 6,
      borderRadius: 16,
      backgroundColor: colors.surfaceSub,
    },
    tabsRow: {
      flexDirection: 'row',
      gap: 6,
      marginBottom: 14,
      flexWrap: 'wrap',
    },
    tabPill: {
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 12,
      backgroundColor: colors.surfaceSub,
    },
    tabPillActive: {
      backgroundColor: colors.primary,
    },
    tabText: {
      color: colors.textSecondary,
      fontSize: 12,
      fontWeight: '500',
    },
    tabTextActive: {
      color: '#FFFFFF',
      fontWeight: '700',
    },
    listScrollView: {
      maxHeight: 380,
    },
    listContent: {
      gap: 8,
      paddingVertical: 4,
    },
    shortcutRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: 10,
      paddingHorizontal: 14,
      backgroundColor: colors.surfaceSub,
      borderRadius: 12,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    descCol: {
      flex: 1,
      marginRight: 12,
    },
    shortcutDesc: {
      color: colors.textPrimary,
      fontSize: 13,
      fontWeight: '600',
    },
    shortcutCategory: {
      color: colors.textMuted,
      fontSize: 10,
      marginTop: 2,
    },
    keyCap: {
      minWidth: 44,
      paddingHorizontal: 10,
      paddingVertical: 6,
      backgroundColor: colors.surface,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.08,
      shadowRadius: 2,
    },
    keyCapText: {
      color: colors.primary,
      fontSize: 12,
      fontWeight: '700',
      letterSpacing: 0.5,
    },
    footer: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginTop: 14,
      paddingTop: 12,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    footerText: {
      color: colors.textSecondary,
      fontSize: 11,
      flex: 1,
    },
  });
