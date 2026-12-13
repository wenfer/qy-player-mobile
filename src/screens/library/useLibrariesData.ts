import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  BackHandler,
  FlatList,
  NativeScrollEvent,
  NativeSyntheticEvent,
} from 'react-native';
import { FlashListRef } from '@shopify/flash-list';
import { clientManager } from '../../services/api/client-manager';
import { useAuthStore } from '../../stores/auth-store';
import { JellyfinLibrary, JellyfinItem } from '../../services/api/jellyfin-client';
import { UnifiedMediaItem } from '../../services/media-source/types';
import { storageService } from '../../services/storage/storage-service';
import { useCustomSources } from '../../services/storage/use-custom-sources';
import { mediaSourceManager } from '../../services/media-source/media-source-manager';
import { buildCustomMountDownloadItem } from '../../services/playback/season-download-helper';
import { useDownloadStore } from '../../services/storage/download-store';
import { guardProFeature } from '../../stores/license-store';
import { useDeletedMediaStore } from '../../stores/deleted-media-store';
import { useLibraryLayoutStore } from '../../services/storage/library-layout-store';
import {
  SortOptionKey,
  StatusFilterKey,
  YearRangeKey,
  MinRatingKey,
  buildLibraryFilterParams,
  filterLibraryItemsClientSide,
  countActiveLibraryFilters,
} from '../../services/api/library-filter-helper';

export type LibraryViewMode = 'poster' | 'backdrop' | 'list';
export type LibrarySourceTabMode = 'server' | 'custom' | 'pan115';
export const LIBRARY_VIEW_MODE_KEY = 'library_view_mode';

/**
 * Resolves the Jellyfin `IncludeItemTypes` query filter from a library's collection type.
 */
export function resolveIncludeItemTypes(collectionType?: string): string | undefined {
  const colType = collectionType?.toLowerCase();
  if (colType === 'music' || colType === 'audio') return 'MusicAlbum,Audio';
  if (colType === 'photos') return 'Photo,Video';
  if (colType === 'books') return 'Book';
  if (colType === 'boxsets') return 'BoxSet';
  if (colType === 'homevideos') return 'Video';
  if (!colType || colType === 'mixed' || colType === 'folders') return undefined;
  return 'Movie,Series';
}

export interface UseLibrariesDataParams {
  initialMode: LibrarySourceTabMode;
  initialLibraryId: string | null;
  isFocused: boolean;
  windowWidth: number;
  onSelectUnifiedMedia?: (
    item: UnifiedMediaItem,
    seriesEpisodes?: UnifiedMediaItem[]
  ) => void;
  onPlayUnifiedMedia?: (
    item: UnifiedMediaItem,
    streamUrl?: string,
    headers?: Record<string, string>,
    seriesEpisodes?: UnifiedMediaItem[]
  ) => void;
  onBatchModeChange?: (active: boolean) => void;
  showError: (msg: string) => void;
  showSuccess: (msg: string) => void;
  showInfo: (msg: string) => void;
}

/**
 * Owns library browsing, filtering, scroll restoration, batch operations, and custom mount navigation
 * for LibrariesScreen.
 */
