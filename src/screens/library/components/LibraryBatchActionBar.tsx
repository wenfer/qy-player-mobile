import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { EdgeInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '../../../theme';

export interface LibraryBatchActionBarProps {
  selectedCount: number;
  insets: EdgeInsets;
  onMarkPlayed: () => void;
  onMarkUnplayed: () => void;
  onAddToPlaylist: () => void;
  onDownload: () => void;
}

export const LibraryBatchActionBar: React.FC<LibraryBatchActionBarProps> = ({
  selectedCount,
  insets,
  onMarkPlayed,
  onMarkUnplayed,
  onAddToPlaylist,
  onDownload,
}) => {
  const { colors } = useAppTheme();
  const hasSelection = selectedCount > 0;

  return (
    <View style={[styles.batchActionBar, { bottom: Math.max(insets.bottom, 16) + 4 }]}>
      <TouchableOpacity
        style={[styles.batchActionBtn, !hasSelection && styles.batchActionBtnDisabled]}
        onPress={onMarkPlayed}
        disabled={!hasSelection}
        activeOpacity={0.7}
      >
        <MaterialCommunityIcons
          name="check-circle-outline"
          size={22}
          color={hasSelection ? '#10B981' : colors.textMuted}
        />
        <Text
          style={[
            styles.batchActionBtnText,
            !hasSelection && styles.batchActionBtnTextDisabled,
          ]}
        >
          标已看
        </Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={[styles.batchActionBtn, !hasSelection && styles.batchActionBtnDisabled]}
        onPress={onMarkUnplayed}
        disabled={!hasSelection}
        activeOpacity={0.7}
      >
        <MaterialCommunityIcons
          name="play-circle-outline"
          size={22}
          color={hasSelection ? colors.primary : colors.textMuted}
        />
        <Text
          style={[
            styles.batchActionBtnText,
            !hasSelection && styles.batchActionBtnTextDisabled,
          ]}
        >
          标未看
        </Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={[styles.batchActionBtn, !hasSelection && styles.batchActionBtnDisabled]}
        onPress={onAddToPlaylist}
        disabled={!hasSelection}
        activeOpacity={0.7}
      >
        <MaterialCommunityIcons
          name="playlist-plus"
          size={22}
          color={hasSelection ? '#8B5CF6' : colors.textMuted}
        />
        <Text
          style={[
            styles.batchActionBtnText,
            !hasSelection && styles.batchActionBtnTextDisabled,
          ]}
        >
          加片单
        </Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={[styles.batchActionBtn, !hasSelection && styles.batchActionBtnDisabled]}
        onPress={onDownload}
        disabled={!hasSelection}
        activeOpacity={0.7}
      >
        <MaterialCommunityIcons
          name="download-outline"
          size={22}
          color={hasSelection ? '#3B82F6' : colors.textMuted}
        />
        <Text
          style={[
            styles.batchActionBtnText,
            !hasSelection && styles.batchActionBtnTextDisabled,
          ]}
        >
          离线下载
        </Text>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  batchActionBar: {
    position: 'absolute',
    bottom: 20,
    left: 20,
    right: 20,
    backgroundColor: '#1E293B',
    borderRadius: 16,
    paddingVertical: 10,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.25,
    shadowRadius: 10,
    elevation: 8,
  },
  batchActionBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  batchActionBtnDisabled: {
    opacity: 0.4,
  },
  batchActionBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#F8FAFC',
  },
  batchActionBtnTextDisabled: {
    color: '#64748B',
  },
});
