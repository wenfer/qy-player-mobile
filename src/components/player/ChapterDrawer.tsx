import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Modal,
  ScrollView,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { colors } from '../../theme';
import { ChapterOption, formatChapterTime } from '../../services/playback/chapter-helper';

export interface ChapterDrawerProps {
  visible: boolean;
  chapters: ChapterOption[];
  currentChapterIndex?: number;
  currentTime: number;
  onSelectChapter: (chapter: ChapterOption) => void;
  onClose: () => void;
}

export const ChapterDrawer: React.FC<ChapterDrawerProps> = ({
  visible,
  chapters,
  currentChapterIndex = 0,
  currentTime,
  onSelectChapter,
  onClose,
}) => {
  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <TouchableOpacity
          style={StyleSheet.absoluteFill}
          activeOpacity={1}
          onPress={onClose}
        />

        <View style={styles.drawerCard}>
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <MaterialCommunityIcons name="bookmark-multiple-outline" size={18} color={colors.primary} />
              <Text style={styles.headerTitle}>影片章节</Text>
              <View style={styles.countBadge}>
                <Text style={styles.countBadgeText}>{chapters.length} 幕</Text>
              </View>
            </View>

            <TouchableOpacity
              style={styles.closeBtn}
              onPress={onClose}
              activeOpacity={0.7}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <MaterialCommunityIcons name="close" size={18} color="#9ca3af" />
            </TouchableOpacity>
          </View>

          {/* Chapter List */}
          <ScrollView
            style={styles.listScroll}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
          >
            {chapters.length === 0 ? (
              <View style={styles.emptyBox}>
                <Text style={styles.emptyText}>暂无章节信息</Text>
              </View>
            ) : (
              chapters.map((ch) => {
                const isSelected = currentChapterIndex === ch.index;

                return (
                  <TouchableOpacity
                    key={ch.index}
                    style={[
                      styles.chapterItem,
                      isSelected && styles.chapterItemActive,
                    ]}
                    onPress={() => {
                      onSelectChapter(ch);
                      onClose();
                    }}
                    activeOpacity={0.7}
                  >
                    <View style={[styles.indexBox, isSelected && styles.indexBoxActive]}>
                      {isSelected ? (
                        <MaterialCommunityIcons name="play" size={14} color="#FFFFFF" />
                      ) : (
                        <Text style={styles.indexText}>
                          {ch.index < 9 ? `0${ch.index + 1}` : `${ch.index + 1}`}
                        </Text>
                      )}
                    </View>

                    <View style={styles.chapterInfoCol}>
                      <Text
                        style={[
                          styles.chapterTitle,
                          isSelected && styles.chapterTitleActive,
                        ]}
                        numberOfLines={1}
                      >
                        {ch.name}
                      </Text>
                      <Text style={styles.chapterTimestamp}>
                        {formatChapterTime(ch.startTimeSeconds)}
                      </Text>
                    </View>

                    {isSelected && (
                      <View style={styles.currentBadge}>
                        <Text style={styles.currentBadgeText}>当前</Text>
                      </View>
                    )}
                  </TouchableOpacity>
                );
              })
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    justifyContent: 'center',
    alignItems: 'flex-end',
    paddingRight: 24,
  },
  drawerCard: {
    width: 320,
    maxHeight: '82%',
    backgroundColor: '#11141c',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(238, 240, 245, 0.12)',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.35,
    shadowRadius: 16,
    elevation: 8,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.08)',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerTitle: {
    color: '#F9FAFB',
    fontSize: 15,
    fontWeight: '700',
  },
  countBadge: {
    backgroundColor: 'rgba(0, 113, 227, 0.16)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  countBadgeText: {
    color: colors.primary,
    fontSize: 11,
    fontWeight: '600',
  },
  closeBtn: {
    padding: 4,
  },
  listScroll: {
    flexGrow: 0,
  },
  listContent: {
    padding: 10,
    gap: 6,
  },
  chapterItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
  },
  chapterItemActive: {
    backgroundColor: 'rgba(0, 113, 227, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(0, 113, 227, 0.35)',
  },
  indexBox: {
    width: 26,
    height: 26,
    borderRadius: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  indexBoxActive: {
    backgroundColor: colors.primary,
  },
  indexText: {
    color: '#9ca3af',
    fontSize: 11,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  chapterInfoCol: {
    flex: 1,
  },
  chapterTitle: {
    color: '#e5e7eb',
    fontSize: 13,
    fontWeight: '500',
  },
  chapterTitleActive: {
    color: '#93c5fd',
    fontWeight: '700',
  },
  chapterTimestamp: {
    color: '#6b7280',
    fontSize: 11,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  currentBadge: {
    backgroundColor: 'rgba(0, 113, 227, 0.25)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    marginLeft: 8,
  },
  currentBadgeText: {
    color: '#93c5fd',
    fontSize: 10,
    fontWeight: '600',
  },
  emptyBox: {
    paddingVertical: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: {
    color: '#6b7280',
    fontSize: 13,
  },
});
