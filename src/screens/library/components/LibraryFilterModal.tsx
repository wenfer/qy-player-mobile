import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Modal,
  TouchableWithoutFeedback,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { EdgeInsets } from 'react-native-safe-area-context';
import {
  SORT_OPTIONS,
  GENRE_TAGS,
  SortOptionKey,
  STATUS_FILTER_OPTIONS,
  StatusFilterKey,
  YEAR_FILTER_OPTIONS,
  YearRangeKey,
  RATING_FILTER_OPTIONS,
  MinRatingKey,
} from '../../../services/api/library-filter-helper';
import { ThemeColors, useAppTheme } from '../../../theme';

export interface LibraryFilterModalProps {
  visible: boolean;
  insets: EdgeInsets;
  activeFilterCount: number;
  selectedSort: SortOptionKey;
  sortOrder: 'Ascending' | 'Descending';
  selectedStatus: StatusFilterKey;
  selectedYearRange: YearRangeKey;
  selectedMinRating: MinRatingKey;
  selectedGenre: string;
  onResetFilters: () => void;
  onSelectSort: (key: SortOptionKey, defaultOrder: 'Ascending' | 'Descending') => void;
  onToggleSortOrder: () => void;
  onSelectStatus: (status: StatusFilterKey) => void;
  onSelectYearRange: (yearRange: YearRangeKey) => void;
  onSelectMinRating: (minRating: MinRatingKey) => void;
  onSelectGenre: (genre: string) => void;
  onClose: () => void;
}

