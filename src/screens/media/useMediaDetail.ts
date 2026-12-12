import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { Alert } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import {
  extractParentFolderPath,
  JellyfinItem,
  JellyfinPerson,
} from '../../services/api/jellyfin-client';
import { withTimeout } from '../../services/network/timeout-helper';
import { useDeletedMediaStore } from '../../stores/deleted-media-store';
import { clientManager } from '../../services/api/client-manager';
import { selectSeasonEpisodesForDownload } from '../../services/playback/season-download-helper';
import { useBookmarkStore } from '../../services/storage/bookmark-store';
import { extractMediaSpecs } from '../../services/playback/media-spec-helper';
import { evaluateAndRankVersions } from '../../services/playback/smart-version-selector';
import { usePlaybackSettingsStore } from '../../services/storage/playback-settings';
import { useDownloadStore } from '../../services/storage/download-store';
import {
  getRecentPlaybackProgress,
  clearRecentPlaybackProgress,
} from '../../services/storage/watch-history-store';
import {
  mergeRecentProgressIntoItem,
  pickSeriesTargetEpisodeIndex,
  resolveItemResumeSeconds,
} from '../../services/playback/resume-seek-helper';
import { traktService } from '../../services/sync/trakt-service';
import { useSyncSettingsStore } from '../../services/storage/sync-settings';
import { guardProFeature, useLicenseStore } from '../../stores/license-store';
import { sortBoxSetItems, sortEpisodes } from '../../core/utils/media-navigation-helpers';
import { UnifiedMediaItem } from '../../services/media-source/types';
import {
  adaptUnifiedMediaToDetailItem,
  resolveUnifiedPlayStream,
} from './media-detail-adapter';

export interface UseMediaDetailParams {
  itemId: string;
  initialItem?: JellyfinItem;
  unifiedItem?: UnifiedMediaItem;
  unifiedSeriesEpisodes?: UnifiedMediaItem[];
  onBack: () => void;
  onPlay: (
    item: JellyfinItem,
    episode?: JellyfinItem,
    nextEpisode?: JellyfinItem,
    seriesEpisodes?: JellyfinItem[],
    options?: { initialStartTimeSeconds?: number }
  ) => void;
  onPlayUnifiedMedia?: (
    item: UnifiedMediaItem,
    customStreamUrl?: string,
    customHeaders?: Record<string, string>,
    seriesEpisodes?: UnifiedMediaItem[],
    options?: { initialStartTimeSeconds?: number }
  ) => void;
  onSelectMedia?: (item: JellyfinItem) => void;
  showError: (msg: string) => void;
  showSuccess: (msg: string) => void;
  showInfo: (msg: string) => void;
}

/**
 * Encapsulates data loading, optimistic status mutations, downloads, deletion, and playback
 * orchestration for MediaDetailScreen across both server and unified mount items.
 */
