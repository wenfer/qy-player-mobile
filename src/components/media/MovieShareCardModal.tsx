import React, { useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ScrollView,
  Share,
} from 'react-native';
import { Image } from 'expo-image';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { JellyfinItem } from '../../services/api/jellyfin-client';
import { DoubanMovieInfo } from '../../services/sync/douban-service';
import { clientManager } from '../../services/api/client-manager';
import { extractMediaSpecs } from '../../services/playback/media-spec-helper';
import { formatABTime } from '../../services/playback/ab-repeat-helper';
import { useToast } from '../common/Toast';
import { ThemeColors, useAppTheme } from '../../theme';

export interface MovieShareCardModalProps {
  visible: boolean;
  item: JellyfinItem | null;
  doubanInfo?: DoubanMovieInfo | null;
  currentPositionSeconds?: number;
  onClose: () => void;
}

export const MovieShareCardModal: React.FC<MovieShareCardModalProps> = ({
  visible,
  item,
  doubanInfo,
  currentPositionSeconds,
  onClose,
}) => {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { showSuccess, showError } = useToast();
  if (!visible || !item) return null;

  const client = clientManager.getActiveClient();
  const backdropUrl = client ? client.getImageUrl(item.Id, 'Backdrop', 800) : undefined;
  const posterUrl = client ? client.getImageUrl(item.Id, 'Primary', 400) : undefined;
  const specs = extractMediaSpecs(item);

  const displayQuote =
    doubanInfo?.quote ||
    (item.Overview ? item.Overview.slice(0, 80) + '...' : '每一帧画面，都值得被珍藏与回味。');

  const handleShare = async () => {
    try {
      const title = item.SeriesName ? `${item.SeriesName} - ${item.Name}` : item.Name;
      const year = item.ProductionYear ? ` (${item.ProductionYear})` : '';
      const rating = doubanInfo?.rating ? ` · 豆瓣 ${doubanInfo.rating.toFixed(1)}分` : '';
      const quoteText = displayQuote ? `\n\n“${displayQuote}”` : '';
      const message = `🎬 《${title}》${year}${rating}${quoteText}\n\n— 来自 QY Player`;

      await Share.share({
        message,
        title: `分享《${title}》`,
      });
      showSuccess('分享内容已生成');
    } catch {
      showError('分享操作取消或失败');
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={onClose} />

        <View style={styles.modalContent}>
          {/* Header */}
          <View style={styles.headerRow}>
            <View style={styles.headerTitleGroup}>
              <MaterialCommunityIcons name="card-text-outline" size={20} color={colors.primary} />
              <Text style={styles.headerTitle}>影视剧照台词卡片</Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              style={styles.closeBtn}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <MaterialCommunityIcons name="close" size={20} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
            {/* The Cinema Card */}
            <View style={styles.cardContainer}>
              {/* Backdrop / Poster Visual */}
              <View style={styles.imageContainer}>
                {backdropUrl || posterUrl ? (
                  <Image
                    source={{ uri: backdropUrl || posterUrl }}
                    style={styles.backdropImage}
                    contentFit="cover"
                    transition={250}
                  />
                ) : (
                  <View style={styles.placeholderImage}>
                    <MaterialCommunityIcons name="movie-roll" size={48} color="#4B5563" />
                  </View>
                )}

                {/* Floating Ratings Chip */}
                {doubanInfo && doubanInfo.rating > 0 && (
                  <View style={styles.doubanBadge}>
                    <Text style={styles.doubanBadgeLogo}>豆</Text>
                    <Text style={styles.doubanBadgeText}>{doubanInfo.rating.toFixed(1)}</Text>
                  </View>
                )}

                {/* Frame Timestamp if available */}
                {typeof currentPositionSeconds === 'number' && currentPositionSeconds > 0 && (
                  <View style={styles.timestampBadge}>
                    <MaterialCommunityIcons name="clock-outline" size={11} color="#E5E7EB" />
                    <Text style={styles.timestampText}>
                      {formatABTime(currentPositionSeconds)} 画面
                    </Text>
                  </View>
                )}
              </View>

              {/* Card Body */}
              <View style={styles.cardBody}>
                {/* Quote Box */}
                <View style={styles.quoteBox}>
                  <MaterialCommunityIcons name="format-quote-open" size={16} color={colors.primary} />
                  <Text style={styles.quoteText}>{displayQuote}</Text>
                </View>

                {/* Movie Title & Info */}
                <Text style={styles.movieTitle} numberOfLines={2}>
                  {item.SeriesName ? `${item.SeriesName} · ${item.Name}` : item.Name}
                </Text>

                <View style={styles.metaRow}>
                  {item.ProductionYear && (
                    <Text style={styles.metaText}>{item.ProductionYear}年</Text>
                  )}
                  {item.Genres && item.Genres.length > 0 && (
                    <Text style={styles.metaText}>· {item.Genres.slice(0, 2).join(' / ')}</Text>
                  )}
                </View>

                {/* Specs Tags */}
                <View style={styles.specsRow}>
                  {specs.resolution && (
                    <View style={styles.specTag}>
                      <Text style={styles.specTagText}>{specs.resolution}</Text>
                    </View>
                  )}
                  {specs.hdr && (
                    <View style={[styles.specTag, styles.hdrTag]}>
                      <Text style={[styles.specTagText, styles.hdrTagText]}>{specs.hdr}</Text>
                    </View>
                  )}
                  {specs.audioCodec && (
                    <View style={styles.specTag}>
                      <Text style={styles.specTagText}>{specs.audioCodec}</Text>
                    </View>
                  )}
                </View>

                {/* Card Footer */}
                <View style={styles.cardFooter}>
                  <View style={styles.footerBrand}>
                    <MaterialCommunityIcons name="play-circle-outline" size={14} color={colors.primary} />
                    <Text style={styles.footerBrandText}>QY Player</Text>
                  </View>
                </View>
              </View>
            </View>

            {/* Actions */}
            <View style={styles.actionBtnRow}>
              <TouchableOpacity style={styles.shareBtn} onPress={handleShare} activeOpacity={0.8}>
                <MaterialCommunityIcons name="share-variant" size={18} color="#FFFFFF" />
                <Text style={styles.shareBtnText}>分享卡片</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalContent: {
    width: '100%',
    maxWidth: 420,
    maxHeight: '90%',
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  headerTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerTitle: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
  },
  closeBtn: {
    padding: 4,
  },
  scrollContent: {
    padding: 16,
  },
  cardContainer: {
    backgroundColor: '#0F1219',
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.4,
    shadowRadius: 12,
  },
  imageContainer: {
    width: '100%',
    aspectRatio: 16 / 9,
    backgroundColor: '#000000',
    position: 'relative',
  },
  backdropImage: {
    width: '100%',
    height: '100%',
  },
  placeholderImage: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#1F2937',
  },
  doubanBadge: {
    position: 'absolute',
    top: 10,
    right: 10,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 181, 29, 0.85)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
    gap: 4,
  },
  doubanBadgeLogo: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
  doubanBadgeText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  timestampBadge: {
    position: 'absolute',
    bottom: 8,
    right: 8,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    gap: 4,
  },
  timestampText: {
    color: '#E5E7EB',
    fontSize: 10,
    fontWeight: '500',
  },
  cardBody: {
    padding: 16,
  },
  quoteBox: {
    flexDirection: 'row',
    gap: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderLeftWidth: 3,
    borderLeftColor: colors.primary,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 4,
    marginBottom: 12,
  },
  quoteText: {
    flex: 1,
    color: '#E5E7EB',
    fontSize: 13,
    fontStyle: 'italic',
    lineHeight: 18,
  },
  movieTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 4,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 10,
  },
  metaText: {
    color: '#9CA3AF',
    fontSize: 12,
  },
  specsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 14,
  },
  specTag: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  specTagText: {
    color: '#D1D5DB',
    fontSize: 10,
    fontWeight: '600',
  },
  hdrTag: {
    backgroundColor: 'rgba(245, 158, 11, 0.2)',
  },
  hdrTagText: {
    color: '#FBBF24',
  },
  cardFooter: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
    paddingTop: 10,
  },
  footerBrand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  footerBrandText: {
    color: '#6B7280',
    fontSize: 11,
    fontWeight: '500',
  },
  actionBtnRow: {
    marginTop: 16,
  },
  shareBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.primary,
    paddingVertical: 12,
    borderRadius: 10,
  },
  shareBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  });
