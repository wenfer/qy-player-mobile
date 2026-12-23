import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  FlatList,
  TextInput,
  Alert,
  Keyboard,
  KeyboardAvoidingView,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { usePlaylistStore, PlaylistItem } from '../../services/storage/playlist-store';
import { JellyfinItem } from '../../services/api/jellyfin-client';
import { UnifiedMediaItem } from '../../services/media-source/types';
import { useToast } from '../common/Toast';
import { useKeyboardVisible } from '../common/useKeyboardVisible';
import { ThemeColors, useAppTheme } from '../../theme';

export interface AddToPlaylistModalProps {
  visible: boolean;
  item?: (JellyfinItem | UnifiedMediaItem) | null;
  items?: (JellyfinItem | UnifiedMediaItem)[];
  posterUrl?: string;
  onClose: () => void;
}

export const AddToPlaylistModal: React.FC<AddToPlaylistModalProps> = ({
  visible,
  item,
  items,
  posterUrl,
  onClose,
}) => {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { playlists, createPlaylist, addItemToPlaylist, removeItemFromPlaylist } =
    usePlaylistStore();
  const { showSuccess, showInfo } = useToast();

  const [isCreating, setIsCreating] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');

  const effectiveItems = useMemo(() => {
    if (items && items.length > 0) return items;
    if (item) return [item];
    return [];
  }, [items, item]);

  const isKeyboardVisible = useKeyboardVisible(visible && effectiveItems.length > 0);

  if (!visible || effectiveItems.length === 0) {
    return null;
  }

  const isBatch = effectiveItems.length > 1;
  const singleItem = effectiveItems[0];
  const singleItemId = 'Id' in singleItem ? singleItem.Id : singleItem.id;
  const singleTitle = 'Name' in singleItem ? singleItem.Name : singleItem.title;
  const singleType = 'Type' in singleItem ? singleItem.Type : 'type' in singleItem && singleItem.type === 'movie' ? 'Movie' : 'Series';
  const singleYear = 'ProductionYear' in singleItem ? singleItem.ProductionYear : 'year' in singleItem ? singleItem.year : undefined;

  const toPlaylistItemData = (it: JellyfinItem | UnifiedMediaItem): Omit<PlaylistItem, 'addedAt'> => {
    const id = 'Id' in it ? it.Id : it.id;
    const title = 'Name' in it ? it.Name : it.title;
    const type = 'Type' in it ? it.Type : 'type' in it && it.type === 'movie' ? 'Movie' : 'Series';
    const year = 'ProductionYear' in it ? it.ProductionYear : 'year' in it ? it.year : undefined;
    const rating = 'CommunityRating' in it ? it.CommunityRating : 'rating' in it ? it.rating : undefined;
    return {
      id,
      title,
      posterUrl,
      type,
      year,
      rating,
      rawItem: it,
    };
  };

  const handleTogglePlaylistItem = (playlistId: string, playlistName: string, alreadyIn: boolean) => {
    if (isBatch) {
      let addedCount = 0;
      for (const it of effectiveItems) {
        const itemData = toPlaylistItemData(it);
        const ok = addItemToPlaylist(playlistId, itemData);
        if (ok) addedCount++;
      }
      showSuccess(`已添加 ${addedCount} 部影片至「${playlistName}」`);
      onClose();
    } else {
      if (alreadyIn) {
        removeItemFromPlaylist(playlistId, singleItemId);
        showInfo(`已从「${playlistName}」中移出`);
      } else {
        const itemData = toPlaylistItemData(singleItem);
        addItemToPlaylist(playlistId, itemData);
        showSuccess(`已成功加入「${playlistName}」`);
      }
    }
  };

  const handleCreateAndAdd = () => {
    const trimmed = newPlaylistName.trim();
    if (!trimmed) {
      Alert.alert('提示', '请输入片单名称');
      return;
    }
    const created = createPlaylist(trimmed);
    if (isBatch) {
      let addedCount = 0;
      for (const it of effectiveItems) {
        const itemData = toPlaylistItemData(it);
        const ok = addItemToPlaylist(created.id, itemData);
        if (ok) addedCount++;
      }
      showSuccess(`已创建「${created.name}」并加入 ${addedCount} 部影片`);
    } else {
      const itemData = toPlaylistItemData(singleItem);
      addItemToPlaylist(created.id, itemData);
      showSuccess(`已创建「${created.name}」并加入`);
    }
    setNewPlaylistName('');
    setIsCreating(false);
    onClose();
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
          <View
            style={[styles.sheetWrapper, { paddingTop: insets.top + 12 }]}
            pointerEvents="box-none"
          >
            <View
              style={[
                styles.sheetContainer,
                { paddingBottom: isKeyboardVisible ? 0 : insets.bottom },
                isKeyboardVisible && styles.sheetContainerKeyboardOpen,
              ]}
            >
              <View style={styles.dragHandle} />

              {/* Header Info */}
              <View style={styles.headerRow}>
                {posterUrl ? (
                  <Image
                    source={{ uri: posterUrl }}
                    style={styles.mediaPoster}
                    contentFit="cover"
                    cachePolicy="memory-disk"
                  />
                ) : (
                  <View style={styles.mediaPosterPlaceholder}>
                    <MaterialCommunityIcons name="filmstrip" size={24} color={colors.textMuted} />
                  </View>
                )}
                <View style={styles.mediaMetaCol}>
                  <Text style={styles.sheetTitle}>
                    {isBatch ? `批量添加到片单 (${effectiveItems.length}部)` : '添加到片单'}
                  </Text>
                  <Text style={styles.itemTitle} numberOfLines={1}>
                    {isBatch ? `已选 ${effectiveItems.length} 部影片` : singleTitle}
                  </Text>
                  <Text style={styles.itemSubText}>
                    {isBatch
                      ? '选择目标片单'
                      : `${singleYear ? `${singleYear} 年 · ` : ''}${
                          singleType === 'Movie' ? '电影' : singleType === 'Series' ? '剧集' : '视频'
                        }`}
                  </Text>
                </View>

                <TouchableOpacity
                  style={styles.closeBtn}
                  onPress={onClose}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                  <MaterialCommunityIcons name="close" size={22} color={colors.textSecondary} />
                </TouchableOpacity>
              </View>

              <View style={styles.divider} />

              {/* Inline Create Input or Button */}
              {isCreating ? (
                <View style={styles.createRowContainer}>
                  <TextInput
                    style={styles.createInput}
                    placeholder="输入新片单名称..."
                    placeholderTextColor={colors.textMuted}
                    value={newPlaylistName}
                    onChangeText={setNewPlaylistName}
                    autoFocus
                    maxLength={30}
                  />
                  <TouchableOpacity
                    style={styles.createConfirmBtn}
                    onPress={handleCreateAndAdd}
                    activeOpacity={0.8}
                  >
                    <Text style={styles.createConfirmBtnText}>创建并加入</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.createCancelBtn}
                    onPress={() => {
                      setIsCreating(false);
                      setNewPlaylistName('');
                    }}
                  >
                    <MaterialCommunityIcons name="close" size={18} color={colors.textMuted} />
                  </TouchableOpacity>
                </View>
              ) : (
                <TouchableOpacity
                  style={styles.newPlaylistBtn}
                  onPress={() => setIsCreating(true)}
                  activeOpacity={0.7}
                >
                  <View style={styles.newPlaylistIconBox}>
                    <MaterialCommunityIcons name="plus" size={20} color={colors.primary} />
                  </View>
                  <Text style={styles.newPlaylistBtnText}>新建片单...</Text>
                </TouchableOpacity>
              )}

              {/* Playlists List */}
              <FlatList
                data={playlists}
                keyExtractor={(p) => p.id}
                style={styles.list}
                contentContainerStyle={styles.listContent}
                keyboardShouldPersistTaps="handled"
                renderItem={({ item: playlist }) => {
                  const alreadyIn = isBatch
                    ? effectiveItems.every((m) =>
                        playlist.items.some((it) => it.id === ('Id' in m ? m.Id : m.id))
                      )
                    : playlist.items.some((it) => it.id === singleItemId);
                  return (
                    <TouchableOpacity
                      style={styles.playlistRow}
                      onPress={() =>
                        handleTogglePlaylistItem(playlist.id, playlist.name, alreadyIn)
                      }
                      activeOpacity={0.7}
                    >
                      <View style={styles.playlistIconBox}>
                        <MaterialCommunityIcons
                          name={playlist.isDefault ? 'bookmark-outline' : 'playlist-play'}
                          size={20}
                          color={colors.primary}
                        />
                      </View>

                      <View style={styles.playlistMetaCol}>
                        <Text style={styles.playlistName} numberOfLines={1}>
                          {playlist.name}
                        </Text>
                        <Text style={styles.playlistCount}>
                          {playlist.items.length} 部影片
                          {playlist.description ? ` · ${playlist.description}` : ''}
                        </Text>
                      </View>

                      <View
                        style={[
                          styles.checkbox,
                          alreadyIn && styles.checkboxActive,
                        ]}
                      >
                        {alreadyIn && (
                          <MaterialCommunityIcons name="check" size={16} color="#FFFFFF" />
                        )}
                      </View>
                    </TouchableOpacity>
                  );
                }}
              />
            </View>
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
  keyboardAvoiding: {
    flex: 1,
  },
  sheetWrapper: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheetContainer: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingTop: 10,
    maxHeight: '75%',
  },
  sheetContainerKeyboardOpen: {
    maxHeight: '100%',
  },
  dragHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(120, 120, 128, 0.25)',
    alignSelf: 'center',
    marginBottom: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  mediaPoster: {
    width: 44,
    height: 62,
    borderRadius: 6,
    backgroundColor: colors.surfaceSub,
  },
  mediaPosterPlaceholder: {
    width: 44,
    height: 62,
    borderRadius: 6,
    backgroundColor: colors.surfaceSub,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mediaMetaCol: {
    flex: 1,
    marginLeft: 12,
  },
  sheetTitle: {
    fontSize: 12,
    color: colors.primary,
    fontWeight: '600',
    marginBottom: 2,
  },
  itemTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  itemSubText: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 2,
  },
  closeBtn: {
    padding: 6,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
    marginVertical: 4,
  },
  newPlaylistBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  newPlaylistIconBox: {
    width: 36,
    height: 36,
    borderRadius: 8,
    backgroundColor: 'rgba(59, 130, 246, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  newPlaylistBtnText: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.primary,
  },
  createRowContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  createInput: {
    flex: 1,
    height: 38,
    backgroundColor: colors.surfaceSub,
    borderRadius: 8,
    paddingHorizontal: 12,
    fontSize: 14,
    color: colors.textPrimary,
  },
  createConfirmBtn: {
    backgroundColor: colors.primary,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 8,
    marginLeft: 8,
  },
  createConfirmBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  createCancelBtn: {
    padding: 8,
    marginLeft: 4,
  },
  list: {
    flexGrow: 0,
  },
  listContent: {
    paddingTop: 4,
    paddingBottom: 16,
  },
  playlistRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  playlistIconBox: {
    width: 36,
    height: 36,
    borderRadius: 8,
    backgroundColor: colors.surfaceSub,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  playlistMetaCol: {
    flex: 1,
  },
  playlistName: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  playlistCount: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 2,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: 'rgba(120, 120, 128, 0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxActive: {
    backgroundColor: '#10B981',
    borderColor: '#10B981',
  },
  });
