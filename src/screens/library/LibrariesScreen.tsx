import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  ScrollView,
  ActivityIndicator,
  StatusBar,
  useWindowDimensions,
  NativeSyntheticEvent,
  NativeScrollEvent,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { clientManager } from '../../services/api/client-manager';
import { useAuthStore } from '../../stores/auth-store';
import {
  JellyfinLibrary,
  JellyfinItem,
} from '../../services/api/jellyfin-client';
import { UnifiedMediaItem } from '../../services/media-source/types';
import { storageService } from '../../services/storage/storage-service';
import { useCustomSources } from '../../services/storage/use-custom-sources';
import { mediaSourceManager } from '../../services/media-source/media-source-manager';
import { MediaCard } from '../../components/media/MediaCard';
import { MediaQuickActionModal } from '../../components/media/MediaQuickActionModal';
import { GlobalSearchModal } from '../../components/media/GlobalSearchModal';
import { AddToPlaylistModal } from '../../components/media/AddToPlaylistModal';
import { ExternalPlayerModal } from '../../components/player/ExternalPlayerModal';
import { Pan115Screen, Pan115PlayPayload } from '../pan115/Pan115Screen';
import { buildCustomMountDownloadItem } from '../../services/playback/season-download-helper';
import { useDownloadStore } from '../../services/storage/download-store';
import { guardProFeature } from '../../stores/license-store';
import { useDeletedMediaStore } from '../../stores/deleted-media-store';
import { useLibraryLayoutStore } from '../../services/storage/library-layout-store';
import {
  SORT_OPTIONS,
  SortOptionKey,
  StatusFilterKey,
  YearRangeKey,
  MinRatingKey,
  buildLibraryFilterParams,
  filterLibraryItemsClientSide,
  countActiveLibraryFilters,
} from '../../services/api/library-filter-helper';
import { useToast } from '../../components/common/Toast';
import { ThemeColors, useAppTheme } from '../../theme';
import { LibraryFilterModal } from './components/LibraryFilterModal';
import { CustomSourceActionModal } from './components/CustomSourceActionModal';
import { LibraryBatchActionBar } from './components/LibraryBatchActionBar';
import { CustomMountsBrowser } from './components/CustomMountsBrowser';
export type LibraryViewMode = 'poster' | 'backdrop' | 'list';
export type LibrarySourceTabMode = 'server' | 'custom' | 'pan115';
export const LIBRARY_VIEW_MODE_KEY = 'library_view_mode';

export interface LibrariesScreenProps {
  onSelectMedia: (item: JellyfinItem) => void;
  onPlayMedia?: (item: JellyfinItem) => void;
  onPlay115Video?: (payload: Pan115PlayPayload) => void;
  onPlayUnifiedMedia?: (
    item: UnifiedMediaItem,
    streamUrl?: string,
    headers?: Record<string, string>,
    seriesEpisodes?: UnifiedMediaItem[]
  ) => void;
  initialMode?: LibrarySourceTabMode;
  initialLibraryId?: string | null;
  onOpenSourceCenter?: () => void;
  onBatchModeChange?: (active: boolean) => void;
  isFocused?: boolean;
}

