import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Share, Platform } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useLicenseStore } from '../../stores/license-store';
import { useToast } from '../common/Toast';
import { ThemeColors, useAppTheme } from '../../theme';

export const LicenseSection: React.FC = () => {
  const { colors } = useAppTheme();
  const styles = React.useMemo(() => createStyles(colors), [colors]);
  const status = useLicenseStore((s) => s.status);
  const openModal = useLicenseStore((s) => s.openModal);
  const { showSuccess, showError } = useToast();

  const handleCopyMachineCode = async () => {
    try {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(status.machineCode);
        showSuccess('已复制本机机器码');
        return;
      }
      await Share.share({ message: status.machineCode, title: 'QY-PLAYER 机器码' });
    } catch {
      showError('分享/复制失败，请长按机器码选中复制');
    }
  };

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <View style={styles.titleRow}>
          <View
            style={[
              styles.iconTile,
              { backgroundColor: status.isPro ? colors.warningLight : colors.surfaceSub },
            ]}
          >
            <MaterialCommunityIcons
              name="crown-outline"
              size={18}
              color={status.isPro ? colors.warning : colors.textMuted}
            />
          </View>
          <View style={styles.titleTextCol}>
            <View style={styles.titleBadgeRow}>
              <Text style={styles.title}>授权与激活</Text>
              <View
                style={[
                  styles.statusBadge,
                  status.isPro ? styles.statusBadgePro : styles.statusBadgeFree,
                ]}
              >
                <Text
                  style={[
                    styles.statusBadgeText,
                    status.isPro ? styles.statusBadgeTextPro : styles.statusBadgeTextFree,
                  ]}
                >
                  {status.isPro ? 'Pro 已解锁' : '免费基础版'}
                </Text>
              </View>
            </View>
            <Text style={styles.subtitle} numberOfLines={2}>
              {status.isPro
                ? `已通过${status.source === 'online' ? '在线激活' : '离线凭证'}解锁（${status.keyHint || '已绑定'} · 最多 ${status.maxDevices} 台设备）`
                : `支持本地播放与 1 个媒体服务器，激活 Pro 解锁全部权益（最多 ${status.maxDevices} 台设备）`}
            </Text>
          </View>
        </View>

        <TouchableOpacity
          style={[styles.actionBtn, status.isPro ? styles.actionBtnSecondary : styles.actionBtnPrimary]}
          onPress={() => openModal()}
          activeOpacity={0.75}
        >
          <Text
            style={[
              styles.actionBtnText,
              status.isPro ? styles.actionBtnTextSecondary : styles.actionBtnTextPrimary,
            ]}
          >
            {status.isPro ? '管理' : '激活 Pro'}
          </Text>
        </TouchableOpacity>
      </View>

      {status.warning ? (
        <View style={styles.warningBox}>
          <MaterialCommunityIcons name="alert-circle-outline" size={14} color={colors.error} />
          <Text style={styles.warningText}>{status.warning}</Text>
        </View>
      ) : null}

      <View style={styles.machineRow}>
        <Text style={styles.machineLabel}>机器码</Text>
        <Text style={styles.machineCode} selectable numberOfLines={1}>
          {status.machineCode}
        </Text>
        <TouchableOpacity
          style={styles.copyBtn}
          onPress={() => void handleCopyMachineCode()}
          activeOpacity={0.75}
        >
          <MaterialCommunityIcons name="content-copy" size={12} color={colors.textSecondary} />
          <Text style={styles.copyBtnText}>{Platform.OS === 'web' ? '复制' : '分享'}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    card: {
      backgroundColor: colors.surface,
      borderRadius: 15,
      padding: 13,
      marginBottom: 10,
      borderWidth: 1,
      borderColor: colors.border,
      shadowColor: '#0F172A',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.04,
      shadowRadius: 6,
      elevation: 1,
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
    },
    titleRow: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    iconTile: {
      width: 36,
      height: 36,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
    },
    titleTextCol: {
      flex: 1,
    },
    titleBadgeRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      flexWrap: 'wrap',
    },
    title: {
      fontSize: 14,
      fontWeight: '700',
      color: colors.textPrimary,
    },
    statusBadge: {
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: 6,
    },
    statusBadgePro: {
      backgroundColor: colors.successLight,
    },
    statusBadgeFree: {
      backgroundColor: colors.surfaceSub,
    },
    statusBadgeText: {
      fontSize: 10,
      fontWeight: '700',
    },
    statusBadgeTextPro: {
      color: colors.success,
    },
    statusBadgeTextFree: {
      color: colors.textSecondary,
    },
    subtitle: {
      marginTop: 3,
      fontSize: 11.5,
      lineHeight: 16,
      color: colors.textSecondary,
    },
    actionBtn: {
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 9,
      flexShrink: 0,
    },
    actionBtnPrimary: {
      backgroundColor: colors.primary,
    },
    actionBtnSecondary: {
      backgroundColor: colors.surfaceSub,
      borderWidth: 1,
      borderColor: colors.border,
    },
    actionBtnText: {
      fontSize: 12,
      fontWeight: '600',
    },
    actionBtnTextPrimary: {
      color: '#FFFFFF',
    },
    actionBtnTextSecondary: {
      color: colors.textPrimary,
    },
    warningBox: {
      marginTop: 10,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 10,
      paddingVertical: 7,
      borderRadius: 9,
      backgroundColor: colors.errorLight,
    },
    warningText: {
      flex: 1,
      fontSize: 11.5,
      color: colors.error,
    },
    machineRow: {
      marginTop: 10,
      paddingTop: 9,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    machineLabel: {
      fontSize: 11,
      color: colors.textMuted,
    },
    machineCode: {
      flex: 1,
      fontSize: 11.5,
      fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
      color: colors.textSecondary,
    },
    copyBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: 7,
      backgroundColor: colors.surfaceSub,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    copyBtnText: {
      fontSize: 11,
      color: colors.textSecondary,
      fontWeight: '500',
    },
  });
