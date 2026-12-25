import React, { useMemo, useState } from 'react';
import {
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  Keyboard,
  KeyboardAvoidingView,
  View,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import {
  clampMinFileSizeKB,
  formatMinFileSizeLabel,
  LOCAL_MUSIC_MIN_SIZE_OPTIONS,
  LocalMusicScanSettings,
  useLocalMusicScanSettingsStore,
} from '../../services/storage/local-music-scan-settings';
import { ThemeColors, useAppTheme } from '../../theme';

export interface LocalMusicScanFilterModalProps {
  visible: boolean;
  onClose: () => void;
  onSaveAndScan?: (settings: LocalMusicScanSettings) => void;
}

export const LocalMusicScanFilterModal: React.FC<LocalMusicScanFilterModalProps> = ({
  visible,
  onClose,
  onSaveAndScan,
}) => {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const excludeCallRecordings = useLocalMusicScanSettingsStore((s) => s.excludeCallRecordings);
  const minFileSizeKB = useLocalMusicScanSettingsStore((s) => s.minFileSizeKB);
  const updateSettings = useLocalMusicScanSettingsStore((s) => s.updateSettings);

  const [prevVisible, setPrevVisible] = useState(false);
  const [draftExclude, setDraftExclude] = useState(excludeCallRecordings);
  const [draftMinSizeKB, setDraftMinSizeKB] = useState(minFileSizeKB);
  const [customSizeText, setCustomSizeText] = useState(String(minFileSizeKB));

  if (visible && !prevVisible) {
    setPrevVisible(true);
    setDraftExclude(excludeCallRecordings);
    setDraftMinSizeKB(minFileSizeKB);
    setCustomSizeText(String(minFileSizeKB));
  } else if (!visible && prevVisible) {
    setPrevVisible(false);
  }

  const handleSelectPreset = (kb: number) => {
    const clamped = clampMinFileSizeKB(kb);
    setDraftMinSizeKB(clamped);
    setCustomSizeText(String(clamped));
  };

  const handleCustomInputChange = (text: string) => {
    const digitsOnly = text.replace(/[^\d]/g, '');
    setCustomSizeText(digitsOnly);
    if (digitsOnly.length === 0) {
      setDraftMinSizeKB(0);
      return;
    }
    const parsed = Number.parseInt(digitsOnly, 10);
    setDraftMinSizeKB(clampMinFileSizeKB(parsed));
  };

  const persistDraft = (): LocalMusicScanSettings => {
    return updateSettings({
      excludeCallRecordings: draftExclude,
      minFileSizeKB: draftMinSizeKB,
    });
  };

  const handleSave = () => {
    persistDraft();
    onClose();
  };

  const handleSaveAndScan = () => {
    const saved = persistDraft();
    onClose();
    onSaveAndScan?.(saved);
  };

  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      transparent
      statusBarTranslucent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <TouchableOpacity
          style={StyleSheet.absoluteFill}
          activeOpacity={1}
          onPress={() => {
            Keyboard.dismiss();
            onClose();
          }}
        />
        <KeyboardAvoidingView
          style={styles.keyboardAvoiding}
          behavior="padding"
          pointerEvents="box-none"
        >
          <View style={styles.card}>
              <View style={styles.header}>
                <Text style={styles.title}>本地音乐扫描过滤</Text>
                <TouchableOpacity
                  onPress={onClose}
                  style={styles.closeBtn}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  accessibilityRole="button"
                  accessibilityLabel="关闭扫描过滤设置"
                >
                  <MaterialCommunityIcons name="close" size={20} color={colors.textSecondary} />
                </TouchableOpacity>
              </View>

              <ScrollView
                style={styles.body}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
              >
                <View style={styles.switchRow}>
                  <View style={styles.switchTextCol}>
                    <Text style={styles.sectionTitle}>排除非音乐音频</Text>
                    <Text style={styles.sectionDesc}>
                      自动排除通话录音、手机录音机、语音备忘录、微信/QQ 语音及系统铃声提示音
                    </Text>
                  </View>
                  <Switch
                    value={draftExclude}
                    onValueChange={setDraftExclude}
                    trackColor={{ false: 'rgba(120, 120, 128, 0.2)', true: colors.primary }}
                    thumbColor={Platform.OS === 'android' ? '#FFFFFF' : undefined}
                    accessibilityLabel="排除非音乐音频开关"
                  />
                </View>

                <View style={styles.divider} />

                <View style={styles.sizeSection}>
                  <View style={styles.sizeHeader}>
                    <Text style={styles.sectionTitle}>最小文件大小</Text>
                    <View style={styles.sizeBadge}>
                      <Text style={styles.sizeBadgeText}>
                        {formatMinFileSizeLabel(draftMinSizeKB)}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.chipWrap}>
                    {LOCAL_MUSIC_MIN_SIZE_OPTIONS.map((opt) => {
                      const isActive = draftMinSizeKB === opt.value;
                      return (
                        <TouchableOpacity
                          key={opt.value}
                          style={[styles.chip, isActive && styles.chipActive]}
                          onPress={() => handleSelectPreset(opt.value)}
                          activeOpacity={0.75}
                          accessibilityRole="button"
                          accessibilityState={{ selected: isActive }}
                          accessibilityLabel={`最小文件大小 ${opt.label}`}
                        >
                          <Text style={[styles.chipText, isActive && styles.chipTextActive]}>
                            {opt.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  <View style={styles.customInputRow}>
                    <Text style={styles.customInputLabel}>自定义大小</Text>
                    <View style={styles.customInputBox}>
                      <TextInput
                        style={styles.customInput}
                        value={customSizeText}
                        onChangeText={handleCustomInputChange}
                        keyboardType="number-pad"
                        placeholder="0"
                        placeholderTextColor={colors.textMuted}
                        maxLength={6}
                        accessibilityLabel="自定义最小文件大小（KB）"
                      />
                      <Text style={styles.customUnit}>KB</Text>
                    </View>
                  </View>
                  <Text style={styles.helperText}>
                    输入 0 表示不限制，支持自定义最小文件大小
                  </Text>
                </View>
              </ScrollView>

              <View style={styles.footer}>
                <TouchableOpacity
                  style={styles.secondaryBtn}
                  onPress={handleSave}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel="保存过滤设置"
                >
                  <Text style={styles.secondaryBtnText}>保存</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.primaryBtn}
                  onPress={handleSaveAndScan}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel="保存设置并立即扫描本地音乐"
                >
                  <MaterialCommunityIcons name="folder-search-outline" size={16} color="#FFFFFF" />
                  <Text style={styles.primaryBtnText}>保存并扫描</Text>
                </TouchableOpacity>
              </View>
            </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    backdrop: {
      flex: 1,
      backgroundColor: 'rgba(0, 0, 0, 0.45)',
    },
    keyboardAvoiding: {
      flex: 1,
      justifyContent: 'center',
      paddingHorizontal: 20,
    },
    card: {
      backgroundColor: colors.surface,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: colors.border,
      maxHeight: '82%',
      overflow: 'hidden',
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 18,
      paddingTop: 16,
      paddingBottom: 12,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    title: {
      color: colors.textPrimary,
      fontSize: 16,
      fontWeight: '700',
    },
    closeBtn: {
      minWidth: 44,
      minHeight: 44,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: -10,
    },
    body: {
      paddingHorizontal: 18,
      paddingVertical: 14,
    },
    switchRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
      paddingVertical: 4,
    },
    switchTextCol: {
      flex: 1,
      gap: 4,
    },
    sectionTitle: {
      color: colors.textPrimary,
      fontSize: 14,
      fontWeight: '600',
    },
    sectionDesc: {
      color: colors.textSecondary,
      fontSize: 12,
      lineHeight: 17,
    },
    divider: {
      height: 1,
      backgroundColor: colors.border,
      marginVertical: 14,
    },
    sizeSection: {
      gap: 12,
      paddingBottom: 6,
    },
    sizeHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    sizeBadge: {
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 10,
      backgroundColor: colors.primaryLight,
    },
    sizeBadgeText: {
      color: colors.primary,
      fontSize: 12,
      fontWeight: '600',
    },
    chipWrap: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
    },
    chip: {
      minHeight: 36,
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 10,
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.border,
      justifyContent: 'center',
    },
    chipActive: {
      backgroundColor: colors.primaryLight,
      borderColor: colors.primary,
    },
    chipText: {
      color: colors.textSecondary,
      fontSize: 12,
      fontWeight: '500',
    },
    chipTextActive: {
      color: colors.primary,
      fontWeight: '600',
    },
    customInputRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
      marginTop: 2,
    },
    customInputLabel: {
      color: colors.textPrimary,
      fontSize: 13,
      fontWeight: '500',
    },
    customInputBox: {
      flexDirection: 'row',
      alignItems: 'center',
      minWidth: 130,
      height: 44,
      paddingHorizontal: 12,
      borderRadius: 10,
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.border,
      gap: 6,
    },
    customInput: {
      flex: 1,
      color: colors.textPrimary,
      fontSize: 14,
      textAlign: 'right',
      paddingVertical: 0,
    },
    customUnit: {
      color: colors.textSecondary,
      fontSize: 12,
      fontWeight: '600',
    },
    helperText: {
      color: colors.textSecondary,
      fontSize: 11,
      lineHeight: 16,
    },
    footer: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 18,
      paddingVertical: 14,
      borderTopWidth: 1,
      borderTopColor: colors.border,
    },
    secondaryBtn: {
      flex: 1,
      minHeight: 44,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.background,
      alignItems: 'center',
      justifyContent: 'center',
    },
    secondaryBtnText: {
      color: colors.textPrimary,
      fontSize: 14,
      fontWeight: '600',
    },
    primaryBtn: {
      flex: 1.4,
      minHeight: 44,
      borderRadius: 10,
      backgroundColor: colors.primary,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
    },
    primaryBtnText: {
      color: '#FFFFFF',
      fontSize: 14,
      fontWeight: '600',
    },
  });
