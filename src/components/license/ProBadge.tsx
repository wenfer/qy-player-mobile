import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useLicenseStore } from '../../stores/license-store';
import { ThemeColors, useAppTheme } from '../../theme';

interface ProBadgeProps {
  showWhenPro?: boolean;
}

export const ProBadge: React.FC<ProBadgeProps> = ({ showWhenPro = false }) => {
  const isPro = useLicenseStore((s) => s.status.isPro);
  const { colors } = useAppTheme();
  const styles = React.useMemo(() => createStyles(colors), [colors]);

  if (isPro && !showWhenPro) return null;

  return (
    <View style={styles.badge}>
      <MaterialCommunityIcons name="crown" size={11} color={colors.warning} />
      <Text style={styles.text}>Pro</Text>
    </View>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    badge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: 6,
      backgroundColor: colors.warningLight,
    },
    text: {
      fontSize: 10,
      fontWeight: '700',
      color: colors.warning,
    },
  });