export const LibraryFilterModal: React.FC<LibraryFilterModalProps> = ({
  visible,
  insets,
  activeFilterCount,
  selectedSort,
  sortOrder,
  selectedStatus,
  selectedYearRange,
  selectedMinRating,
  selectedGenre,
  onResetFilters,
  onSelectSort,
  onToggleSortOrder,
  onSelectStatus,
  onSelectYearRange,
  onSelectMinRating,
  onSelectGenre,
  onClose,
}) => {
  const { colors } = useAppTheme();
  const styles = React.useMemo(() => createStyles(colors), [colors]);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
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
              <View style={styles.filterModalHeader}>
                <Text style={styles.filterModalTitle}>排序与筛选</Text>
                {activeFilterCount > 0 && (
                  <TouchableOpacity
                    onPress={onResetFilters}
                    activeOpacity={0.75}
                  >
                    <Text style={styles.filterModalResetLink}>重置 ({activeFilterCount})</Text>
                  </TouchableOpacity>
                )}
              </View>

              <ScrollView
                showsVerticalScrollIndicator={false}
                style={styles.filterModalScroll}
              >
                {/* 1. Sort */}
                <Text style={styles.filterSectionLabel}>排序方式</Text>
                <View style={styles.filterChipsWrap}>
                  {SORT_OPTIONS.map((opt) => {
                    const isSelected = selectedSort === opt.key;
                    return (
                      <TouchableOpacity
                        key={opt.key}
                        style={[styles.sortPill, isSelected && styles.sortPillActive]}
                        onPress={() => {
                          if (isSelected) {
                            onToggleSortOrder();
                          } else {
                            onSelectSort(opt.key, opt.defaultOrder);
                          }
                        }}
                      >
                        <Text
                          style={[
                            styles.sortPillText,
                            isSelected && styles.sortPillTextActive,
                          ]}
                        >
                          {opt.label}
                        </Text>
                        {isSelected && (
                          <MaterialCommunityIcons
                            name={sortOrder === 'Ascending' ? 'arrow-up' : 'arrow-down'}
                            size={12}
                            color={colors.primary}
                          />
                        )}
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {/* 2. Status */}
                <Text style={styles.filterSectionLabel}>观看状态</Text>
                <View style={styles.filterChipsWrap}>
                  {STATUS_FILTER_OPTIONS.map((statusOpt) => {
                    const isSelected = selectedStatus === statusOpt.key;
                    return (
                      <TouchableOpacity
                        key={statusOpt.key}
                        style={[styles.statusPill, isSelected && styles.statusPillActive]}
                        onPress={() => onSelectStatus(statusOpt.key)}
                      >
                        <Text
                          style={[
                            styles.statusPillText,
                            isSelected && styles.statusPillTextActive,
                          ]}
                        >
                          {statusOpt.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {/* 3. Year */}
                <Text style={styles.filterSectionLabel}>上映年代</Text>
                <View style={styles.filterChipsWrap}>
                  {YEAR_FILTER_OPTIONS.map((yOpt) => {
                    const isSelected = selectedYearRange === yOpt.key;
                    return (
                      <TouchableOpacity
                        key={yOpt.key}
                        style={[styles.advChip, isSelected && styles.advChipActive]}
                        onPress={() => onSelectYearRange(yOpt.key)}
                      >
                        <Text
                          style={[
                            styles.advChipText,
                            isSelected && styles.advChipTextActive,
                          ]}
                        >
                          {yOpt.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {/* 4. Min Rating */}
                <Text style={styles.filterSectionLabel}>评分要求</Text>
                <View style={styles.filterChipsWrap}>
                  {RATING_FILTER_OPTIONS.map((rOpt) => {
                    const isSelected = selectedMinRating === rOpt.key;
                    return (
                      <TouchableOpacity
                        key={rOpt.key}
                        style={[
                          styles.advChip,
                          isSelected && styles.advChipRatingActive,
                        ]}
                        onPress={() => onSelectMinRating(rOpt.key)}
                      >
                        {rOpt.minRating !== undefined && (
                          <MaterialCommunityIcons
                            name="star"
                            size={11}
                            color={isSelected ? '#FFFFFF' : '#F59E0B'}
                            style={{ marginRight: 3 }}
                          />
                        )}
                        <Text
                          style={[
                            styles.advChipText,
                            isSelected && styles.advChipTextActive,
                          ]}
                        >
                          {rOpt.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {/* 5. Genre */}
                <Text style={styles.filterSectionLabel}>影片类型</Text>
                <View style={styles.filterChipsWrap}>
                  {GENRE_TAGS.map((genre) => {
                    const isSelected = selectedGenre === genre;
                    return (
                      <TouchableOpacity
                        key={genre}
                        style={[styles.genrePill, isSelected && styles.genrePillActive]}
                        onPress={() => onSelectGenre(genre)}
                      >
                        <Text
                          style={[
                            styles.genrePillText,
                            isSelected && styles.genrePillTextActive,
                          ]}
                        >
                          {genre}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </ScrollView>

              <TouchableOpacity
                style={styles.filterModalDoneBtn}
                onPress={onClose}
                activeOpacity={0.85}
              >
                <Text style={styles.filterModalDoneText}>完成</Text>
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
    filterModalHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 8,
    },
    filterModalTitle: {
      color: colors.textPrimary,
      fontSize: 17,
      fontWeight: '700',
    },
    filterModalResetLink: {
      color: colors.error,
      fontSize: 13,
      fontWeight: '600',
    },
    filterModalScroll: {
      marginBottom: 12,
    },
    filterSectionLabel: {
      color: colors.textSecondary,
      fontSize: 12,
      fontWeight: '600',
      marginTop: 12,
      marginBottom: 8,
    },
    filterChipsWrap: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
    },
    filterModalDoneBtn: {
      backgroundColor: colors.primary,
      borderRadius: 12,
      paddingVertical: 12,
      alignItems: 'center',
      justifyContent: 'center',
    },
    filterModalDoneText: {
      color: '#FFFFFF',
      fontSize: 15,
      fontWeight: '700',
    },
    sortPill: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 8,
      backgroundColor: 'rgba(118, 118, 128, 0.1)',
      gap: 4,
    },
    sortPillActive: {
      backgroundColor: colors.primaryLight,
    },
    sortPillText: {
      color: colors.textSecondary,
      fontSize: 12,
      fontWeight: '500',
    },
    sortPillTextActive: {
      color: colors.primary,
      fontWeight: '600',
    },
    advChip: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 8,
      backgroundColor: 'rgba(118, 118, 128, 0.1)',
    },
    advChipActive: {
      backgroundColor: colors.primary,
    },
    advChipRatingActive: {
      backgroundColor: '#D97706',
    },
    advChipText: {
      color: colors.textSecondary,
      fontSize: 12,
      fontWeight: '500',
    },
    advChipTextActive: {
      color: '#FFFFFF',
      fontWeight: '600',
    },
    statusPill: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 8,
      backgroundColor: 'rgba(118, 118, 128, 0.1)',
    },
    statusPillActive: {
      backgroundColor: colors.primaryLight,
    },
    statusPillText: {
      color: colors.textSecondary,
      fontSize: 12,
      fontWeight: '500',
    },
    statusPillTextActive: {
      color: colors.primary,
      fontWeight: '600',
    },
    genrePill: {
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 8,
      backgroundColor: 'rgba(118, 118, 128, 0.1)',
    },
    genrePillActive: {
      backgroundColor: colors.primary,
    },
    genrePillText: {
      color: colors.textSecondary,
      fontSize: 12,
    },
    genrePillTextActive: {
      color: '#FFFFFF',
      fontWeight: '600',
    },
  });
