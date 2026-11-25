import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  TouchableWithoutFeedback,
  ScrollView,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { ThemeColors, getCurrentThemeColors } from '../../theme';

export interface SelectDropdownOption<T extends string | number = string> {
  value: T;
  label: string;
  icon?: string;
}

interface SelectDropdownModalProps<T extends string | number = string> {
  visible: boolean;
  title: string;
  options: readonly SelectDropdownOption<T>[];
  selectedValue: T;
  onSelect: (value: T) => void;
  onClose: () => void;
}

const styleCache = new WeakMap<ThemeColors, ReturnType<typeof createStyles>>();

function getCachedStyles(colors: ThemeColors) {
  let cached = styleCache.get(colors);
  if (!cached) {
    cached = createStyles(colors);
    styleCache.set(colors, cached);
  }
  return cached;
}

export function SelectDropdownModal<T extends string | number = string>({
  visible,
  title,
  options,
  selectedValue,
  onSelect,
  onClose,
}: SelectDropdownModalProps<T>) {
  const colors = getCurrentThemeColors();
  const styles = getCachedStyles(colors);

  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <TouchableWithoutFeedback onPress={onClose}>
        <View style={styles.backdrop}>
          <TouchableWithoutFeedback>
            <View style={styles.card}>
              <View style={styles.header}>
                <Text style={styles.title} numberOfLines={1}>
                  {title}
                </Text>
                <TouchableOpacity
                  onPress={onClose}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  style={styles.closeBtn}
                >
                  <MaterialCommunityIcons name="close" size={18} color={colors.textSecondary} />
                </TouchableOpacity>
              </View>

              <ScrollView style={styles.optionsList} showsVerticalScrollIndicator={false}>
                {options.map((opt, idx) => {
                  const isSelected = opt.value === selectedValue;
                  return (
                    <React.Fragment key={String(opt.value)}>
                      {idx > 0 && <View style={styles.divider} />}
                      <TouchableOpacity
                        style={[styles.optionRow, isSelected && styles.optionRowActive]}
                        onPress={() => {
                          onSelect(opt.value);
                          onClose();
                        }}
                        activeOpacity={0.75}
                      >
                        <View style={styles.optionLeft}>
                          {opt.icon && (
                            <MaterialCommunityIcons
                              name={opt.icon as any}
                              size={17}
                              color={isSelected ? colors.primary : colors.textSecondary}
                            />
                          )}
                          <Text
                            style={[
                              styles.optionLabel,
                              isSelected && styles.optionLabelActive,
                            ]}
                          >
                            {opt.label}
                          </Text>
                        </View>
                        {isSelected && (
                          <MaterialCommunityIcons
                            name="check"
                            size={18}
                            color={colors.primary}
                          />
                        )}
                      </TouchableOpacity>
                    </React.Fragment>
                  );
                })}
              </ScrollView>
            </View>
          </TouchableWithoutFeedback>
        </View>
      </TouchableWithoutFeedback>
    </Modal>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    backdrop: {
      flex: 1,
      backgroundColor: 'rgba(0, 0, 0, 0.45)',
      justifyContent: 'center',
      alignItems: 'center',
      padding: 24,
    },
    card: {
      width: '100%',
      maxWidth: 320,
      maxHeight: '70%',
      backgroundColor: colors.surface,
      borderRadius: 16,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      overflow: 'hidden',
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 10 },
      shadowOpacity: 0.18,
      shadowRadius: 20,
      elevation: 12,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    title: {
      color: colors.textPrimary,
      fontSize: 15,
      fontWeight: '700',
      flex: 1,
    },
    closeBtn: {
      padding: 2,
    },
    optionsList: {
      paddingVertical: 4,
    },
    divider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: colors.border,
      marginHorizontal: 14,
    },
    optionRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingVertical: 13,
    },
    optionRowActive: {
      backgroundColor: colors.primaryLight,
    },
    optionLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      flex: 1,
    },
    optionLabel: {
      color: colors.textPrimary,
      fontSize: 14,
      fontWeight: '500',
    },
    optionLabelActive: {
      color: colors.primary,
      fontWeight: '700',
    },
  });
