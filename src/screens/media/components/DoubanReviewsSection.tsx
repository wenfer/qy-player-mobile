import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { DoubanMovieInfo } from '../../../services/sync/douban-service';
import { ThemeColors, useAppTheme } from '../../../theme';

export interface DoubanReviewsSectionProps {
  doubanInfo: DoubanMovieInfo;
}

export const DoubanReviewsSection: React.FC<DoubanReviewsSectionProps> = ({
  doubanInfo,
}) => {
  const { colors, isDark } = useAppTheme();
  const styles = React.useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  return (
    <View style={styles.doubanSection}>
      <View style={styles.doubanHeaderRow}>
        <View style={styles.doubanTitleGroup}>
          <View style={styles.doubanIconBox}>
            <Text style={styles.doubanIconText}>豆</Text>
          </View>
          <Text style={styles.sectionHeader}>豆瓣短评</Text>
        </View>
      </View>

      {doubanInfo.quote ? (
        <View style={styles.doubanQuoteBox}>
          <MaterialCommunityIcons name="format-quote-open" size={16} color={colors.textMuted} />
          <Text style={styles.doubanQuoteText}>{doubanInfo.quote}</Text>
        </View>
      ) : null}

      {doubanInfo.comments.map((comment) => (
        <View key={comment.id} style={styles.doubanCommentCard}>
          <View style={styles.doubanCommentTop}>
            <Text style={styles.doubanAuthorName}>{comment.author}</Text>
            <View style={styles.doubanStarRow}>
              {[1, 2, 3, 4, 5].map((star) => (
                <MaterialCommunityIcons
                  key={star}
                  name={star <= comment.rating ? 'star' : 'star-outline'}
                  size={12}
                  color={star <= comment.rating ? colors.gold : colors.textMuted}
                />
              ))}
            </View>
          </View>
          <Text style={styles.doubanCommentContent}>{comment.content}</Text>
          {comment.usefulCount > 0 && (
            <View style={styles.doubanUsefulRow}>
              <MaterialCommunityIcons name="thumb-up-outline" size={12} color={colors.textMuted} />
              <Text style={styles.doubanUsefulText}>{comment.usefulCount} 人认为有用</Text>
            </View>
          )}
        </View>
      ))}
    </View>
  );
};

const createStyles = (colors: ThemeColors, isDark: boolean) => {
  const glassSurface = isDark ? 'rgba(22, 27, 36, 0.72)' : 'rgba(255, 255, 255, 0.78)';
  const glassBorder = isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.07)';

  return StyleSheet.create({
    sectionHeader: {
      color: colors.textPrimary,
      fontSize: 16,
      fontWeight: '700',
      marginBottom: 8,
    },
    doubanSection: {
      marginTop: 26,
      marginBottom: 8,
    },
    doubanHeaderRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 12,
    },
    doubanTitleGroup: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    doubanIconBox: {
      width: 20,
      height: 20,
      borderRadius: 4,
      backgroundColor: '#00B51D',
      alignItems: 'center',
      justifyContent: 'center',
    },
    doubanIconText: {
      color: '#FFFFFF',
      fontSize: 12,
      fontWeight: '800',
    },
    doubanQuoteBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: glassSurface,
      borderWidth: 1,
      borderColor: glassBorder,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 10,
      marginBottom: 12,
    },
    doubanQuoteText: {
      color: colors.textSecondary,
      fontSize: 13,
      fontStyle: 'italic',
      flex: 1,
    },
    doubanCommentCard: {
      backgroundColor: glassSurface,
      borderRadius: 10,
      padding: 12,
      marginBottom: 10,
      borderWidth: 1,
      borderColor: glassBorder,
    },
    doubanCommentTop: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 6,
    },
    doubanAuthorName: {
      color: colors.textPrimary,
      fontSize: 13,
      fontWeight: '600',
    },
    doubanStarRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 2,
    },
    doubanCommentContent: {
      color: colors.textSecondary,
      fontSize: 13,
      lineHeight: 18,
      marginBottom: 6,
    },
    doubanUsefulRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    doubanUsefulText: {
      color: colors.textMuted,
      fontSize: 11,
    },
  });
};
