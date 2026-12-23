import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  FlatList,
  Alert,
  TextInput,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import {
  useWatchHistoryStore,
  formatRelativeWatchTime,
  calculateWatchHistoryAnalytics,
  WatchHistoryRecord,
} from '../../services/storage/watch-history-store';
import { JellyfinItem } from '../../services/api/jellyfin-client';
import { UnifiedMediaItem } from '../../services/media-source/types';
import {
  adaptUnifiedMediaToDetailItem,
  resolveStoredMediaTarget,
} from '../../screens/media/media-detail-adapter';
import { ThemeColors, useAppTheme } from '../../theme';

interface WatchHistoryModalProps {
  visible: boolean;
  onClose: () => void;
  onSelectMedia: (item: JellyfinItem) => void;
  onSelectUnifiedMedia?: (item: UnifiedMediaItem) => void;
}

type HistoryFilterType = 'all' | 'uncompleted' | 'completed' | 'movie' | 'series';

function formatDurationMin(sec: number): string {
  if (sec <= 0) return '';
  const mins = Math.floor(sec / 60);
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  return hours > 0 ? `${hours}时${remMins}分` : `${mins}分钟`;
}

export const WatchHistoryModal: React.FC<WatchHistoryModalProps> = ({
  visible,
  onClose,
  onSelectMedia,
  onSelectUnifiedMedia,
}) => {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { records, removeRecord, clearAll } = useWatchHistoryStore();
  const [selectedFilter, setSelectedFilter] = useState<HistoryFilterType>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const analytics = useMemo(() => calculateWatchHistoryAnalytics(records), [records]);

  const filteredRecords = useMemo(() => {
    return records.filter((r) => {
      // 1. Filter by category
      if (selectedFilter === 'uncompleted') {
        const isDone = r.isFinished || r.progressPercent >= 90;
        if (isDone) return false;
      } else if (selectedFilter === 'completed') {
        const isDone = r.isFinished || r.progressPercent >= 90;
        if (!isDone) return false;
      } else if (selectedFilter === 'movie') {
        if (r.type !== 'Movie') return false;
      } else if (selectedFilter === 'series') {
        if (r.type !== 'Episode' && r.type !== 'Series') return false;
      }

      // 2. Filter by search query
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const matchesTitle = r.title.toLowerCase().includes(q);
        const matchesSub = r.subtitle ? r.subtitle.toLowerCase().includes(q) : false;
        if (!matchesTitle && !matchesSub) return false;
      }

      return true;
    });
  }, [records, selectedFilter, searchQuery]);

  const handleClearAll = () => {
    Alert.alert('清空观看历史', '确定要清空全部本地观看历史记录吗？', [
      { text: '取消', style: 'cancel' },
      {
        text: '清空',
        style: 'destructive',
        onPress: () => clearAll(),
      },
    ]);
  };

  const handleItemPress = (record: WatchHistoryRecord) => {
    const target = resolveStoredMediaTarget({
      rawItem: record.rawItem,
      id: record.itemId,
      title: record.title,
      type: record.type,
      positionSeconds: record.positionSeconds,
      durationSeconds: record.durationSeconds,
      isFinished: record.isFinished,
    });
    if (target.kind === 'unified') {
      if (onSelectUnifiedMedia) {
        onSelectUnifiedMedia(target.item);
      } else {
        onSelectMedia(adaptUnifiedMediaToDetailItem(target.item));
      }
    } else {
      onSelectMedia(target.item);
    }
    onClose();
  };

  const renderItem = ({ item }: { item: WatchHistoryRecord }) => {
    return (
      <TouchableOpacity
        style={styles.historyCard}
        onPress={() => handleItemPress(item)}
        activeOpacity={0.75}
      >
        <View style={styles.posterBox}>
          {item.posterUrl ? (
            <Image
              source={{ uri: item.posterUrl }}
              style={styles.posterImage}
              contentFit="cover"
              cachePolicy="memory-disk"
            />
          ) : (
            <View style={styles.posterPlaceholder}>
              <MaterialCommunityIcons name="filmstrip" size={24} color={colors.textMuted} />
            </View>
          )}

          {/* Progress bar */}
          <View style={styles.progressBarBg}>
            <View
              style={[
                styles.progressBarFill,
                { width: `${Math.min(100, item.progressPercent)}%` },
              ]}
            />
          </View>
        </View>

        <View style={styles.infoCol}>
          <Text style={styles.itemTitle} numberOfLines={1}>
            {item.title}
          </Text>

          {item.subtitle ? (
            <Text style={styles.itemSubtitle} numberOfLines={1}>
              {item.subtitle}
            </Text>
          ) : null}

          <View style={styles.metaRow}>
            <View
              style={[
                styles.statusBadge,
                item.isFinished && styles.statusBadgeFinished,
              ]}
            >
              <Text
                style={[
                  styles.statusBadgeText,
                  item.isFinished && styles.statusBadgeTextFinished,
                ]}
              >
                {item.isFinished
                  ? '已看完'
                  : `已看至 ${formatDurationMin(item.positionSeconds)} (${item.progressPercent}%)`}
              </Text>
            </View>

            <Text style={styles.timestampText}>
              {formatRelativeWatchTime(item.updatedAt)}
            </Text>
          </View>
        </View>

        {/* Action Buttons: Quick Play & Delete */}
        <View style={styles.actionCol}>
          <TouchableOpacity
            style={styles.quickPlayBtn}
            onPress={() => handleItemPress(item)}
            activeOpacity={0.7}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            accessibilityLabel={item.isFinished ? '重新播放' : '继续播放'}
          >
            <MaterialCommunityIcons
              name={item.isFinished ? 'replay' : 'play-circle-outline'}
              size={22}
              color={item.isFinished ? colors.textSecondary : colors.primary}
            />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.deleteBtn}
            onPress={() => removeRecord(item.itemId)}
            activeOpacity={0.7}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
          >
            <MaterialCommunityIcons name="close" size={17} color={colors.textMuted} />
          </TouchableOpacity>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent={false}
      onRequestClose={onClose}
    >
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.titleRow}>
            <MaterialCommunityIcons name="history" size={24} color={colors.primary} />
            <Text style={styles.headerTitle}>观看历史</Text>
            {records.length > 0 && (
              <Text style={styles.headerCount}>{records.length} 部</Text>
            )}
          </View>

          <View style={styles.headerRightActions}>
            {records.length > 0 && (
              <TouchableOpacity
                style={styles.clearBtn}
                onPress={handleClearAll}
                activeOpacity={0.7}
              >
                <Text style={styles.clearBtnText}>清空</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              style={styles.closeBtn}
              onPress={onClose}
              activeOpacity={0.7}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <MaterialCommunityIcons name="close" size={22} color={colors.textPrimary} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Analytics Summary Banner */}
        {records.length > 0 && (
          <View style={styles.analyticsBar}>
            <View style={styles.analyticsTile}>
              <Text style={styles.analyticsVal}>{analytics.totalHoursWatched}h</Text>
              <Text style={styles.analyticsLbl}>累计时长</Text>
            </View>
            <View style={styles.analyticsDivider} />
            <View style={styles.analyticsTile}>
              <Text style={styles.analyticsVal}>{analytics.totalRecordsCount}</Text>
              <Text style={styles.analyticsLbl}>片目数</Text>
            </View>
            <View style={styles.analyticsDivider} />
            <View style={styles.analyticsTile}>
              <Text style={styles.analyticsVal}>{analytics.completionRatePercent}%</Text>
              <Text style={styles.analyticsLbl}>完播率</Text>
            </View>
          </View>
        )}

        {/* Search Input Box */}
        {records.length > 0 && (
          <View style={styles.searchContainer}>
            <View style={styles.searchInputRow}>
              <MaterialCommunityIcons name="magnify" size={18} color={colors.textMuted} />
              <TextInput
                style={styles.searchInput}
                placeholder="搜索历史记录片名或季集..."
                placeholderTextColor={colors.textMuted}
                value={searchQuery}
                onChangeText={setSearchQuery}
                returnKeyType="search"
                clearButtonMode="while-editing"
              />
              {searchQuery.length > 0 && (
                <TouchableOpacity
                  onPress={() => setSearchQuery('')}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <MaterialCommunityIcons name="close-circle" size={16} color={colors.textMuted} />
                </TouchableOpacity>
              )}
            </View>
          </View>
        )}

        {/* Filter Chips */}
        {records.length > 0 && (
          <View style={styles.filterRow}>
            {(
              [
                { key: 'all', label: '全部', count: analytics.totalRecordsCount },
                { key: 'uncompleted', label: '待续播', count: analytics.uncompletedCount },
                { key: 'completed', label: '已看完', count: analytics.completedCount },
                { key: 'movie', label: '电影', count: analytics.moviesCount },
                { key: 'series', label: '剧集', count: analytics.seriesCount },
              ] as const
            ).map((tab) => {
              const isSelected = selectedFilter === tab.key;
              return (
                <TouchableOpacity
                  key={tab.key}
                  style={[styles.filterChip, isSelected && styles.filterChipActive]}
                  onPress={() => setSelectedFilter(tab.key)}
                  activeOpacity={0.7}
                >
                  <Text
                    style={[
                      styles.filterChipText,
                      isSelected && styles.filterChipTextActive,
                    ]}
                  >
                    {tab.label}
                    {tab.count > 0 ? ` ${tab.count}` : ''}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        {/* History List */}
        {records.length === 0 ? (
          <View style={styles.emptyContainer}>
            <View style={styles.emptyIconBox}>
              <MaterialCommunityIcons name="history" size={48} color={colors.textMuted} />
            </View>
            <Text style={styles.emptyTitle}>暂无观看历史</Text>
          </View>
        ) : filteredRecords.length === 0 ? (
          <View style={styles.emptyContainer}>
            <View style={styles.emptyIconBox}>
              <MaterialCommunityIcons name="filter-remove-outline" size={42} color={colors.textMuted} />
            </View>
            <Text style={styles.emptyTitle}>未找到匹配记录</Text>
            <TouchableOpacity
              style={styles.resetFilterBtn}
              onPress={() => {
                setSelectedFilter('all');
                setSearchQuery('');
              }}
              activeOpacity={0.75}
            >
              <Text style={styles.resetFilterBtnText}>显示全部</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <FlatList
            data={filteredRecords}
            keyExtractor={(item) => item.itemId}
            renderItem={renderItem}
            contentContainerStyle={styles.listContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          />
        )}
      </SafeAreaView>
    </Modal>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: colors.background,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 18,
      paddingVertical: 10,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
      backgroundColor: colors.surface,
    },
    titleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    headerTitle: {
      color: colors.textPrimary,
      fontSize: 18,
      fontWeight: '700',
    },
    headerCount: {
      color: colors.textSecondary,
      fontSize: 13,
    },
    headerRightActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
    },
    clearBtn: {
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 6,
      backgroundColor: colors.errorLight,
    },
    clearBtnText: {
      color: colors.error,
      fontSize: 13,
      fontWeight: '600',
    },
    closeBtn: {
      padding: 2,
    },
    listContent: {
      paddingHorizontal: 16,
      paddingVertical: 12,
      gap: 10,
    },
    historyCard: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surface,
      borderRadius: 12,
      padding: 10,
      borderWidth: 1,
      borderColor: colors.border,
    },
    posterBox: {
      width: 60,
      height: 84,
      borderRadius: 8,
      overflow: 'hidden',
      backgroundColor: colors.surfaceSub,
      position: 'relative',
      marginRight: 12,
    },
    posterImage: {
      width: '100%',
      height: '100%',
    },
    posterPlaceholder: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    progressBarBg: {
      position: 'absolute',
      bottom: 0,
      left: 0,
      right: 0,
      height: 3,
      backgroundColor: 'rgba(0, 0, 0, 0.25)',
    },
    progressBarFill: {
      height: '100%',
      backgroundColor: colors.primary,
    },
    infoCol: {
      flex: 1,
      justifyContent: 'center',
    },
    itemTitle: {
      color: colors.textPrimary,
      fontSize: 15,
      fontWeight: '600',
      marginBottom: 4,
    },
    itemSubtitle: {
      color: colors.textSecondary,
      fontSize: 12,
      marginBottom: 6,
    },
    metaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 2,
    },
    statusBadge: {
      backgroundColor: colors.primaryLight,
      paddingHorizontal: 7,
      paddingVertical: 2.5,
      borderRadius: 5,
    },
    statusBadgeFinished: {
      backgroundColor: colors.successLight,
    },
    statusBadgeText: {
      color: colors.primary,
      fontSize: 11,
      fontWeight: '600',
    },
    statusBadgeTextFinished: {
      color: colors.success,
    },
    timestampText: {
      color: colors.textMuted,
      fontSize: 11,
      marginRight: 8,
    },
    deleteBtn: {
      padding: 6,
    },
    actionCol: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      marginLeft: 4,
    },
    quickPlayBtn: {
      padding: 6,
    },
    analyticsBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-around',
      backgroundColor: colors.surface,
      marginHorizontal: 16,
      marginTop: 8,
      marginBottom: 6,
      borderRadius: 12,
      paddingVertical: 7,
      paddingHorizontal: 8,
      borderWidth: 1,
      borderColor: colors.border,
    },
    analyticsTile: {
      alignItems: 'center',
      flex: 1,
    },
    analyticsVal: {
      color: colors.textPrimary,
      fontSize: 16,
      fontWeight: '700',
      marginBottom: 2,
    },
    analyticsLbl: {
      color: colors.textSecondary,
      fontSize: 11,
    },
    analyticsDivider: {
      width: 1,
      height: 24,
      backgroundColor: colors.border,
    },
    searchContainer: {
      paddingHorizontal: 16,
      marginBottom: 8,
    },
    searchInputRow: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surfaceSub,
      borderRadius: 10,
      paddingHorizontal: 10,
      paddingVertical: 7,
      gap: 8,
      borderWidth: 1,
      borderColor: colors.border,
    },
    searchInput: {
      flex: 1,
      color: colors.textPrimary,
      fontSize: 13,
      padding: 0,
    },
    filterRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 16,
      gap: 6,
      marginBottom: 10,
      flexWrap: 'wrap',
    },
    filterChip: {
      paddingHorizontal: 9,
      paddingVertical: 5,
      borderRadius: 8,
      backgroundColor: colors.surfaceSub,
      borderWidth: 1,
      borderColor: colors.border,
    },
    filterChipActive: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    filterChipText: {
      color: colors.textSecondary,
      fontSize: 11.5,
      fontWeight: '500',
    },
    filterChipTextActive: {
      color: '#FFFFFF',
      fontWeight: '700',
    },
    resetFilterBtn: {
      marginTop: 16,
      backgroundColor: colors.primaryLight,
      borderRadius: 8,
      paddingHorizontal: 16,
      paddingVertical: 8,
    },
    resetFilterBtnText: {
      color: colors.primary,
      fontSize: 13,
      fontWeight: '600',
    },
    emptyContainer: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 32,
    },
    emptyIconBox: {
      width: 80,
      height: 80,
      borderRadius: 40,
      backgroundColor: colors.surfaceSub,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 16,
    },
    emptyTitle: {
      color: colors.textPrimary,
      fontSize: 17,
      fontWeight: '700',
      marginBottom: 8,
    },
  });
