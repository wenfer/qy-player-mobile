import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ScrollView,
  TextInput,
  Keyboard,
  KeyboardAvoidingView,
  useWindowDimensions,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import {
  useBookmarkStore,
  PlaybackBookmark,
  formatBookmarkTime,
} from '../../services/storage/bookmark-store';
import { useToast } from '../common/Toast';
import { darkColors as colors } from '../../theme';

interface BookmarkDrawerProps {
  visible: boolean;
  itemId: string;
  mediaTitle: string;
  currentTime: number;
  duration: number;
  onSeek: (seconds: number) => void;
  onClose: () => void;
}

export const BookmarkDrawer: React.FC<BookmarkDrawerProps> = ({
  visible,
  itemId,
  mediaTitle,
  currentTime,
  duration,
  onSeek,
  onClose,
}) => {
  const { width: windowWidth } = useWindowDimensions();
  const { showSuccess, showInfo } = useToast();
  const { bookmarks, addBookmark, removeBookmark } = useBookmarkStore();
  const currentBookmarks = bookmarks[itemId] || [];

  const [noteInput, setNoteInput] = useState('');

  if (!visible) return null;

  const handleAddCurrent = () => {
    const created = addBookmark(
      itemId,
      mediaTitle,
      currentTime,
      noteInput.trim() || undefined
    );
    setNoteInput('');
    showSuccess(`已在 ${formatBookmarkTime(created.timeSeconds)} 添加书签`);
  };

  const handleSelectBookmark = (bm: PlaybackBookmark) => {
    onSeek(bm.timeSeconds);
    showInfo(`已跳转至 ${formatBookmarkTime(bm.timeSeconds)}`);
    onClose();
  };

  const handleDeleteBookmark = (bm: PlaybackBookmark, e: { stopPropagation?: () => void }) => {
    e?.stopPropagation?.();
    removeBookmark(itemId, bm.id);
    showInfo(`已删除 ${formatBookmarkTime(bm.timeSeconds)} 的书签`);
  };

  return (
    <Modal
      visible={visible}
      transparent
      statusBarTranslucent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <TouchableOpacity
          style={StyleSheet.absoluteFill}
          activeOpacity={1}
          onPress={() => {
            Keyboard.dismiss();
            onClose();
          }}
        />
        <KeyboardAvoidingView
          style={styles.keyboardAvoiding}
          behavior="padding"
          pointerEvents="box-none"
        >
          <View style={[styles.drawerContainer, { width: Math.min(windowWidth - 32, 420) }]}>
          {/* Header */}
          <View style={styles.headerRow}>
            <View style={styles.headerTitleGroup}>
              <MaterialCommunityIcons name="bookmark-multiple" size={20} color={colors.gold} />
              <Text style={styles.headerTitle}>高光书签</Text>
              <View style={styles.countBadge}>
                <Text style={styles.countBadgeText}>{currentBookmarks.length}</Text>
              </View>
            </View>

            <TouchableOpacity
              onPress={onClose}
              style={styles.closeBtn}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <MaterialCommunityIcons name="close" size={20} color="#9CA3AF" />
            </TouchableOpacity>
          </View>

          {/* Add Bookmark Card */}
          <View style={styles.addCard}>
            <View style={styles.addCardTop}>
              <View style={styles.currentTimeBadge}>
                <MaterialCommunityIcons name="clock-outline" size={14} color="#FBBF24" />
                <Text style={styles.currentTimeText}>{formatBookmarkTime(currentTime)}</Text>
              </View>
              <Text style={styles.durationHint}>/ {formatBookmarkTime(duration)}</Text>
            </View>

            <TextInput
              style={styles.noteInput}
              placeholder="添加备注（选填）"
              placeholderTextColor="#6B7280"
              value={noteInput}
              onChangeText={setNoteInput}
              maxLength={40}
              returnKeyType="done"
              onSubmitEditing={handleAddCurrent}
            />

            <TouchableOpacity
              style={styles.addBtn}
              onPress={handleAddCurrent}
              activeOpacity={0.8}
            >
              <MaterialCommunityIcons name="plus" size={18} color="#FFFFFF" />
              <Text style={styles.addBtnText}>添加书签</Text>
            </TouchableOpacity>
          </View>

          {/* Bookmarks List */}
          <Text style={styles.listSectionHeader}>书签列表</Text>
          <ScrollView
            style={styles.scrollList}
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {currentBookmarks.length === 0 ? (
              <View style={styles.emptyContainer}>
                <MaterialCommunityIcons
                  name="bookmark-outline"
                  size={42}
                  color="#4B5563"
                />
                <Text style={styles.emptyTitle}>暂无书签</Text>
                <Text style={styles.emptySubtitle}>
                  点击上方按钮记录当前播放时刻
                </Text>
              </View>
            ) : (
              currentBookmarks.map((bm, index) => {
                const isCurrentAround = Math.abs(currentTime - bm.timeSeconds) < 2.0;
                return (
                  <TouchableOpacity
                    key={bm.id}
                    style={[
                      styles.bookmarkItem,
                      isCurrentAround && styles.bookmarkItemActive,
                    ]}
                    onPress={() => handleSelectBookmark(bm)}
                    activeOpacity={0.7}
                  >
                    <View style={styles.itemLeft}>
                      <View style={styles.itemOrderBadge}>
                        <Text style={styles.itemOrderText}>{index + 1}</Text>
                      </View>
                      <View style={styles.itemTimeBadge}>
                        <Text style={styles.itemTimeText}>
                          {formatBookmarkTime(bm.timeSeconds)}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.itemCenter}>
                      <Text style={styles.itemNoteText} numberOfLines={1}>
                        {bm.note}
                      </Text>
                      <Text style={styles.itemDateText}>
                        {new Date(bm.createdAt).toLocaleDateString()}
                      </Text>
                    </View>

                    <TouchableOpacity
                      style={styles.deleteBtn}
                      onPress={(e) => handleDeleteBookmark(bm, e)}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <MaterialCommunityIcons name="trash-can-outline" size={17} color="#9CA3AF" />
                    </TouchableOpacity>
                  </TouchableOpacity>
                );
              })
            )}
          </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
  },
  keyboardAvoiding: {
    flex: 1,
    width: '100%',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  drawerContainer: {
    maxHeight: '85%',
    backgroundColor: '#12161F',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    padding: 18,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.5,
    shadowRadius: 20,
    elevation: 20,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255, 255, 255, 0.1)',
  },
  headerTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerTitle: {
    color: '#F9FAFB',
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  countBadge: {
    backgroundColor: 'rgba(251, 191, 36, 0.15)',
    borderRadius: 10,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  countBadgeText: {
    color: '#FBBF24',
    fontSize: 12,
    fontWeight: '700',
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  addCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    padding: 12,
    marginTop: 14,
  },
  addCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  currentTimeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(251, 191, 36, 0.12)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  currentTimeText: {
    color: '#FBBF24',
    fontSize: 13,
    fontWeight: '700',
    fontFamily: 'monospace',
  },
  durationHint: {
    color: '#6B7280',
    fontSize: 12,
    fontFamily: 'monospace',
  },
  noteInput: {
    backgroundColor: 'rgba(0, 0, 0, 0.3)',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    color: '#F9FAFB',
    fontSize: 13,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
    marginBottom: 10,
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    borderRadius: 10,
    paddingVertical: 8,
  },
  addBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  listSectionHeader: {
    color: '#9CA3AF',
    fontSize: 12,
    fontWeight: '600',
    marginTop: 16,
    marginBottom: 8,
  },
  scrollList: {
    maxHeight: 260,
  },
  scrollContent: {
    paddingBottom: 6,
    gap: 8,
  },
  bookmarkItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
  },
  bookmarkItemActive: {
    borderColor: colors.gold,
    backgroundColor: 'rgba(251, 191, 36, 0.08)',
  },
  itemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginRight: 10,
  },
  itemOrderBadge: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemOrderText: {
    color: '#9CA3AF',
    fontSize: 11,
    fontWeight: '600',
  },
  itemTimeBadge: {
    backgroundColor: 'rgba(251, 191, 36, 0.15)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  itemTimeText: {
    color: '#FBBF24',
    fontSize: 12,
    fontWeight: '700',
    fontFamily: 'monospace',
  },
  itemCenter: {
    flex: 1,
  },
  itemNoteText: {
    color: '#F3F4F6',
    fontSize: 13,
    fontWeight: '500',
  },
  itemDateText: {
    color: '#6B7280',
    fontSize: 11,
    marginTop: 2,
  },
  deleteBtn: {
    padding: 6,
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 32,
    gap: 6,
  },
  emptyTitle: {
    color: '#9CA3AF',
    fontSize: 14,
    fontWeight: '600',
    marginTop: 4,
  },
  emptySubtitle: {
    color: '#6B7280',
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 18,
    paddingHorizontal: 16,
  },
});
