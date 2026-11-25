import React, { useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Modal,
  FlatList,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { ThemeColors, useAppTheme } from '../../theme';
import {
  useDownloadStore,
  DownloadItem,
  formatBytes,
} from '../../services/storage/download-store';

export interface DownloadCenterModalProps {
  visible: boolean;
  onClose: () => void;
  onPlayOffline?: (item: DownloadItem) => void;
}

export const DownloadCenterModal: React.FC<DownloadCenterModalProps> = ({
  visible,
  onClose,
  onPlayOffline,
}) => {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [activeTab, setActiveTab] = useState<'downloading' | 'completed'>('completed');

  const {
    items,
    pauseDownload,
    resumeDownload,
    removeDownload,
    clearAllCompleted,
    getTotalDownloadedBytes,
    pauseAll,
    resumeAll,
    retryFailed,
    retryAllFailed,
    moveQueueItem,
  } = useDownloadStore();

  const downloadingItems = items.filter(
    (i) => i.status === 'downloading' || i.status === 'paused' || i.status === 'failed'
  );
  const completedItems = items.filter((i) => i.status === 'completed');

  const hasDownloading = downloadingItems.some((i) => i.status === 'downloading');
  const hasPaused = downloadingItems.some((i) => i.status === 'paused');
  const failedCount = downloadingItems.filter((i) => i.status === 'failed').length;

  const totalUsedBytes = getTotalDownloadedBytes();

  const handleClearAll = () => {
    Alert.alert(
      '清空已完成缓存',
      '确定要删除所有已下载的本地离线视频吗？此操作不可逆。',
      [
        { text: '取消', style: 'cancel' },
        {
          text: '确定清空',
          style: 'destructive',
          onPress: () => clearAllCompleted(),
        },
      ]
    );
  };

  const handleRemoveItem = (item: DownloadItem) => {
    Alert.alert(
      '删除离线视频',
      `确定要删除「${item.title}」的本地缓存吗？`,
      [
        { text: '取消', style: 'cancel' },
        {
          text: '删除',
          style: 'destructive',
          onPress: () => removeDownload(item.id),
        },
      ]
    );
  };

  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerTitleRow}>
            <View style={styles.headerIconTile}>
              <MaterialCommunityIcons name="download-circle" size={22} color={colors.primary} />
            </View>
            <View>
              <Text style={styles.headerTitle}>离线缓存中心</Text>
              <Text style={styles.headerSubtitle}>
                已占用存储空间: {formatBytes(totalUsedBytes)}
              </Text>
            </View>
          </View>

          <TouchableOpacity
            style={styles.closeBtn}
            onPress={onClose}
            activeOpacity={0.75}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <MaterialCommunityIcons name="close" size={22} color={colors.textPrimary} />
          </TouchableOpacity>
        </View>

        {/* Tab Segment */}
        <View style={styles.tabBar}>
          <TouchableOpacity
            style={[styles.tabBtn, activeTab === 'completed' && styles.tabBtnActive]}
            onPress={() => setActiveTab('completed')}
            activeOpacity={0.7}
          >
            <Text style={[styles.tabBtnText, activeTab === 'completed' && styles.tabBtnTextActive]}>
              已完成
            </Text>
            {completedItems.length > 0 && (
              <View style={[styles.tabBadge, activeTab === 'completed' && styles.tabBadgeActive]}>
                <Text style={[styles.tabBadgeText, activeTab === 'completed' && styles.tabBadgeTextActive]}>
                  {completedItems.length}
                </Text>
              </View>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.tabBtn, activeTab === 'downloading' && styles.tabBtnActive]}
            onPress={() => setActiveTab('downloading')}
            activeOpacity={0.7}
          >
            <Text style={[styles.tabBtnText, activeTab === 'downloading' && styles.tabBtnTextActive]}>
              下载中
            </Text>
            {downloadingItems.length > 0 && (
              <View style={[styles.tabBadge, activeTab === 'downloading' && styles.tabBadgeActive]}>
                <Text style={[styles.tabBadgeText, activeTab === 'downloading' && styles.tabBadgeTextActive]}>
                  {downloadingItems.length}
                </Text>
              </View>
            )}
          </TouchableOpacity>
        </View>

        {/* Content */}
        {activeTab === 'completed' ? (
          <View style={styles.content}>
            {completedItems.length > 0 && (
              <View style={styles.listHeaderRow}>
                <Text style={styles.listSectionTitle}>已下载 ({completedItems.length})</Text>
                <TouchableOpacity
                  style={styles.clearAllBtn}
                  onPress={handleClearAll}
                  activeOpacity={0.7}
                >
                  <MaterialCommunityIcons name="trash-can-outline" size={14} color="#EF4444" />
                  <Text style={styles.clearAllBtnText}>清空</Text>
                </TouchableOpacity>
              </View>
            )}

            <FlatList
              data={completedItems}
              keyExtractor={(i) => i.id}
              contentContainerStyle={styles.listContainer}
              ListEmptyComponent={
                <View style={styles.emptyBox}>
                  <MaterialCommunityIcons name="cloud-download-outline" size={48} color={colors.textMuted} />
                  <Text style={styles.emptyTitle}>暂无已下载视频</Text>
                  <Text style={styles.emptySubtitle}>
                    在详情页点击「离线缓存」即可下载到本地
                  </Text>
                </View>
              }
              renderItem={({ item }) => (
                <View style={styles.downloadCard}>
                  <View style={styles.posterBox}>
                    {item.posterUrl ? (
                      <Image source={{ uri: item.posterUrl }} style={styles.poster} contentFit="cover" />
                    ) : (
                      <View style={styles.posterPlaceholder}>
                        <MaterialCommunityIcons name="filmstrip" size={24} color={colors.textMuted} />
                      </View>
                    )}
                  </View>

                  <View style={styles.infoCol}>
                    <Text style={styles.itemTitle} numberOfLines={1}>
                      {item.title}
                    </Text>
                    {item.seasonEpisode && (
                      <Text style={styles.itemSub} numberOfLines={1}>
                        {item.seasonEpisode}
                      </Text>
                    )}
                    <View style={styles.metaRow}>
                      <View style={styles.completedTag}>
                        <MaterialCommunityIcons name="check-circle" size={12} color="#10B981" />
                        <Text style={styles.completedTagText}>离线就绪</Text>
                      </View>
                      <Text style={styles.fileSizeText}>
                        {formatBytes(item.totalBytes || item.downloadedBytes)}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.actionsRow}>
                    {onPlayOffline && (
                      <TouchableOpacity
                        style={styles.playBtn}
                        onPress={() => {
                          onPlayOffline(item);
                          onClose();
                        }}
                        activeOpacity={0.8}
                      >
                        <MaterialCommunityIcons name="play" size={18} color="#FFFFFF" />
                      </TouchableOpacity>
                    )}

                    <TouchableOpacity
                      style={styles.deleteBtn}
                      onPress={() => handleRemoveItem(item)}
                      activeOpacity={0.7}
                    >
                      <MaterialCommunityIcons name="trash-can-outline" size={18} color={colors.textMuted} />
                    </TouchableOpacity>
                  </View>
                </View>
              )}
            />
          </View>
        ) : (
          <View style={styles.content}>
            {downloadingItems.length > 0 && (
              <View style={styles.listHeaderRow}>
                <Text style={styles.listSectionTitle}>
                  下载队列 ({downloadingItems.length})
                </Text>
                <View style={styles.batchActionsRow}>
                  {hasDownloading && (
                    <TouchableOpacity
                      style={styles.batchActionBtn}
                      onPress={() => pauseAll()}
                      activeOpacity={0.7}
                    >
                      <MaterialCommunityIcons name="pause-circle-outline" size={14} color={colors.primary} />
                      <Text style={styles.batchActionBtnText}>全部暂停</Text>
                    </TouchableOpacity>
                  )}
                  {hasPaused && (
                    <TouchableOpacity
                      style={styles.batchActionBtn}
                      onPress={() => resumeAll()}
                      activeOpacity={0.7}
                    >
                      <MaterialCommunityIcons name="play-circle-outline" size={14} color={colors.primary} />
                      <Text style={styles.batchActionBtnText}>全部开始</Text>
                    </TouchableOpacity>
                  )}
                  {failedCount > 0 && (
                    <TouchableOpacity
                      style={[styles.batchActionBtn, styles.batchActionBtnWarning]}
                      onPress={() => retryAllFailed()}
                      activeOpacity={0.7}
                    >
                      <MaterialCommunityIcons name="reload" size={14} color={colors.warning} />
                      <Text style={[styles.batchActionBtnText, { color: colors.warning }]}>
                        重试失败 ({failedCount})
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            )}

            <FlatList
              data={downloadingItems}
              keyExtractor={(i) => i.id}
              contentContainerStyle={styles.listContainer}
              ListEmptyComponent={
                <View style={styles.emptyBox}>
                  <MaterialCommunityIcons name="check-circle-outline" size={48} color={colors.textMuted} />
                  <Text style={styles.emptyTitle}>暂无进行中的下载任务</Text>
                </View>
              }
              renderItem={({ item, index }) => {
                const percent = Math.round(item.progress * 100);
                const isPaused = item.status === 'paused';
                const isFailed = item.status === 'failed';

                return (
                  <View style={styles.downloadCard}>
                    {/* Priority Reorder Column */}
                    <View style={styles.queueReorderCol}>
                      <TouchableOpacity
                        style={[styles.reorderBtn, index === 0 && styles.reorderBtnDisabled]}
                        disabled={index === 0}
                        onPress={() => moveQueueItem(item.id, 'up')}
                        hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                      >
                        <MaterialCommunityIcons
                          name="chevron-up"
                          size={16}
                          color={index === 0 ? colors.textMuted : colors.primary}
                        />
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[
                          styles.reorderBtn,
                          index === downloadingItems.length - 1 && styles.reorderBtnDisabled,
                        ]}
                        disabled={index === downloadingItems.length - 1}
                        onPress={() => moveQueueItem(item.id, 'down')}
                        hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                      >
                        <MaterialCommunityIcons
                          name="chevron-down"
                          size={16}
                          color={index === downloadingItems.length - 1 ? colors.textMuted : colors.primary}
                        />
                      </TouchableOpacity>
                    </View>

                    <View style={styles.posterBox}>
                      {item.posterUrl ? (
                        <Image source={{ uri: item.posterUrl }} style={styles.poster} contentFit="cover" />
                      ) : (
                        <View style={styles.posterPlaceholder}>
                          <MaterialCommunityIcons name="filmstrip" size={24} color={colors.textMuted} />
                        </View>
                      )}
                    </View>

                    <View style={styles.infoCol}>
                      <Text style={styles.itemTitle} numberOfLines={1}>
                        {item.title}
                      </Text>
                      {item.seasonEpisode && (
                        <Text style={styles.itemSub} numberOfLines={1}>
                          {item.seasonEpisode}
                        </Text>
                      )}

                      {/* Progress Bar */}
                      <View style={styles.progressBarBg}>
                        <View style={[styles.progressBarFill, { width: `${percent}%` }]} />
                      </View>

                      <View style={styles.metaRow}>
                        <Text
                          style={[
                            styles.progressText,
                            isFailed && { color: colors.error },
                            isPaused && { color: colors.textMuted },
                          ]}
                        >
                          {isFailed ? '下载中断/失败' : isPaused ? '已暂停' : `下载中 ${percent}%`}
                        </Text>
                        <Text style={styles.progressBytes}>
                          {formatBytes(item.downloadedBytes)}
                          {item.totalBytes > 0 ? ` / ${formatBytes(item.totalBytes)}` : ''}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.actionsRow}>
                      {isFailed ? (
                        <TouchableOpacity
                          style={styles.retryBtn}
                          onPress={() => retryFailed(item.id)}
                          activeOpacity={0.8}
                          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                        >
                          <MaterialCommunityIcons name="reload" size={18} color={colors.primary} />
                        </TouchableOpacity>
                      ) : (
                        <TouchableOpacity
                          style={styles.pauseResumeBtn}
                          onPress={() => {
                            if (isPaused) {
                              resumeDownload(item.id);
                            } else {
                              pauseDownload(item.id);
                            }
                          }}
                          activeOpacity={0.8}
                          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                        >
                          <MaterialCommunityIcons
                            name={isPaused ? 'play' : 'pause'}
                            size={18}
                            color={colors.primary}
                          />
                        </TouchableOpacity>
                      )}

                      <TouchableOpacity
                        style={styles.deleteBtn}
                        onPress={() => handleRemoveItem(item)}
                        activeOpacity={0.7}
                        hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                      >
                        <MaterialCommunityIcons name="close" size={18} color="#9CA3AF" />
                      </TouchableOpacity>
                    </View>
                  </View>
                );
              }}
            />
          </View>
        )}
      </SafeAreaView>
    </Modal>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 10,
  },
  headerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  headerIconTile: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    color: colors.textPrimary,
    fontSize: 18,
    fontWeight: '700',
  },
  headerSubtitle: {
    color: colors.textSecondary,
    fontSize: 11.5,
    marginTop: 2,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabBar: {
    flexDirection: 'row',
    paddingHorizontal: 20,
    paddingVertical: 8,
    gap: 8,
  },
  tabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: colors.surfaceSub,
    gap: 6,
  },
  tabBtnActive: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 2,
    elevation: 2,
  },
  tabBtnText: {
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '500',
  },
  tabBtnTextActive: {
    color: colors.primary,
    fontWeight: '600',
  },
  tabBadge: {
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 10,
    backgroundColor: colors.surfaceSub,
  },
  tabBadgeActive: {
    backgroundColor: colors.primaryLight,
  },
  tabBadgeText: {
    color: colors.textSecondary,
    fontSize: 10,
    fontWeight: '600',
  },
  tabBadgeTextActive: {
    color: colors.primary,
  },
  content: {
    flex: 1,
  },
  listHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 8,
  },
  listSectionTitle: {
    color: colors.textSecondary,
    fontSize: 12,
  },
  clearAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  clearAllBtnText: {
    color: colors.error,
    fontSize: 12,
  },
  listContainer: {
    paddingHorizontal: 20,
    paddingBottom: 20,
    gap: 10,
  },
  downloadCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 3,
    elevation: 1,
  },
  posterBox: {
    width: 52,
    height: 76,
    borderRadius: 6,
    overflow: 'hidden',
    backgroundColor: colors.surfaceSub,
  },
  poster: {
    width: '100%',
    height: '100%',
  },
  posterPlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoCol: {
    flex: 1,
    marginLeft: 12,
    marginRight: 8,
  },
  itemTitle: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  itemSub: {
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 6,
    gap: 8,
  },
  completedTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.successLight,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  completedTagText: {
    color: colors.success,
    fontSize: 10.5,
    fontWeight: '600',
  },
  fileSizeText: {
    color: colors.textMuted,
    fontSize: 11,
  },
  progressBarBg: {
    height: 4,
    backgroundColor: colors.surfaceSub,
    borderRadius: 2,
    marginTop: 8,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: colors.primary,
  },
  progressText: {
    color: colors.primary,
    fontSize: 11,
    fontWeight: '600',
  },
  progressBytes: {
    color: colors.textMuted,
    fontSize: 10.5,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  playBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pauseResumeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(0, 113, 227, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyBox: {
    paddingVertical: 60,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 30,
  },
  emptyTitle: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '600',
    marginTop: 12,
  },
  emptySubtitle: {
    color: colors.textMuted,
    fontSize: 12.5,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 18,
  },
  batchActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  batchActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: 'rgba(0, 113, 227, 0.08)',
  },
  batchActionBtnWarning: {
    backgroundColor: 'rgba(245, 158, 11, 0.1)',
  },
  batchActionBtnText: {
    color: colors.primary,
    fontSize: 11.5,
    fontWeight: '500',
  },
  queueReorderCol: {
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    marginRight: 4,
  },
  reorderBtn: {
    width: 20,
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reorderBtnDisabled: {
    opacity: 0.3,
  },
  retryBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.warningLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  });
