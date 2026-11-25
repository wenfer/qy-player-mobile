import React, { useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  FlatList,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useLocalMediaStore } from '../../services/storage/local-media-store';
import {
  LocalVideoFile,
  pickLocalVideoFile,
  formatFileSize,
} from '../../services/playback/local-video-helper';
import { pickLocalSubtitleFile } from '../../services/playback/local-subtitle-helper';
import { useToast } from '../common/Toast';
import { ThemeColors, useAppTheme } from '../../theme';

export interface LocalMediaModalProps {
  visible: boolean;
  onClose: () => void;
  onPlayLocalVideo: (video: LocalVideoFile) => void;
}

export const LocalMediaModal: React.FC<LocalMediaModalProps> = ({
  visible,
  onClose,
  onPlayLocalVideo,
}) => {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { items, addLocalMedia, removeLocalMedia, clearAllLocalMedia, setCompanionSubtitle } =
    useLocalMediaStore();
  const { showSuccess, showError, showInfo } = useToast();

  const totalBytes = items.reduce((acc, it) => acc + (it.size || 0), 0);
  const totalSizeFormatted = formatFileSize(totalBytes);

  const handlePickAndAdd = async () => {
    try {
      const file = await pickLocalVideoFile();
      if (!file) return;

      const isNew = addLocalMedia(file);
      if (isNew) {
        showSuccess(`已添加本地视频: ${file.title}`);
      } else {
        showInfo(`已置顶已导入的视频: ${file.title}`);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '选择文件失败';
      showError(msg);
    }
  };

  const handleAttachSubtitle = async (video: LocalVideoFile) => {
    try {
      const sub = await pickLocalSubtitleFile();
      if (!sub) return;
      setCompanionSubtitle(video.id, sub.uri);
      showSuccess(`已为《${video.title}》挂载本地字幕: ${sub.name}`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '选择字幕失败';
      showError(msg);
    }
  };

  const handleRemove = (video: LocalVideoFile) => {
    Alert.alert('移除记录', `确定从本地列表中移除《${video.title}》吗？（不会删除实际磁盘文件）`, [
      { text: '取消', style: 'cancel' },
      {
        text: '确定移除',
        style: 'destructive',
        onPress: () => {
          removeLocalMedia(video.id);
          showInfo(`已移除《${video.title}》`);
        },
      },
    ]);
  };

  const handleClearAll = () => {
    if (items.length === 0) return;
    Alert.alert('清空记录', '确定清空所有本地视频导入记录吗？', [
      { text: '取消', style: 'cancel' },
      {
        text: '确定清空',
        style: 'destructive',
        onPress: () => {
          clearAllLocalMedia();
          showInfo('已清空本地视频导入记录');
        },
      },
    ]);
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
              <MaterialCommunityIcons name="folder-play" size={22} color={colors.primary} />
            </View>
            <View>
              <Text style={styles.headerTitle}>本地视频库</Text>
              <Text style={styles.headerSubtitle}>
                {items.length > 0
                  ? `${items.length} 个视频 · ${totalSizeFormatted}`
                  : '从系统文件或云盘导入'}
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

        {/* Action Bar (only shown when items exist; empty state already has CTA) */}
        {items.length > 0 && (
          <View style={styles.actionBar}>
            <TouchableOpacity
              style={styles.importBtn}
              onPress={handlePickAndAdd}
              activeOpacity={0.8}
            >
              <MaterialCommunityIcons name="file-plus-outline" size={18} color="#FFFFFF" />
              <Text style={styles.importBtnText}>导入本地视频</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.clearBtn}
              onPress={handleClearAll}
              activeOpacity={0.7}
            >
              <MaterialCommunityIcons name="trash-can-outline" size={16} color="#EF4444" />
              <Text style={styles.clearBtnText}>清空</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Media List */}
        {items.length === 0 ? (
          <View style={styles.emptyContainer}>
            <View style={styles.emptyIconCircle}>
              <MaterialCommunityIcons name="video-plus-outline" size={48} color={colors.primary} />
            </View>
            <Text style={styles.emptyTitle}>暂无本地视频</Text>
            <Text style={styles.emptyDesc}>
              支持导入 MKV、MP4、MOV 等本地视频文件
            </Text>
            <TouchableOpacity
              style={styles.emptyImportBtn}
              onPress={handlePickAndAdd}
              activeOpacity={0.8}
            >
              <MaterialCommunityIcons name="plus-circle" size={18} color="#FFFFFF" />
              <Text style={styles.emptyImportBtnText}>导入视频</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <FlatList
            data={items}
            keyExtractor={(it) => it.id}
            contentContainerStyle={styles.listContent}
            renderItem={({ item }) => (
              <TouchableOpacity
                style={styles.card}
                onPress={() => {
                  onClose();
                  onPlayLocalVideo(item);
                }}
                activeOpacity={0.85}
              >
                {/* Format badge icon tile */}
                <View style={styles.formatBadgeTile}>
                  <Text style={styles.formatBadgeText}>{item.extension.toUpperCase()}</Text>
                  <MaterialCommunityIcons
                    name="play-circle-outline"
                    size={16}
                    color={colors.primary}
                    style={{ marginTop: 2 }}
                  />
                </View>

                {/* Info Column */}
                <View style={styles.cardInfoCol}>
                  <View style={styles.titleRow}>
                    <Text style={styles.videoTitle} numberOfLines={1}>
                      {item.title}
                    </Text>
                    {item.year && <Text style={styles.yearTag}>{item.year}</Text>}
                  </View>

                  <Text style={styles.fileNameText} numberOfLines={1}>
                    {item.name}
                  </Text>

                  <View style={styles.metaRow}>
                    <Text style={styles.metaText}>{formatFileSize(item.size)}</Text>
                    {item.companionSubtitleUri ? (
                      <View style={styles.subAttachedTag}>
                        <MaterialCommunityIcons name="subtitles" size={11} color="#10B981" />
                        <Text style={styles.subAttachedTagText}>已挂字幕</Text>
                      </View>
                    ) : null}
                  </View>
                </View>

                {/* Actions */}
                <View style={styles.cardActions}>
                  <TouchableOpacity
                    style={styles.actionIconBtn}
                    onPress={() => handleAttachSubtitle(item)}
                    activeOpacity={0.7}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <MaterialCommunityIcons
                      name={item.companionSubtitleUri ? 'subtitles' : 'subtitles-outline'}
                      size={20}
                      color={item.companionSubtitleUri ? '#10B981' : colors.textMuted}
                    />
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.actionIconBtn}
                    onPress={() => handleRemove(item)}
                    activeOpacity={0.7}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <MaterialCommunityIcons
                      name="trash-can-outline"
                      size={20}
                      color={colors.textMuted}
                    />
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.playCircleBtn}
                    onPress={() => {
                      onClose();
                      onPlayLocalVideo(item);
                    }}
                    activeOpacity={0.8}
                  >
                    <MaterialCommunityIcons name="play" size={18} color="#FFFFFF" />
                  </TouchableOpacity>
                </View>
              </TouchableOpacity>
            )}
          />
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
    paddingTop: 16,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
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
    fontSize: 18,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  headerSubtitle: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.surfaceSub,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  importBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 10,
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 3,
  },
  importBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  clearBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: colors.errorLight,
  },
  clearBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.error,
  },
  listContent: {
    paddingHorizontal: 20,
    paddingBottom: 30,
    gap: 10,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 3,
    elevation: 1,
  },
  formatBadgeTile: {
    width: 48,
    height: 48,
    borderRadius: 10,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  formatBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.primary,
  },
  cardInfoCol: {
    flex: 1,
    marginLeft: 12,
    marginRight: 8,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  videoTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.textPrimary,
    flexShrink: 1,
  },
  yearTag: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textSecondary,
    backgroundColor: colors.surfaceSub,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },
  fileNameText: {
    fontSize: 11,
    color: colors.textMuted,
    marginTop: 2,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  metaText: {
    fontSize: 11,
    color: colors.textSecondary,
  },
  subAttachedTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(16, 185, 129, 0.1)',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },
  subAttachedTagText: {
    fontSize: 10,
    fontWeight: '600',
    color: '#10B981',
  },
  cardActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  actionIconBtn: {
    padding: 4,
  },
  playCircleBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 3,
    elevation: 2,
  },
  emptyContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 40,
  },
  emptyIconCircle: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  emptyDesc: {
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
    marginTop: 8,
    marginBottom: 24,
  },
  emptyImportBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.primary,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 12,
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
    elevation: 4,
  },
  emptyImportBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  });
