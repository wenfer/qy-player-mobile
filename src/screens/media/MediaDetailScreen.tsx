import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  StatusBar,
  useWindowDimensions,
  Alert,
  Modal,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { BlurView } from 'expo-blur';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import {
  JellyfinItem,
  JellyfinPerson,
} from '../../services/api/jellyfin-client';
import { clientManager } from '../../services/api/client-manager';
import { MediaCard } from '../../components/media/MediaCard';
import { ActorFilmographyModal } from '../../components/media/ActorFilmographyModal';
import { AddToPlaylistModal } from '../../components/media/AddToPlaylistModal';
import { selectSeasonEpisodesForDownload } from '../../services/playback/season-download-helper';
import {
  useBookmarkStore,
  formatBookmarkTime,
} from '../../services/storage/bookmark-store';
import {
  extractMediaSpecs,
  extractSourceSpecs,
  formatSourceLabel,
} from '../../services/playback/media-spec-helper';
import { evaluateAndRankVersions } from '../../services/playback/smart-version-selector';
import { usePlaybackSettingsStore } from '../../services/storage/playback-settings';
import { useDownloadStore, formatBytes } from '../../services/storage/download-store';
import {
  getRecentPlaybackProgress,
  clearRecentPlaybackProgress,
} from '../../services/storage/watch-history-store';
import {
  mergeRecentProgressIntoItem,
  pickSeriesTargetEpisodeIndex,
  resolveItemResumeSeconds,
} from '../../services/playback/resume-seek-helper';
import { doubanService, DoubanMovieInfo } from '../../services/sync/douban-service';
import { traktService } from '../../services/sync/trakt-service';
import { useSyncSettingsStore } from '../../services/storage/sync-settings';
import { guardProFeature, useLicenseStore } from '../../stores/license-store';
import { useToast } from '../../components/common/Toast';
import { ThemeColors, useAppTheme } from '../../theme';
import { extractItemStills } from '../../services/api/media-stills-helper';

interface MediaDetailScreenProps {
  itemId: string;
  initialItem?: JellyfinItem;
  onBack: () => void;
  onPlay: (
    item: JellyfinItem,
    episode?: JellyfinItem,
    nextEpisode?: JellyfinItem,
    seriesEpisodes?: JellyfinItem[],
    options?: { initialStartTimeSeconds?: number }
  ) => void;
  onSelectMedia?: (item: JellyfinItem) => void;
}