export function useLibrariesData({
  initialMode,
  initialLibraryId,
  isFocused,
  windowWidth,
  onSelectUnifiedMedia,
  onPlayUnifiedMedia,
  onBatchModeChange,
  showError,
  showSuccess,
  showInfo,
}: UseLibrariesDataParams) {
  const activeServer = useAuthStore((s) => s.activeServer);
  const activeServerKey = activeServer
    ? `${activeServer.id}|${activeServer.url}|${activeServer.serverType}`
    : null;
  const client = clientManager.getActiveClient();

  const isFocusedRef = useRef(isFocused);
  useEffect(() => {
    isFocusedRef.current = isFocused;
  }, [isFocused]);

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
    return windowWidth >= 768 ? Math.max(posterColumns, 5) : posterColumns;
  }, [viewMode, windowWidth, posterColumns]);

  const cardWidth = useMemo(() => {
    if (effectiveColumns === 1) return undefined;
    return Math.floor(
      (windowWidth - gridPadding * 2 - gridGap * (effectiveColumns - 1)) / effectiveColumns
    );
  }, [windowWidth, effectiveColumns]);

  const [userTabMode, setUserTabMode] = useState<LibrarySourceTabMode | null>(null);
  const [prevInitialMode, setPrevInitialMode] = useState<LibrarySourceTabMode>(initialMode);
  if (prevInitialMode !== initialMode) {
    setPrevInitialMode(initialMode);
    setUserTabMode(initialMode);
  }
  const tabMode = userTabMode ?? initialMode;
  const setTabMode = setUserTabMode;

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

  const serverListRef = useRef<FlashListRef<JellyfinItem> | null>(null);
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

  const [selectedSort, setSelectedSort] = useState<SortOptionKey>('SortName');
  const [sortOrder, setSortOrder] = useState<'Ascending' | 'Descending'>('Ascending');
  const [selectedGenre, setSelectedGenre] = useState<string>('全部');
  const [selectedStatus, setSelectedStatus] = useState<StatusFilterKey>('all');
  const [selectedYearRange, setSelectedYearRange] = useState<YearRangeKey>('all');
  const [selectedMinRating, setSelectedMinRating] = useState<MinRatingKey>('all');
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

  const serverFilterQueryKey = `${selectedLibraryId ?? ''}|${tabMode}|${selectedSort}|${sortOrder}|${selectedGenre}|${selectedStatus}|${selectedYearRange}|${selectedMinRating}`;
  const prevServerQueryKeyRef = useRef(serverFilterQueryKey);
  useEffect(() => {
    if (prevServerQueryKeyRef.current !== serverFilterQueryKey) {
      prevServerQueryKeyRef.current = serverFilterQueryKey;
      savedServerScrollOffsetRef.current = 0;
    }
  }, [serverFilterQueryKey]);

  useEffect(() => {
    if (isFocused && tabMode === 'server') {
      restoreServerScrollPosition();
    }
  }, [isFocused, tabMode, effectiveColumns, restoreServerScrollPosition]);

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

  const [quickActionItem, setQuickActionItem] = useState<JellyfinItem | null>(null);
  const [playlistTargetItem, setPlaylistTargetItem] = useState<JellyfinItem | null>(null);
  const [isBatchMode, setIsBatchMode] = useState(false);
  const [selectedItemIds, setSelectedItemIds] = useState<Set<string>>(new Set());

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

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (isFocusedRef.current && tabMode === 'server' && isBatchMode) {
        handleExitBatchMode();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [tabMode, isBatchMode, handleExitBatchMode]);

  const selectedItemsList = useMemo(
    () => items.filter((it) => selectedItemIds.has(it.Id)),
    [items, selectedItemIds]
  );

  const handleBatchMarkPlayed = useCallback(async () => {
    if (!client || selectedItemIds.size === 0) return;
    const targetIds = Array.from(selectedItemIds);
    showInfo(`正在批量标记 ${targetIds.length} 部影片为已看...`);

    setItems((prev) =>
      prev.map((it) =>
        selectedItemIds.has(it.Id) ? { ...it, UserData: { ...it.UserData, Played: true } } : it
      )
    );

    const results = await Promise.allSettled(targetIds.map((id) => client.markPlayed(id)));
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
        selectedItemIds.has(it.Id) ? { ...it, UserData: { ...it.UserData, Played: false } } : it
      )
    );

    const results = await Promise.allSettled(targetIds.map((id) => client.unmarkPlayed(id)));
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
          it.Id === targetItem.Id ? { ...it, UserData: { ...it.UserData, Played: next } } : it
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
          it.Id === targetItem.Id ? { ...it, UserData: { ...it.UserData, IsFavorite: next } } : it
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

  useEffect(() => {
    let isMounted = true;
    if (client && selectedLibraryId && tabMode === 'server') {
      Promise.resolve().then(() => {
        if (!isMounted) return;
        setIsLoading(true);

        const currentLib = libraries.find((l) => l.Id === selectedLibraryId);
        const includeItemTypes = resolveIncludeItemTypes(currentLib?.CollectionType);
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

  const handleLoadMore = useCallback(async () => {
    if (!client || !selectedLibraryId || tabMode !== 'server' || !hasMore || isLoading || isLoadingMore) {
      return;
    }
    setIsLoadingMore(true);
    try {
      const currentLib = libraries.find((l) => l.Id === selectedLibraryId);
      const includeItemTypes = resolveIncludeItemTypes(currentLib?.CollectionType);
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

  const customDirReqIdRef = useRef(0);

  const loadCustomDirectory = useCallback(
    async (sourceId: string, dirPath: string) => {
      const reqId = ++customDirReqIdRef.current;
      const provider = mediaSourceManager.getProvider(sourceId);
      if (!provider) {
        setCustomItems([]);
        return;
      }

      setIsCustomLoading(true);
      try {
        const result = await provider.getDirectory(dirPath);
        if (reqId !== customDirReqIdRef.current) return;
        setCustomItems(result.items);
      } catch (err: unknown) {
        if (reqId !== customDirReqIdRef.current) return;
        const msg = err instanceof Error ? err.message : '网络连接超时';
        showError(`读取目录失败: ${msg}`);
        setCustomItems([]);
      } finally {
        if (reqId === customDirReqIdRef.current) {
          setIsCustomLoading(false);
        }
      }
    },
    [showError]
  );

  useEffect(() => {
    if (tabMode === 'custom' && selectedSourceId && selectedSourceKey) {
      const sourceId = selectedSourceId;
      Promise.resolve().then(() => {
        void loadCustomDirectory(sourceId, currentPath);
      });
    }
  }, [tabMode, selectedSourceId, selectedSourceKey, currentPath, loadCustomDirectory]);

  const handleOpenFolder = useCallback(
    (folderItem: UnifiedMediaItem) => {
      const nextPath = folderItem.path || folderItem.id;
      setPathHistory((prev) => [...prev, currentPath]);
      setCurrentPath(nextPath);
    },
    [currentPath]
  );

  const handleNavigateBack = useCallback(() => {
    if (pathHistory.length === 0) return;
    const prevHistory = [...pathHistory];
    const prevPath = prevHistory.pop() || '/';
    setPathHistory(prevHistory);
    setCurrentPath(prevPath);
  }, [pathHistory]);

  const [customExternalTarget, setCustomExternalTarget] = useState<{
    title: string;
    url: string;
  } | null>(null);
  const [customQuickActionItem, setCustomQuickActionItem] = useState<UnifiedMediaItem | null>(null);

  const handlePlayCustomItem = useCallback(
    async (mediaItem: UnifiedMediaItem) => {
      if (!selectedSourceId) return;
      const provider = mediaSourceManager.getProvider(selectedSourceId);
      if (!provider) return;

      showInfo(`正在解析「${mediaItem.title}」直链...`);
      try {
        const streamInfo = await provider.getStreamInfo(mediaItem.id, mediaItem.path);
        const videoSiblings = customItems.filter(
          (it) => !it.isFolder && (it.type === 'video' || it.type === 'episode' || it.type === 'movie')
        );
        onPlayUnifiedMedia?.(mediaItem, streamInfo.url, streamInfo.headers, videoSiblings);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : '未知错误';
        showError(`解析播放直链失败: ${msg}`);
      }
    },
    [customItems, onPlayUnifiedMedia, selectedSourceId, showError, showInfo]
  );

  const handlePressCustomItem = useCallback(
    (mediaItem: UnifiedMediaItem) => {
      if (onSelectUnifiedMedia) {
        const videoSiblings = customItems.filter(
          (it) => !it.isFolder && (it.type === 'video' || it.type === 'episode' || it.type === 'movie')
        );
        onSelectUnifiedMedia(mediaItem, videoSiblings);
        return;
      }
      void handlePlayCustomItem(mediaItem);
    },
    [customItems, handlePlayCustomItem, onSelectUnifiedMedia]
  );

  const handleCustomItemLongPress = useCallback(
    (mediaItem: UnifiedMediaItem) => {
      if (!selectedSourceId || mediaItem.isFolder) return;
      const provider = mediaSourceManager.getProvider(selectedSourceId);
      if (!provider) return;
      setCustomQuickActionItem(mediaItem);
    },
    [selectedSourceId]
  );

  const handleCustomExternalPlay = useCallback(
    async (mediaItem: UnifiedMediaItem) => {
      if (!selectedSourceId) return;
      const provider = mediaSourceManager.getProvider(selectedSourceId);
      if (!provider) return;
      try {
        showInfo(`已挂载「${mediaItem.title}」`);
        const streamInfo = await provider.getStreamInfo(mediaItem.id, mediaItem.path);
        setCustomExternalTarget({ title: mediaItem.title, url: streamInfo.url });
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : '未知错误';
        showError(`解析直链失败: ${msg}`);
      }
    },
    [selectedSourceId, showError, showInfo]
  );

  const handleCustomOfflineDownload = useCallback(
    async (mediaItem: UnifiedMediaItem) => {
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
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : '未知错误';
        showError(`加入下载失败: ${msg}`);
      }
    },
    [selectedSourceId, showError, showInfo, showSuccess]
  );

  return {
    client,
    viewMode,
    handleSetViewMode,
    gridPadding,
    gridGap,
    effectiveColumns,
    cardWidth,
    tabMode,
    setTabMode,
    libraries,
    selectedLibraryId,
    setSelectedLibraryId,
    items,
    visibleServerItems,
    isLoading,
    hasMore,
    isLoadingMore,
    serverListRef,
    customListRef,
    restoreServerScrollPosition,
    restoreCustomScrollPosition,
    handleServerListScroll,
    handleCustomListScroll,
    selectedSort,
    setSelectedSort,
    sortOrder,
    setSortOrder,
    selectedGenre,
    setSelectedGenre,
    selectedStatus,
    setSelectedStatus,
    selectedYearRange,
    setSelectedYearRange,
    selectedMinRating,
    setSelectedMinRating,
    activeFilterCount,
    handleResetFilters,
    customSources,
    selectedSourceId,
    setUserSelectedSourceId,
    currentPath,
    setCurrentPath,
    pathHistory,
    setPathHistory,
    customItems,
    isCustomLoading,
    quickActionItem,
    setQuickActionItem,
    playlistTargetItem,
    setPlaylistTargetItem,
    isBatchMode,
    setIsBatchMode,
    selectedItemIds,
    selectedItemsList,
    handleToggleItemSelection,
    handleSelectAll,
    handleDeselectAll,
    handleExitBatchMode,
    handleBatchMarkPlayed,
    handleBatchMarkUnplayed,
    handleBatchDownload,
    handleCardLongPress,
    handleTogglePlayedFromQuickAction,
    handleToggleFavoriteFromQuickAction,
    handleLoadMore,
    handleOpenFolder,
    handleNavigateBack,
    customExternalTarget,
    setCustomExternalTarget,
    customQuickActionItem,
    setCustomQuickActionItem,
    handlePlayCustomItem,
    handlePressCustomItem,
    handleCustomItemLongPress,
    handleCustomExternalPlay,
    handleCustomOfflineDownload,
  };
}