export function useMediaDetail({
  itemId,
  initialItem,
  unifiedItem,
  unifiedSeriesEpisodes,
  onBack,
  onPlay,
  onPlayUnifiedMedia,
  onSelectMedia,
  showError,
  showSuccess,
  showInfo,
}: UseMediaDetailParams) {
  const client = clientManager.getActiveClient();
  const isUnifiedSource = Boolean(unifiedItem);
  const initialResolvedItem = useMemo(
    () =>
      unifiedItem
        ? adaptUnifiedMediaToDetailItem(
            unifiedItem,
            getRecentPlaybackProgress(unifiedItem.id, 120000)
          )
        : initialItem,
    [unifiedItem, initialItem]
  );

  const [item, setItem] = useState<JellyfinItem | undefined>(initialResolvedItem);
  const [isLoading, setIsLoading] = useState(
    Boolean(!initialResolvedItem && !isUnifiedSource && client)
  );
  const [loadError, setLoadError] = useState<string | null>(
    !initialResolvedItem && !isUnifiedSource && !client ? '未连接到媒体服务器' : null
  );
  const [reloadTick, setReloadTick] = useState(0);

  const [seasons, setSeasons] = useState<JellyfinItem[]>([]);
  const [selectedSeasonId, setSelectedSeasonId] = useState<string | null>(null);
  const [episodes, setEpisodes] = useState<JellyfinItem[]>([]);
  const [loadedEpisodesKey, setLoadedEpisodesKey] = useState<string | null>(null);
  const seriesId = item?.Type === 'Series' ? item.Id : null;
  const expectedEpisodesKey =
    client && seriesId && selectedSeasonId ? `${seriesId}:${selectedSeasonId}` : null;
  const isLoadingEpisodes = Boolean(
    expectedEpisodesKey && loadedEpisodesKey !== expectedEpisodesKey
  );
  const [selectedPerson, setSelectedPerson] = useState<JellyfinPerson | null>(null);

  const [collectionItems, setCollectionItems] = useState<JellyfinItem[]>([]);
  const [fetchedBoxSetId, setFetchedBoxSetId] = useState<string | null>(null);
  const isLoadingCollection = Boolean(item?.Type === 'BoxSet' && fetchedBoxSetId !== item.Id);

  const [similarItems, setSimilarItems] = useState<JellyfinItem[]>([]);
  const [backdropLoadFailed, setBackdropLoadFailed] = useState(false);
  const [posterLoadFailed, setPosterLoadFailed] = useState(false);
  const [failedStillUrls, setFailedStillUrls] = useState<Set<string>>(() => new Set());
  const [previewStillIndex, setPreviewStillIndex] = useState<number | null>(null);
  const [prevItemId, setPrevItemId] = useState(itemId);

  if (prevItemId !== itemId) {
    setPrevItemId(itemId);
    setBackdropLoadFailed(false);
    setPosterLoadFailed(false);
    setFailedStillUrls(new Set());
    setPreviewStillIndex(null);
    if (unifiedItem) {
      setItem(
        adaptUnifiedMediaToDetailItem(
          unifiedItem,
          getRecentPlaybackProgress(unifiedItem.id, 120000)
        )
      );
      setLoadError(null);
      setIsLoading(false);
    }
  }

  const [isDeletingMedia, setIsDeletingMedia] = useState(false);
  const { trakt: traktConfig } = useSyncSettingsStore();
  const { items: downloadQueueItems, getItemDownload, addDownload, removeDownload } =
    useDownloadStore();
  const { bookmarks: allBookmarks } = useBookmarkStore();
  const savedBookmarks = useMemo(
    () => (item?.Id ? allBookmarks[item.Id] || [] : []),
    [allBookmarks, item?.Id]
  );

  const [selectedMediaSourceId, setSelectedMediaSourceId] = useState<string | null>(null);
  const availableMediaSources = useMemo(() => item?.MediaSources || [], [item?.MediaSources]);

  const smartVersionPreference = usePlaybackSettingsStore((s) => s.smartVersionPreference);
  const { recommendedSourceId } = useMemo(
    () => evaluateAndRankVersions(availableMediaSources, smartVersionPreference),
    [availableMediaSources, smartVersionPreference]
  );

  const effectiveMediaSourceId =
    selectedMediaSourceId || recommendedSourceId || availableMediaSources[0]?.Id || null;

  const handleSelectPersonWork = useCallback(
    (selectedWork: JellyfinItem) => {
      setSelectedPerson(null);
      if (onSelectMedia) {
        onSelectMedia(selectedWork);
        return;
      }
      setItem(selectedWork);
      if (client) {
        setIsLoading(true);
        client
          .getItemDetails(selectedWork.Id)
          .then((detailed) => {
            setItem(detailed);
          })
          .finally(() => setIsLoading(false));
      }
    },
    [client, onSelectMedia]
  );

  const [isDescending, setIsDescending] = useState(true);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

  const mediaSpecs = useMemo(() => extractMediaSpecs(item), [item]);
  const chronologicalEpisodes = useMemo(() => sortEpisodes(episodes, false), [episodes]);
  const displayedEpisodes = useMemo(() => sortEpisodes(episodes, isDescending), [episodes, isDescending]);

  const handleEpisodePress = useCallback(
    (ep: JellyfinItem) => {
      if (!item) return;
      const chronoIdx = chronologicalEpisodes.findIndex((e) => e.Id === ep.Id);
      const nextEp = chronoIdx >= 0 ? chronologicalEpisodes[chronoIdx + 1] : undefined;
      onPlay(item, ep, nextEp, chronologicalEpisodes);
    },
    [chronologicalEpisodes, item, onPlay]
  );

  const isFavorite = Boolean(item?.UserData?.IsFavorite);
  const isPlayed = Boolean(item?.UserData?.Played);

  const handleToggleFavorite = useCallback(async () => {
    if (!client || !item) return;
    const next = !isFavorite;
    setItem((prev) =>
      prev ? { ...prev, UserData: { ...prev.UserData, IsFavorite: next } } : undefined
    );

    try {
      if (next) {
        await client.markFavorite(item.Id);
        showSuccess('已加入收藏');
      } else {
        await client.unmarkFavorite(item.Id);
        showInfo('已取消收藏');
      }
    } catch {
      setItem((prev) =>
        prev ? { ...prev, UserData: { ...prev.UserData, IsFavorite: isFavorite } } : undefined
      );
      showError('同步收藏状态失败');
    }
  }, [client, isFavorite, item, showError, showInfo, showSuccess]);

  const handleTogglePlayed = useCallback(async () => {
    if (!client || !item) return;
    const next = !isPlayed;
    setItem((prev) =>
      prev ? { ...prev, UserData: { ...prev.UserData, Played: next } } : undefined
    );

    try {
      if (next) {
        await client.markPlayed(item.Id);
        showSuccess('已标记为已看');
        if (traktConfig.enabled && useLicenseStore.getState().hasFeature('trakt-sync')) {
          traktService.syncWatchedToTrakt(item);
        }
      } else {
        await client.unmarkPlayed(item.Id);
        showInfo('已标记为未看');
      }
    } catch {
      setItem((prev) =>
        prev ? { ...prev, UserData: { ...prev.UserData, Played: isPlayed } } : undefined
      );
      showError('同步观看状态失败');
    }
  }, [client, isPlayed, item, showError, showInfo, showSuccess, traktConfig.enabled]);

  const handleToggleEpisodePlayed = useCallback(
    async (ep: JellyfinItem, e: { stopPropagation?: () => void }) => {
      e?.stopPropagation?.();
      if (!client) return;
      const wasPlayed = Boolean(ep.UserData?.Played);
      const next = !wasPlayed;

      setEpisodes((prev) =>
        prev.map((it) =>
          it.Id === ep.Id ? { ...it, UserData: { ...it.UserData, Played: next } } : it
        )
      );

      try {
        if (next) {
          await client.markPlayed(ep.Id);
          showSuccess(`第 ${ep.IndexNumber ?? 1} 集已标记为已看`);
        } else {
          await client.unmarkPlayed(ep.Id);
          showInfo(`第 ${ep.IndexNumber ?? 1} 集已标记为未看`);
        }
      } catch {
        setEpisodes((prev) =>
          prev.map((it) =>
            it.Id === ep.Id ? { ...it, UserData: { ...it.UserData, Played: wasPlayed } } : it
          )
        );
        showError('更新分集状态失败');
      }
    },
    [client, showError, showInfo, showSuccess]
  );

  const isAllEpisodesWatched = useMemo(
    () => episodes.length > 0 && episodes.every((ep) => ep.UserData?.Played),
    [episodes]
  );

  const handleToggleAllEpisodesWatched = useCallback(async () => {
    if (!client || episodes.length === 0) return;
    const targetStatus = !isAllEpisodesWatched;
    const prevEpisodes = episodes;

    setEpisodes((prev) =>
      prev.map((ep) => ({
        ...ep,
        UserData: { ...ep.UserData, Played: targetStatus },
      }))
    );

    try {
      await Promise.all(
        episodes.map((ep) =>
          targetStatus ? client.markPlayed(ep.Id) : client.unmarkPlayed(ep.Id)
        )
      );
      if (targetStatus) {
        showSuccess(`本季 ${episodes.length} 集已全部标记为已看`);
      } else {
        showInfo(`本季 ${episodes.length} 集已全部标记为未看`);
      }
    } catch {
      setEpisodes(prevEpisodes);
      showError('同步整季观看状态失败');
    }
  }, [client, episodes, isAllEpisodesWatched, showError, showInfo, showSuccess]);

  // Load item details (server items only; unified items hydrate locally)
  useEffect(() => {
    let isMounted = true;
    if (isUnifiedSource || !client) {
      return;
    }

    client
      .getItemDetails(itemId)
      .then((detail) => {
        if (isMounted) {
          setItem(mergeRecentProgressIntoItem(detail, getRecentPlaybackProgress(itemId, 120000)));
          setLoadError(null);
          setIsLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (isMounted) {
          setIsLoading(false);
          const msg = err instanceof Error ? err.message : '获取详情失败';
          setLoadError(msg);
          showError(msg);
        }
      });
    return () => {
      isMounted = false;
    };
  }, [client, isUnifiedSource, itemId, reloadTick, showError]);

  const loadedSeasonsSeriesIdRef = useRef<string | null>(null);
  const selectedSeasonIdRef = useRef<string | null>(selectedSeasonId);

  useEffect(() => {
    selectedSeasonIdRef.current = selectedSeasonId;
  }, [selectedSeasonId]);

  useEffect(() => {
    let isMounted = true;
    if (isUnifiedSource || !seriesId) {
      if (loadedSeasonsSeriesIdRef.current !== null) {
        loadedSeasonsSeriesIdRef.current = null;
        setSeasons([]);
        setSelectedSeasonId(null);
        setEpisodes([]);
      }
      return;
    }

    if (loadedSeasonsSeriesIdRef.current !== seriesId) {
      loadedSeasonsSeriesIdRef.current = seriesId;
      setSeasons([]);
      setSelectedSeasonId(null);
      setEpisodes([]);
    }

    if (client) {
      client
        .getSeasons(seriesId)
        .then((loadedSeasons) => {
          if (!isMounted) return;
          if (loadedSeasons.length > 0) {
            setSeasons(loadedSeasons);
            setSelectedSeasonId((prev) =>
              prev && loadedSeasons.some((s) => s.Id === prev) ? prev : loadedSeasons[0].Id
            );
          } else {
            setSeasons([]);
            setSelectedSeasonId(null);
          }
        })
        .catch(() => {});
    }
    return () => {
      isMounted = false;
    };
  }, [client, isUnifiedSource, seriesId]);

  const boxSetItemId = item?.Id;
  const boxSetItemType = item?.Type;
  useEffect(() => {
    let isMounted = true;
    if (!isUnifiedSource && client && boxSetItemId && boxSetItemType === 'BoxSet') {
      client
        .getItems(boxSetItemId, {
          sortBy: 'PremiereDate,ProductionYear,SortName',
          sortOrder: 'Ascending',
        })
        .then((items) => {
          if (isMounted) {
            setCollectionItems(sortBoxSetItems(items));
            setFetchedBoxSetId(boxSetItemId);
          }
        })
        .catch(() => {
          if (isMounted) {
            setCollectionItems([]);
            setFetchedBoxSetId(boxSetItemId);
          }
        });
    }
    return () => {
      isMounted = false;
    };
  }, [client, isUnifiedSource, boxSetItemId, boxSetItemType]);

  useEffect(() => {
    let isMounted = true;
    if (!isUnifiedSource && client && seriesId && selectedSeasonId) {
      const requestKey = `${seriesId}:${selectedSeasonId}`;
      client
        .getEpisodes(seriesId, selectedSeasonId)
        .then((loadedEpisodes) => {
          if (isMounted) {
            setEpisodes(
              loadedEpisodes.map((ep) =>
                mergeRecentProgressIntoItem(ep, getRecentPlaybackProgress(ep.Id, 120000))
              )
            );
            setLoadedEpisodesKey(requestKey);
          }
        })
        .catch((err: unknown) => {
          if (isMounted) {
            setLoadedEpisodesKey(requestKey);
            const msg = err instanceof Error ? err.message : '加载分集失败';
            showError(msg);
          }
        });
    }
    return () => {
      isMounted = false;
    };
  }, [client, isUnifiedSource, seriesId, selectedSeasonId, showError]);

  const hasMountedFocusRef = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (!hasMountedFocusRef.current) {
        hasMountedFocusRef.current = true;
        return;
      }

      const recentItem = getRecentPlaybackProgress(itemId, 120000);
      if (recentItem) {
        setItem((prev) => (prev ? mergeRecentProgressIntoItem(prev, recentItem) : prev));
      }

      setEpisodes((prev) =>
        prev.map((ep) => mergeRecentProgressIntoItem(ep, getRecentPlaybackProgress(ep.Id, 120000)))
      );

      let isActive = true;
      const activeSeasonId = selectedSeasonIdRef.current;
      if (!isUnifiedSource && client) {
        client
          .getItemDetails(itemId)
          .then((detail) => {
            if (!isActive) return;
            setItem(mergeRecentProgressIntoItem(detail, getRecentPlaybackProgress(itemId, 120000)));
          })
          .catch(() => {});

        if (activeSeasonId) {
          client
            .getEpisodes(itemId, activeSeasonId)
            .then((loadedEpisodes) => {
              if (!isActive) return;
              setEpisodes(
                loadedEpisodes.map((ep) =>
                  mergeRecentProgressIntoItem(ep, getRecentPlaybackProgress(ep.Id, 120000))
                )
              );
            })
            .catch(() => {});
        }
      }

      return () => {
        isActive = false;
      };
    }, [client, isUnifiedSource, itemId])
  );

  useEffect(() => {
    let isMounted = true;
    if (!isUnifiedSource && client && item?.Id) {
      client
        .getSimilarItems(item.Id, 12)
        .then((items) => {
          if (isMounted) {
            setSimilarItems(items);
          }
        })
        .catch(() => {
          if (isMounted) {
            setSimilarItems([]);
          }
        });
    }
    return () => {
      isMounted = false;
    };
  }, [client, isUnifiedSource, item?.Id]);

  const getPlayableItemWithSelectedSource = useCallback(
    (baseItem: JellyfinItem): JellyfinItem => {
      if (!baseItem.MediaSources || baseItem.MediaSources.length <= 1 || !effectiveMediaSourceId) {
        return baseItem;
      }
      const chosenIndex = baseItem.MediaSources.findIndex((s) => s.Id === effectiveMediaSourceId);
      if (chosenIndex <= 0) return baseItem;

      const chosen = baseItem.MediaSources[chosenIndex];
      const remaining = baseItem.MediaSources.filter((_, idx) => idx !== chosenIndex);
      return {
        ...baseItem,
        MediaSources: [chosen, ...remaining],
      };
    },
    [effectiveMediaSourceId]
  );

  const launchUnifiedPlay = useCallback(
    async (options?: { initialStartTimeSeconds?: number }) => {
      if (!unifiedItem || !onPlayUnifiedMedia) return;
      try {
        showInfo(`正在解析「${unifiedItem.title}」直链...`);
        const streamInfo = await resolveUnifiedPlayStream(unifiedItem);
        onPlayUnifiedMedia(
          unifiedItem,
          streamInfo.url,
          streamInfo.headers,
          unifiedSeriesEpisodes,
          options
        );
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : '未知错误';
        showError(`解析播放直链失败: ${msg}`);
      }
    },
    [onPlayUnifiedMedia, showError, showInfo, unifiedItem, unifiedSeriesEpisodes]
  );

  const handleMainPlayPress = useCallback(() => {
    if (!item) return;
    if (isUnifiedSource && unifiedItem && onPlayUnifiedMedia) {
      void launchUnifiedPlay();
      return;
    }
    if (item.Type === 'Series' && chronologicalEpisodes.length > 0) {
      const chosenIdx = pickSeriesTargetEpisodeIndex(chronologicalEpisodes);
      const targetEp = chronologicalEpisodes[chosenIdx];
      const nextEp = chronologicalEpisodes[chosenIdx + 1];
      onPlay(getPlayableItemWithSelectedSource(item), targetEp, nextEp, chronologicalEpisodes);
    } else if (item.Type === 'BoxSet' && collectionItems.length > 0) {
      const firstMovie = collectionItems[0];
      const nextMovie = collectionItems[1];
      onPlay(getPlayableItemWithSelectedSource(firstMovie), undefined, nextMovie, collectionItems);
    } else {
      onPlay(getPlayableItemWithSelectedSource(item));
    }
  }, [
    chronologicalEpisodes,
    collectionItems,
    getPlayableItemWithSelectedSource,
    isUnifiedSource,
    item,
    launchUnifiedPlay,
    onPlay,
    onPlayUnifiedMedia,
    unifiedItem,
  ]);

  const handleRestartPlayPress = useCallback(() => {
    if (!item) return;
    if (isUnifiedSource && unifiedItem && onPlayUnifiedMedia) {
      clearRecentPlaybackProgress(unifiedItem.id);
      void launchUnifiedPlay({ initialStartTimeSeconds: 0 });
      return;
    }
    const baseItem = getPlayableItemWithSelectedSource(item);
    clearRecentPlaybackProgress(baseItem.Id);
    const restartedItem: JellyfinItem = {
      ...baseItem,
      UserData: baseItem.UserData
        ? { ...baseItem.UserData, PlaybackPositionTicks: 0 }
        : { PlaybackPositionTicks: 0, Played: false, PlayCount: 0, IsFavorite: false },
    };
    onPlay(restartedItem, undefined, undefined, undefined, { initialStartTimeSeconds: 0 });
  }, [
    getPlayableItemWithSelectedSource,
    isUnifiedSource,
    item,
    launchUnifiedPlay,
    onPlay,
    onPlayUnifiedMedia,
    unifiedItem,
  ]);

  const handleBookmarkPress = useCallback(
    (timeSeconds: number) => {
      if (!item) return;
      if (isUnifiedSource && unifiedItem && onPlayUnifiedMedia) {
        void launchUnifiedPlay({ initialStartTimeSeconds: timeSeconds });
        return;
      }
      const seekItem: JellyfinItem = {
        ...item,
        UserData: item.UserData
          ? { ...item.UserData, PlaybackPositionTicks: timeSeconds * 10000000 }
          : {
              PlaybackPositionTicks: timeSeconds * 10000000,
              Played: false,
              PlayCount: 0,
              IsFavorite: false,
            },
      };
      onPlay(seekItem, undefined, undefined, undefined, {
        initialStartTimeSeconds: timeSeconds,
      });
    },
    [isUnifiedSource, item, launchUnifiedPlay, onPlay, onPlayUnifiedMedia, unifiedItem]
  );

  const targetDownloadItem =
    item && item.Type === 'Series' && chronologicalEpisodes.length > 0
      ? chronologicalEpisodes.find((ep) => !ep.UserData?.Played) || chronologicalEpisodes[0]
      : item;

  const downloadInfo = targetDownloadItem ? getItemDownload(targetDownloadItem.Id) : undefined;
  const isDownloaded = downloadInfo?.status === 'completed';
  const isDownloading = downloadInfo?.status === 'downloading';

  const handleDownloadPress = useCallback(async () => {
    if (!guardProFeature('offline-downloads')) return;
    if (isDownloaded) {
      showInfo('已完成离线缓存');
      return;
    }
    if (isDownloading) {
      showInfo(`当前正在下载中 (${Math.round((downloadInfo?.progress || 0) * 100)}%)`);
      return;
    }

    if (isUnifiedSource && unifiedItem && item) {
      try {
        showInfo('正在加入下载队列...');
        const streamInfo = await resolveUnifiedPlayStream(unifiedItem);
        await addDownload(item, streamInfo.url, {
          headers: streamInfo.headers,
          posterUrl: unifiedItem.posterUrl,
        });
        showSuccess(`已加入下载队列: ${unifiedItem.title}`);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : '未知错误';
        showError(`创建下载任务失败: ${msg}`);
      }
      return;
    }

    if (!targetDownloadItem || !client) return;

    try {
      showInfo('正在加入下载队列...');
      const chosenSource =
        targetDownloadItem.MediaSources?.find((s) => s.Id === effectiveMediaSourceId) ||
        targetDownloadItem.MediaSources?.[0];
      const mediaSourceId = chosenSource?.Id || targetDownloadItem.Id;
      const streamUrl = client.getStreamingUrl(targetDownloadItem.Id, mediaSourceId, 'direct');
      const posterUrl = client.getImageUrl(targetDownloadItem.Id, 'Primary', 400);
      await addDownload(targetDownloadItem, streamUrl, {
        headers: client.accessToken ? { 'X-Emby-Token': client.accessToken } : undefined,
        posterUrl,
      });
      showSuccess(`已加入下载队列: ${targetDownloadItem.Name}`);
    } catch (err: any) {
      showError(`创建下载任务失败: ${err?.message || '未知错误'}`);
    }
  }, [
    addDownload,
    client,
    downloadInfo?.progress,
    effectiveMediaSourceId,
    isDownloaded,
    isDownloading,
    isUnifiedSource,
    item,
    showError,
    showInfo,
    showSuccess,
    targetDownloadItem,
    unifiedItem,
  ]);

  const handleDownloadSingleEpisode = useCallback(
    async (ep: JellyfinItem, e: any) => {
      e?.stopPropagation?.();
      if (!guardProFeature('offline-downloads')) return;
      if (!client) return;
      const existing = getItemDownload(ep.Id);
      if (existing?.status === 'completed') {
        showInfo(`第 ${ep.IndexNumber ?? ''} 集已缓存完毕`);
        return;
      }
      if (existing?.status === 'downloading') {
        showInfo(`第 ${ep.IndexNumber ?? ''} 集正在下载中 (${Math.round((existing.progress || 0) * 100)}%)`);
        return;
      }

      try {
        const sourceId = ep.MediaSources?.[0]?.Id || ep.Id;
        const streamUrl = client.getStreamingUrl(ep.Id, sourceId, 'direct');
        const posterUrl = client.getImageUrl(item?.Id || ep.Id, 'Primary', 400);
        await addDownload(ep, streamUrl, {
          headers: client.accessToken ? { 'X-Emby-Token': client.accessToken } : undefined,
          posterUrl,
        });
        showSuccess(`已添加「${ep.Name || `第 ${ep.IndexNumber ?? ''} 集`}」至下载队列`);
      } catch (err: any) {
        showError(`创建下载失败: ${err?.message || '未知错误'}`);
      }
    },
    [addDownload, client, getItemDownload, item?.Id, showError, showInfo, showSuccess]
  );

  const executeSeasonBatchDownload = useCallback(
    async (mode: 'all' | 'unwatched') => {
      if (!client || episodes.length === 0) return;
      const plan = selectSeasonEpisodesForDownload(episodes, mode, downloadQueueItems);
      if (plan.totalMatched === 0) {
        showInfo(mode === 'unwatched' ? '本季剧集已全部看完' : '本季暂无可下载剧集');
        return;
      }
      if (plan.toQueue.length === 0) {
        showInfo(`所选 ${plan.totalMatched} 集已在队列或已下载`);
        return;
      }

      showInfo(`正在批量加入 ${plan.toQueue.length} 集...`);
      let added = 0;
      const posterUrl = client.getImageUrl(item?.Id || plan.toQueue[0].Id, 'Primary', 400);
      for (const ep of plan.toQueue) {
        try {
          const sourceId = ep.MediaSources?.[0]?.Id || ep.Id;
          const streamUrl = client.getStreamingUrl(ep.Id, sourceId, 'direct');
          await addDownload(ep, streamUrl, {
            headers: client.accessToken ? { 'X-Emby-Token': client.accessToken } : undefined,
            posterUrl,
          });
          added++;
        } catch {
          // continue remaining episodes
        }
      }
      const skipHint = plan.skippedCount > 0 ? `（跳过 ${plan.skippedCount} 集）` : '';
      showSuccess(`已将 ${added} 集加入下载队列${skipHint}`);
    },
    [addDownload, client, downloadQueueItems, episodes, item?.Id, showInfo, showSuccess]
  );

  const handleBatchSeasonDownload = useCallback(() => {
    if (!guardProFeature('offline-downloads')) return;
    if (episodes.length === 0) return;
    const unwatchedCount = episodes.filter((ep) => !ep.UserData?.Played).length;
    Alert.alert('整季缓存', '选择要下载的剧集范围：', [
      {
        text: `缓存本季全部 (${episodes.length} 集)`,
        onPress: () => void executeSeasonBatchDownload('all'),
      },
      {
        text: `仅缓存未看剧集 (${unwatchedCount} 集)`,
        onPress: () => void executeSeasonBatchDownload('unwatched'),
      },
      { text: '取消', style: 'cancel' },
    ]);
  }, [episodes, executeSeasonBatchDownload]);

  const executeDeleteMedia = useCallback(
    async (targetId: string, label: string) => {
      if (!client || !item || isDeletingMedia) return;
      setIsDeletingMedia(true);
      try {
        await client.deleteMediaFolder(item, targetId);
        await removeDownload(targetId).catch(() => {});
        if (targetId !== item.Id) {
          await removeDownload(item.Id).catch(() => {});
        }
        if (targetId === seriesId && episodes.length > 0) {
          await Promise.all(episodes.map((ep) => removeDownload(ep.Id).catch(() => {})));
        }
        clearRecentPlaybackProgress(item.Id);
        useDeletedMediaStore.getState().markDeleted(targetId);
        useDeletedMediaStore.getState().markDeleted(item.Id);
        showSuccess(`已从服务端删除「${label}」及相关文件夹`);
        onBack();
      } catch (err: unknown) {
        showError(err instanceof Error ? err.message : '删除服务端媒体失败');
      } finally {
        setIsDeletingMedia(false);
      }
    },
    [client, episodes, isDeletingMedia, item, onBack, removeDownload, seriesId, showError, showSuccess]
  );

  const handleDeleteMediaPress = useCallback(async () => {
    if (!client || !item || isDeletingMedia) return;

    const previewTargetId = item.Type === 'Episode' && item.SeriesId ? item.SeriesId : item.Id;
    const info = await withTimeout(client.getDeleteInfo(previewTargetId), 3000).catch(() => ({
      paths: [] as string[],
      folderPath: undefined,
    }));
    const displayPath =
      info.paths[0] ||
      info.folderPath ||
      extractParentFolderPath(item.Path) ||
      item.Path ||
      item.Name;

    if (item.Type === 'Episode' && item.SeriesId) {
      const targetSeriesId = item.SeriesId;
      const targetSeriesName = item.SeriesName || item.Name;
      Alert.alert(
        '删除服务端媒体',
        `可选择删除当前分集或联动删除整部剧集文件夹（不可恢复）。\n\n路径：${displayPath}`,
        [
          {
            text: '删除整部剧集文件夹',
            style: 'destructive',
            onPress: () => void executeDeleteMedia(targetSeriesId, targetSeriesName),
          },
          {
            text: '仅删除当前分集',
            style: 'destructive',
            onPress: () => void executeDeleteMedia(item.Id, item.Name),
          },
          { text: '取消', style: 'cancel' },
        ]
      );
      return;
    }

    Alert.alert(
      '确认删除媒体及文件夹',
      `将联动服务端永久删除「${item.Name}」及整个文件夹（包含视频、字幕与元数据），此操作不可恢复。\n\n路径：${displayPath}`,
      [
        { text: '取消', style: 'cancel' },
        {
          text: '确认删除',
          style: 'destructive',
          onPress: () => void executeDeleteMedia(item.Id, item.Name),
        },
      ]
    );
  }, [client, executeDeleteMedia, isDeletingMedia, item]);

  const handleMoreMenuPress = useCallback(() => {
    if (!client || !item || item.CanDelete === false) return;
    Alert.alert('更多操作', undefined, [
      {
        text: isDeletingMedia ? '删除中...' : '删除服务端媒体及文件夹',
        style: 'destructive',
        onPress: () => void handleDeleteMediaPress(),
      },
      { text: '取消', style: 'cancel' },
    ]);
  }, [client, handleDeleteMediaPress, isDeletingMedia, item]);

  const handleStillImageError = useCallback((thumbnailUrl: string) => {
    setFailedStillUrls((prev) => {
      if (prev.has(thumbnailUrl)) return prev;
      const next = new Set(prev);
      next.add(thumbnailUrl);
      return next;
    });
  }, []);

  const handleRetryLoad = useCallback(() => {
    setLoadError(null);
    setIsLoading(true);
    setReloadTick((t) => t + 1);
  }, []);

  const resumeSeconds =
    item && item.Type !== 'BoxSet' && item.Type !== 'Series'
      ? resolveItemResumeSeconds(item)
      : 0;

  return {
    client,
    isUnifiedSource,
    item,
    isLoading,
    loadError,
    handleRetryLoad,
    seasons,
    selectedSeasonId,
    setSelectedSeasonId,
    episodes,
    chronologicalEpisodes,
    displayedEpisodes,
    isDescending,
    setIsDescending,
    viewMode,
    setViewMode,
    isLoadingEpisodes,
    isAllEpisodesWatched,
    collectionItems,
    isLoadingCollection,
    similarItems,
    selectedPerson,
    setSelectedPerson,
    handleSelectPersonWork,
    backdropLoadFailed,
    setBackdropLoadFailed,
    posterLoadFailed,
    setPosterLoadFailed,
    failedStillUrls,
    handleStillImageError,
    previewStillIndex,
    setPreviewStillIndex,
    availableMediaSources,
    effectiveMediaSourceId,
    setSelectedMediaSourceId,
    mediaSpecs,
    savedBookmarks,
    downloadInfo,
    isDownloaded,
    isDownloading,
    isDeletingMedia,
    isFavorite,
    isPlayed,
    resumeSeconds,
    handleToggleFavorite,
    handleTogglePlayed,
    handleToggleEpisodePlayed,
    handleToggleAllEpisodesWatched,
    handleMainPlayPress,
    handleRestartPlayPress,
    handleEpisodePress,
    handleBookmarkPress,
    handleDownloadPress,
    handleDownloadSingleEpisode,
    handleBatchSeasonDownload,
    handleMoreMenuPress,
  };
}
