import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useLicenseStore } from '../../stores/license-store';
import { ThemeColors, useAppTheme } from '../../theme';

export const LicenseSection: React.FC = () => {
  const { colors } = useAppTheme();
  const styles = React.useMemo(() => createStyles(colors), [colors]);
  const status = useLicenseStore((s) => s.status);
  const openModal = useLicenseStore((s) => s.openModal);

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <View style={styles.titleRow}>
          <MaterialCommunityIcons
            name="crown-outline"
            size={20}
            color={status.isPro ? colors.warning : colors.textSecondary}
          />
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
            <Text style={styles.subtitle} numberOfLines={1}>
              {status.isPro
                ? `${status.source === 'online' ? '在线激活' : '离线凭证'} · 最多 ${status.maxDevices} 台设备`
                : '免费基础版 · 支持 1 个媒体服务器'}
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
      fontSize: 11,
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
  });
