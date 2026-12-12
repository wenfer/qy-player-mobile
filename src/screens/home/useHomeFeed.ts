import { useState, useEffect, useCallback, useRef } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { useAuthStore } from '../../stores/auth-store';
import { clientManager } from '../../services/api/client-manager';
import { JellyfinLibrary, JellyfinItem } from '../../services/api/jellyfin-client';
import { useCustomSources } from '../../services/storage/use-custom-sources';
import { usePan115Store } from '../../stores/pan115-store';
import { useDownloadStore } from '../../services/storage/download-store';
import { useLocalMediaStore } from '../../services/storage/local-media-store';
import { deduplicateNextUpEpisodes } from '../../services/api/library-filter-helper';
import {
  getRecentPlaybackProgress,
  clearRecentPlaybackProgress,
} from '../../services/storage/watch-history-store';
import { mergeRecentProgressIntoItem } from '../../services/playback/resume-seek-helper';

export interface UseHomeFeedParams {
  showSuccess: (msg: string) => void;
  showError: (msg: string) => void;
  showInfo: (msg: string) => void;
}

/**
 * Owns home feed data fetching, focus-refresh cooldown, quick actions, and reconnect state
 * for HomeScreen.
 */
export function useHomeFeed({
  showSuccess,
  showError,
  showInfo,
}: UseHomeFeedParams) {
  const { activeServer, reconnect, reconnectStatus, isReconnecting } = useAuthStore();

  const [librarySections, setLibrarySections] = useState<
    { library: JellyfinLibrary; items: JellyfinItem[] }[]
  >([]);
  const [continueWatching, setContinueWatching] = useState<JellyfinItem[]>([]);
  const [nextUpItems, setNextUpItems] = useState<JellyfinItem[]>([]);
  const [latestItems, setLatestItems] = useState<JellyfinItem[]>([]);
  const [collections, setCollections] = useState<JellyfinItem[]>([]);
  const [isLoading, setIsLoading] = useState(Boolean(activeServer));
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const localVideos = useLocalMediaStore((s) => s.items);
  const { isLoggedIn: isPan115LoggedIn, user: pan115User } = usePan115Store();
  const customSources = useCustomSources();
  const hasAnyFallbackSource = customSources.length > 0 || isPan115LoggedIn;

  const [playlistTargetItem, setPlaylistTargetItem] = useState<JellyfinItem | null>(null);
  const [quickActionItem, setQuickActionItem] = useState<JellyfinItem | null>(null);

  const handleCardLongPress = useCallback((item: JellyfinItem) => {
    setQuickActionItem(item);
  }, []);

  const handleContinueWatchingLongPress = useCallback((item: JellyfinItem) => {
    setQuickActionItem(item);
  }, []);

  const updateItemUserData = useCallback(
    (itemId: string, patch: Partial<NonNullable<JellyfinItem['UserData']>>) => {
      const patchList = (list: JellyfinItem[]) =>
        list.map((it) =>
          it.Id === itemId ? { ...it, UserData: { ...it.UserData, ...patch } } : it
        );
      setLatestItems(patchList);
      setCollections(patchList);
      setLibrarySections((prev) =>
        prev.map((sec) => ({ ...sec, items: patchList(sec.items) }))
      );
    },
    []
  );

  const handleTogglePlayedFromQuickAction = useCallback(
    async (targetItem: JellyfinItem) => {
      const client = clientManager.getActiveClient();
      if (!client) return;
      const wasPlayed = Boolean(targetItem.UserData?.Played);
      const next = !wasPlayed;

      updateItemUserData(targetItem.Id, { Played: next });

      try {
        if (next) {
          await client.markPlayed(targetItem.Id);
          showSuccess(`《${targetItem.Name}》已标记为已看`);
        } else {
          await client.unmarkPlayed(targetItem.Id);
          showInfo(`《${targetItem.Name}》已标记为未看`);
        }
      } catch {
        updateItemUserData(targetItem.Id, { Played: wasPlayed });
        showError('同步观看状态失败');
      }
    },
    [updateItemUserData, showSuccess, showInfo, showError]
  );

  const handleToggleFavoriteFromQuickAction = useCallback(
    async (targetItem: JellyfinItem) => {
      const client = clientManager.getActiveClient();
      if (!client) return;
      const wasFav = Boolean(targetItem.UserData?.IsFavorite);
      const next = !wasFav;

      updateItemUserData(targetItem.Id, { IsFavorite: next });

      try {
        if (next) {
          await client.markFavorite(targetItem.Id);
          showSuccess(`已将《${targetItem.Name}》加入收藏`);
        } else {
          await client.unmarkFavorite(targetItem.Id);
          showInfo(`已将《${targetItem.Name}》移出收藏`);
        }
      } catch {
        updateItemUserData(targetItem.Id, { IsFavorite: wasFav });
        showError('同步收藏状态失败');
      }
    },
    [updateItemUserData, showSuccess, showInfo, showError]
  );

  const fetchHomePayload = useCallback(async () => {
    const client = clientManager.getActiveClient();
    if (!client) return null;

    const [viewsResult, continueResult, nextUpResult, latestResult, collectionsResult] =
      await Promise.allSettled([
        client.getViews(),
        client.getContinueWatching(),
        typeof client.getNextUpEpisodes === 'function'
          ? client.getNextUpEpisodes(16)
          : Promise.resolve([]),
        client.getLatestMedia(undefined, 16),
        client.getCollections(),
      ]);

    const resolvedContinue =
      continueResult.status === 'fulfilled' ? continueResult.value : undefined;
    const resolvedNextUp =
      nextUpResult.status === 'fulfilled'
        ? deduplicateNextUpEpisodes(nextUpResult.value, resolvedContinue ?? [])
        : undefined;
    const resolvedLatest =
      latestResult.status === 'fulfilled' ? latestResult.value : undefined;
    const resolvedCollections =
      collectionsResult.status === 'fulfilled' ? collectionsResult.value : undefined;

    let resolvedSections: { library: JellyfinLibrary; items: JellyfinItem[] }[] | undefined;
    if (viewsResult.status === 'fulfilled') {
      const excludedTypes = new Set(['music', 'audio', 'boxsets', 'playlists']);
      const mediaLibraries = viewsResult.value.filter(
        (lib) => !excludedTypes.has((lib.CollectionType || '').toLowerCase())
      );
      const sectionResults = await Promise.allSettled(
        mediaLibraries.map(async (lib) => ({
          library: lib,
          items: await client.getLatestMedia(lib.Id, 12),
        }))
      );
      resolvedSections = sectionResults
        .filter(
          (res): res is PromiseFulfilledResult<{ library: JellyfinLibrary; items: JellyfinItem[] }> =>
            res.status === 'fulfilled' && res.value.items.length > 0
        )
        .map((res) => res.value);
    }

    return {
      continueWatching: resolvedContinue,
      nextUpItems: resolvedNextUp,
      latestItems: resolvedLatest,
      collections: resolvedCollections,
      librarySections: resolvedSections,
    };
  }, []);

  const applyHomePayload = useCallback(
    (payload: Awaited<ReturnType<typeof fetchHomePayload>>) => {
      if (!payload) return;
      const withRecent = (list: JellyfinItem[]) =>
        list.map((it) =>
          mergeRecentProgressIntoItem(it, getRecentPlaybackProgress(it.Id, 120000))
        );
      if (payload.continueWatching) setContinueWatching(withRecent(payload.continueWatching));
      if (payload.nextUpItems) setNextUpItems(withRecent(payload.nextUpItems));
      if (payload.latestItems) setLatestItems(withRecent(payload.latestItems));
      if (payload.collections) setCollections(payload.collections);
      if (payload.librarySections) {
        setLibrarySections(
          payload.librarySections.map((sec) => ({
            ...sec,
            items: withRecent(sec.items),
          }))
        );
      }
    },
    []
  );

  const fetchHomeContent = useCallback(async () => {
    try {
      const payload = await fetchHomePayload();
      applyHomePayload(payload);
      setLoadError(null);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '加载首页数据失败';
      setLoadError(msg);
      showError(msg);
    } finally {
      setIsLoading(false);
      setRefreshing(false);
    }
  }, [fetchHomePayload, applyHomePayload, showError]);

  const activeServerKey = activeServer
    ? `${activeServer.id}|${activeServer.url}|${activeServer.serverType}`
    : null;
  const hasMountedFocusRef = useRef(false);
  const lastFocusFetchAtRef = useRef(0);

  useEffect(() => {
    let isMounted = true;
    Promise.resolve().then(() => {
      if (!isMounted) return;
      setContinueWatching([]);
      setNextUpItems([]);
      setLatestItems([]);
      setCollections([]);
      setLibrarySections([]);
      setLoadError(null);

      if (activeServerKey) {
        setIsLoading(true);
        lastFocusFetchAtRef.current = Date.now();
        fetchHomePayload()
          .then((payload) => {
            if (isMounted) {
              applyHomePayload(payload);
              setLoadError(null);
              lastFocusFetchAtRef.current = Date.now();
              setIsLoading(false);
            }
          })
          .catch((err: unknown) => {
            if (isMounted) {
              setLoadError(err instanceof Error ? err.message : '加载首页数据失败');
              setIsLoading(false);
            }
          });
      } else {
        setIsLoading(false);
      }
    });
    return () => {
      isMounted = false;
    };
  }, [activeServerKey, fetchHomePayload, applyHomePayload]);

  useFocusEffect(
    useCallback(() => {
      if (!hasMountedFocusRef.current) {
        hasMountedFocusRef.current = true;
        return;
      }
      if (!activeServerKey) return;
      const now = Date.now();
      if (now - lastFocusFetchAtRef.current < 15000) return;
      lastFocusFetchAtRef.current = now;
      let isActive = true;
      fetchHomePayload()
        .then((payload) => {
          if (isActive) {
            applyHomePayload(payload);
            lastFocusFetchAtRef.current = Date.now();
          }
        })
        .catch(() => {});
      return () => {
        isActive = false;
      };
    }, [activeServerKey, fetchHomePayload, applyHomePayload])
  );

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    void fetchHomeContent();
  }, [fetchHomeContent]);

  const handleClearContinueProgress = useCallback(
    async (item: JellyfinItem) => {
      const client = clientManager.getActiveClient();
      if (!client) return;
      try {
        await client.clearPlaybackProgress(item.Id);
        clearRecentPlaybackProgress(item.Id);
        setContinueWatching((prev) => prev.filter((i) => i.Id !== item.Id));
        showSuccess('已从继续观看中移除');
      } catch {
        showError('移除失败，请稍后重试');
      }
    },
    [showSuccess, showError]
  );

  const handleManualReconnect = useCallback(async () => {
    showInfo('正在重新连接服务器...');
    const ok = await reconnect();
    if (ok) {
      showSuccess('重新连接成功');
      void fetchHomeContent();
    } else {
      showError('重连失败，请检查网络');
    }
  }, [fetchHomeContent, reconnect, showError, showInfo, showSuccess]);

  const handleQuickActionDownload = useCallback(
    async (item: JellyfinItem) => {
      const client = clientManager.getActiveClient();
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
    },
    [showError, showInfo, showSuccess]
  );

  const getPosterUrl = useCallback((item: JellyfinItem | null): string | undefined => {
    const client = clientManager.getActiveClient();
    return client && item?.Id ? client.getImageUrl(item.Id, 'Primary', 300) : undefined;
  }, []);

  return {
    activeServer,
    reconnectStatus,
    isReconnecting,
    librarySections,
    continueWatching,
    nextUpItems,
    latestItems,
    collections,
    isLoading,
    loadError,
    refreshing,
    localVideos,
    isPan115LoggedIn,
    pan115User,
    customSources,
    hasAnyFallbackSource,
    playlistTargetItem,
    setPlaylistTargetItem,
    quickActionItem,
    setQuickActionItem,
    onRefresh,
    fetchHomeContent,
    handleCardLongPress,
    handleContinueWatchingLongPress,
    handleTogglePlayedFromQuickAction,
    handleToggleFavoriteFromQuickAction,
    handleClearContinueProgress,
    handleManualReconnect,
    handleQuickActionDownload,
    getPosterUrl,
  };
}