export const MediaDetailScreen: React.FC<MediaDetailScreenProps> = ({
  itemId,
  initialItem,
  onBack,
  onPlay,
  onSelectMedia,
}) => {
  const { colors, isDark } = useAppTheme();
  const styles = React.useMemo(() => createStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  const { showError, showSuccess, showInfo } = useToast();
  const client = clientManager.getActiveClient();

  const [item, setItem] = useState<JellyfinItem | undefined>(initialItem);
  const [isLoading, setIsLoading] = useState(!initialItem);

  // Series-specific state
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

  // Collection (BoxSet) specific state
  const [collectionItems, setCollectionItems] = useState<JellyfinItem[]>([]);
  const [fetchedBoxSetId, setFetchedBoxSetId] = useState<string | null>(null);
  const isLoadingCollection = Boolean(item?.Type === 'BoxSet' && fetchedBoxSetId !== item.Id);

  // Similar items and overview expand state
  const [similarItems, setSimilarItems] = useState<JellyfinItem[]>([]);
  const [isOverviewExpanded, setIsOverviewExpanded] = useState(false);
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
  }
  const [doubanInfo, setDoubanInfo] = useState<DoubanMovieInfo | null>(null);
  const [isPlaylistModalVisible, setIsPlaylistModalVisible] = useState(false);
  const [isRefreshingMetadata, setIsRefreshingMetadata] = useState(false);
  const [seriesDetailTab, setSeriesDetailTab] = useState<'episodes' | 'info'>('episodes');
  const { douban: doubanConfig, trakt: traktConfig } = useSyncSettingsStore();
  const { items: downloadQueueItems, getItemDownload, addDownload } = useDownloadStore();
  const { bookmarks: allBookmarks } = useBookmarkStore();
  const savedBookmarks = useMemo(
    () => (item?.Id ? allBookmarks[item.Id] || [] : []),
    [allBookmarks, item?.Id]
  );

  // Multi-version media sources
  const [selectedMediaSourceId, setSelectedMediaSourceId] = useState<string | null>(null);
  const availableMediaSources = useMemo(() => {
    return item?.MediaSources || [];
  }, [item?.MediaSources]);

  // Smart version ranking and auto-selection based on user preferences
  const smartVersionPreference = usePlaybackSettingsStore((s) => s.smartVersionPreference);
  const { ranked: rankedVersions, recommendedSourceId } = useMemo(() => {
    return evaluateAndRankVersions(availableMediaSources, smartVersionPreference);
  }, [availableMediaSources, smartVersionPreference]);

  const effectiveMediaSourceId =
    selectedMediaSourceId || recommendedSourceId || availableMediaSources[0]?.Id || null;

  const handleSelectPersonWork = (selectedWork: JellyfinItem) => {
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
  };

  // User request: Default to reverse order (倒序), optimized layout without preview images
  const [isDescending, setIsDescending] = useState(true);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

  const mediaSpecs = useMemo(() => extractMediaSpecs(item), [item]);

  const { width: windowWidth } = useWindowDimensions();
  const isSeries = item?.Type === 'Series';
  const isWideSplit = isSeries && windowWidth >= 580;
  const gridGap = 8;
  const contentPadding = 20;
  const splitGap = 16;
  const episodesPanelWidth = isWideSplit
    ? Math.floor((windowWidth - contentPadding * 2 - splitGap) * 0.54) - 24
    : windowWidth - contentPadding * 2;
  const numGridCols = episodesPanelWidth >= 420 ? 5 : episodesPanelWidth >= 290 ? 4 : 3;
  const gridCardWidth = Math.max(
    52,
    Math.floor((episodesPanelWidth - (numGridCols - 1) * gridGap) / numGridCols)
  );

  const chronologicalEpisodes = useMemo(() => {
    return [...episodes].sort((a, b) => (a.IndexNumber ?? 0) - (b.IndexNumber ?? 0));
  }, [episodes]);

  const displayedEpisodes = useMemo(() => {
    return isDescending
      ? [...episodes].sort((a, b) => (b.IndexNumber ?? 0) - (a.IndexNumber ?? 0))
      : [...episodes].sort((a, b) => (a.IndexNumber ?? 0) - (b.IndexNumber ?? 0));
  }, [episodes, isDescending]);

  const handleEpisodePress = (ep: JellyfinItem) => {
    if (!item) return;
    const chronoIdx = chronologicalEpisodes.findIndex((e) => e.Id === ep.Id);
    const nextEp = chronoIdx >= 0 ? chronologicalEpisodes[chronoIdx + 1] : undefined;
    onPlay(item, ep, nextEp, chronologicalEpisodes);
  };

  const isFavorite = Boolean(item?.UserData?.IsFavorite);
  const isPlayed = Boolean(item?.UserData?.Played);

  const handleToggleFavorite = async () => {
    if (!client || !item) return;
    const next = !isFavorite;
    setItem((prev) =>
      prev
        ? {
            ...prev,
            UserData: {
              ...prev.UserData,
              IsFavorite: next,
            },
          }
        : undefined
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
        prev
          ? {
              ...prev,
              UserData: {
                ...prev.UserData,
                IsFavorite: isFavorite,
              },
            }
          : undefined
      );
      showError('同步收藏状态失败');
    }
  };

  const handleTogglePlayed = async () => {
    if (!client || !item) return;
    const next = !isPlayed;
    setItem((prev) =>
      prev
        ? {
            ...prev,
            UserData: {
              ...prev.UserData,
              Played: next,
            },
          }
        : undefined
    );

    try {
      if (next) {
        await client.markPlayed(item.Id);
        showSuccess('已标记为已看');
        if (traktConfig.enabled && useLicenseStore.getState().hasFeature('trakt-sync')) {
          traktService.syncWatchedToTrakt(item);
        }
        if (doubanConfig.enabled && doubanConfig.autoSyncWatched && doubanInfo?.id) {
          doubanService.syncWatchedToDouban(doubanInfo.id);
        }
      } else {
        await client.unmarkPlayed(item.Id);
        showInfo('已标记为未看');
      }
    } catch {
      setItem((prev) =>
        prev
          ? {
              ...prev,
              UserData: {
                ...prev.UserData,
                Played: isPlayed,
              },
            }
          : undefined
      );
      showError('同步观看状态失败');
    }
  };

  const handleRefreshMetadata = async () => {
    if (!client || !item) return;
    try {
      setIsRefreshingMetadata(true);
      await client.refreshItemMetadata(item.Id);
      showSuccess('已提交刷新请求');
      setTimeout(async () => {
        try {
          const updated = await client.getItemDetails(item.Id);
          setItem(updated);
        } catch {}
      }, 1500);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '刷新元数据失败';
      showError(msg);
    } finally {
      setIsRefreshingMetadata(false);
    }
  };

  const handleToggleEpisodePlayed = async (ep: JellyfinItem, e: { stopPropagation?: () => void }) => {
    e?.stopPropagation?.();
    if (!client) return;
    const wasPlayed = Boolean(ep.UserData?.Played);
    const next = !wasPlayed;

    setEpisodes((prev) =>
      prev.map((item) =>
        item.Id === ep.Id
          ? { ...item, UserData: { ...item.UserData, Played: next } }
          : item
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
        prev.map((item) =>
          item.Id === ep.Id
            ? { ...item, UserData: { ...item.UserData, Played: wasPlayed } }
            : item
        )
      );
      showError('更新分集状态失败');
    }
  };

  const isAllEpisodesWatched = useMemo(() => {
    return episodes.length > 0 && episodes.every((ep) => ep.UserData?.Played);
  }, [episodes]);

  const handleToggleAllEpisodesWatched = async () => {
    if (!client || episodes.length === 0) return;
    const targetStatus = !isAllEpisodesWatched;
    const prevEpisodes = episodes;

    // Optimistic update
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
  };

  // Load item details
  useEffect(() => {
    let isMounted = true;
    if (client) {
      client
        .getItemDetails(itemId)
        .then((detail) => {
          if (isMounted) {
            setItem(mergeRecentProgressIntoItem(detail, getRecentPlaybackProgress(itemId, 120000)));
            setIsLoading(false);
          }
        })
        .catch((err: unknown) => {
          if (isMounted) {
            setIsLoading(false);
            const msg = err instanceof Error ? err.message : '获取详情失败';
            showError(msg);
          }
        });
    }
    return () => {
      isMounted = false;
    };
  }, [client, itemId, showError]);

  // Load seasons if series
  const loadedSeasonsSeriesIdRef = useRef<string | null>(null);
  const selectedSeasonIdRef = useRef<string | null>(selectedSeasonId);

  useEffect(() => {
    selectedSeasonIdRef.current = selectedSeasonId;
  }, [selectedSeasonId]);

  useEffect(() => {
    let isMounted = true;
    if (!seriesId) {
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
              prev && loadedSeasons.some((s) => s.Id === prev)
                ? prev
                : loadedSeasons[0].Id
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
  }, [client, seriesId]);

  // Load collection items if BoxSet
  useEffect(() => {
    let isMounted = true;
    if (client && item?.Type === 'BoxSet') {
      client
        .getItems(item.Id, {
          sortBy: 'PremiereDate,ProductionYear,SortName',
          sortOrder: 'Ascending',
        })
        .then((items) => {
          if (isMounted) {
            setCollectionItems(items);
            setFetchedBoxSetId(item.Id);
          }
        })
        .catch(() => {
          if (isMounted) {
            setCollectionItems([]);
            setFetchedBoxSetId(item.Id);
          }
        });
    }
    return () => {
      isMounted = false;
    };
  }, [client, item]);

  // Load episodes when season changes
  useEffect(() => {
    let isMounted = true;
    if (client && seriesId && selectedSeasonId) {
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
  }, [client, seriesId, selectedSeasonId, showError]);

  // Refresh playback progress when returning to MediaDetailScreen from player
  const hasMountedFocusRef = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (!hasMountedFocusRef.current) {
        hasMountedFocusRef.current = true;
        return;
      }

      // 1. Immediately apply cached exit progress so UI updates without waiting for server
      const recentItem = getRecentPlaybackProgress(itemId, 120000);
      if (recentItem) {
        setItem((prev) => (prev ? mergeRecentProgressIntoItem(prev, recentItem) : prev));
      }

      setEpisodes((prev) =>
        prev.map((ep) => mergeRecentProgressIntoItem(ep, getRecentPlaybackProgress(ep.Id, 120000)))
      );

      // 2. Sync latest details & episodes from server
      let isActive = true;
      const activeSeasonId = selectedSeasonIdRef.current;
      if (client) {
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
    }, [client, itemId])
  );

  // Load similar items
  useEffect(() => {
    let isMounted = true;
    if (client && item?.Id) {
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
  }, [client, item?.Id]);

  // Load Douban metadata & reviews
  useEffect(() => {
    let isMounted = true;
    if (item && doubanConfig.showDoubanRating) {
      doubanService
        .getMovieInfo(item)
        .then((info) => {
          if (isMounted) {
            setDoubanInfo(info);
          }
        })
        .catch(() => {});
    }
    return () => {
      isMounted = false;
    };
  }, [item, doubanConfig.showDoubanRating]);

  if (isLoading || !item) {
    return (
      <SafeAreaView style={styles.loadingContainer}>
        <StatusBar
          barStyle={isDark ? 'light-content' : 'dark-content'}
          backgroundColor={colors.background}
        />
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={styles.loadingText}>加载中...</Text>
      </SafeAreaView>
    );
  }

  // Backdrop, Primary & Stills URLs (for episodes, fall back to Series/Parent backdrop)
  const hasOwnBackdrop =
    Array.isArray(item?.BackdropImageTags) && item.BackdropImageTags.length > 0;
  const backdropTargetId = item
    ? hasOwnBackdrop
      ? item.Id
      : item.SeriesId || item.ParentBackdropItemId || item.Id
    : itemId;
  const backdropFirstTag = hasOwnBackdrop
    ? item.BackdropImageTags?.[0]
    : item.ParentBackdropImageTags?.[0];
  const backdropUrl =
    client && item && !backdropLoadFailed
      ? backdropFirstTag
        ? client.getBackdropImageUrl(backdropTargetId, 0, backdropFirstTag, 720)
        : client.getImageUrl(backdropTargetId, 'Backdrop', 720)
      : undefined;
  const primaryUrl = client && item ? client.getImageUrl(item.Id, 'Primary', 500) : undefined;
  const stills = extractItemStills(item, client, failedStillUrls);

  // Format runtime
  const formatRuntime = (ticks?: number) => {
    if (!ticks) return null;
    const totalMinutes = Math.round(ticks / (10000 * 1000 * 60));
    const hours = Math.floor(totalMinutes / 60);
    const mins = totalMinutes % 60;
    return hours > 0 ? `${hours}小时 ${mins}分钟` : `${mins}分钟`;
  };

  // Playback resume calculation (consistent with resolveSingleResume 30s..90% rule)
  let resumeText = '开始播放';
  const resumeSeconds =
    item.Type !== 'BoxSet' && item.Type !== 'Series'
      ? resolveItemResumeSeconds(item)
      : 0;
  const hasResume = resumeSeconds > 0;

  if (item.Type === 'BoxSet') {
    resumeText = collectionItems.length > 0 ? `播放首部 (${collectionItems[0].Name})` : '播放合集影片';
  } else if (hasResume) {
    const resumeSecs = Math.floor(resumeSeconds);
    if (resumeSecs >= 60) {
      resumeText = `继续播放 (${Math.floor(resumeSecs / 60)}分钟处)`;
    } else {
      resumeText = `继续播放 (${resumeSecs}秒处)`;
    }
  }

  const getPlayableItemWithSelectedSource = (baseItem: JellyfinItem): JellyfinItem => {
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
  };

  const handleMainPlayPress = () => {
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
  };

  const handleRestartPlayPress = () => {
    const baseItem = getPlayableItemWithSelectedSource(item);
    clearRecentPlaybackProgress(baseItem.Id);
    const restartedItem: JellyfinItem = {
      ...baseItem,
      UserData: baseItem.UserData
        ? { ...baseItem.UserData, PlaybackPositionTicks: 0 }
        : { PlaybackPositionTicks: 0, Played: false, PlayCount: 0, IsFavorite: false },
    };
    onPlay(restartedItem, undefined, undefined, undefined, { initialStartTimeSeconds: 0 });
  };

  const targetDownloadItem =
    item.Type === 'Series' && chronologicalEpisodes.length > 0
      ? (chronologicalEpisodes.find((ep) => !ep.UserData?.Played) || chronologicalEpisodes[0])
      : item;

  const downloadInfo = getItemDownload(targetDownloadItem.Id);
  const isDownloaded = downloadInfo?.status === 'completed';
  const isDownloading = downloadInfo?.status === 'downloading';

  const handleDownloadPress = async () => {
    if (!guardProFeature('offline-downloads')) return;
    if (!targetDownloadItem || !client) return;
    if (isDownloaded) {
      showInfo('已完成离线缓存');
      return;
    }
    if (isDownloading) {
      showInfo(`当前正在下载中 (${Math.round((downloadInfo?.progress || 0) * 100)}%)`);
      return;
    }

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
  };

  const handleDownloadSingleEpisode = async (ep: JellyfinItem, e: any) => {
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
  };

  const executeSeasonBatchDownload = async (mode: 'all' | 'unwatched') => {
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
  };

  const handleBatchSeasonDownload = () => {
    if (!guardProFeature('offline-downloads')) return;
    if (episodes.length === 0) return;
    const unwatchedCount = episodes.filter((ep) => !ep.UserData?.Played).length;
    Alert.alert('整季缓存', '选择要下载的剧集范围：', [
      {
        text: `缓存本季全部 (${episodes.length} 集)`,
        onPress: () => executeSeasonBatchDownload('all'),
      },
      {
        text: `仅缓存未看剧集 (${unwatchedCount} 集)`,
        onPress: () => executeSeasonBatchDownload('unwatched'),
      },
      { text: '取消', style: 'cancel' },
    ]);
  };

  const hasBackdropImage = Boolean(backdropUrl && !backdropLoadFailed);
  const bannerHeight = isWideSplit
    ? Math.max(220, Math.min(280, Math.round(windowWidth * 0.34)))
    : hasBackdropImage
    ? Math.max(200, Math.min(250, Math.round(windowWidth * 0.56)))
    : Math.max(insets.top, 16) + 72;

  const playAndActionsNode = (
    <>
      {/* Action CTA: Play / Resume / Restart */}
      {hasResume ? (
        <View style={styles.dualPlayButtonsRow}>
          <TouchableOpacity
            style={[styles.playButton, styles.resumePlayButton]}
            onPress={handleMainPlayPress}
            activeOpacity={0.8}
          >
            <MaterialCommunityIcons name="play" size={20} color="#FFFFFF" />
            <Text style={styles.playButtonText} numberOfLines={1}>
              {resumeText}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.restartButton}
            onPress={handleRestartPlayPress}
            activeOpacity={0.8}
          >
            <MaterialCommunityIcons name="replay" size={18} color={colors.textPrimary} />
            <Text style={styles.restartButtonText}>从头播放</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <TouchableOpacity
          style={styles.playButton}
          onPress={handleMainPlayPress}
          activeOpacity={0.8}
        >
          <MaterialCommunityIcons name="play" size={20} color="#FFFFFF" />
          <Text style={styles.playButtonText}>{resumeText}</Text>
        </TouchableOpacity>
      )}

      {/* Secondary Actions: Offline Download & Playlist */}
      <View style={styles.detailActionRow}>
        {item.Type !== 'BoxSet' && (
          <TouchableOpacity
            style={[
              styles.secondaryActionTile,
              isDownloaded && styles.downloadBtnCompleted,
              isDownloading && styles.downloadBtnDownloading,
            ]}
            onPress={handleDownloadPress}
            activeOpacity={0.8}
          >
            <MaterialCommunityIcons
              name={
                isDownloaded
                  ? 'check-circle'
                  : isDownloading
                  ? 'progress-download'
                  : 'cloud-download-outline'
              }
              size={18}
              color={isDownloaded ? colors.success : isDownloading ? colors.primary : colors.textPrimary}
            />
            <Text
              style={[
                styles.secondaryActionTileText,
                isDownloaded && styles.downloadBtnTextCompleted,
                isDownloading && styles.downloadBtnTextDownloading,
              ]}
              numberOfLines={1}
            >
              {isDownloaded
                ? '已离线'
                : isDownloading
                ? `${Math.round((downloadInfo?.progress || 0) * 100)}%`
                : '离线缓存'}
            </Text>
          </TouchableOpacity>
        )}

        <TouchableOpacity
          style={styles.secondaryActionTile}
          onPress={() => setIsPlaylistModalVisible(true)}
          activeOpacity={0.8}
        >
          <MaterialCommunityIcons name="playlist-plus" size={18} color={colors.purple} />
          <Text style={styles.secondaryActionTileText} numberOfLines={1}>加入片单</Text>
        </TouchableOpacity>
      </View>
    </>
  );

  const mediaInfoSectionsNode = (
    <>
      {/* Technical Specs Badges */}
      {(mediaSpecs.resolution || mediaSpecs.hdr || mediaSpecs.audioCodec || mediaSpecs.videoCodec) && (
        <View style={styles.techSpecsRow}>
          {mediaSpecs.resolution && (
            <View style={[styles.techSpecPill, styles.techSpecResolution]}>
              <Text style={[styles.techSpecText, styles.techSpecTextHighlight]}>
                {mediaSpecs.resolution}
              </Text>
            </View>
          )}
          {mediaSpecs.hdr && (
            <View
              style={[
                styles.techSpecPill,
                mediaSpecs.hdr === 'Dolby Vision' && styles.techSpecDolbyVision,
                (mediaSpecs.hdr === 'HDR10' || mediaSpecs.hdr === 'HDR10+') && styles.techSpecHdr,
              ]}
            >
              <Text
                style={[
                  styles.techSpecText,
                  mediaSpecs.hdr === 'Dolby Vision' && styles.techSpecTextDv,
                  (mediaSpecs.hdr === 'HDR10' || mediaSpecs.hdr === 'HDR10+') && styles.techSpecTextHdr,
                ]}
              >
                {mediaSpecs.hdr}
              </Text>
            </View>
          )}
          {mediaSpecs.videoCodec && (
            <View style={styles.techSpecPill}>
              <Text style={styles.techSpecText}>{mediaSpecs.videoCodec}</Text>
            </View>
          )}
          {mediaSpecs.audioCodec && (
            <View style={styles.techSpecPill}>
              <Text style={styles.techSpecText}>
                {mediaSpecs.audioCodec}
                {mediaSpecs.audioChannels ? ` ${mediaSpecs.audioChannels}` : ''}
              </Text>
            </View>
          )}
          {mediaSpecs.bitrate && (
            <View style={styles.techSpecPill}>
              <Text style={styles.techSpecText}>{mediaSpecs.bitrate}</Text>
            </View>
          )}
        </View>
      )}

      {/* Multi-Version Media Selector (多版本选择) */}
      {availableMediaSources.length > 1 && (
        <View style={styles.versionCard}>
          <View style={styles.versionHeader}>
            <View style={styles.versionHeaderLeft}>
              <MaterialCommunityIcons name="layers-triple-outline" size={16} color={colors.primary} />
              <Text style={styles.versionHeaderTitle}>
                片源版本 ({availableMediaSources.length})
              </Text>
            </View>
            <Text style={styles.versionHeaderHint}>点击切换</Text>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.versionChipsRow}
          >
            {availableMediaSources.map((src, idx) => {
              const isSelected = effectiveMediaSourceId === src.Id;
              const label = formatSourceLabel(src, idx);
              const specs = extractSourceSpecs(src);
              const sizeText = src.Size && src.Size > 0 ? formatBytes(src.Size) : null;
              const scoreInfo = rankedVersions.find((r) => r.sourceId === src.Id);

              return (
                <TouchableOpacity
                  key={src.Id || idx}
                  style={[
                    styles.versionChip,
                    isSelected && styles.versionChipSelected,
                  ]}
                  onPress={() => setSelectedMediaSourceId(src.Id)}
                  activeOpacity={0.7}
                >
                  {scoreInfo && scoreInfo.badge !== 'none' && (
                    <View
                      style={[
                        styles.smartBadge,
                        {
                          backgroundColor: `${scoreInfo.badgeColor}22`,
                          borderColor: scoreInfo.badgeColor,
                        },
                      ]}
                    >
                      <Text style={[styles.smartBadgeText, { color: scoreInfo.badgeColor }]}>
                        {scoreInfo.badgeLabel}
                      </Text>
                    </View>
                  )}
                  <View style={styles.versionChipTop}>
                    {isSelected && (
                      <MaterialCommunityIcons
                        name="check-circle"
                        size={13}
                        color={colors.primary}
                        style={{ marginRight: 4 }}
                      />
                    )}
                    <Text
                      style={[
                        styles.versionChipTitle,
                        isSelected && styles.versionChipTitleSelected,
                      ]}
                      numberOfLines={1}
                    >
                      {label}
                    </Text>
                    {scoreInfo && (
                      <Text style={styles.versionScoreText}>
                        {scoreInfo.compositeScore}分
                      </Text>
                    )}
                  </View>
                  <View style={styles.versionChipMeta}>
                    {specs.resolution && (
                      <Text style={styles.versionChipMetaTag}>{specs.resolution}</Text>
                    )}
                    {specs.videoCodec && (
                      <Text style={styles.versionChipMetaTag}>{specs.videoCodec}</Text>
                    )}
                    {specs.hdr && specs.hdr !== 'SDR' && (
                      <Text style={[styles.versionChipMetaTag, { color: colors.warning }]}>
                        {specs.hdr}
                      </Text>
                    )}
                    {sizeText && (
                      <Text style={styles.versionChipMetaTag}>{sizeText}</Text>
                    )}
                  </View>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      )}

      {/* Genres Chips */}
      {item.Genres && item.Genres.length > 0 && (
        <View style={styles.genresRow}>
          {item.Genres.map((g) => (
            <View key={g} style={styles.genreChip}>
              <Text style={styles.genreChipText}>{g}</Text>
            </View>
          ))}
        </View>
      )}

      {/* Overview */}
      {item.Overview && (
        <View style={styles.overviewSection}>
          <View style={styles.overviewHeaderRow}>
            <Text style={styles.sectionHeader}>剧情简介</Text>
            {item.Overview.length > 90 && (
              <TouchableOpacity
                onPress={() => setIsOverviewExpanded((prev) => !prev)}
                activeOpacity={0.7}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                style={styles.expandOverviewBtn}
              >
                <Text style={styles.expandOverviewBtnText}>
                  {isOverviewExpanded ? '收起' : '展开全文'}
                </Text>
                <MaterialCommunityIcons
                  name={isOverviewExpanded ? 'chevron-up' : 'chevron-down'}
                  size={14}
                  color={colors.primary}
                />
              </TouchableOpacity>
            )}
          </View>
          <Text
            style={styles.overviewText}
            numberOfLines={isOverviewExpanded ? undefined : 3}
          >
            {item.Overview}
          </Text>
        </View>
      )}

      {/* People / Cast Section */}
      {item.People && item.People.length > 0 && (
        <View style={styles.castSection}>
          <Text style={styles.sectionHeader}>演职员</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.castScroll}
          >
            {item.People.map((person: JellyfinPerson, idx: number) => {
              const personImg =
                client && person.Id && person.PrimaryImageTag
                  ? client.getImageUrl(person.Id, 'Primary', 150)
                  : undefined;
              return (
                <TouchableOpacity
                  key={person.Id ?? `${person.Name}_${idx}`}
                  style={styles.personCard}
                  onPress={() => setSelectedPerson(person)}
                  activeOpacity={0.75}
                >
                  <View style={styles.personAvatarBox}>
                    {personImg ? (
                      <Image
                        source={{ uri: personImg }}
                        style={styles.personAvatar}
                        contentFit="cover"
                        cachePolicy="memory-disk"
                      />
                    ) : (
                      <MaterialCommunityIcons name="account" size={26} color={colors.textMuted} />
                    )}
                  </View>
                  <Text style={styles.personName} numberOfLines={1}>
                    {person.Name}
                  </Text>
                  {person.Role && (
                    <Text style={styles.personRole} numberOfLines={1}>
                      {person.Role}
                    </Text>
                  )}
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      )}

      {/* Stills / 剧照 Section (only shown when stills exist) */}
      {stills.length > 0 && (
        <View style={styles.stillsSection}>
          <View style={styles.stillsHeaderRow}>
            <Text style={[styles.sectionHeader, { marginBottom: 0 }]}>剧照</Text>
            <Text style={styles.stillsCountText}>{stills.length} 张</Text>
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.stillsScroll}
          >
            {stills.map((still, index) => (
              <TouchableOpacity
                key={still.key}
                style={styles.stillCard}
                onPress={() => setPreviewStillIndex(index)}
                activeOpacity={0.85}
              >
                <Image
                  source={{ uri: still.thumbnailUrl }}
                  style={styles.stillImage}
                  contentFit="cover"
                  cachePolicy="memory-disk"
                  onError={() => {
                    setFailedStillUrls((prev) => {
                      if (prev.has(still.thumbnailUrl)) return prev;
                      const next = new Set(prev);
                      next.add(still.thumbnailUrl);
                      return next;
                    });
                  }}
                />
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      )}
    </>
  );

  const episodesSectionNode = item.Type === 'Series' ? (
    <View style={[styles.seriesSection, isWideSplit && styles.seriesSectionSplitCard]}>
      {/* Header with Title and Sorting/View Controls */}
      <View style={styles.seriesSectionHeaderRow}>
        <View style={styles.seriesTitleCol}>
          <Text style={[styles.sectionHeader, { marginBottom: 0 }]}>选集</Text>
          {episodes.length > 0 && (
            <Text style={styles.episodesMetaCount}>
              共 {episodes.length} 集 · {isDescending ? '倒序' : '正序'}
            </Text>
          )}
        </View>
      </View>

      {episodes.length > 0 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.seriesActionControls}
          style={styles.seriesActionControlsScroll}
        >
          {/* Sort Order Button (倒序/正序) */}
          <TouchableOpacity
            style={styles.controlPillBtn}
            onPress={() => setIsDescending((prev) => !prev)}
            activeOpacity={0.75}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
          >
            <MaterialCommunityIcons
              name={isDescending ? 'sort-numeric-descending' : 'sort-numeric-ascending'}
              size={15}
              color={colors.primary}
            />
            <Text style={styles.controlPillBtnText}>
              {isDescending ? '倒序' : '正序'}
            </Text>
          </TouchableOpacity>

          {/* View Mode Button (网格/列表) */}
          <TouchableOpacity
            style={styles.controlPillBtn}
            onPress={() => setViewMode((prev) => (prev === 'grid' ? 'list' : 'grid'))}
            activeOpacity={0.75}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
          >
            <MaterialCommunityIcons
              name={viewMode === 'grid' ? 'view-list-outline' : 'view-grid-outline'}
              size={15}
              color={colors.textSecondary}
            />
            <Text style={styles.controlPillBtnText}>
              {viewMode === 'grid' ? '列表' : '网格'}
            </Text>
          </TouchableOpacity>

          {/* Batch Mark Watched Button */}
          <TouchableOpacity
            style={styles.controlPillBtn}
            onPress={handleToggleAllEpisodesWatched}
            activeOpacity={0.75}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
          >
            <MaterialCommunityIcons
              name={isAllEpisodesWatched ? 'check-circle' : 'check-all'}
              size={15}
              color={isAllEpisodesWatched ? colors.success : colors.textSecondary}
            />
            <Text
              style={[
                styles.controlPillBtnText,
                isAllEpisodesWatched && { color: colors.success },
              ]}
            >
              {isAllEpisodesWatched ? '已全看' : '全标记'}
            </Text>
          </TouchableOpacity>

          {/* Batch Season Offline Download Button */}
          {client && (
            <TouchableOpacity
              style={styles.controlPillBtn}
              onPress={handleBatchSeasonDownload}
              activeOpacity={0.75}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            >
              <MaterialCommunityIcons
                name="cloud-download-outline"
                size={15}
                color={colors.primary}
              />
              <Text style={styles.controlPillBtnText}>缓存整季</Text>
            </TouchableOpacity>
          )}
        </ScrollView>
      )}

      {/* Season selection pills */}
      {seasons.length > 1 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.seasonsScroll}
        >
          {seasons.map((season) => {
            const isSelected = season.Id === selectedSeasonId;
            return (
              <TouchableOpacity
                key={season.Id}
                style={[
                  styles.seasonPill,
                  isSelected && styles.seasonPillActive,
                ]}
                onPress={() => setSelectedSeasonId(season.Id)}
                activeOpacity={0.8}
              >
                <Text
                  style={[
                    styles.seasonPillText,
                    isSelected && styles.seasonPillTextActive,
                  ]}
                >
                  {season.Name}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      )}

      {/* Episode list */}
      {isLoadingEpisodes ? (
        <View style={styles.episodesLoading}>
          <ActivityIndicator size="small" color={colors.primary} />
          <Text style={styles.episodesLoadingText}>正在加载分集...</Text>
        </View>
      ) : episodes.length === 0 ? (
        <View style={styles.emptyEpisodesBox}>
          <MaterialCommunityIcons
            name="filmstrip-off"
            size={28}
            color={colors.textMuted}
          />
          <Text style={styles.emptyEpisodesText}>暂无分集</Text>
        </View>
      ) : viewMode === 'grid' ? (
        <View style={[styles.episodesGridContainer, { gap: gridGap }]}>
          {displayedEpisodes.map((ep, idx) => {
            const isWatched = Boolean(ep.UserData?.Played);
            const playbackTicks = ep.UserData?.PlaybackPositionTicks || 0;
            const runTimeTicks = ep.RunTimeTicks || 0;
            const hasProgress = playbackTicks > 0 && runTimeTicks > 0;
            const progressPercent = hasProgress
              ? Math.min(100, Math.max(0, (playbackTicks / runTimeTicks) * 100))
              : 0;

            const cleanSub = ep.Name
              ? ep.Name.replace(/^第\s*\d+\s*集[:：\s]*/, '').trim()
              : '';
            const showSub = cleanSub && cleanSub !== `${ep.IndexNumber}`;

            return (
              <TouchableOpacity
                key={ep.Id}
                style={[
                  styles.episodeGridCard,
                  { width: gridCardWidth },
                  isWatched && styles.episodeGridCardWatched,
                ]}
                onPress={() => handleEpisodePress(ep)}
                activeOpacity={0.75}
              >
                <View style={styles.gridCardContent}>
                  <Text
                    style={[
                      styles.gridCardNumber,
                      isWatched && styles.gridCardNumberWatched,
                    ]}
                    numberOfLines={1}
                  >
                    {ep.IndexNumber ?? idx + 1}
                  </Text>

                  {showSub ? (
                    <Text
                      style={[
                        styles.gridCardTitle,
                        isWatched && styles.gridCardTitleWatched,
                      ]}
                      numberOfLines={1}
                    >
                      {cleanSub}
                    </Text>
                  ) : null}
                </View>

                {isWatched && (
                  <View style={styles.gridWatchedBadge}>
                    <MaterialCommunityIcons
                      name="check"
                      size={10}
                      color={colors.success}
                    />
                  </View>
                )}

                {progressPercent > 0 && !isWatched && (
                  <View style={styles.gridProgressBarTrack}>
                    <View
                      style={[
                        styles.gridProgressBarFill,
                        { width: `${progressPercent}%` },
                      ]}
                    />
                  </View>
                )}
              </TouchableOpacity>
            );
          })}
        </View>
      ) : (
        <View style={styles.episodesListContainer}>
          {displayedEpisodes.map((ep, idx) => {
            const isWatched = Boolean(ep.UserData?.Played);
            const playbackTicks = ep.UserData?.PlaybackPositionTicks || 0;
            const runTimeTicks = ep.RunTimeTicks || 0;
            const hasProgress = playbackTicks > 0 && runTimeTicks > 0;
            const progressPercent = hasProgress
              ? Math.min(100, Math.max(0, (playbackTicks / runTimeTicks) * 100))
              : 0;

            return (
              <TouchableOpacity
                key={ep.Id}
                style={[
                  styles.episodeListItem,
                  isWatched && styles.episodeListItemWatched,
                ]}
                onPress={() => handleEpisodePress(ep)}
                activeOpacity={0.7}
              >
                <View
                  style={[
                    styles.listIndexBadge,
                    isWatched && styles.listIndexBadgeWatched,
                  ]}
                >
                  <Text
                    style={[
                      styles.listIndexBadgeText,
                      isWatched && styles.listIndexBadgeTextWatched,
                    ]}
                  >
                    {ep.IndexNumber ?? idx + 1}
                  </Text>
                </View>

                <View style={styles.listInfoCol}>
                  <Text style={styles.listTitle} numberOfLines={1}>
                    {ep.Name || `第 ${ep.IndexNumber ?? idx + 1} 集`}
                  </Text>
                  <View style={styles.listMetaRow}>
                    {ep.RunTimeTicks && (
                      <Text style={styles.listMetaText}>
                        {formatRuntime(ep.RunTimeTicks)}
                      </Text>
                    )}
                    {hasProgress && !isWatched && (
                      <Text style={styles.listProgressText}>
                        · 已看至 {Math.round(progressPercent)}%
                      </Text>
                    )}
                    {isWatched && (
                      <Text style={styles.listWatchedText}>
                        · 已看完
                      </Text>
                    )}
                  </View>
                </View>

                {client && (() => {
                  const epDl = getItemDownload(ep.Id);
                  const isEpDone = epDl?.status === 'completed';
                  const isEpDl = epDl?.status === 'downloading';
                  return (
                    <TouchableOpacity
                      style={styles.listActionBtn}
                      onPress={(e) => handleDownloadSingleEpisode(ep, e)}
                      activeOpacity={0.7}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <MaterialCommunityIcons
                        name={
                          isEpDone
                            ? 'cloud-check'
                            : isEpDl
                            ? 'progress-download'
                            : 'cloud-download-outline'
                        }
                        size={17}
                        color={isEpDone ? colors.success : isEpDl ? colors.primary : colors.textMuted}
                      />
                    </TouchableOpacity>
                  );
                })()}

                <TouchableOpacity
                  style={styles.listActionBtn}
                  onPress={(e) => handleToggleEpisodePlayed(ep, e)}
                  activeOpacity={0.7}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <MaterialCommunityIcons
                    name={isWatched ? 'check-circle' : 'check-circle-outline'}
                    size={18}
                    color={isWatched ? colors.success : colors.textMuted}
                  />
                </TouchableOpacity>
              </TouchableOpacity>
            );
          })}
        </View>
      )}
    </View>
  ) : null;

  return (
    <SafeAreaView style={styles.container} edges={['bottom']}>
      <StatusBar barStyle="light-content" backgroundColor="transparent" translucent />
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Unobstructed Top Atmospheric Banner */}
        <View style={[styles.heroSection, { height: bannerHeight }]}>
          {hasBackdropImage && backdropUrl ? (
            <Image
              source={{ uri: backdropUrl }}
              style={styles.backdropImage}
              contentFit="cover"
              cachePolicy="memory-disk"
              onError={() => {
                if (!backdropLoadFailed) {
                  setBackdropLoadFailed(true);
                }
              }}
            />
          ) : primaryUrl && !posterLoadFailed ? (
            <Image
              source={{ uri: primaryUrl }}
              style={styles.backdropImage}
              contentFit="cover"
              blurRadius={18}
              cachePolicy="memory-disk"
            />
          ) : (
            <View style={styles.backdropPlaceholder} />
          )}

          {/* Subtle scrims for top navigation controls */}
          <View style={styles.backdropOverlayTop} />
          <View style={styles.backdropOverlayBottom} />

          {/* Back button with Frosted Glass BlurView */}
          <TouchableOpacity
            style={[styles.backButton, { top: Math.max(insets.top, 16) + 8 }]}
            onPress={onBack}
            activeOpacity={0.8}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <BlurView intensity={70} tint="dark" style={styles.backButtonBlur}>
              <MaterialCommunityIcons name="arrow-left" size={20} color="#FFFFFF" />
            </BlurView>
          </TouchableOpacity>

          {/* Top Right Actions: Refresh, Favorite & Played Toggle */}
          <View style={[styles.topRightActions, { top: Math.max(insets.top, 16) + 8 }]}>
            <TouchableOpacity
              onPress={handleRefreshMetadata}
              disabled={isRefreshingMetadata}
              activeOpacity={0.8}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <BlurView intensity={70} tint="dark" style={styles.backButtonBlur}>
                {isRefreshingMetadata ? (
                  <ActivityIndicator size="small" color="#60A5FA" />
                ) : (
                  <MaterialCommunityIcons name="refresh" size={20} color="#FFFFFF" />
                )}
              </BlurView>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleToggleFavorite}
              activeOpacity={0.8}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <BlurView intensity={70} tint="dark" style={styles.backButtonBlur}>
                <MaterialCommunityIcons
                  name={isFavorite ? 'heart' : 'heart-outline'}
                  size={20}
                  color={isFavorite ? '#EF4444' : '#FFFFFF'}
                />
              </BlurView>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleTogglePlayed}
              activeOpacity={0.8}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <BlurView intensity={70} tint="dark" style={styles.backButtonBlur}>
                <MaterialCommunityIcons
                  name={isPlayed ? 'check-circle' : 'check-circle-outline'}
                  size={20}
                  color={isPlayed ? '#10B981' : '#FFFFFF'}
                />
              </BlurView>
            </TouchableOpacity>
          </View>
        </View>

        {/* Main Content Body */}
        <View style={styles.mainInfoSection}>
          {/* Portrait-optimized Poster + Title & Meta Header (never overlaps poster or banner) */}
          <View style={styles.headerOverviewBlock}>
            <View
              style={[
                styles.posterCard,
                hasBackdropImage && styles.posterCardOverlap,
              ]}
            >
              {primaryUrl && !posterLoadFailed ? (
                <Image
                  source={{ uri: primaryUrl }}
                  style={styles.posterImage}
                  contentFit="cover"
                  cachePolicy="memory-disk"
                  onError={() => setPosterLoadFailed(true)}
                />
              ) : (
                <View style={styles.posterPlaceholder}>
                  <MaterialCommunityIcons
                    name={item.Type === 'Series' ? 'television-classic' : 'movie-outline'}
                    size={32}
                    color={colors.textMuted}
                  />
                </View>
              )}
            </View>

            <View style={styles.headerMetaCol}>
              <Text style={styles.heroTitle} numberOfLines={3}>
                {item.Name}
              </Text>

              {item.SeriesName && (
                item.SeriesId && onSelectMedia ? (
                  <TouchableOpacity
                    style={styles.heroSeriesLink}
                    activeOpacity={0.75}
                    onPress={() =>
                      onSelectMedia({
                        Id: item.SeriesId!,
                        Name: item.SeriesName!,
                        Type: 'Series',
                      } as JellyfinItem)
                    }
                  >
                    <Text style={styles.heroSeriesName} numberOfLines={1}>
                      {item.SeriesName}
                    </Text>
                    <MaterialCommunityIcons
                      name="chevron-right"
                      size={16}
                      color={colors.primary}
                    />
                  </TouchableOpacity>
                ) : (
                  <Text style={styles.heroSeriesName}>{item.SeriesName}</Text>
                )
              )}

              <View style={styles.metaBadgesRow}>
                {item.Type === 'BoxSet' && (
                  <View style={[styles.heroBadge, styles.heroBoxsetBadge]}>
                    <MaterialCommunityIcons name="folder-multiple" size={12} color={colors.primary} />
                    <Text style={[styles.heroBadgeText, { color: colors.primary }]}>系列合集</Text>
                  </View>
                )}

                {item.ProductionYear && (
                  <View style={styles.heroBadge}>
                    <Text style={styles.heroBadgeText}>{item.ProductionYear}</Text>
                  </View>
                )}

                {item.OfficialRating && (
                  <View style={styles.heroBadge}>
                    <Text style={styles.heroBadgeText}>{item.OfficialRating}</Text>
                  </View>
                )}

                {item.CommunityRating && item.CommunityRating > 0 && (
                  <View style={[styles.heroBadge, styles.heroRatingBadge]}>
                    <MaterialCommunityIcons name="star" size={12} color="#F59E0B" />
                    <Text style={[styles.heroBadgeText, { color: '#D97706', marginLeft: 3 }]}>
                      {item.CommunityRating.toFixed(1)}
                    </Text>
                  </View>
                )}

                {typeof item.CriticRating === 'number' && item.CriticRating > 0 && (
                  <View style={[styles.heroBadge, styles.heroCriticBadge]}>
                    <MaterialCommunityIcons name="thumb-up-outline" size={12} color="#EF4444" style={{ marginRight: 3 }} />
                    <Text style={[styles.heroBadgeText, { color: '#EF4444' }]}>
                      {Math.round(item.CriticRating)}%
                    </Text>
                  </View>
                )}

                {doubanInfo && doubanInfo.rating > 0 && (
                  <TouchableOpacity
                    style={[styles.heroBadge, styles.heroDoubanBadge]}
                    onPress={() => doubanService.openInDouban(doubanInfo.id)}
                    activeOpacity={0.7}
                  >
                    <Text style={[styles.doubanLogoText, { color: '#00B51D' }]}>豆</Text>
                    <Text style={[styles.heroBadgeText, { color: '#00B51D' }]}>
                      {doubanInfo.rating.toFixed(1)}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>

              {item.Studios && item.Studios.length > 0 && (
                <View style={styles.studiosRow}>
                  {item.Studios.slice(0, 3).map((s) => (
                    <View key={s.Id ?? s.Name} style={styles.heroStudioBadge}>
                      <MaterialCommunityIcons name="office-building" size={10} color={colors.textSecondary} />
                      <Text style={styles.heroStudioBadgeText} numberOfLines={1}>{s.Name}</Text>
                    </View>
                  ))}
                </View>
              )}

              {item.Type === 'BoxSet' ? (
                <Text style={styles.heroRuntimeText}>
                  共收录: {collectionItems.length} 部影片
                </Text>
              ) : item.RunTimeTicks ? (
                <Text style={styles.heroRuntimeText}>
                  时长: {formatRuntime(item.RunTimeTicks)}
                </Text>
              ) : null}
            </View>
          </View>
          {isWideSplit ? (
            /* Wide / Landscape Split Layout: Left = Media Info, Right = Episodes */
            <View style={styles.splitLayoutRow}>
              <View style={styles.splitLeftCol}>
                {playAndActionsNode}
                {mediaInfoSectionsNode}
              </View>
              <View style={styles.splitRightCol}>
                {episodesSectionNode}
              </View>
            </View>
          ) : isSeries ? (
            /* Narrow Portrait Phone: Prominent Left-Right Segmented Bar (Episodes | Media Info) right under Play CTA */
            <>
              {playAndActionsNode}
              <View style={styles.seriesSwitchBar}>
                <TouchableOpacity
                  style={[
                    styles.seriesSwitchBtn,
                    seriesDetailTab === 'episodes' && styles.seriesSwitchBtnActive,
                  ]}
                  onPress={() => setSeriesDetailTab('episodes')}
                  activeOpacity={0.8}
                >
                  <MaterialCommunityIcons
                    name="playlist-play"
                    size={16}
                    color={seriesDetailTab === 'episodes' ? colors.primary : colors.textSecondary}
                  />
                  <Text
                    style={[
                      styles.seriesSwitchBtnText,
                      seriesDetailTab === 'episodes' && styles.seriesSwitchBtnTextActive,
                    ]}
                  >
                    分集选集{episodes.length > 0 ? ` (${episodes.length})` : ''}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.seriesSwitchBtn,
                    seriesDetailTab === 'info' && styles.seriesSwitchBtnActive,
                  ]}
                  onPress={() => setSeriesDetailTab('info')}
                  activeOpacity={0.8}
                >
                  <MaterialCommunityIcons
                    name="information-outline"
                    size={15}
                    color={seriesDetailTab === 'info' ? colors.primary : colors.textSecondary}
                  />
                  <Text
                    style={[
                      styles.seriesSwitchBtnText,
                      seriesDetailTab === 'info' && styles.seriesSwitchBtnTextActive,
                    ]}
                  >
                    媒体信息
                  </Text>
                </TouchableOpacity>
              </View>
              {seriesDetailTab === 'episodes' ? episodesSectionNode : mediaInfoSectionsNode}
            </>
          ) : (
            /* Movie / BoxSet Layout */
            <>
              {playAndActionsNode}
              {mediaInfoSectionsNode}
            </>
          )}

          {/* BoxSet / Franchise Movies Section */}
          {item.Type === 'BoxSet' && (
            <View style={styles.collectionSection}>
              <View style={styles.seriesSectionHeaderRow}>
                <View>
                  <Text style={styles.sectionHeader}>合集影片</Text>
                  <Text style={styles.collectionSubHeader}>
                    {collectionItems.length} 部影片
                  </Text>
                </View>
              </View>

              {isLoadingCollection ? (
                <View style={styles.collectionLoadingBox}>
                  <ActivityIndicator size="small" color={colors.primary} />
                  <Text style={styles.collectionLoadingText}>加载中...</Text>
                </View>
              ) : collectionItems.length === 0 ? (
                <View style={styles.collectionEmptyBox}>
                  <Text style={styles.collectionEmptyText}>暂无影片</Text>
                </View>
              ) : (
                <View style={styles.collectionList}>
                  {collectionItems.map((movie, index) => {
                    const posterUri =
                      client && movie.Id
                        ? client.getImageUrl(movie.Id, 'Primary', 300)
                        : undefined;
                    const isWatched = movie.UserData?.Played;

                    return (
                      <TouchableOpacity
                        key={movie.Id}
                        style={styles.collectionCard}
                        onPress={() => handleSelectPersonWork(movie)}
                        activeOpacity={0.75}
                      >
                        <View style={styles.collectionIndexBadge}>
                          <Text style={styles.collectionIndexText}>{index + 1}</Text>
                        </View>

                        <View style={styles.collectionPosterBox}>
                          {posterUri ? (
                            <Image
                              source={{ uri: posterUri }}
                              style={styles.collectionPosterImage}
                              contentFit="cover"
                              cachePolicy="memory-disk"
                            />
                          ) : (
                            <View style={styles.collectionPosterPlaceholder}>
                              <MaterialCommunityIcons name="movie-outline" size={24} color="#6B7280" />
                            </View>
                          )}
                        </View>

                        <View style={styles.collectionInfo}>
                          <Text style={styles.collectionMovieTitle} numberOfLines={1}>
                            {movie.Name}
                          </Text>
                          <View style={styles.collectionMetaRow}>
                            {movie.ProductionYear && (
                              <Text style={styles.collectionMetaText}>{movie.ProductionYear} 年</Text>
                            )}
                            {movie.RunTimeTicks && (
                              <Text style={styles.collectionMetaText}>
                                · {formatRuntime(movie.RunTimeTicks)}
                              </Text>
                            )}
                            {movie.CommunityRating && movie.CommunityRating > 0 && (
                              <View style={styles.collectionRatingPill}>
                                <MaterialCommunityIcons name="star" size={11} color="#FBBF24" />
                                <Text style={styles.collectionRatingText}>
                                  {movie.CommunityRating.toFixed(1)}
                                </Text>
                              </View>
                            )}
                          </View>
                          {movie.Overview && (
                            <Text style={styles.collectionOverviewText} numberOfLines={2}>
                              {movie.Overview}
                            </Text>
                          )}
                        </View>

                        <TouchableOpacity
                          style={[
                            styles.collectionPlayBtn,
                            isWatched && styles.collectionPlayBtnWatched,
                          ]}
                          onPress={() => {
                            const nextMovie = collectionItems[index + 1];
                            onPlay(movie, undefined, nextMovie, collectionItems);
                          }}
                          activeOpacity={0.8}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        >
                          <MaterialCommunityIcons
                            name={isWatched ? 'replay' : 'play'}
                            size={18}
                            color={isWatched ? colors.textMuted : colors.primary}
                          />
                        </TouchableOpacity>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}
            </View>
          )}

          {/* Saved Bookmarks Section */}
          {savedBookmarks.length > 0 && (
            <View style={styles.bookmarksSection}>
              <View style={styles.bookmarksHeaderRow}>
                <View style={styles.bookmarksTitleGroup}>
                  <MaterialCommunityIcons name="bookmark-multiple" size={18} color={colors.gold} />
                  <Text style={styles.sectionHeader}>
                    书签 ({savedBookmarks.length})
                  </Text>
                </View>
              </View>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.bookmarksScroll}
              >
                {savedBookmarks.map((bm) => (
                  <TouchableOpacity
                    key={bm.id}
                    style={styles.detailBookmarkCard}
                    onPress={() => {
                      const seekItem: JellyfinItem = {
                        ...item,
                        UserData: item.UserData
                          ? { ...item.UserData, PlaybackPositionTicks: bm.timeSeconds * 10000000 }
                          : {
                              PlaybackPositionTicks: bm.timeSeconds * 10000000,
                              Played: false,
                              PlayCount: 0,
                              IsFavorite: false,
                            },
                      };
                      onPlay(seekItem, undefined, undefined, undefined, {
                        initialStartTimeSeconds: bm.timeSeconds,
                      });
                    }}
                    activeOpacity={0.8}
                  >
                    <View style={styles.detailBookmarkTimeBadge}>
                      <MaterialCommunityIcons name="play" size={12} color="#D97706" />
                      <Text style={styles.detailBookmarkTimeText}>
                        {formatBookmarkTime(bm.timeSeconds)}
                      </Text>
                    </View>
                    <Text style={styles.detailBookmarkNoteText} numberOfLines={1}>
                      {bm.note}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          )}

          {/* Similar Items Section */}
          {similarItems.length > 0 && (
            <View style={styles.similarSection}>
              <Text style={styles.sectionHeader}>相似推荐</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.similarScroll}
              >
                {similarItems.map((similarItem) => (
                  <View key={similarItem.Id} style={styles.similarCardWrapper}>
                    <MediaCard
                      item={similarItem}
                      variant="poster"
                      onPress={handleSelectPersonWork}
                    />
                  </View>
                ))}
              </ScrollView>
            </View>
          )}

          {/* Douban Discussion & Reviews Section */}
          {doubanInfo && doubanConfig.showDoubanReviews && (
            <View style={styles.doubanSection}>
              <View style={styles.doubanHeaderRow}>
                <View style={styles.doubanTitleGroup}>
                  <View style={styles.doubanIconBox}>
                    <Text style={styles.doubanIconText}>豆</Text>
                  </View>
                  <Text style={styles.sectionHeader}>豆瓣短评</Text>
                </View>
                <TouchableOpacity
                  style={styles.doubanLinkBtn}
                  onPress={() => doubanService.openInDouban(doubanInfo.id)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Text style={styles.doubanLinkText}>在豆瓣打开</Text>
                  <MaterialCommunityIcons name="open-in-new" size={13} color="#00B51D" />
                </TouchableOpacity>
              </View>

              {doubanInfo.quote ? (
                <View style={styles.doubanQuoteBox}>
                  <MaterialCommunityIcons name="format-quote-open" size={16} color="#00B51D" />
                  <Text style={styles.doubanQuoteText}>{doubanInfo.quote}</Text>
                </View>
              ) : null}

              {doubanInfo.comments.map((comment) => (
                <View key={comment.id} style={styles.doubanCommentCard}>
                  <View style={styles.doubanCommentTop}>
                    <Text style={styles.doubanAuthorName}>{comment.author}</Text>
                    <View style={styles.doubanStarRow}>
                      {[1, 2, 3, 4, 5].map((star) => (
                        <MaterialCommunityIcons
                          key={star}
                          name={star <= comment.rating ? 'star' : 'star-outline'}
                          size={12}
                          color={star <= comment.rating ? colors.gold : colors.textMuted}
                        />
                      ))}
                    </View>
                  </View>
                  <Text style={styles.doubanCommentContent}>{comment.content}</Text>
                  {comment.usefulCount > 0 && (
                    <View style={styles.doubanUsefulRow}>
                      <MaterialCommunityIcons name="thumb-up-outline" size={12} color={colors.textMuted} />
                      <Text style={styles.doubanUsefulText}>{comment.usefulCount} 人认为有用</Text>
                    </View>
                  )}
                </View>
              ))}
            </View>
          )}
        </View>
      </ScrollView>
      <ActorFilmographyModal
        visible={Boolean(selectedPerson)}
        person={selectedPerson}
        onClose={() => setSelectedPerson(null)}
        onSelectMedia={handleSelectPersonWork}
      />
      {item && (
        <AddToPlaylistModal
          visible={isPlaylistModalVisible}
          item={item}
          posterUrl={primaryUrl}
          onClose={() => setIsPlaylistModalVisible(false)}
        />
      )}

      {/* Stills Fullscreen Lightbox Modal */}
      <Modal
        visible={previewStillIndex !== null && stills.length > 0}
        transparent
        animationType="fade"
        onRequestClose={() => setPreviewStillIndex(null)}
      >
        <View style={styles.stillLightboxBackdrop}>
          <SafeAreaView style={styles.stillLightboxSafe}>
            <View style={styles.stillLightboxHeader}>
              <Text style={styles.stillLightboxCounter}>
                {previewStillIndex !== null ? `${previewStillIndex + 1} / ${stills.length}` : ''}
              </Text>
              <TouchableOpacity
                style={styles.stillLightboxCloseBtn}
                onPress={() => setPreviewStillIndex(null)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <MaterialCommunityIcons name="close" size={22} color="#FFFFFF" />
              </TouchableOpacity>
            </View>

            {previewStillIndex !== null && stills[previewStillIndex] && (
              <View style={styles.stillLightboxBody}>
                <Image
                  source={{ uri: stills[previewStillIndex].fullUrl }}
                  style={styles.stillLightboxImage}
                  contentFit="contain"
                  cachePolicy="memory-disk"
                />
              </View>
            )}

            {stills.length > 1 && previewStillIndex !== null && (
              <View style={styles.stillLightboxNavRow}>
                <TouchableOpacity
                  style={styles.stillLightboxNavBtn}
                  onPress={() =>
                    setPreviewStillIndex((previewStillIndex - 1 + stills.length) % stills.length)
                  }
                  activeOpacity={0.8}
                >
                  <MaterialCommunityIcons name="chevron-left" size={26} color="#FFFFFF" />
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.stillLightboxNavBtn}
                  onPress={() =>
                    setPreviewStillIndex((previewStillIndex + 1) % stills.length)
                  }
                  activeOpacity={0.8}
                >
                  <MaterialCommunityIcons name="chevron-right" size={26} color="#FFFFFF" />
                </TouchableOpacity>
              </View>
            )}
          </SafeAreaView>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  loadingContainer: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: {
    color: colors.textSecondary,
    fontSize: 13,
    marginTop: 12,
  },
  scrollContent: {
    paddingBottom: 40,
  },
  heroSection: {
    width: '100%',
    position: 'relative',
    backgroundColor: '#0F172A',
    justifyContent: 'flex-end',
    overflow: 'hidden',
    zIndex: 1,
  },
  backdropImage: {
    ...StyleSheet.absoluteFill,
  },
  backdropPlaceholder: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#1E293B',
  },
  backdropOverlayTop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(15, 23, 42, 0.24)',
  },
  backdropOverlayBottom: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '45%',
    backgroundColor: 'rgba(15, 23, 42, 0.35)',
  },
  headerOverviewBlock: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
    marginBottom: 16,
  },
  posterCard: {
    width: 112,
    height: 168,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: colors.surfaceSub,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.18,
    shadowRadius: 12,
    elevation: 6,
    zIndex: 4,
  },
  posterCardOverlap: {
    marginTop: -46,
  },
  posterImage: {
    width: '100%',
    height: '100%',
  },
  posterPlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceSub,
  },
  headerMetaCol: {
    flex: 1,
    paddingTop: 2,
  },
  backButton: {
    position: 'absolute',
    top: 48,
    left: 16,
    zIndex: 10,
  },
  backButtonBlur: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.25)',
    overflow: 'hidden',
  },
  topRightActions: {
    position: 'absolute',
    top: 48,
    right: 16,
    zIndex: 10,
    flexDirection: 'row',
    gap: 10,
  },
  heroContent: {
    paddingHorizontal: 18,
    paddingBottom: 14,
    zIndex: 5,
  },
  heroTitle: {
    color: colors.textPrimary,
    fontSize: 21,
    fontWeight: '800',
    lineHeight: 27,
    letterSpacing: -0.4,
  },
  heroSeriesLink: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    marginTop: 4,
    gap: 2,
  },
  heroSeriesName: {
    color: colors.primary,
    fontSize: 13.5,
    fontWeight: '600',
  },
  heroBadge: {
    backgroundColor: colors.surfaceSub,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    marginRight: 6,
    marginBottom: 4,
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
  },
  heroBadgeText: {
    color: colors.textPrimary,
    fontSize: 11,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  heroBoxsetBadge: {
    backgroundColor: colors.primaryLight,
    borderColor: 'rgba(0, 113, 227, 0.25)',
    gap: 4,
  },
  heroRatingBadge: {
    backgroundColor: colors.warningLight,
    borderColor: 'rgba(245, 158, 11, 0.35)',
  },
  heroCriticBadge: {
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
    borderColor: 'rgba(239, 68, 68, 0.28)',
  },
  heroDoubanBadge: {
    backgroundColor: 'rgba(0, 181, 29, 0.1)',
    borderColor: 'rgba(0, 181, 29, 0.3)',
  },
  heroStudioBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceSub,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 5,
    gap: 4,
  },
  heroStudioBadgeText: {
    color: colors.textSecondary,
    fontSize: 10.5,
    fontWeight: '500',
  },
  heroRuntimeText: {
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 6,
    fontWeight: '500',
  },
  mainInfoSection: {
    paddingHorizontal: 20,
    paddingTop: 14,
    zIndex: 2,
    overflow: 'visible',
  },
  splitLayoutRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 16,
  },
  splitLeftCol: {
    flex: 46,
  },
  splitRightCol: {
    flex: 54,
  },
  seriesSwitchBar: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceSub,
    borderRadius: 12,
    padding: 4,
    borderWidth: 1,
    borderColor: colors.border,
    marginTop: 16,
    marginBottom: 4,
    gap: 4,
  },
  seriesSwitchBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 9,
    borderRadius: 9,
    gap: 6,
  },
  seriesSwitchBtnActive: {
    backgroundColor: colors.surface,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 3,
    elevation: 1,
  },
  seriesSwitchBtnText: {
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  seriesSwitchBtnTextActive: {
    color: colors.primary,
    fontWeight: '700',
  },
  seriesSectionSplitCard: {
    marginTop: 0,
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.border,
  },
  metaBadgesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
    flexWrap: 'wrap',
  },
  versionCard: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 12,
    marginTop: 14,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 1,
  },
  versionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  versionHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  versionHeaderTitle: {
    color: colors.textPrimary,
    fontSize: 13,
    fontWeight: '600',
  },
  versionHeaderHint: {
    color: colors.textMuted,
    fontSize: 11,
  },
  versionChipsRow: {
    gap: 8,
  },
  versionChip: {
    backgroundColor: colors.surfaceSub,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: colors.border,
    minWidth: 120,
  },
  versionChipSelected: {
    backgroundColor: colors.primaryLight,
    borderColor: colors.primary,
  },
  versionChipTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  smartBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    borderWidth: StyleSheet.hairlineWidth,
    alignSelf: 'flex-start',
    marginBottom: 6,
  },
  smartBadgeText: {
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  versionScoreText: {
    color: colors.textMuted,
    fontSize: 10,
    marginLeft: 8,
    fontVariant: ['tabular-nums'],
  },
  versionChipTitle: {
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: '600',
  },
  versionChipTitleSelected: {
    color: colors.primary,
  },
  versionChipMeta: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
    marginTop: 4,
  },
  versionChipMetaTag: {
    color: colors.textSecondary,
    fontSize: 10,
  },
  techSpecsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 14,
  },
  techSpecPill: {
    backgroundColor: colors.surfaceSub,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.border,
  },
  techSpecResolution: {
    backgroundColor: colors.primaryLight,
    borderColor: 'rgba(0, 113, 227, 0.25)',
  },
  techSpecDolbyVision: {
    backgroundColor: colors.warningLight,
    borderColor: 'rgba(255, 149, 0, 0.3)',
  },
  techSpecHdr: {
    backgroundColor: colors.purpleLight,
    borderColor: 'rgba(175, 82, 222, 0.28)',
  },
  techSpecText: {
    color: colors.textSecondary,
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  techSpecTextHighlight: {
    color: colors.primary,
  },
  techSpecTextDv: {
    color: '#B45309',
  },
  techSpecTextHdr: {
    color: '#7E22CE',
  },
  playButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    paddingVertical: 13,
    borderRadius: 14,
    marginTop: 4,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
    elevation: 2,
  },
  dualPlayButtonsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 4,
  },
  resumePlayButton: {
    flex: 1,
    marginTop: 0,
  },
  restartButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderOpaque,
    paddingVertical: 13,
    paddingHorizontal: 16,
    borderRadius: 14,
  },
  restartButtonText: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: '600',
    marginLeft: 5,
  },
  detailActionRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    marginTop: 10,
    gap: 8,
  },
  secondaryActionTile: {
    flex: 1,
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 4,
    gap: 4,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 3,
    elevation: 1,
  },
  secondaryActionTileText: {
    color: colors.textPrimary,
    fontSize: 11.5,
    fontWeight: '600',
  },
  downloadBtnCompleted: {
    backgroundColor: colors.successLight,
    borderColor: 'rgba(52, 199, 89, 0.35)',
  },
  downloadBtnDownloading: {
    backgroundColor: colors.primaryLight,
    borderColor: 'rgba(0, 113, 227, 0.3)',
  },
  downloadBtnTextCompleted: {
    color: colors.success,
  },
  downloadBtnTextDownloading: {
    color: colors.primary,
  },
  playButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
    marginLeft: 6,
  },
  genresRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: 14,
  },
  genreChip: {
    backgroundColor: colors.surfaceSub,
    borderColor: colors.border,
    borderWidth: 1,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 6,
    marginRight: 8,
    marginBottom: 6,
  },
  genreChipText: {
    color: colors.textSecondary,
    fontSize: 11,
    fontWeight: '500',
  },
  overviewSection: {
    marginTop: 20,
  },
  sectionHeader: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 8,
  },
  overviewText: {
    color: colors.textSecondary,
    fontSize: 13,
    lineHeight: 20,
  },
  castSection: {
    marginTop: 22,
  },
  stillsSection: {
    marginTop: 22,
  },
  stillsHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  stillsCountText: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '500',
  },
  stillsScroll: {
    paddingRight: 10,
    gap: 10,
  },
  stillCard: {
    width: 224,
    height: 126,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: colors.surfaceSub,
    borderWidth: 1,
    borderColor: colors.border,
  },
  stillImage: {
    width: '100%',
    height: '100%',
  },
  stillLightboxBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.94)',
  },
  stillLightboxSafe: {
    flex: 1,
    justifyContent: 'space-between',
  },
  stillLightboxHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  stillLightboxCounter: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
  stillLightboxCloseBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stillLightboxBody: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 12,
  },
  stillLightboxImage: {
    width: '100%',
    height: '100%',
  },
  stillLightboxNavRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    paddingBottom: 24,
  },
  stillLightboxNavBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  castScroll: {
    paddingRight: 10,
  },
  personCard: {
    width: 74,
    alignItems: 'center',
    marginRight: 12,
  },
  personAvatarBox: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.surfaceSub,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 6,
  },
  personAvatar: {
    width: '100%',
    height: '100%',
  },
  personName: {
    color: colors.textPrimary,
    fontSize: 11,
    fontWeight: '500',
    textAlign: 'center',
  },
  personRole: {
    color: colors.textSecondary,
    fontSize: 10,
    textAlign: 'center',
    marginTop: 1,
  },
  seriesSection: {
    marginTop: 26,
  },
  seriesSectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  seriesTitleCol: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
  },
  episodesMetaCount: {
    fontSize: 12,
    color: colors.textSecondary,
    fontWeight: '500',
  },
  seriesActionControlsScroll: {
    marginBottom: 12,
  },
  seriesActionControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingRight: 4,
  },
  controlPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 14,
    backgroundColor: colors.surfaceSub,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 4,
  },
  controlPillBtnText: {
    fontSize: 11.5,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  seasonsScroll: {
    marginBottom: 14,
  },
  seasonPill: {
    paddingHorizontal: 16,
    paddingVertical: 7,
    borderRadius: 16,
    backgroundColor: 'rgba(118, 118, 128, 0.08)',
    marginRight: 8,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  seasonPillActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  seasonPillText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '500',
  },
  seasonPillTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  episodesLoading: {
    padding: 24,
    alignItems: 'center',
  },
  episodesLoadingText: {
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 8,
  },
  emptyEpisodesBox: {
    alignItems: 'center',
    paddingVertical: 28,
    backgroundColor: colors.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 6,
  },
  emptyEpisodesText: {
    fontSize: 12,
    color: colors.textMuted,
  },
  episodesGridContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  episodeGridCard: {
    height: 52,
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    overflow: 'hidden',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 4,
    elevation: 1,
  },
  episodeGridCardWatched: {
    backgroundColor: colors.surfaceSub,
    borderColor: colors.border,
  },
  gridCardContent: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  gridCardNumber: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  gridCardNumberWatched: {
    color: colors.textMuted,
  },
  gridCardTitle: {
    fontSize: 9.5,
    color: colors.textSecondary,
    marginTop: 1,
  },
  gridCardTitleWatched: {
    color: colors.textMuted,
  },
  gridWatchedBadge: {
    position: 'absolute',
    top: 4,
    right: 4,
  },
  gridProgressBarTrack: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 3,
    backgroundColor: 'rgba(0, 0, 0, 0.06)',
  },
  gridProgressBarFill: {
    height: '100%',
    backgroundColor: colors.primary,
  },
  episodesListContainer: {
    gap: 8,
  },
  episodeListItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 4,
    elevation: 1,
  },
  episodeListItemWatched: {
    backgroundColor: colors.surfaceSub,
  },
  listIndexBadge: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: colors.surfaceSub,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  listIndexBadgeWatched: {
    backgroundColor: colors.border,
  },
  listIndexBadgeText: {
    color: colors.primary,
    fontSize: 14,
    fontWeight: '700',
  },
  listIndexBadgeTextWatched: {
    color: colors.textMuted,
  },
  listInfoCol: {
    flex: 1,
  },
  listTitle: {
    color: colors.textPrimary,
    fontSize: 13.5,
    fontWeight: '600',
  },
  listMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 3,
    gap: 4,
  },
  listMetaText: {
    color: colors.textSecondary,
    fontSize: 11,
  },
  listProgressText: {
    color: colors.primary,
    fontSize: 11,
    fontWeight: '500',
  },
  listWatchedText: {
    color: colors.textMuted,
    fontSize: 11,
  },
  listActionBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.surfaceSub,
    alignItems: 'center',
    justifyContent: 'center',
  },
  collectionSection: {
    marginTop: 24,
  },
  collectionSubHeader: {
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  collectionLoadingBox: {
    paddingVertical: 32,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  collectionLoadingText: {
    color: colors.textSecondary,
    fontSize: 12,
  },
  collectionEmptyBox: {
    paddingVertical: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  collectionEmptyText: {
    color: colors.textMuted,
    fontSize: 13,
  },
  collectionList: {
    marginTop: 12,
    gap: 10,
  },
  collectionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: colors.border,
  },
  collectionIndexBadge: {
    width: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },
  collectionIndexText: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '700',
  },
  collectionPosterBox: {
    width: 50,
    height: 74,
    borderRadius: 6,
    overflow: 'hidden',
    backgroundColor: colors.surfaceSub,
    marginRight: 12,
  },
  collectionPosterImage: {
    width: '100%',
    height: '100%',
  },
  collectionPosterPlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  collectionInfo: {
    flex: 1,
    marginRight: 10,
  },
  collectionMovieTitle: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 4,
  },
  collectionMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  collectionMetaText: {
    color: colors.textSecondary,
    fontSize: 11,
  },
  collectionRatingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.warningLight,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
    gap: 2,
  },
  collectionRatingText: {
    color: '#B45309',
    fontSize: 10,
    fontWeight: '700',
  },
  collectionOverviewText: {
    color: colors.textMuted,
    fontSize: 11,
    lineHeight: 15,
  },
  collectionPlayBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  collectionPlayBtnWatched: {
    backgroundColor: colors.surfaceSub,
  },
  criticRatingIcon: {
    fontSize: 10,
    marginRight: 3,
  },
  studiosRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 6,
  },
  overviewHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  expandOverviewBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  expandOverviewBtnText: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '600',
  },
  similarSection: {
    marginTop: 26,
  },
  similarScroll: {
    paddingRight: 10,
    gap: 12,
  },
  similarCardWrapper: {
    width: 120,
  },
  doubanLogoText: {
    color: '#00B51D',
    fontSize: 10,
    fontWeight: '800',
    marginRight: 2,
  },
  doubanSection: {
    marginTop: 26,
    marginBottom: 8,
  },
  doubanHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  doubanTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  doubanIconBox: {
    width: 20,
    height: 20,
    borderRadius: 4,
    backgroundColor: '#00B51D',
    alignItems: 'center',
    justifyContent: 'center',
  },
  doubanIconText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  doubanLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 12,
    backgroundColor: 'rgba(0, 181, 29, 0.1)',
  },
  doubanLinkText: {
    color: '#00B51D',
    fontSize: 12,
    fontWeight: '600',
  },
  doubanQuoteBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(0, 181, 29, 0.08)',
    borderLeftWidth: 3,
    borderLeftColor: '#00B51D',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 6,
    marginBottom: 12,
  },
  doubanQuoteText: {
    color: colors.textSecondary,
    fontSize: 13,
    fontStyle: 'italic',
    flex: 1,
  },
  doubanCommentCard: {
    backgroundColor: colors.surface,
    borderRadius: 10,
    padding: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: colors.border,
  },
  doubanCommentTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  doubanAuthorName: {
    color: colors.textPrimary,
    fontSize: 13,
    fontWeight: '600',
  },
  doubanStarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  doubanCommentContent: {
    color: colors.textSecondary,
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 6,
  },
  doubanUsefulRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  doubanUsefulText: {
    color: colors.textMuted,
    fontSize: 11,
  },
  bookmarksSection: {
    marginTop: 20,
    marginBottom: 4,
  },
  bookmarksHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  bookmarksTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  bookmarksScroll: {
    gap: 10,
    paddingRight: 16,
  },
  detailBookmarkCard: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 149, 0, 0.28)',
    paddingHorizontal: 12,
    paddingVertical: 10,
    minWidth: 130,
    maxWidth: 200,
  },
  detailBookmarkTimeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginBottom: 4,
  },
  detailBookmarkTimeText: {
    color: '#B45309',
    fontSize: 13,
    fontWeight: '700',
    fontFamily: 'monospace',
  },
  detailBookmarkNoteText: {
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: '500',
  },
});
