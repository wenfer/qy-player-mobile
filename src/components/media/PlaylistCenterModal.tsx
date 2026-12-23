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
  KeyboardAvoidingView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import {
  usePlaylistStore,
  Playlist,
  PlaylistItem,
} from '../../services/storage/playlist-store';
import { JellyfinItem } from '../../services/api/jellyfin-client';
import { UnifiedMediaItem } from '../../services/media-source/types';
import {
  adaptUnifiedMediaToDetailItem,
  resolveStoredMediaTarget,
} from '../../screens/media/media-detail-adapter';
import { useToast } from '../common/Toast';
import { ThemeColors, useAppTheme } from '../../theme';

export interface PlaylistCenterModalProps {
  visible: boolean;
  onClose: () => void;
  onPlayMedia?: (item: JellyfinItem) => void;
  onSelectMedia: (item: JellyfinItem) => void;
  onSelectUnifiedMedia?: (item: UnifiedMediaItem) => void;
}

export const PlaylistCenterModal: React.FC<PlaylistCenterModalProps> = ({
  visible,
  onClose,
  onPlayMedia,
  onSelectMedia,
  onSelectUnifiedMedia,
}) => {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const {
    playlists,
    createPlaylist,
    deletePlaylist,
    renamePlaylist,
    removeItemFromPlaylist,
    reorderItems,
    clearPlaylist,
  } = usePlaylistStore();
  const { showSuccess, showInfo } = useToast();

  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [isRenaming, setIsRenaming] = useState(false);
  const [renameText, setRenameText] = useState('');
  const [prevVisible, setPrevVisible] = useState(visible);

  if (prevVisible !== visible) {
    setPrevVisible(visible);
    if (!visible) {
      setIsRenaming(false);
      setRenameText('');
    }
  }

  const currentPlaylist = playlists.find((p) => p.id === selectedPlaylistId);

  const handlePlayItem = (item: PlaylistItem) => {
    const target = resolveStoredMediaTarget({
      rawItem: item.rawItem,
      id: item.id,
      title: item.title,
      type: item.type,
      year: item.year,
      rating: item.rating,
    });
    if (target.kind === 'unified') {
      if (onSelectUnifiedMedia) {
        onSelectUnifiedMedia(target.item);
        onClose();
        return;
      }
      const adapted = adaptUnifiedMediaToDetailItem(target.item);
      if (onPlayMedia) {
        onPlayMedia(adapted);
      } else {
        onSelectMedia(adapted);
      }
      onClose();
      return;
    }
    if (onPlayMedia) {
      onPlayMedia(target.item);
    } else {
      onSelectMedia(target.item);
    }
    onClose();
  };

  const handlePlayAll = () => {
    if (!currentPlaylist || currentPlaylist.items.length === 0) {
      showInfo('片单为空，无法播放');
      return;
    }
    const firstItem = currentPlaylist.items[0];
    handlePlayItem(firstItem);
  };

  const handleShufflePlay = () => {
    if (!currentPlaylist || currentPlaylist.items.length === 0) {
      showInfo('片单为空，无法随机播放');
      return;
    }
    const randomIndex = Math.floor(Math.random() * currentPlaylist.items.length);
    const randomItem = currentPlaylist.items[randomIndex];
    showInfo(`随机开播: ${randomItem.title}`);
    handlePlayItem(randomItem);
  };

  const handleCreatePlaylist = () => {
    const trimmed = newTitle.trim();
    if (!trimmed) {
      Alert.alert('提示', '请输入片单名称');
      return;
    }
    const created = createPlaylist(trimmed, newDesc.trim() || undefined);
    showSuccess(`已成功创建片单「${created.name}」`);
    setNewTitle('');
    setNewDesc('');
    setIsCreating(false);
    setSelectedPlaylistId(created.id);
  };

  const handleDeletePlaylist = (playlist: Playlist) => {
    if (playlist.isDefault) {
      Alert.alert('无法删除', '默认片单「我的想看清单」不可删除');
      return;
    }
    Alert.alert('删除片单', `确定要删除片单「${playlist.name}」吗？包含的影片记录将被清除。`, [
      { text: '取消', style: 'cancel' },
      {
        text: '删除',
        style: 'destructive',
        onPress: () => {
          deletePlaylist(playlist.id);
          showSuccess(`已删除片单「${playlist.name}」`);
          if (selectedPlaylistId === playlist.id) {
            setSelectedPlaylistId(null);
          }
        },
      },
    ]);
  };

  const handleRenamePrompt = (playlist: Playlist) => {
    setRenameText(playlist.name);
    setIsRenaming(true);
  };

  const handleConfirmRename = () => {
    if (!currentPlaylist) return;
    const trimmed = renameText.trim();
    if (!trimmed) {
      Alert.alert('提示', '请输入片单名称');
      return;
    }
    renamePlaylist(currentPlaylist.id, trimmed);
    showSuccess(`已更名为「${trimmed}」`);
    setIsRenaming(false);
  };

  const handleClearPlaylist = (playlist: Playlist) => {
    Alert.alert('清空片单', `确定要清空「${playlist.name}」内的所有影片吗？`, [
      { text: '取消', style: 'cancel' },
      {
        text: '清空',
        style: 'destructive',
        onPress: () => {
          clearPlaylist(playlist.id);
          showSuccess(`已清空片单「${playlist.name}」`);
        },
      },
    ]);
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior="padding"
      >
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        {/* Navigation Bar */}
        <View style={styles.navBar}>
          {selectedPlaylistId ? (
            <TouchableOpacity
              style={styles.navBackBtn}
              onPress={() => {
                setSelectedPlaylistId(null);
                setIsRenaming(false);
              }}
              activeOpacity={0.7}
            >
              <MaterialCommunityIcons name="chevron-left" size={26} color={colors.primary} />
              <Text style={styles.navBackBtnText}>片单列表</Text>
            </TouchableOpacity>
          ) : (
            <View style={styles.navTitleBox}>
              <MaterialCommunityIcons name="playlist-play" size={22} color={colors.primary} />
              <Text style={styles.navTitle}>自定义片单与观影清单</Text>
            </View>
          )}

          <View style={styles.navRightActions}>
            {!selectedPlaylistId && !isCreating && (
              <TouchableOpacity
                style={styles.navCreateBtn}
                onPress={() => setIsCreating(true)}
                activeOpacity={0.7}
              >
                <MaterialCommunityIcons name="plus" size={18} color={colors.primary} />
                <Text style={styles.navCreateBtnText}>新建</Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={styles.navCloseBtn}
              onPress={onClose}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <MaterialCommunityIcons name="close" size={22} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>
        </View>

        {/* 1. Inline Create New Playlist Section */}
        {isCreating && !selectedPlaylistId && (
          <View style={styles.createCard}>
            <Text style={styles.createCardTitle}>新建片单</Text>
            <TextInput
              style={styles.createTitleInput}
              placeholder="片单名称"
              placeholderTextColor={colors.textMuted}
              value={newTitle}
              onChangeText={setNewTitle}
              maxLength={40}
              autoFocus
            />
            <TextInput
              style={styles.createDescInput}
              placeholder="片单描述（选填）"
              placeholderTextColor={colors.textMuted}
              value={newDesc}
              onChangeText={setNewDesc}
              maxLength={100}
            />
            <View style={styles.createActionRow}>
              <TouchableOpacity
                style={styles.createCancelBtn}
                onPress={() => {
                  setIsCreating(false);
                  setNewTitle('');
                  setNewDesc('');
                }}
              >
                <Text style={styles.createCancelBtnText}>取消</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.createConfirmBtn}
                onPress={handleCreatePlaylist}
                activeOpacity={0.8}
              >
                <Text style={styles.createConfirmBtnText}>确认创建</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* 2. Playlist Detail View */}
        {selectedPlaylistId && currentPlaylist ? (
          <View style={styles.container}>
            {/* Playlist Header Card */}
            <View style={styles.detailHeaderCard}>
              <View style={styles.detailMetaRow}>
                <View style={styles.detailCoverBox}>
                  {currentPlaylist.coverUrl ? (
                    <Image
                      source={{ uri: currentPlaylist.coverUrl }}
                      style={styles.detailCoverImage}
                      contentFit="cover"
                      cachePolicy="memory-disk"
                    />
                  ) : (
                    <View style={styles.detailCoverPlaceholder}>
                      <MaterialCommunityIcons
                        name={currentPlaylist.isDefault ? 'bookmark' : 'playlist-play'}
                        size={32}
                        color={colors.primary}
                      />
                    </View>
                  )}
                </View>

                <View style={styles.detailMetaCol}>
                  <Text style={styles.detailTitle} numberOfLines={1}>
                    {currentPlaylist.name}
                  </Text>
                  <Text style={styles.detailDesc} numberOfLines={2}>
                    {currentPlaylist.description || '暂无描述'}
                  </Text>
                  <Text style={styles.detailCountText}>
                    共 {currentPlaylist.items.length} 部影片
                  </Text>
                </View>
              </View>

              {/* Action Toolbar */}
              <View style={styles.toolbarRow}>
                <TouchableOpacity
                  style={[
                    styles.toolPlayBtn,
                    currentPlaylist.items.length === 0 && styles.toolBtnDisabled,
                  ]}
                  onPress={handlePlayAll}
                  disabled={currentPlaylist.items.length === 0}
                  activeOpacity={0.8}
                >
                  <MaterialCommunityIcons name="play" size={18} color="#FFFFFF" />
                  <Text style={styles.toolPlayBtnText}>全部播放</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.toolSecBtn,
                    currentPlaylist.items.length === 0 && styles.toolBtnDisabled,
                  ]}
                  onPress={handleShufflePlay}
                  disabled={currentPlaylist.items.length === 0}
                  activeOpacity={0.7}
                >
                  <MaterialCommunityIcons name="shuffle-variant" size={18} color={colors.primary} />
                  <Text style={styles.toolSecBtnText}>随机</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.toolIconBtn}
                  onPress={() => handleRenamePrompt(currentPlaylist)}
                  activeOpacity={0.7}
                >
                  <MaterialCommunityIcons name="pencil-outline" size={18} color={colors.textSecondary} />
                </TouchableOpacity>

                {currentPlaylist.items.length > 0 && (
                  <TouchableOpacity
                    style={styles.toolIconBtn}
                    onPress={() => handleClearPlaylist(currentPlaylist)}
                    activeOpacity={0.7}
                  >
                    <MaterialCommunityIcons name="trash-can-outline" size={18} color={colors.error} />
                  </TouchableOpacity>
                )}
              </View>

              {isRenaming && (
                <View style={styles.renameInlineRow}>
                  <TextInput
                    style={styles.renameInlineInput}
                    value={renameText}
                    onChangeText={setRenameText}
                    placeholder="输入新的片单名称"
                    placeholderTextColor={colors.textMuted}
                    maxLength={40}
                    autoFocus
                  />
                  <TouchableOpacity
                    style={styles.renameCancelBtn}
                    onPress={() => setIsRenaming(false)}
                  >
                    <Text style={styles.renameCancelBtnText}>取消</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.renameSaveBtn}
                    onPress={handleConfirmRename}
                  >
                    <Text style={styles.renameSaveBtnText}>保存</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>

            {/* Items List */}
            {currentPlaylist.items.length === 0 ? (
              <View style={styles.emptyContainer}>
                <MaterialCommunityIcons name="filmstrip-off" size={48} color={colors.textMuted} />
                <Text style={styles.emptyTitle}>片单为空</Text>
                <Text style={styles.emptyDesc}>
                  可在详情页或长按海报加入片单
                </Text>
              </View>
            ) : (
              <FlatList
                data={currentPlaylist.items}
                keyExtractor={(it) => it.id}
                contentContainerStyle={styles.itemsListContent}
                keyboardShouldPersistTaps="handled"
                renderItem={({ item, index }) => (
                  <View style={styles.itemRow}>
                    <Text style={styles.itemIndexText}>{index + 1}</Text>

                    <TouchableOpacity
                      style={styles.itemContentBox}
                      onPress={() => handlePlayItem(item)}
                      activeOpacity={0.7}
                    >
                      {item.posterUrl ? (
                        <Image
                          source={{ uri: item.posterUrl }}
                          style={styles.itemPoster}
                          contentFit="cover"
                          cachePolicy="memory-disk"
                        />
                      ) : (
                        <View style={styles.itemPosterPlaceholder}>
                          <MaterialCommunityIcons name="filmstrip" size={20} color={colors.textMuted} />
                        </View>
                      )}

                      <View style={styles.itemMetaCol}>
                        <Text style={styles.itemTitleText} numberOfLines={1}>
                          {item.title}
                        </Text>
                        <View style={styles.itemBadgeRow}>
                          <View style={styles.typeBadge}>
                            <Text style={styles.typeBadgeText}>
                              {item.type === 'Movie' ? '电影' : item.type === 'Series' ? '剧集' : '视频'}
                            </Text>
                          </View>
                          {item.year ? (
                            <Text style={styles.itemSubText}>{item.year} 年</Text>
                          ) : null}
                          {item.rating && item.rating > 0 ? (
                            <View style={styles.ratingBox}>
                              <MaterialCommunityIcons name="star" size={12} color="#F59E0B" />
                              <Text style={styles.ratingText}>{item.rating.toFixed(1)}</Text>
                            </View>
                          ) : null}
                        </View>
                      </View>
                    </TouchableOpacity>

                    {/* Order & Delete Actions */}
                    <View style={styles.itemActionsCol}>
                      {index > 0 && (
                        <TouchableOpacity
                          style={styles.reorderBtn}
                          onPress={() => reorderItems(currentPlaylist.id, index, index - 1)}
                          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                        >
                          <MaterialCommunityIcons name="chevron-up" size={18} color={colors.textMuted} />
                        </TouchableOpacity>
                      )}
                      {index < currentPlaylist.items.length - 1 && (
                        <TouchableOpacity
                          style={styles.reorderBtn}
                          onPress={() => reorderItems(currentPlaylist.id, index, index + 1)}
                          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                        >
                          <MaterialCommunityIcons name="chevron-down" size={18} color={colors.textMuted} />
                        </TouchableOpacity>
                      )}
                      <TouchableOpacity
                        style={styles.itemRemoveBtn}
                        onPress={() => removeItemFromPlaylist(currentPlaylist.id, item.id)}
                        hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                      >
                        <MaterialCommunityIcons name="close" size={16} color={colors.textMuted} />
                      </TouchableOpacity>
                    </View>
                  </View>
                )}
              />
            )}
          </View>
        ) : (
          /* 3. Playlists Overview List */
          <FlatList
            data={playlists}
            keyExtractor={(p) => p.id}
            contentContainerStyle={styles.playlistsListContent}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item: playlist }) => (
              <TouchableOpacity
                style={styles.playlistCard}
                onPress={() => setSelectedPlaylistId(playlist.id)}
                activeOpacity={0.75}
              >
                <View style={styles.cardCoverBox}>
                  {playlist.coverUrl ? (
                    <Image
                      source={{ uri: playlist.coverUrl }}
                      style={styles.cardCoverImage}
                      contentFit="cover"
                      cachePolicy="memory-disk"
                    />
                  ) : (
                    <View style={styles.cardCoverPlaceholder}>
                      <MaterialCommunityIcons
                        name={playlist.isDefault ? 'bookmark' : 'playlist-play'}
                        size={28}
                        color={colors.primary}
                      />
                    </View>
                  )}
                </View>

                <View style={styles.cardMetaCol}>
                  <View style={styles.cardTitleRow}>
                    <Text style={styles.cardTitle} numberOfLines={1}>
                      {playlist.name}
                    </Text>
                    {playlist.isDefault && (
                      <View style={styles.defaultBadge}>
                        <Text style={styles.defaultBadgeText}>默认</Text>
                      </View>
                    )}
                  </View>
                  <Text style={styles.cardDesc} numberOfLines={1}>
                    {playlist.description || `${playlist.items.length} 部影片`}
                  </Text>
                  <Text style={styles.cardCountText}>
                    {playlist.items.length} 部影片
                  </Text>
                </View>

                <View style={styles.cardActionsCol}>
                  {!playlist.isDefault && (
                    <TouchableOpacity
                      style={styles.cardDeleteBtn}
                      onPress={() => handleDeletePlaylist(playlist)}
                      hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    >
                      <MaterialCommunityIcons name="trash-can-outline" size={18} color={colors.textMuted} />
                    </TouchableOpacity>
                  )}
                  <MaterialCommunityIcons name="chevron-right" size={22} color={colors.textMuted} />
                </View>
              </TouchableOpacity>
            )}
          />
        )}
      </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  container: {
    flex: 1,
  },
  navBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  navTitleBox: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  navTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.textPrimary,
    marginLeft: 8,
  },
  navBackBtn: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  navBackBtnText: {
    fontSize: 16,
    color: colors.primary,
    fontWeight: '600',
  },
  navRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  navCreateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(59, 130, 246, 0.1)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    marginRight: 10,
  },
  navCreateBtnText: {
    fontSize: 13,
    color: colors.primary,
    fontWeight: '600',
    marginLeft: 3,
  },
  navCloseBtn: {
    padding: 4,
  },
  createCard: {
    margin: 16,
    padding: 16,
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
  },
  createCardTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.textPrimary,
    marginBottom: 10,
  },
  createTitleInput: {
    height: 40,
    backgroundColor: colors.surfaceSub,
    borderRadius: 8,
    paddingHorizontal: 12,
    fontSize: 14,
    color: colors.textPrimary,
    marginBottom: 10,
  },
  createDescInput: {
    height: 38,
    backgroundColor: colors.surfaceSub,
    borderRadius: 8,
    paddingHorizontal: 12,
    fontSize: 13,
    color: colors.textPrimary,
    marginBottom: 12,
  },
  createActionRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  createCancelBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 6,
    marginRight: 8,
  },
  createCancelBtnText: {
    fontSize: 13,
    color: colors.textSecondary,
  },
  createConfirmBtn: {
    backgroundColor: colors.primary,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 6,
  },
  createConfirmBtnText: {
    fontSize: 13,
    color: '#FFFFFF',
    fontWeight: '600',
  },
  playlistsListContent: {
    padding: 16,
  },
  playlistCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardCoverBox: {
    width: 60,
    height: 60,
    borderRadius: 8,
    overflow: 'hidden',
    backgroundColor: colors.surfaceSub,
  },
  cardCoverImage: {
    width: '100%',
    height: '100%',
  },
  cardCoverPlaceholder: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardMetaCol: {
    flex: 1,
    marginLeft: 12,
  },
  cardTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  defaultBadge: {
    backgroundColor: 'rgba(59, 130, 246, 0.1)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    marginLeft: 6,
  },
  defaultBadgeText: {
    fontSize: 11,
    color: colors.primary,
    fontWeight: '600',
  },
  cardDesc: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 3,
  },
  cardCountText: {
    fontSize: 11,
    color: colors.primary,
    fontWeight: '600',
    marginTop: 4,
  },
  cardActionsCol: {
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: 8,
  },
  cardDeleteBtn: {
    padding: 6,
    marginRight: 6,
  },
  detailHeaderCard: {
    backgroundColor: colors.surface,
    padding: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  detailMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  detailCoverBox: {
    width: 64,
    height: 64,
    borderRadius: 8,
    overflow: 'hidden',
    backgroundColor: colors.surfaceSub,
  },
  detailCoverImage: {
    width: '100%',
    height: '100%',
  },
  detailCoverPlaceholder: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailMetaCol: {
    flex: 1,
    marginLeft: 14,
  },
  detailTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  detailDesc: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 3,
  },
  detailCountText: {
    fontSize: 12,
    color: colors.primary,
    fontWeight: '600',
    marginTop: 4,
  },
  toolbarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 14,
  },
  toolPlayBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primary,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
    marginRight: 8,
  },
  toolPlayBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
    marginLeft: 4,
  },
  toolSecBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(59, 130, 246, 0.1)',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
    marginRight: 8,
  },
  toolSecBtnText: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: '600',
    marginLeft: 4,
  },
  toolIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 8,
    backgroundColor: colors.surfaceSub,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },
  toolBtnDisabled: {
    opacity: 0.5,
  },
  emptyContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary,
    marginTop: 12,
  },
  emptyDesc: {
    fontSize: 13,
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 18,
  },
  itemsListContent: {
    paddingVertical: 8,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  itemIndexText: {
    width: 20,
    fontSize: 13,
    fontWeight: '600',
    color: colors.textMuted,
    textAlign: 'center',
    marginRight: 8,
  },
  itemContentBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  itemPoster: {
    width: 44,
    height: 60,
    borderRadius: 6,
    backgroundColor: colors.surfaceSub,
  },
  itemPosterPlaceholder: {
    width: 44,
    height: 60,
    borderRadius: 6,
    backgroundColor: colors.surfaceSub,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemMetaCol: {
    flex: 1,
    marginLeft: 12,
  },
  itemTitleText: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  itemBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
  },
  typeBadge: {
    backgroundColor: 'rgba(120, 120, 128, 0.12)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    marginRight: 6,
  },
  typeBadgeText: {
    fontSize: 11,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  itemSubText: {
    fontSize: 11,
    color: colors.textMuted,
    marginRight: 8,
  },
  ratingBox: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  ratingText: {
    fontSize: 11,
    color: colors.warning,
    fontWeight: '600',
    marginLeft: 2,
  },
  itemActionsCol: {
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: 8,
  },
  reorderBtn: {
    padding: 4,
  },
  itemRemoveBtn: {
    padding: 6,
    marginLeft: 4,
  },
  renameInlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
  },
  renameInlineInput: {
    flex: 1,
    backgroundColor: colors.surfaceSub,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    fontSize: 13.5,
    color: colors.textPrimary,
  },
  renameCancelBtn: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: colors.surfaceSub,
  },
  renameCancelBtnText: {
    color: colors.textSecondary,
    fontSize: 12.5,
    fontWeight: '600',
  },
  renameSaveBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: colors.primary,
  },
  renameSaveBtnText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '600',
  },
  });
