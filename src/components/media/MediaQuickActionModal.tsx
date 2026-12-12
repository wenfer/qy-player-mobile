import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  TouchableWithoutFeedback,
  Platform,
} from 'react-native';
import { Image } from 'expo-image';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { JellyfinItem } from '../../services/api/jellyfin-client';
import { clientManager } from '../../services/api/client-manager';
import { getCurrentThemeColors, ThemeColors } from '../../theme';

export interface MediaQuickActionModalProps {
  visible: boolean;
  item: JellyfinItem | null;
  onClose: () => void;
  onPlay: (item: JellyfinItem) => void;
  onViewDetail?: (item: JellyfinItem) => void;
  onTogglePlayed?: (item: JellyfinItem) => void;
  onToggleFavorite?: (item: JellyfinItem) => void;
  onDownload?: (item: JellyfinItem) => void;
  onAddToPlaylist?: (item: JellyfinItem) => void;
  onClearProgress?: (item: JellyfinItem) => void;
}

const quickActionStylesCache = new WeakMap<ThemeColors, ReturnType<typeof createStyles>>();

function getQuickActionStyles(themeColors: ThemeColors) {
  let cached = quickActionStylesCache.get(themeColors);
  if (!cached) {
    cached = createStyles(themeColors);
    quickActionStylesCache.set(themeColors, cached);
  }
  return cached;
}