export const LibrariesScreen: React.FC<LibrariesScreenProps> = ({
  onSelectMedia,
  onPlayMedia,
  onPlay115Video,
  onPlayUnifiedMedia,
  initialMode = 'server',
  initialLibraryId = null,
  onOpenSourceCenter,
  onBatchModeChange,
  isFocused = true,
}) => {
  const { colors, isDark } = useAppTheme();
  const styles = React.useMemo(() => createStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  const { showError, showSuccess, showInfo } = useToast();
  const activeServer = useAuthStore((s) => s.activeServer);
  const activeServerKey = activeServer
    ? `${activeServer.id}|${activeServer.url}|${activeServer.serverType}`
    : null;
  const client = clientManager.getActiveClient();

  const isFocusedRef = useRef(isFocused);
  const { width: rawWindowWidth } = useWindowDimensions();
  const [focusedWindowWidth, setFocusedWindowWidth] = useState(rawWindowWidth);

  if (isFocused && rawWindowWidth > 0 && focusedWindowWidth !== rawWindowWidth) {
    setFocusedWindowWidth(rawWindowWidth);
  }

  useEffect(() => {
    isFocusedRef.current = isFocused;
  }, [isFocused]);

  // Freeze responsive width while unfocused so landscape video playback does not
  // re-layout or change FlatList numColumns/key underneath the navigation stack.
  const windowWidth = isFocused ? rawWindowWidth : focusedWindowWidth;
  const { posterColumns } = useLibraryLayoutStore();
  const [viewMode, setViewMode] = useState<LibraryViewMode>(() => {
    const saved = storageService.preferences.getString(LIBRARY_VIEW_MODE_KEY);
    if (saved === 'poster' || saved === 'backdrop' || saved === 'list') {
      return saved as LibraryViewMode;
    }
    return 'poster';
  });

  const handleSetViewMode = useCallback((mode: LibraryViewMode) => {
    setViewMode(mode);
    storageService.preferences.setString(LIBRARY_VIEW_MODE_KEY, mode);
  }, []);

  const gridPadding = 18;
  const gridGap = 12;

  const effectiveColumns = useMemo(() => {
    if (viewMode === 'list') return 1;
    if (viewMode === 'backdrop') return windowWidth >= 768 ? 3 : 2;
    return posterColumns;
  }, [viewMode, windowWidth, posterColumns]);

  const cardWidth = useMemo(() => {
    if (effectiveColumns === 1) return undefined;
    return Math.floor(
      (windowWidth - gridPadding * 2 - gridGap * (effectiveColumns - 1)) / effectiveColumns
    );
  }, [windowWidth, effectiveColumns]);

  // Root Mode: Server (Jellyfin/Emby), Custom Mounts (WebDAV/OpenList), or 115 Cloud
  const [userTabMode, setUserTabMode] = useState<LibrarySourceTabMode | null>(null);
  const [prevInitialMode, setPrevInitialMode] = useState<LibrarySourceTabMode>(initialMode);

  if (prevInitialMode !== initialMode) {
    setPrevInitialMode(initialMode);
    setUserTabMode(initialMode);
  }

  const tabMode = userTabMode ?? initialMode;
  const setTabMode = setUserTabMode;

  // Server state
  const [libraries, setLibraries] = useState<JellyfinLibrary[]>([]);
  const [selectedLibraryId, setSelectedLibraryId] = useState<string | null>(initialLibraryId);
  const [prevInitialLibraryId, setPrevInitialLibraryId] = useState(initialLibraryId);

  if (prevInitialLibraryId !== initialLibraryId) {
    setPrevInitialLibraryId(initialLibraryId);
    if (initialLibraryId) {
      setSelectedLibraryId(initialLibraryId);
      setUserTabMode('server');
    }
  }

  const [items, setItems] = useState<JellyfinItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const deletedMediaIds = useDeletedMediaStore((s) => s.deletedIds);
  const visibleServerItems = useMemo(
    () =>
      items.filter(
        (it) => !deletedMediaIds[it.Id] && !(it.SeriesId && deletedMediaIds[it.SeriesId])
      ),
    [items, deletedMediaIds]
  );

  // Scroll position preservation across navigation & orientation changes
  const serverListRef = useRef<FlatList<JellyfinItem> | null>(null);
  const savedServerScrollOffsetRef = useRef(0);
  const isRestoringServerScrollRef = useRef(false);
  const serverScrollRestoreTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const customListRef = useRef<FlatList<UnifiedMediaItem> | null>(null);
  const savedCustomScrollOffsetRef = useRef(0);
  const isRestoringCustomScrollRef = useRef(false);
  const customScrollRestoreTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const restoreServerScrollPosition = useCallback(() => {
    const targetOffset = savedServerScrollOffsetRef.current;
    if (targetOffset <= 0) return;
    isRestoringServerScrollRef.current = true;
    if (serverScrollRestoreTimerRef.current) {
      clearTimeout(serverScrollRestoreTimerRef.current);
    }
    requestAnimationFrame(() => {
      serverListRef.current?.scrollToOffset({ offset: targetOffset, animated: false });
      serverScrollRestoreTimerRef.current = setTimeout(() => {
        serverListRef.current?.scrollToOffset({ offset: targetOffset, animated: false });
        isRestoringServerScrollRef.current = false;
      }, 80);
    });
  }, []);

  const restoreCustomScrollPosition = useCallback(() => {
    const targetOffset = savedCustomScrollOffsetRef.current;
    if (targetOffset <= 0) return;
    isRestoringCustomScrollRef.current = true;
    if (customScrollRestoreTimerRef.current) {
      clearTimeout(customScrollRestoreTimerRef.current);
    }
    requestAnimationFrame(() => {
      customListRef.current?.scrollToOffset({ offset: targetOffset, animated: false });
      customScrollRestoreTimerRef.current = setTimeout(() => {
        customListRef.current?.scrollToOffset({ offset: targetOffset, animated: false });
        isRestoringCustomScrollRef.current = false;
      }, 80);
    });
  }, []);

  useEffect(() => {
    return () => {
      if (serverScrollRestoreTimerRef.current) clearTimeout(serverScrollRestoreTimerRef.current);
      if (customScrollRestoreTimerRef.current) clearTimeout(customScrollRestoreTimerRef.current);
    };
  }, []);

  const handleServerListScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (isFocusedRef.current && !isRestoringServerScrollRef.current) {
      savedServerScrollOffsetRef.current = Math.max(0, e.nativeEvent.contentOffset.y);
    }
  }, []);

  const handleCustomListScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (isFocusedRef.current && !isRestoringCustomScrollRef.current) {
      savedCustomScrollOffsetRef.current = Math.max(0, e.nativeEvent.contentOffset.y);
    }
  }, []);

  // Sorting, filtering & search states
  const [showSearch, setShowSearch] = useState(false);
  const [selectedSort, setSelectedSort] = useState<SortOptionKey>('SortName');
  const [sortOrder, setSortOrder] = useState<'Ascending' | 'Descending'>('Ascending');
  const [selectedGenre, setSelectedGenre] = useState<string>('全部');
  const [selectedStatus, setSelectedStatus] = useState<StatusFilterKey>('all');
  const [selectedYearRange, setSelectedYearRange] = useState<YearRangeKey>('all');
  const [selectedMinRating, setSelectedMinRating] = useState<MinRatingKey>('all');
  const [showFilterModal, setShowFilterModal] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);

  const activeFilterCount = useMemo(
    () =>
      countActiveLibraryFilters({
        selectedGenre,
        selectedStatus,
        selectedYearRange,
        selectedMinRating,
      }),
    [selectedGenre, selectedStatus, selectedYearRange, selectedMinRating]
  );

  const handleResetFilters = useCallback(() => {
    setSelectedGenre('全部');
    setSelectedStatus('all');
    setSelectedYearRange('all');
    setSelectedMinRating('all');
  }, []);

  // Reset saved server list scroll only when user changes library, tab, sort, or filters
  const serverFilterQueryKey = `${selectedLibraryId ?? ''}|${tabMode}|${selectedSort}|${sortOrder}|${selectedGenre}|${selectedStatus}|${selectedYearRange}|${selectedMinRating}`;
  const prevServerQueryKeyRef = useRef(serverFilterQueryKey);
  useEffect(() => {
    if (prevServerQueryKeyRef.current !== serverFilterQueryKey) {
      prevServerQueryKeyRef.current = serverFilterQueryKey;
      savedServerScrollOffsetRef.current = 0;
    }
  }, [serverFilterQueryKey]);

  // Restore scroll position when returning to focused library tab or after column layout change
  useEffect(() => {
    if (isFocused && tabMode === 'server') {
      restoreServerScrollPosition();
    }
  }, [isFocused, tabMode, effectiveColumns, restoreServerScrollPosition]);

  // Custom Mount Sources state
  const customSources = useCustomSources();
  const [userSelectedSourceId, setUserSelectedSourceId] = useState<string | null>(null);
  const selectedSource = useMemo(
    () =>
      (userSelectedSourceId
        ? customSources.find((s) => s.id === userSelectedSourceId)
        : undefined) ??
      customSources[0] ??
      null,
    [customSources, userSelectedSourceId]
  );
  const selectedSourceId = selectedSource?.id ?? null;
  const selectedSourceKey = selectedSource
    ? `${selectedSource.id}|${selectedSource.url}|${selectedSource.basePath || '/'}|${selectedSource.username || ''}`
    : null;

  const [currentPath, setCurrentPath] = useState<string>('/');
  const [pathHistory, setPathHistory] = useState<string[]>([]);
  const [customItems, setCustomItems] = useState<UnifiedMediaItem[]>([]);

  const customLocationKey = `${selectedSourceId ?? ''}|${currentPath}|${tabMode}`;
  const prevCustomLocationKeyRef = useRef(customLocationKey);
  useEffect(() => {
    if (prevCustomLocationKeyRef.current !== customLocationKey) {
      prevCustomLocationKeyRef.current = customLocationKey;
      savedCustomScrollOffsetRef.current = 0;
    }
  }, [customLocationKey]);

  useEffect(() => {
    if (isFocused && tabMode === 'custom') {
      restoreCustomScrollPosition();
    }
  }, [isFocused, tabMode, restoreCustomScrollPosition]);
  const [isCustomLoading, setIsCustomLoading] = useState(false);

  // Quick Action Sheet state for media card long-press
  const [quickActionItem, setQuickActionItem] = useState<JellyfinItem | null>(null);
  const [playlistTargetItem, setPlaylistTargetItem] = useState<JellyfinItem | null>(null);

  // Batch selection mode state
  const [isBatchMode, setIsBatchMode] = useState(false);
  const [selectedItemIds, setSelectedItemIds] = useState<Set<string>>(new Set());
  const [showBatchAddToPlaylist, setShowBatchAddToPlaylist] = useState(false);

  useEffect(() => {
    const active = isBatchMode && tabMode === 'server';
    onBatchModeChange?.(active);
    return () => {
      onBatchModeChange?.(false);
    };
  }, [isBatchMode, tabMode, onBatchModeChange]);

  const handleToggleItemSelection = useCallback((id: string) => {
    setSelectedItemIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }, []);

  const handleSelectAll = useCallback(() => {
    setSelectedItemIds(new Set(items.map((it) => it.Id)));
  }, [items]);

  const handleDeselectAll = useCallback(() => {
    setSelectedItemIds(new Set());
  }, []);

  const handleExitBatchMode = useCallback(() => {
    setIsBatchMode(false);
    setSelectedItemIds(new Set());
  }, []);

  const selectedItemsList = useMemo(() => {
    return items.filter((it) => selectedItemIds.has(it.Id));
  }, [items, selectedItemIds]);

  const handleBatchMarkPlayed = useCallback(async () => {
    if (!client || selectedItemIds.size === 0) return;
    const targetIds = Array.from(selectedItemIds);
    showInfo(`正在批量标记 ${targetIds.length} 部影片为已看...`);

    setItems((prev) =>
      prev.map((it) =>
        selectedItemIds.has(it.Id)
          ? { ...it, UserData: { ...it.UserData, Played: true } }
          : it
      )
    );

    const results = await Promise.allSettled(
      targetIds.map((id) => client.markPlayed(id))
    );
    const succeeded = results.filter((r) => r.status === 'fulfilled').length;
    showSuccess(`已成功标记 ${succeeded} 部影片为已看`);
    handleExitBatchMode();
  }, [client, selectedItemIds, showInfo, showSuccess, handleExitBatchMode]);

  const handleBatchMarkUnplayed = useCallback(async () => {
    if (!client || selectedItemIds.size === 0) return;
    const targetIds = Array.from(selectedItemIds);
    showInfo(`正在批量标记 ${targetIds.length} 部影片为未看...`);

    setItems((prev) =>
      prev.map((it) =>
        selectedItemIds.has(it.Id)
          ? { ...it, UserData: { ...it.UserData, Played: false } }
          : it
      )
    );

    const results = await Promise.allSettled(
      targetIds.map((id) => client.unmarkPlayed(id))
    );
    const succeeded = results.filter((r) => r.status === 'fulfilled').length;
    showSuccess(`已成功标记 ${succeeded} 部影片为未看`);
    handleExitBatchMode();
  }, [client, selectedItemIds, showInfo, showSuccess, handleExitBatchMode]);

  const handleBatchDownload = useCallback(async () => {
    if (!client || selectedItemIds.size === 0) return;
    const targetItems = items.filter((it) => selectedItemIds.has(it.Id));
    showInfo(`正在将 ${targetItems.length} 部影片加入下载队列...`);

    let addedCount = 0;
    for (const it of targetItems) {
      try {
        const mediaSourceId = it.MediaSources?.[0]?.Id || it.Id;
        const streamUrl = client.getStreamingUrl(it.Id, mediaSourceId, 'direct');
        const posterUrl = client.getImageUrl(it.Id, 'Primary', 400);
        await useDownloadStore.getState().addDownload(it, streamUrl, {
          headers: client.accessToken ? { 'X-Emby-Token': client.accessToken } : undefined,
          posterUrl,
        });
        addedCount++;
      } catch {
        // Continue
      }
    }

    showSuccess(`已成功将 ${addedCount} 部影片加入离线下载队列`);
    handleExitBatchMode();
  }, [client, selectedItemIds, items, showInfo, showSuccess, handleExitBatchMode]);

  const handleCardLongPress = useCallback((targetItem: JellyfinItem) => {
    setQuickActionItem(targetItem);
  }, []);

  const handleTogglePlayedFromQuickAction = useCallback(
    async (targetItem: JellyfinItem) => {
      if (!client) return;
      const wasPlayed = Boolean(targetItem.UserData?.Played);
      const next = !wasPlayed;

      setItems((prev) =>
        prev.map((it) =>
          it.Id === targetItem.Id
            ? { ...it, UserData: { ...it.UserData, Played: next } }
            : it
        )
      );

      try {
        if (next) {
          await client.markPlayed(targetItem.Id);
          showSuccess(`《${targetItem.Name}》已标记为已看`);
        } else {
          await client.unmarkPlayed(targetItem.Id);
          showInfo(`《${targetItem.Name}》已标记为未看`);
        }
      } catch {
        setItems((prev) =>
          prev.map((it) =>
            it.Id === targetItem.Id
              ? { ...it, UserData: { ...it.UserData, Played: wasPlayed } }
              : it
          )
        );
        showError('同步观看状态失败');
      }
    },
    [client, showError, showInfo, showSuccess]
  );

  const handleToggleFavoriteFromQuickAction = useCallback(
    async (targetItem: JellyfinItem) => {
      if (!client) return;
      const wasFav = Boolean(targetItem.UserData?.IsFavorite);
      const next = !wasFav;

      setItems((prev) =>
        prev.map((it) =>
          it.Id === targetItem.Id
            ? { ...it, UserData: { ...it.UserData, IsFavorite: next } }
            : it
        )
      );

      try {
        if (next) {
          await client.markFavorite(targetItem.Id);
          showSuccess(`已将《${targetItem.Name}》加入收藏`);
        } else {
          await client.unmarkFavorite(targetItem.Id);
          showInfo(`已将《${targetItem.Name}》移出收藏`);
        }
      } catch {
        setItems((prev) =>
          prev.map((it) =>
            it.Id === targetItem.Id
              ? { ...it, UserData: { ...it.UserData, IsFavorite: wasFav } }
              : it
          )
        );
        showError('同步收藏状态失败');
      }
    },
    [client, showError, showInfo, showSuccess]
  );

  // Load server libraries
  useEffect(() => {
    let isMounted = true;
    Promise.resolve().then(() => {
      if (!isMounted) return;
      setLibraries([]);
      setItems([]);
      setSelectedLibraryId(initialLibraryId);

      if (client && activeServerKey) {
        client
          .getViews()
          .then((views) => {
            if (isMounted) {
              const videoViews = views.filter(
                (v) =>
                  v.CollectionType?.toLowerCase() !== 'music' &&
                  v.CollectionType?.toLowerCase() !== 'audio'
              );
              setLibraries(videoViews);
              if (videoViews.length > 0) {
                setSelectedLibraryId((current) => {
                  const targetId = current || initialLibraryId;
                  if (targetId && videoViews.some((v) => v.Id === targetId)) {
                    return targetId;
                  }
                  return videoViews[0].Id;
                });
              }
            }
          })
          .catch(() => {});
      }
    });
    return () => {
      isMounted = false;
    };
  }, [client, activeServerKey, initialLibraryId]);

  // Load server library items
  useEffect(() => {
    let isMounted = true;
    if (client && selectedLibraryId && tabMode === 'server') {
      Promise.resolve().then(() => {
        if (!isMounted) return;
        setIsLoading(true);

        const currentLib = libraries.find((l) => l.Id === selectedLibraryId);
        const colType = currentLib?.CollectionType?.toLowerCase();
        let includeItemTypes: string | undefined = 'Movie,Series';

        if (colType === 'music' || colType === 'audio') {
          includeItemTypes = 'MusicAlbum,Audio';
        } else if (colType === 'photos') {
          includeItemTypes = 'Photo,Video';
        } else if (colType === 'books') {
          includeItemTypes = 'Book';
        } else if (colType === 'boxsets') {
          includeItemTypes = 'BoxSet';
        } else if (colType === 'homevideos') {
          includeItemTypes = 'Video';
        } else if (!colType || colType === 'mixed' || colType === 'folders') {
          includeItemTypes = undefined;
        }

        const filterParams = buildLibraryFilterParams({
          selectedGenre,
          selectedStatus,
          selectedYearRange,
          selectedMinRating,
        });

        client
          .getItems(selectedLibraryId, {
            recursive: true,
            includeItemTypes,
            sortBy: selectedSort,
            sortOrder,
            ...filterParams,
            limit: 36,
            startIndex: 0,
          })
          .then((fetchedItems) => {
            if (isMounted) {
              const filtered = filterLibraryItemsClientSide(fetchedItems, {
                selectedYearRange,
                selectedMinRating,
              });
              setItems(filtered);
              setHasMore(fetchedItems.length === 36);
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
  }, [
    client,
    selectedLibraryId,
    tabMode,
    libraries,
    selectedSort,
    sortOrder,
    selectedGenre,
    selectedStatus,
    selectedYearRange,
    selectedMinRating,
    showError,
  ]);

  // Load next page on scroll
  const handleLoadMore = useCallback(async () => {
    if (!client || !selectedLibraryId || tabMode !== 'server' || !hasMore || isLoading || isLoadingMore) {
      return;
    }
    setIsLoadingMore(true);
    try {
      const currentLib = libraries.find((l) => l.Id === selectedLibraryId);
      const colType = currentLib?.CollectionType?.toLowerCase();
      let includeItemTypes: string | undefined = 'Movie,Series';

      if (colType === 'music' || colType === 'audio') {
        includeItemTypes = 'MusicAlbum,Audio';
      } else if (colType === 'photos') {
        includeItemTypes = 'Photo,Video';
      } else if (colType === 'books') {
        includeItemTypes = 'Book';
      } else if (colType === 'boxsets') {
        includeItemTypes = 'BoxSet';
      } else if (colType === 'homevideos') {
        includeItemTypes = 'Video';
      } else if (!colType || colType === 'mixed' || colType === 'folders') {
        includeItemTypes = undefined;
      }

      const filterParams = buildLibraryFilterParams({
        selectedGenre,
        selectedStatus,
        selectedYearRange,
        selectedMinRating,
      });

      const moreItems = await client.getItems(selectedLibraryId, {
        recursive: true,
        includeItemTypes,
        sortBy: selectedSort,
        sortOrder,
        ...filterParams,
        startIndex: items.length,
        limit: 36,
      });

      if (moreItems.length > 0) {
        const filteredMore = filterLibraryItemsClientSide(moreItems, {
          selectedYearRange,
          selectedMinRating,
        });
        setItems((prev) => [...prev, ...filteredMore]);
      }
      if (moreItems.length < 36) {
        setHasMore(false);
      }
    } catch {
      // Ignore load more error
    } finally {
      setIsLoadingMore(false);
    }
  }, [
    client,
    selectedLibraryId,
    tabMode,
    hasMore,
    isLoading,
    isLoadingMore,
    libraries,
    selectedSort,
    sortOrder,
    selectedGenre,
    selectedStatus,
    selectedYearRange,
    selectedMinRating,
    items.length,
  ]);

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
    if (tabMode === 'custom' && selectedSourceId && selectedSourceKey) {
      const sourceId = selectedSourceId;
      Promise.resolve().then(() => {
        loadCustomDirectory(sourceId, currentPath);
      });
    }
  }, [tabMode, selectedSourceId, selectedSourceKey, currentPath, loadCustomDirectory]);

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

  const [customExternalTarget, setCustomExternalTarget] = useState<{
    title: string;
    url: string;
  } | null>(null);
  const [customQuickActionItem, setCustomQuickActionItem] = useState<UnifiedMediaItem | null>(null);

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
      const videoSiblings = customItems.filter(
        (it) => it.type === 'video' || it.type === 'episode'
      );
      onPlayUnifiedMedia?.(mediaItem, streamInfo.url, streamInfo.headers, videoSiblings);
    } catch (err: any) {
      showError(`解析播放直链失败: ${err?.message || '未知错误'}`);
    }
  };

  // Long-press quick actions on WebDAV / OpenList media files (External Player / Offline Download)
  const handleCustomItemLongPress = (mediaItem: UnifiedMediaItem) => {
    if (!selectedSourceId || mediaItem.isFolder) return;
    const provider = mediaSourceManager.getProvider(selectedSourceId);
    if (!provider) return;
    setCustomQuickActionItem(mediaItem);
  };

  const handleCustomExternalPlay = async (mediaItem: UnifiedMediaItem) => {
    if (!selectedSourceId) return;
    const provider = mediaSourceManager.getProvider(selectedSourceId);
    if (!provider) return;
    try {
      showInfo(`已挂载「${mediaItem.title}」`);
      const streamInfo = await provider.getStreamInfo(mediaItem.id, mediaItem.path);
      setCustomExternalTarget({ title: mediaItem.title, url: streamInfo.url });
    } catch (err: any) {
      showError(`解析直链失败: ${err?.message || '未知错误'}`);
    }
  };

  const handleCustomOfflineDownload = async (mediaItem: UnifiedMediaItem) => {
    if (!guardProFeature('offline-downloads')) return;
    if (!selectedSourceId) return;
    const provider = mediaSourceManager.getProvider(selectedSourceId);
    if (!provider) return;
    try {
      showInfo(`正在建立「${mediaItem.title}」下载任务...`);
      const streamInfo = await provider.getStreamInfo(mediaItem.id, mediaItem.path);
      const downloadItem = buildCustomMountDownloadItem(mediaItem, streamInfo.url);
      await useDownloadStore.getState().addDownload(downloadItem, streamInfo.url, {
        headers: streamInfo.headers,
        posterUrl: mediaItem.posterUrl,
      });
      showSuccess(`已添加「${mediaItem.title}」至离线下载队列`);
    } catch (err: any) {
      showError(`加入下载失败: ${err?.message || '未知错误'}`);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <View style={styles.container}>
        {/* Header with Segmented Source Mode Toggle & Search / Batch Mode */}
        <View style={styles.header}>
          {isBatchMode ? (
            <View style={styles.batchHeaderRow}>
              <View style={styles.batchCountBadge}>
                <MaterialCommunityIcons
                  name="checkbox-multiple-marked"
                  size={16}
                  color={colors.primary}
                />
                <Text style={styles.batchCountText}>已选 {selectedItemIds.size} 项</Text>
              </View>
              <View style={styles.batchHeaderActions}>
                <TouchableOpacity
                  style={styles.batchHeaderBtn}
                  onPress={
                    selectedItemIds.size === items.length && items.length > 0
                      ? handleDeselectAll
                      : handleSelectAll
                  }
                  activeOpacity={0.7}
                >
                  <Text style={styles.batchHeaderBtnText}>
                    {selectedItemIds.size === items.length && items.length > 0
                      ? '取消全选'
                      : '全选'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.batchHeaderBtn, styles.batchDoneBtn]}
                  onPress={handleExitBatchMode}
                  activeOpacity={0.7}
                >
                  <Text style={styles.batchDoneBtnText}>完成</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            <View style={styles.headerTopRow}>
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
                    服务器
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.segmentBtn,
                    tabMode === 'custom' && styles.segmentBtnActive,
                  ]}
                  onPress={() => {
                    if (isBatchMode) handleExitBatchMode();
                    setTabMode('custom');
                  }}
                  activeOpacity={0.8}
                >
                  <Text
                    style={[
                      styles.segmentBtnText,
                      tabMode === 'custom' && styles.segmentBtnTextActive,
                    ]}
                  >
                    挂载源
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.segmentBtn,
                    tabMode === 'pan115' && styles.segmentBtnActive,
                  ]}
                  onPress={() => {
                    if (isBatchMode) handleExitBatchMode();
                    setTabMode('pan115');
                  }}
                  activeOpacity={0.8}
                >
                  <Text
                    style={[
                      styles.segmentBtnText,
                      tabMode === 'pan115' && styles.segmentBtnTextActive,
                    ]}
                  >
                    115网盘
                  </Text>
                </TouchableOpacity>
              </View>

              <View style={styles.headerActionsRow}>
                {tabMode === 'server' && Boolean(client) && items.length > 0 && (
                  <TouchableOpacity
                    style={styles.headerBatchBtn}
                    onPress={() => setIsBatchMode(true)}
                    activeOpacity={0.75}
                    accessibilityLabel="批量管理"
                  >
                    <MaterialCommunityIcons
                      name="checkbox-multiple-marked-outline"
                      size={18}
                      color={colors.textPrimary}
                    />
                  </TouchableOpacity>
                )}

                {tabMode === 'custom' && (
                  <TouchableOpacity
                    style={styles.headerBatchBtn}
                    onPress={onOpenSourceCenter}
                    activeOpacity={0.75}
                    accessibilityLabel="添加挂载源"
                  >
                    <MaterialCommunityIcons
                      name="plus"
                      size={20}
                      color={colors.primary}
                    />
                  </TouchableOpacity>
                )}

                <TouchableOpacity
                  style={styles.headerSearchBtn}
                  onPress={() => setShowSearch(true)}
                  activeOpacity={0.75}
                  accessibilityLabel="搜索"
                >
                  <MaterialCommunityIcons name="magnify" size={20} color={colors.textPrimary} />
                </TouchableOpacity>
              </View>
            </View>
          )}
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

            {/* Compact Filter, Sort & View Toolbar */}
            {selectedLibraryId && (
              <View style={styles.compactToolbarRow}>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.compactToolbarScroll}
                >
                  <View style={styles.viewModeToggleGroup}>
                    <TouchableOpacity
                      style={[
                        styles.viewModeBtn,
                        viewMode === 'poster' && styles.viewModeBtnActive,
                      ]}
                      onPress={() => handleSetViewMode('poster')}
                      activeOpacity={0.7}
                      accessibilityLabel="海报网格视图"
                    >
                      <MaterialCommunityIcons
                        name="view-grid-outline"
                        size={15}
                        color={viewMode === 'poster' ? colors.primary : colors.textMuted}
                      />
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[
                        styles.viewModeBtn,
                        viewMode === 'backdrop' && styles.viewModeBtnActive,
                      ]}
                      onPress={() => handleSetViewMode('backdrop')}
                      activeOpacity={0.7}
                      accessibilityLabel="剧照画幅视图"
                    >
                      <MaterialCommunityIcons
                        name="view-compact-outline"
                        size={15}
                        color={viewMode === 'backdrop' ? colors.primary : colors.textMuted}
                      />
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[
                        styles.viewModeBtn,
                        viewMode === 'list' && styles.viewModeBtnActive,
                      ]}
                      onPress={() => handleSetViewMode('list')}
                      activeOpacity={0.7}
                      accessibilityLabel="图文列表视图"
                    >
                      <MaterialCommunityIcons
                        name="format-list-bulleted"
                        size={15}
                        color={viewMode === 'list' ? colors.primary : colors.textMuted}
                      />
                    </TouchableOpacity>
                  </View>

                  {/* Current Sort Pill */}
                  <TouchableOpacity
                    style={[styles.compactToolBtn, styles.compactToolBtnActive]}
                    onPress={() =>
                      setSortOrder((prev) => (prev === 'Ascending' ? 'Descending' : 'Ascending'))
                    }
                    onLongPress={() => setShowFilterModal(true)}
                    activeOpacity={0.75}
                  >
                    <MaterialCommunityIcons name="sort" size={14} color={colors.primary} />
                    <Text style={styles.compactToolTextActive} numberOfLines={1}>
                      {SORT_OPTIONS.find((s) => s.key === selectedSort)?.label || '排序'}
                    </Text>
                    <MaterialCommunityIcons
                      name={sortOrder === 'Ascending' ? 'arrow-up' : 'arrow-down'}
                      size={12}
                      color={colors.primary}
                    />
                  </TouchableOpacity>

                  {/* Unified Filter Sheet Trigger */}
                  <TouchableOpacity
                    style={[
                      styles.compactToolBtn,
                      activeFilterCount > 0 && styles.compactToolBtnActive,
                    ]}
                    onPress={() => setShowFilterModal(true)}
                    activeOpacity={0.75}
                  >
                    <MaterialCommunityIcons
                      name="tune-variant"
                      size={14}
                      color={activeFilterCount > 0 ? colors.primary : colors.textSecondary}
                    />
                    <Text
                      style={[
                        styles.compactToolText,
                        activeFilterCount > 0 && styles.compactToolTextActive,
                      ]}
                      numberOfLines={1}
                    >
                      筛选
                      {selectedGenre !== '全部' ? ` · ${selectedGenre}` : ''}
                    </Text>
                    {activeFilterCount > 0 && (
                      <View style={styles.advFilterCountBadge}>
                        <Text style={styles.advFilterCountText}>{activeFilterCount}</Text>
                      </View>
                    )}
                  </TouchableOpacity>
                </ScrollView>
              </View>
            )}

            {/* Media Grid */}
            {!client ? (
              <View style={styles.emptyBox}>
                <MaterialCommunityIcons
                  name="server-network-off"
                  size={44}
                  color={colors.textMuted}
                />
                <Text style={styles.emptyTitle}>未连接媒体服务器</Text>
                <Text style={styles.emptySubtitle}>
                  连接 Emby / Jellyfin 服务器以浏览片库，或切换至挂载源
                </Text>
                <TouchableOpacity
                  style={styles.connectServerSmallBtn}
                  onPress={onOpenSourceCenter}
                  activeOpacity={0.8}
                >
                  <MaterialCommunityIcons name="plus-circle" size={16} color="#FFFFFF" />
                  <Text style={styles.connectServerSmallBtnText}>添加服务器</Text>
                </TouchableOpacity>
              </View>
            ) : isLoading && items.length === 0 ? (
              <View style={styles.loadingBox}>
                <ActivityIndicator size="small" color={colors.primary} />
                <Text style={styles.loadingText}>加载中...</Text>
              </View>
            ) : visibleServerItems.length === 0 ? (
              <View style={styles.emptyBox}>
                <MaterialCommunityIcons
                  name="folder-outline"
                  size={40}
                  color="#7a8296"
                />
                <Text style={styles.emptyTitle}>暂无内容</Text>
              </View>
            ) : (
              <FlatList
                ref={serverListRef}
                key={`media_grid_${viewMode}_${effectiveColumns}`}
                data={visibleServerItems}
                keyExtractor={(item) => item.Id}
                numColumns={effectiveColumns}
                contentContainerStyle={[styles.gridContent, { paddingHorizontal: gridPadding }]}
                columnWrapperStyle={effectiveColumns > 1 ? { gap: gridGap, marginBottom: 16 } : undefined}
                onScroll={handleServerListScroll}
                scrollEventThrottle={16}
                onLayout={restoreServerScrollPosition}
                renderItem={({ item }) => (
                  <MediaCard
                    item={item}
                    variant={viewMode}
                    columns={effectiveColumns}
                    onPress={
                      isBatchMode
                        ? () => handleToggleItemSelection(item.Id)
                        : onSelectMedia
                    }
                    onLongPress={isBatchMode ? undefined : handleCardLongPress}
                    isSelectable={isBatchMode}
                    isSelected={selectedItemIds.has(item.Id)}
                    style={
                      effectiveColumns > 1
                        ? { width: cardWidth, marginRight: 0 }
                        : { marginBottom: 10 }
                    }
                  />
                )}
                onEndReached={handleLoadMore}
                onEndReachedThreshold={0.5}
                ListFooterComponent={
                  isLoadingMore ? (
                    <ActivityIndicator
                      size="small"
                      color={colors.primary}
                      style={{ marginVertical: 16 }}
                    />
                  ) : undefined
                }
              />
            )}
          </>
        )}

        {/* 2. CUSTOM MOUNTS MODE (WebDAV / OpenList) */}
        {tabMode === 'custom' && (
          <CustomMountsBrowser
            customSources={customSources}
            selectedSourceId={selectedSourceId}
            currentPath={currentPath}
            hasPathHistory={pathHistory.length > 0}
            isCustomLoading={isCustomLoading}
            customItems={customItems}
            customListRef={customListRef}
            onSelectSource={(source) => {
              setUserSelectedSourceId(source.id);
              setCurrentPath(source.basePath || '/');
              setPathHistory([]);
            }}
            onOpenSourceCenter={onOpenSourceCenter}
            onNavigateBack={handleNavigateBack}
            onOpenFolder={handleOpenFolder}
            onPlayCustomItem={handlePlayCustomItem}
            onCustomItemLongPress={handleCustomItemLongPress}
            onListScroll={handleCustomListScroll}
            onListLayout={restoreCustomScrollPosition}
          />
        )}

        {/* 3. 115 CLOUD MODE */}
        {tabMode === 'pan115' && (
          <View style={styles.customContainer}>
            <Pan115Screen
              embedded
              isFocused={isFocused}
              onPlayVideo={(payload) => onPlay115Video?.(payload)}
            />
          </View>
        )}

        {/* Floating Batch Action Bar */}
        {isBatchMode && (
          <LibraryBatchActionBar
            selectedCount={selectedItemIds.size}
            insets={insets}
            onMarkPlayed={handleBatchMarkPlayed}
            onMarkUnplayed={handleBatchMarkUnplayed}
            onAddToPlaylist={() => setShowBatchAddToPlaylist(true)}
            onDownload={handleBatchDownload}
          />
        )}
      </View>

      {/* Global Search Modal */}
      <GlobalSearchModal
        visible={showSearch}
        onClose={() => setShowSearch(false)}
        onSelectMedia={onSelectMedia}
        onPlayUnifiedMedia={onPlayUnifiedMedia}
      />

      {/* Quick Action Bottom Sheet for Card Long-Press */}
      <MediaQuickActionModal
        visible={Boolean(quickActionItem)}
        item={quickActionItem}
        onClose={() => setQuickActionItem(null)}
        onPlay={(item) => {
          if (onPlayMedia) {
            onPlayMedia(item);
          } else {
            onSelectMedia(item);
          }
        }}
        onViewDetail={onSelectMedia}
        onTogglePlayed={handleTogglePlayedFromQuickAction}
        onToggleFavorite={handleToggleFavoriteFromQuickAction}
        onAddToPlaylist={(item) => setPlaylistTargetItem(item)}
        onDownload={async (item) => {
          if (!client) return;
          try {
            showInfo(`正在建立「${item.Name}」离线下载任务...`);
            const mediaSourceId = item.MediaSources?.[0]?.Id || item.Id;
            const streamUrl = client.getStreamingUrl(item.Id, mediaSourceId, 'direct');
            const posterUrl = client.getImageUrl(item.Id, 'Primary', 400);
            await useDownloadStore.getState().addDownload(item, streamUrl, {
              headers: client.accessToken ? { 'X-Emby-Token': client.accessToken } : undefined,
              posterUrl,
            });
            showSuccess(`已添加「${item.Name}」至离线下载队列`);
          } catch (err: any) {
            showError(`下载任务创建失败: ${err?.message || '未知错误'}`);
          }
        }}
      />

      {/* Add To Custom Playlist Modal */}
      <AddToPlaylistModal
        visible={Boolean(playlistTargetItem)}
        item={playlistTargetItem}
        posterUrl={
          client && playlistTargetItem?.Id
            ? client.getImageUrl(playlistTargetItem.Id, 'Primary', 300)
            : undefined
        }
        onClose={() => setPlaylistTargetItem(null)}
      />

      {/* Batch Add To Custom Playlist Modal */}
      <AddToPlaylistModal
        visible={showBatchAddToPlaylist}
        items={selectedItemsList}
        onClose={() => {
          setShowBatchAddToPlaylist(false);
          handleExitBatchMode();
        }}
      />

      {/* External Player Launcher for WebDAV / OpenList */}
      <ExternalPlayerModal
        visible={Boolean(customExternalTarget)}
        mediaTitle={customExternalTarget?.title || ''}
        streamUrl={customExternalTarget?.url || ''}
        onClose={() => setCustomExternalTarget(null)}
      />

      {/* Unified Sort & Filter Sheet Modal */}
      <LibraryFilterModal
        visible={showFilterModal}
        insets={insets}
        activeFilterCount={activeFilterCount}
        selectedSort={selectedSort}
        sortOrder={sortOrder}
        selectedStatus={selectedStatus}
        selectedYearRange={selectedYearRange}
        selectedMinRating={selectedMinRating}
        selectedGenre={selectedGenre}
        onResetFilters={handleResetFilters}
        onSelectSort={(key, defaultOrder) => {
          setSelectedSort(key);
          setSortOrder(defaultOrder);
        }}
        onToggleSortOrder={() =>
          setSortOrder((prev) => (prev === 'Ascending' ? 'Descending' : 'Ascending'))
        }
        onSelectStatus={setSelectedStatus}
        onSelectYearRange={setSelectedYearRange}
        onSelectMinRating={setSelectedMinRating}
        onSelectGenre={setSelectedGenre}
        onClose={() => setShowFilterModal(false)}
      />

      {/* Custom Mount Item Long-Press Quick Action Sheet */}
      <CustomSourceActionModal
        item={customQuickActionItem}
        insets={insets}
        onClose={() => setCustomQuickActionItem(null)}
        onPlay={handlePlayCustomItem}
        onExternalPlay={handleCustomExternalPlay}
        onOfflineDownload={handleCustomOfflineDownload}
      />
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  container: {
    flex: 1,
  },
  header: {
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 6,
  },
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  headerActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  viewModeToggleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(118, 118, 128, 0.12)',
    borderRadius: 8,
    padding: 2,
  },
  viewModeBtn: {
    paddingHorizontal: 6,
    paddingVertical: 4,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewModeBtnActive: {
    backgroundColor: colors.surface,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 1.5,
    elevation: 1,
  },
  densityCycleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: colors.primaryLight,
    borderRadius: 8,
    paddingHorizontal: 7,
    paddingVertical: 4.5,
  },
  densityCycleText: {
    color: colors.primary,
    fontSize: 11,
    fontWeight: '700',
  },
  headerSearchBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 2,
    position: 'relative',
  },
  headerBatchBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 2,
  },
  batchHeaderRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  batchCountBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.primaryLight,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
  },
  batchCountText: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.primary,
  },
  batchHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  batchHeaderBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: 'rgba(118, 118, 128, 0.12)',
  },
  batchHeaderBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  batchDoneBtn: {
    backgroundColor: colors.primary,
  },
  batchDoneBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  segmentToggle: {
    flexDirection: 'row',
    backgroundColor: 'rgba(118, 118, 128, 0.12)',
    borderRadius: 9,
    padding: 2,
  },
  segmentBtn: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 7,
  },
  segmentBtnActive: {
    backgroundColor: colors.surface,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.12,
    shadowRadius: 2.5,
    elevation: 2,
  },
  segmentBtnText: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '500',
  },
  segmentBtnTextActive: {
    color: colors.textPrimary,
    fontWeight: '600',
  },
  librariesSelector: {
    paddingBottom: 6,
  },
  librariesScroll: {
    paddingHorizontal: 16,
  },
  libPill: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: 'rgba(118, 118, 128, 0.1)',
    marginRight: 8,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  libPillActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  libPillText: {
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '500',
  },
  libPillTextActive: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
  compactToolbarRow: {
    paddingBottom: 6,
  },
  compactToolbarScroll: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    gap: 6,
  },
  compactToolBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: 'rgba(118, 118, 128, 0.1)',
    maxWidth: 150,
  },
  compactToolBtnActive: {
    backgroundColor: colors.primaryLight,
  },
  compactToolText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '500',
    flexShrink: 1,
  },
  compactToolTextActive: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '600',
    flexShrink: 1,
  },
  shufflePill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: colors.primaryLight,
    gap: 4,
  },
  shufflePillText: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '600',
  },
  advFilterCountBadge: {
    backgroundColor: colors.primary,
    borderRadius: 8,
    minWidth: 15,
    height: 15,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  advFilterCountText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  resetFiltersBtn: {
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: colors.errorLight,
  },
  resetFiltersText: {
    color: colors.error,
    fontSize: 11,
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
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
    marginTop: 12,
    textAlign: 'center',
  },
  emptySubtitle: {
    color: colors.textSecondary,
    fontSize: 12.5,
    marginTop: 6,
    textAlign: 'center',
    lineHeight: 18,
    paddingHorizontal: 20,
  },
  connectServerSmallBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primary,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    marginTop: 16,
    gap: 6,
  },
  connectServerSmallBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  gridContent: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 110,
  },
  customContainer: {
    flex: 1,
  },
});

