import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  ActivityIndicator,
  StatusBar,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { clientManager } from '../../services/api/client-manager';
import {
  JellyfinLibrary,
  JellyfinItem,
} from '../../services/api/jellyfin-client';
import { UnifiedMediaItem } from '../../services/media-source/types';
import { CustomSourceConfig } from '../../services/storage/types';
import { CustomSourceStorageService } from '../../services/storage/storage-service';
import { mediaSourceManager } from '../../services/media-source/media-source-manager';
import { MediaCard } from '../../components/media/MediaCard';
import { AddCustomSourceModal } from '../../components/media-source/AddCustomSourceModal';
import { useToast } from '../../components/common/Toast';
import { colors } from '../../theme';

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb.toFixed(2)} GB`;
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

interface LibrariesScreenProps {
  onSelectMedia: (item: JellyfinItem) => void;
  onPlayUnifiedMedia?: (
    item: UnifiedMediaItem,
    streamUrl?: string,
    headers?: Record<string, string>
  ) => void;
}

export const LibrariesScreen: React.FC<LibrariesScreenProps> = ({
  onSelectMedia,
  onPlayUnifiedMedia,
}) => {
  const { showError, showInfo } = useToast();
  const client = clientManager.getActiveClient();

  // Root Mode: Server (Jellyfin/Emby) vs Custom Mounts (WebDAV/AList)
  const [tabMode, setTabMode] = useState<'server' | 'custom'>('server');

  // Server state
  const [libraries, setLibraries] = useState<JellyfinLibrary[]>([]);
  const [selectedLibraryId, setSelectedLibraryId] = useState<string | null>(null);
  const [items, setItems] = useState<JellyfinItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  // Custom Mount Sources state
  const [customSources, setCustomSources] = useState<CustomSourceConfig[]>(() =>
    CustomSourceStorageService.getCustomSources()
  );
  const [userSelectedSourceId, setUserSelectedSourceId] = useState<string | null>(null);
  const selectedSourceId = userSelectedSourceId || (customSources.length > 0 ? customSources[0].id : null);

  const [currentPath, setCurrentPath] = useState<string>('/');
  const [pathHistory, setPathHistory] = useState<string[]>([]);
  const [customItems, setCustomItems] = useState<UnifiedMediaItem[]>([]);
  const [isCustomLoading, setIsCustomLoading] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);

  // Load server libraries
  useEffect(() => {
    let isMounted = true;
    if (client) {
      client
        .getViews()
        .then((views) => {
          if (isMounted) {
            setLibraries(views);
            if (views.length > 0) {
              setSelectedLibraryId(views[0].Id);
            }
          }
        })
        .catch(() => {});
    }
    return () => {
      isMounted = false;
    };
  }, [client]);

  // Load server library items
  useEffect(() => {
    let isMounted = true;
    if (client && selectedLibraryId && tabMode === 'server') {
      Promise.resolve().then(() => {
        if (!isMounted) return;
        setIsLoading(true);
        client
          .getItems(selectedLibraryId, {
            recursive: true,
            includeItemTypes: 'Movie,Series',
            sortBy: 'SortName',
            sortOrder: 'Ascending',
            limit: 30,
          })
          .then((fetchedItems) => {
            if (isMounted) {
              setItems(fetchedItems);
              setIsLoading(false);
            }
          })
          .catch((err: unknown) => {
            if (isMounted) {
              setIsLoading(false);
              const msg = err instanceof Error ? err.message : '加载媒体列表失败';
              showError(msg);
            }
          });
      });
    }
    return () => {
      isMounted = false;
    };
  }, [client, selectedLibraryId, tabMode, showError]);

  // Load custom source directory items
  const loadCustomDirectory = useCallback(
    async (sourceId: string, dirPath: string) => {
      const provider = mediaSourceManager.getProvider(sourceId);
      if (!provider) {
        setCustomItems([]);
        return;
      }

      setIsCustomLoading(true);
      try {
        const result = await provider.getDirectory(dirPath);
        setCustomItems(result.items);
      } catch (err: any) {
        showError(`读取目录失败: ${err?.message || '网络连接超时'}`);
        setCustomItems([]);
      } finally {
        setIsCustomLoading(false);
      }
    },
    [showError]
  );

  useEffect(() => {
    if (tabMode === 'custom' && selectedSourceId) {
      const sourceId = selectedSourceId;
      Promise.resolve().then(() => {
        loadCustomDirectory(sourceId, currentPath);
      });
    }
  }, [tabMode, selectedSourceId, currentPath, loadCustomDirectory]);

  // Navigate deeper into subfolder
  const handleOpenFolder = (folderItem: UnifiedMediaItem) => {
    const nextPath = folderItem.path || folderItem.id;
    setPathHistory((prev) => [...prev, currentPath]);
    setCurrentPath(nextPath);
  };

  // Navigate back to parent folder
  const handleNavigateBack = () => {
    if (pathHistory.length === 0) return;
    const prevHistory = [...pathHistory];
    const prevPath = prevHistory.pop() || '/';
    setPathHistory(prevHistory);
    setCurrentPath(prevPath);
  };

  // Play video item from custom mount
  const handlePlayCustomItem = async (mediaItem: UnifiedMediaItem) => {
    if (!selectedSourceId) return;
    const provider = mediaSourceManager.getProvider(selectedSourceId);
    if (!provider) return;

    showInfo(`正在解析「${mediaItem.title}」直链...`);
    try {
      const streamInfo = await provider.getStreamInfo(
        mediaItem.id,
        mediaItem.path
      );
      onPlayUnifiedMedia?.(mediaItem, streamInfo.url, streamInfo.headers);
    } catch (err: any) {
      showError(`解析播放直链失败: ${err?.message || '未知错误'}`);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <StatusBar barStyle="dark-content" backgroundColor={colors.background} />
      <View style={styles.container}>
        {/* Header with Segmented Source Mode Toggle */}
        <View style={styles.header}>
          <Text style={styles.headerTitle}>媒体大厅</Text>
          <View style={styles.segmentToggle}>
            <TouchableOpacity
              style={[
                styles.segmentBtn,
                tabMode === 'server' && styles.segmentBtnActive,
              ]}
              onPress={() => setTabMode('server')}
              activeOpacity={0.8}
            >
              <Text
                style={[
                  styles.segmentBtnText,
                  tabMode === 'server' && styles.segmentBtnTextActive,
                ]}
              >
                服务器媒体库
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.segmentBtn,
                tabMode === 'custom' && styles.segmentBtnActive,
              ]}
              onPress={() => setTabMode('custom')}
              activeOpacity={0.8}
            >
              <Text
                style={[
                  styles.segmentBtnText,
                  tabMode === 'custom' && styles.segmentBtnTextActive,
                ]}
              >
                网络挂载源
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* 1. SERVER MEDIA MODE (Jellyfin/Emby) */}
        {tabMode === 'server' && (
          <>
            {/* Library Selector Pills */}
            <View style={styles.librariesSelector}>
              <FlatList
                horizontal
                showsHorizontalScrollIndicator={false}
                data={libraries}
                keyExtractor={(lib) => lib.Id}
                contentContainerStyle={styles.librariesScroll}
                renderItem={({ item: lib }) => {
                  const isSelected = lib.Id === selectedLibraryId;
                  return (
                    <TouchableOpacity
                      style={[styles.libPill, isSelected && styles.libPillActive]}
                      onPress={() => setSelectedLibraryId(lib.Id)}
                      activeOpacity={0.8}
                    >
                      <Text
                        style={[
                          styles.libPillText,
                          isSelected && styles.libPillTextActive,
                        ]}
                      >
                        {lib.Name}
                      </Text>
                    </TouchableOpacity>
                  );
                }}
              />
            </View>

            {/* Media Grid */}
            {isLoading && items.length === 0 ? (
              <View style={styles.loadingBox}>
                <ActivityIndicator size="small" color="#3B82F6" />
                <Text style={styles.loadingText}>正在检索库内媒体...</Text>
              </View>
            ) : items.length === 0 ? (
              <View style={styles.emptyBox}>
                <MaterialCommunityIcons
                  name="folder-outline"
                  size={40}
                  color="#7a8296"
                />
                <Text style={styles.emptyTitle}>当前分类暂无影视条目</Text>
              </View>
            ) : (
              <FlatList
                data={items}
                keyExtractor={(item) => item.Id}
                numColumns={2}
                contentContainerStyle={styles.gridContent}
                columnWrapperStyle={styles.columnWrapper}
                renderItem={({ item }) => (
                  <MediaCard
                    item={item}
                    variant="poster"
                    onPress={onSelectMedia}
                    style={styles.gridCard}
                  />
                )}
              />
            )}
          </>
        )}

        {/* 2. CUSTOM MOUNTS MODE (WebDAV / OpenList) */}
        {tabMode === 'custom' && (
          <View style={styles.customContainer}>
            {/* Sources Selector Bar */}
            <View style={styles.customSourceBar}>
              <FlatList
                horizontal
                showsHorizontalScrollIndicator={false}
                data={customSources}
                keyExtractor={(s) => s.id}
                contentContainerStyle={styles.customSourceScroll}
                ListFooterComponent={
                  <TouchableOpacity
                    style={styles.addSourcePill}
                    onPress={() => setShowAddModal(true)}
                    activeOpacity={0.8}
                  >
                    <MaterialCommunityIcons
                      name="plus"
                      size={14}
                      color={colors.primary}
                    />
                    <Text style={styles.addSourcePillText}>挂载新源</Text>
                  </TouchableOpacity>
                }
                renderItem={({ item: source }) => {
                  const isSelected = source.id === selectedSourceId;
                  return (
                    <TouchableOpacity
                      style={[
                        styles.sourcePill,
                        isSelected && styles.sourcePillActive,
                      ]}
                      onPress={() => {
                        setUserSelectedSourceId(source.id);
                        setCurrentPath('/');
                        setPathHistory([]);
                      }}
                      activeOpacity={0.8}
                    >
                      <MaterialCommunityIcons
                        name={
                          source.type === 'webdav'
                            ? 'folder-network'
                            : 'cloud'
                        }
                        size={14}
                        color={isSelected ? colors.primary : colors.textSecondary}
                      />
                      <Text
                        style={[
                          styles.sourcePillText,
                          isSelected && styles.sourcePillTextActive,
                        ]}
                      >
                        {source.name}
                      </Text>
                    </TouchableOpacity>
                  );
                }}
              />
            </View>

            {/* Empty State: No Custom Sources Added */}
            {customSources.length === 0 ? (
              <View style={styles.emptySourcesContainer}>
                <View style={styles.emptyIconCircle}>
                  <MaterialCommunityIcons
                    name="folder-network-outline"
                    size={42}
                    color={colors.textMuted}
                  />
                </View>
                <Text style={styles.emptySourcesTitle}>尚未添加网络挂载源</Text>
                <Text style={styles.emptySourcesSubtitle}>
                  支持接入 WebDAV 私有存储与 OpenList / AList 目录聚合
                </Text>
                <TouchableOpacity
                  style={styles.emptyAddButton}
                  onPress={() => setShowAddModal(true)}
                  activeOpacity={0.8}
                >
                  <MaterialCommunityIcons name="plus" size={16} color="#FFFFFF" />
                  <Text style={styles.emptyAddButtonText}>立即挂载媒体源</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <>
                {/* Path Navigation Bar */}
                <View style={styles.pathNavBar}>
                  {pathHistory.length > 0 ? (
                    <TouchableOpacity
                      style={styles.backFolderBtn}
                      onPress={handleNavigateBack}
                      activeOpacity={0.7}
                    >
                      <MaterialCommunityIcons
                        name="arrow-left"
                        size={18}
                        color={colors.textPrimary}
                      />
                      <Text style={styles.backFolderText}>返回上级</Text>
                    </TouchableOpacity>
                  ) : null}
                  <Text style={styles.pathText} numberOfLines={1}>
                    路径: {currentPath}
                  </Text>
                </View>

                {/* Directory Content List */}
                {isCustomLoading ? (
                  <View style={styles.loadingBox}>
                    <ActivityIndicator size="small" color={colors.primary} />
                    <Text style={styles.loadingText}>正在检索目录结构...</Text>
                  </View>
                ) : customItems.length === 0 ? (
                  <View style={styles.emptyBox}>
                    <MaterialCommunityIcons
                      name="folder-open-outline"
                      size={40}
                      color={colors.textMuted}
                    />
                    <Text style={styles.emptyTitle}>此目录下未检索到可用媒体</Text>
                  </View>
                ) : (
                  <FlatList
                    data={customItems}
                    keyExtractor={(item) => item.id}
                    contentContainerStyle={styles.customListContent}
                    renderItem={({ item }) => {
                      if (item.isFolder) {
                        return (
                          <TouchableOpacity
                            style={styles.customItemCard}
                            onPress={() => handleOpenFolder(item)}
                            activeOpacity={0.7}
                          >
                            <View style={styles.folderIconBox}>
                              <MaterialCommunityIcons
                                name="folder"
                                size={24}
                                color="#FBBF24"
                              />
                            </View>
                            <View style={styles.customItemInfo}>
                              <Text
                                style={styles.customItemTitle}
                                numberOfLines={1}
                              >
                                {item.title}
                              </Text>
                              <Text style={styles.customItemMeta}>文件夹</Text>
                            </View>
                            <MaterialCommunityIcons
                              name="chevron-right"
                              size={20}
                              color="#6b7280"
                            />
                          </TouchableOpacity>
                        );
                      }

                      // Media File (Video / Audio)
                      const isAudio = item.type === 'audio';
                      return (
                        <TouchableOpacity
                          style={styles.customItemCard}
                          onPress={() => handlePlayCustomItem(item)}
                          activeOpacity={0.7}
                        >
                          {item.posterUrl ? (
                            <Image
                              source={{ uri: item.posterUrl }}
                              style={styles.customPoster}
                              contentFit="cover"
                            />
                          ) : (
                            <View style={styles.mediaIconBox}>
                              <MaterialCommunityIcons
                                name={
                                  isAudio ? 'music-note' : 'play-circle-outline'
                                }
                                size={24}
                                color={isAudio ? '#60A5FA' : '#3B82F6'}
                              />
                            </View>
                          )}
                          <View style={styles.customItemInfo}>
                            <Text
                              style={styles.customItemTitle}
                              numberOfLines={1}
                            >
                              {item.title}
                            </Text>
                            <Text style={styles.customItemMeta}>
                              {formatBytes(item.sizeBytes) || '未知大小'}
                              {item.overview ? ` · ${item.overview}` : ''}
                            </Text>
                          </View>
                          <View style={styles.playTag}>
                            <MaterialCommunityIcons
                              name="play"
                              size={14}
                              color="#3B82F6"
                            />
                            <Text style={styles.playTagText}>播放</Text>
                          </View>
                        </TouchableOpacity>
                      );
                    }}
                  />
                )}
              </>
            )}
          </View>
        )}
      </View>

      {/* Add Custom Source Modal */}
      <AddCustomSourceModal
        visible={showAddModal}
        onClose={() => setShowAddModal(false)}
        onSuccess={(newSource) => {
          setCustomSources((prev) => [...prev, newSource]);
          setUserSelectedSourceId(newSource.id);
          setCurrentPath('/');
          setPathHistory([]);
          showInfo(`已成功挂载「${newSource.name}」`);
        }}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  container: {
    flex: 1,
  },
  header: {
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerTitle: {
    color: colors.textPrimary,
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  segmentToggle: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceSub,
    borderRadius: 8,
    padding: 3,
    borderWidth: 1,
    borderColor: colors.border,
  },
  segmentBtn: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 6,
  },
  segmentBtnActive: {
    backgroundColor: colors.surface,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 2,
    elevation: 1,
  },
  segmentBtnText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '500',
  },
  segmentBtnTextActive: {
    color: colors.primary,
    fontWeight: '600',
  },
  librariesSelector: {
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  librariesScroll: {
    paddingHorizontal: 20,
  },
  libPill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: colors.surface,
    marginRight: 8,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: '#000',
    shadowOpacity: 0.02,
    shadowRadius: 2,
  },
  libPillActive: {
    backgroundColor: colors.primaryLight,
    borderColor: '#BFDBFE',
  },
  libPillText: {
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '500',
  },
  libPillTextActive: {
    color: colors.primary,
    fontWeight: '600',
  },
  loadingBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: {
    color: colors.textSecondary,
    fontSize: 13,
    marginTop: 12,
  },
  emptyBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 30,
  },
  emptyTitle: {
    color: colors.textMuted,
    fontSize: 13,
    marginTop: 12,
    textAlign: 'center',
  },
  gridContent: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 40,
  },
  columnWrapper: {
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  gridCard: {
    marginRight: 0,
    width: '48%',
  },
  customContainer: {
    flex: 1,
  },
  customSourceBar: {
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  customSourceScroll: {
    paddingHorizontal: 20,
  },
  sourcePill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: colors.surface,
    marginRight: 8,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 6,
  },
  sourcePillActive: {
    backgroundColor: colors.primaryLight,
    borderColor: '#BFDBFE',
  },
  sourcePillText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '500',
  },
  sourcePillTextActive: {
    color: colors.primary,
    fontWeight: '600',
  },
  addSourcePill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: colors.primaryLight,
    borderWidth: 1,
    borderColor: '#BFDBFE',
    gap: 4,
  },
  addSourcePillText: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '600',
  },
  pathNavBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 10,
    backgroundColor: colors.surfaceSub,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    gap: 10,
  },
  backFolderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 4,
  },
  backFolderText: {
    color: colors.textPrimary,
    fontSize: 11,
    fontWeight: '600',
  },
  pathText: {
    color: colors.textSecondary,
    fontSize: 12,
    flex: 1,
    fontVariant: ['tabular-nums'],
  },
  customListContent: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 40,
  },
  customItemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: 10,
    padding: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: '#000',
    shadowOpacity: 0.03,
    shadowRadius: 2,
    elevation: 1,
  },
  folderIconBox: {
    width: 40,
    height: 40,
    borderRadius: 8,
    backgroundColor: '#FEF3C7',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  mediaIconBox: {
    width: 40,
    height: 40,
    borderRadius: 8,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  customPoster: {
    width: 40,
    height: 52,
    borderRadius: 6,
    marginRight: 12,
  },
  customItemInfo: {
    flex: 1,
  },
  customItemTitle: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  customItemMeta: {
    color: colors.textSecondary,
    fontSize: 11,
    marginTop: 4,
  },
  playTag: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primaryLight,
    borderWidth: 1,
    borderColor: '#BFDBFE',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    gap: 3,
  },
  playTagText: {
    color: colors.primary,
    fontSize: 11,
    fontWeight: '600',
  },
  emptySourcesContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  emptyIconCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: colors.surfaceSub,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  emptySourcesTitle: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 6,
  },
  emptySourcesSubtitle: {
    color: colors.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 20,
  },
  emptyAddButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primary,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 8,
    gap: 6,
    shadowColor: colors.primary,
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 2,
  },
  emptyAddButtonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
});