export const MediaQuickActionModal: React.FC<MediaQuickActionModalProps> = ({
  visible,
  item,
  onClose,
  onPlay,
  onViewDetail,
  onTogglePlayed,
  onToggleFavorite,
  onDownload,
  onAddToPlaylist,
  onClearProgress,
}) => {
  const colors = getCurrentThemeColors();
  const styles = getQuickActionStyles(colors);

  if (!visible || !item) {
    return null;
  }

  const client = clientManager.getActiveClient();
  const posterUrl = client && item.Id
    ? client.getImageUrl(item.Id, 'Primary', 300)
    : undefined;

  const isPlayed = Boolean(item.UserData?.Played);
  const isFavorite = Boolean(item.UserData?.IsFavorite);

  const displayTitle = item.SeriesName ? `${item.SeriesName} - ${item.Name}` : item.Name;
  const itemTypeLabel =
    item.Type === 'Movie'
      ? '电影'
      : item.Type === 'Series'
      ? '剧集'
      : item.Type === 'Episode'
      ? '单集'
      : item.Type === 'BoxSet'
      ? '合集'
      : '影视';

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <TouchableWithoutFeedback onPress={onClose}>
        <View style={styles.overlay}>
          <TouchableWithoutFeedback>
            <View style={styles.sheetContainer}>
              {/* Top Handle Bar */}
              <View style={styles.dragHandle} />

              {/* Media Info Header */}
              <View style={styles.headerRow}>
                <View style={styles.posterBox}>
                  {posterUrl ? (
                    <Image
                      source={{ uri: posterUrl }}
                      style={styles.posterImage}
                      contentFit="cover"
                      cachePolicy="memory-disk"
                    />
                  ) : (
                    <View style={styles.posterPlaceholder}>
                      <MaterialCommunityIcons name="filmstrip" size={24} color={colors.textMuted} />
                    </View>
                  )}
                </View>

                <View style={styles.metaBox}>
                  <Text style={styles.itemTitle} numberOfLines={2}>
                    {displayTitle}
                  </Text>
                  <View style={styles.badgesRow}>
                    <View style={styles.typeBadge}>
                      <Text style={styles.typeBadgeText}>{itemTypeLabel}</Text>
                    </View>
                    {item.ProductionYear ? (
                      <Text style={styles.metaSubText}>{item.ProductionYear} 年</Text>
                    ) : null}
                    {item.CommunityRating && item.CommunityRating > 0 ? (
                      <View style={styles.ratingBadge}>
                        <MaterialCommunityIcons name="star" size={12} color="#F59E0B" />
                        <Text style={styles.ratingBadgeText}>
                          {item.CommunityRating.toFixed(1)}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                </View>
              </View>

              {/* Divider */}
              <View style={styles.divider} />

              {/* Action Rows */}
              <View style={styles.actionsList}>
                {/* 1. Play Immediately */}
                <TouchableOpacity
                  style={styles.actionBtn}
                  onPress={() => {
                    onClose();
                    onPlay(item);
                  }}
                  activeOpacity={0.7}
                >
                  <View style={[styles.actionIconBox, styles.actionIconPlay]}>
                    <MaterialCommunityIcons name="play" size={20} color="#FFFFFF" />
                  </View>
                  <View style={styles.actionTextBox}>
                    <Text style={styles.actionTitle}>
                      {item.UserData?.PlaybackPositionTicks && item.UserData.PlaybackPositionTicks > 0
                        ? '继续播放'
                        : '立即播放'}
                    </Text>
                  </View>
                  <MaterialCommunityIcons name="chevron-right" size={18} color={colors.textMuted} />
                </TouchableOpacity>

                {/* 2. View Details */}
                {onViewDetail ? (
                  <TouchableOpacity
                    style={styles.actionBtn}
                    onPress={() => {
                      onClose();
                      onViewDetail(item);
                    }}
                    activeOpacity={0.7}
                  >
                    <View style={[styles.actionIconBox, styles.actionIconDetail]}>
                      <MaterialCommunityIcons name="information-variant" size={18} color={colors.primary} />
                    </View>
                    <View style={styles.actionTextBox}>
                      <Text style={styles.actionTitle}>查看详情</Text>
                    </View>
                    <MaterialCommunityIcons name="chevron-right" size={18} color={colors.textMuted} />
                  </TouchableOpacity>
                ) : null}

                {/* 3. Toggle Played */}
                {onTogglePlayed ? (
                  <TouchableOpacity
                    style={styles.actionBtn}
                    onPress={() => {
                      onClose();
                      onTogglePlayed(item);
                    }}
                    activeOpacity={0.7}
                  >
                    <View
                      style={[
                        styles.actionIconBox,
                        isPlayed ? styles.actionIconWatched : styles.actionIconUnwatched,
                      ]}
                    >
                      <MaterialCommunityIcons
                        name={isPlayed ? 'check-circle' : 'check-circle-outline'}
                        size={18}
                        color={isPlayed ? '#10B981' : colors.textSecondary}
                      />
                    </View>
                    <View style={styles.actionTextBox}>
                      <Text style={styles.actionTitle}>
                        {isPlayed ? '标记为未看' : '标记为已看'}
                      </Text>
                    </View>
                    {isPlayed ? (
                      <View style={styles.statusPillWatched}>
                        <Text style={styles.statusPillWatchedText}>已看完</Text>
                      </View>
                    ) : null}
                  </TouchableOpacity>
                ) : null}

                {/* 4. Toggle Favorite */}
                {onToggleFavorite ? (
                  <TouchableOpacity
                    style={styles.actionBtn}
                    onPress={() => {
                      onClose();
                      onToggleFavorite(item);
                    }}
                    activeOpacity={0.7}
                  >
                    <View
                      style={[
                        styles.actionIconBox,
                        isFavorite ? styles.actionIconFavorite : styles.actionIconNotFavorite,
                      ]}
                    >
                      <MaterialCommunityIcons
                        name={isFavorite ? 'heart' : 'heart-outline'}
                        size={18}
                        color={isFavorite ? '#EF4444' : colors.textSecondary}
                      />
                    </View>
                    <View style={styles.actionTextBox}>
                      <Text style={styles.actionTitle}>
                        {isFavorite ? '取消收藏' : '加入收藏'}
                      </Text>
                    </View>
                    {isFavorite ? (
                      <View style={styles.statusPillFav}>
                        <Text style={styles.statusPillFavText}>已收藏</Text>
                      </View>
                    ) : null}
                  </TouchableOpacity>
                ) : null}

                {/* 5. Offline Download */}
                {onDownload ? (
                  <TouchableOpacity
                    style={styles.actionBtn}
                    onPress={() => {
                      onClose();
                      onDownload(item);
                    }}
                    activeOpacity={0.7}
                  >
                    <View style={[styles.actionIconBox, styles.actionIconDownload]}>
                      <MaterialCommunityIcons name="cloud-download-outline" size={18} color={colors.primary} />
                    </View>
                    <View style={styles.actionTextBox}>
                      <Text style={styles.actionTitle}>离线下载</Text>
                    </View>
                    <MaterialCommunityIcons name="chevron-right" size={18} color={colors.textMuted} />
                  </TouchableOpacity>
                ) : null}

                {/* 6. Add to Playlist */}
                {onAddToPlaylist ? (
                  <TouchableOpacity
                    style={styles.actionBtn}
                    onPress={() => {
                      onClose();
                      onAddToPlaylist(item);
                    }}
                    activeOpacity={0.7}
                  >
                    <View style={[styles.actionIconBox, styles.actionIconPlaylist]}>
                      <MaterialCommunityIcons name="playlist-plus" size={18} color="#8B5CF6" />
                    </View>
                    <View style={styles.actionTextBox}>
                      <Text style={styles.actionTitle}>加入片单</Text>
                    </View>
                    <MaterialCommunityIcons name="chevron-right" size={18} color={colors.textMuted} />
                  </TouchableOpacity>
                ) : null}

                {/* 7. Clear Playback Progress (for Continue Watching) */}
                {onClearProgress &&
                item.UserData?.PlaybackPositionTicks &&
                item.UserData.PlaybackPositionTicks > 0 ? (
                  <TouchableOpacity
                    style={styles.actionBtn}
                    onPress={() => {
                      onClose();
                      onClearProgress(item);
                    }}
                    activeOpacity={0.7}
                  >
                    <View style={[styles.actionIconBox, styles.actionIconFavorite]}>
                      <MaterialCommunityIcons name="playlist-remove" size={18} color={colors.error} />
                    </View>
                    <View style={styles.actionTextBox}>
                      <Text style={[styles.actionTitle, { color: colors.error }]}>
                        从继续观看移除
                      </Text>
                    </View>
                    <MaterialCommunityIcons name="chevron-right" size={18} color={colors.textMuted} />
                  </TouchableOpacity>
                ) : null}
              </View>

              {/* Cancel Button */}
              <TouchableOpacity
                style={styles.cancelButton}
                onPress={onClose}
                activeOpacity={0.8}
              >
                <Text style={styles.cancelButtonText}>取消</Text>
              </TouchableOpacity>
            </View>
          </TouchableWithoutFeedback>
        </View>
      </TouchableWithoutFeedback>
    </Modal>
  );
};

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    justifyContent: 'flex-end',
  },
  sheetContainer: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 10,
    paddingBottom: Platform.OS === 'ios' ? 34 : 24,
    paddingHorizontal: 20,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: -6 },
    shadowOpacity: 0.15,
    shadowRadius: 18,
    elevation: 20,
  },
  dragHandle: {
    width: 36,
    height: 4,
    backgroundColor: 'rgba(142, 142, 147, 0.35)',
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 14,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: 14,
  },
  posterBox: {
    width: 52,
    height: 76,
    borderRadius: 8,
    overflow: 'hidden',
    backgroundColor: colors.surfaceSub,
    marginRight: 14,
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
  metaBox: {
    flex: 1,
  },
  itemTitle: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
    lineHeight: 22,
    marginBottom: 6,
  },
  badgesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  typeBadge: {
    backgroundColor: 'rgba(0, 113, 227, 0.1)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  typeBadgeText: {
    color: colors.primary,
    fontSize: 11,
    fontWeight: '600',
  },
  metaSubText: {
    color: colors.textSecondary,
    fontSize: 12,
  },
  ratingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(245, 158, 11, 0.12)',
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 4,
    gap: 2,
  },
  ratingBadgeText: {
    color: '#D97706',
    fontSize: 11,
    fontWeight: '700',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
    marginBottom: 8,
  },
  actionsList: {
    paddingVertical: 4,
    gap: 4,
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderRadius: 12,
  },
  actionIconBox: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  actionIconPlay: {
    backgroundColor: colors.primary,
  },
  actionIconDetail: {
    backgroundColor: 'rgba(0, 113, 227, 0.1)',
  },
  actionIconWatched: {
    backgroundColor: 'rgba(16, 185, 129, 0.12)',
  },
  actionIconUnwatched: {
    backgroundColor: colors.surfaceSub,
  },
  actionIconFavorite: {
    backgroundColor: 'rgba(239, 68, 68, 0.12)',
  },
  actionIconNotFavorite: {
    backgroundColor: colors.surfaceSub,
  },
  actionIconDownload: {
    backgroundColor: 'rgba(0, 113, 227, 0.1)',
  },
  actionIconPlaylist: {
    backgroundColor: 'rgba(139, 92, 246, 0.12)',
  },
  actionTextBox: {
    flex: 1,
  },
  actionTitle: {
    color: colors.textPrimary,
    fontSize: 15,
    fontWeight: '600',
  },
  statusPillWatched: {
    backgroundColor: 'rgba(16, 185, 129, 0.15)',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
    marginRight: 6,
  },
  statusPillWatchedText: {
    color: '#10B981',
    fontSize: 11,
    fontWeight: '600',
  },
  statusPillFav: {
    backgroundColor: 'rgba(239, 68, 68, 0.15)',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
    marginRight: 6,
  },
  statusPillFavText: {
    color: '#EF4444',
    fontSize: 11,
    fontWeight: '600',
  },
  cancelButton: {
    marginTop: 10,
    backgroundColor: colors.surfaceSub,
    paddingVertical: 13,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelButtonText: {
    color: colors.textPrimary,
    fontSize: 15,
    fontWeight: '600',
  },
});
