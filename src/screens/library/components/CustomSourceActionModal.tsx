import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Modal,
  TouchableWithoutFeedback,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { EdgeInsets } from 'react-native-safe-area-context';
import { UnifiedMediaItem } from '../../../services/media-source/types';
import { ThemeColors, useAppTheme } from '../../../theme';

export interface CustomSourceActionModalProps {
  item: UnifiedMediaItem | null;
  insets: EdgeInsets;
  onClose: () => void;
  onPlay: (item: UnifiedMediaItem) => void;
  onExternalPlay: (item: UnifiedMediaItem) => void;
  onOfflineDownload: (item: UnifiedMediaItem) => void;
}

export const CustomSourceActionModal: React.FC<CustomSourceActionModalProps> = ({
  item,
  insets,
  onClose,
  onPlay,
  onExternalPlay,
  onOfflineDownload,
}) => {
  const { colors } = useAppTheme();
  const styles = React.useMemo(() => createStyles(colors), [colors]);

  return (
    <Modal
      visible={Boolean(item)}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <TouchableWithoutFeedback onPress={onClose}>
        <View style={styles.filterModalOverlay}>
          <TouchableWithoutFeedback>
            <View
              style={[
                styles.filterModalSheet,
                { paddingBottom: Math.max(insets.bottom, 20) + 8 },
              ]}
            >
              <View style={styles.filterModalHandle} />
              <Text style={styles.customSheetTitle} numberOfLines={2}>
                {item?.title}
              </Text>

              <View style={styles.customSheetActions}>
                <TouchableOpacity
                  style={styles.customSheetBtn}
                  onPress={() => {
                    const target = item;
                    onClose();
                    if (target) onPlay(target);
                  }}
                  activeOpacity={0.75}
                >
                  <View style={[styles.customSheetIconBox, { backgroundColor: colors.primary }]}>
                    <MaterialCommunityIcons name="play" size={18} color="#FFFFFF" />
                  </View>
                  <Text style={styles.customSheetBtnText}>立即播放</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.customSheetBtn}
                  onPress={() => {
                    const target = item;
                    onClose();
                    if (target) onExternalPlay(target);
                  }}
                  activeOpacity={0.75}
                >
                  <View style={[styles.customSheetIconBox, { backgroundColor: colors.warningLight }]}>
                    <MaterialCommunityIcons name="open-in-app" size={18} color={colors.warning} />
                  </View>
                  <Text style={styles.customSheetBtnText}>外部播放器</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.customSheetBtn}
                  onPress={() => {
                    const target = item;
                    onClose();
                    if (target) onOfflineDownload(target);
                  }}
                  activeOpacity={0.75}
                >
                  <View style={[styles.customSheetIconBox, { backgroundColor: colors.primaryLight }]}>
                    <MaterialCommunityIcons name="cloud-download-outline" size={18} color={colors.primary} />
                  </View>
                  <Text style={styles.customSheetBtnText}>加入离线下载队列</Text>
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                style={styles.customSheetCancelBtn}
                onPress={onClose}
                activeOpacity={0.8}
              >
                <Text style={styles.customSheetCancelText}>取消</Text>
              </TouchableOpacity>
            </View>
          </TouchableWithoutFeedback>
        </View>
      </TouchableWithoutFeedback>
    </Modal>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    filterModalOverlay: {
      flex: 1,
      backgroundColor: 'rgba(0, 0, 0, 0.5)',
      justifyContent: 'flex-end',
    },
    filterModalSheet: {
      backgroundColor: colors.surface,
      borderTopLeftRadius: 22,
      borderTopRightRadius: 22,
      paddingHorizontal: 20,
      paddingTop: 10,
      maxHeight: '78%',
    },
    filterModalHandle: {
      width: 36,
      height: 4,
      borderRadius: 2,
      backgroundColor: 'rgba(142, 142, 147, 0.35)',
      alignSelf: 'center',
      marginBottom: 12,
    },
    customSheetTitle: {
      color: colors.textPrimary,
      fontSize: 16,
      fontWeight: '700',
      marginBottom: 4,
    },
    customSheetActions: {
      gap: 8,
      marginBottom: 14,
    },
    customSheetBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surfaceSub,
      padding: 12,
      borderRadius: 12,
      gap: 12,
    },
    customSheetIconBox: {
      width: 34,
      height: 34,
      borderRadius: 17,
      alignItems: 'center',
      justifyContent: 'center',
    },
    customSheetBtnText: {
      color: colors.textPrimary,
      fontSize: 14,
      fontWeight: '600',
      flex: 1,
    },
    customSheetCancelBtn: {
      backgroundColor: colors.surfaceSub,
      paddingVertical: 12,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
    },
    customSheetCancelText: {
      color: colors.textSecondary,
      fontSize: 14,
      fontWeight: '600',
    },
  });
