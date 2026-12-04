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
  Platform,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { BlurView } from 'expo-blur';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import {
  extractParentFolderPath,
  JellyfinItem,
  JellyfinPerson,
} from '../../services/api/jellyfin-client';
import { withTimeout } from '../../services/network/timeout-helper';
import { useDeletedMediaStore } from '../../stores/deleted-media-store';
import { clientManager } from '../../services/api/client-manager';
import { MediaCard } from '../../components/media/MediaCard';
import { ActorFilmographyModal } from '../../components/media/ActorFilmographyModal';
import { AddToPlaylistModal } from '../../components/media/AddToPlaylistModal';
import { selectSeasonEpisodesForDownload } from '../../services/playback/season-download-helper';
import {
  useBookmarkStore,
  formatBookmarkTime,
} from '../../services/storage/bookmark-store';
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
import { doubanService, DoubanMovieInfo } from '../../services/sync/douban-service';
import { traktService } from '../../services/sync/trakt-service';
import { useSyncSettingsStore } from '../../services/storage/sync-settings';
import { guardProFeature, useLicenseStore } from '../../stores/license-store';
import { useToast } from '../../components/common/Toast';
import { ThemeColors, useAppTheme } from '../../theme';
import { extractItemStills } from '../../services/api/media-stills-helper';
import { computeHeroTopPadding, resolveDetailBackground } from './media-detail-background';
import { MediaDetailInfoSections } from './components/MediaDetailInfoSections';
import { EpisodesSection } from './components/EpisodesSection';
import { BoxSetCollectionSection } from './components/BoxSetCollectionSection';
import { DoubanReviewsSection } from './components/DoubanReviewsSection';
import { StillsLightboxModal } from './components/StillsLightboxModal';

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
  const { colors, isDark, reduceTransparency } = useAppTheme();
  const useGlass = Platform.OS === 'ios' && !reduceTransparency;
  const styles = React.useMemo(() => createStyles(colors, isDark), [colors, isDark]);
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
  const [isDeletingMedia, setIsDeletingMedia] = useState(false);
  const [seriesDetailTab, setSeriesDetailTab] = useState<'episodes' | 'info'>('episodes');
  const { douban: doubanConfig, trakt: traktConfig } = useSyncSettingsStore();
  const { items: downloadQueueItems, getItemDownload, addDownload, removeDownload } = useDownloadStore();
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
  const { recommendedSourceId } = useMemo(() => {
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

  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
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
        <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={styles.loadingText}>加载中...</Text>
      </SafeAreaView>
    );
  }

  // Backdrop, Primary & Stills URLs (for episodes, fall back to Series/Parent images)
  const isLandscapeViewport = isWideSplit || windowWidth > windowHeight;
  const { backdropUrl, primaryUrl, pageBackgroundUri } = resolveDetailBackground({
    item,
    itemId,
    client,
    isLandscapeViewport,
    backdropLoadFailed,
    posterLoadFailed,
  });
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

  const topControlReserve = Math.max(insets.top, 16) + 54;
  const hasBackgroundImage = Boolean(pageBackgroundUri);
  const heroTopPadding = computeHeroTopPadding({
    topControlReserve,
    windowHeight,
    isLandscapeViewport,
    hasBackgroundImage,
  });

  const executeDeleteMedia = async (targetId: string, label: string) => {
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
  };

  const handleDeleteMediaPress = async () => {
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
  };

  const handleMoreMenuPress = () => {
    if (!client || !item || item.CanDelete === false) return;
    Alert.alert('更多操作', undefined, [
      {
        text: isDeletingMedia ? '删除中...' : '删除服务端媒体及文件夹',
        style: 'destructive',
        onPress: () => void handleDeleteMediaPress(),
      },
      { text: '取消', style: 'cancel' },
    ]);
  };

  const runtimeLabel = item.Type !== 'BoxSet' ? formatRuntime(item.RunTimeTicks) : null;
  const genresLabel =
    item.Genres && item.Genres.length > 0 ? item.Genres.slice(0, 4).join(' / ') : null;
  const studiosLabel =
    item.Studios && item.Studios.length > 0
      ? item.Studios.slice(0, 2)
          .map((s) => s.Name)
          .join(' · ')
      : null;
  const heroSubMetaLine = [genresLabel, studiosLabel].filter(Boolean).join(' · ');

  const heroMetaParts: string[] = [];
  if (item.Type === 'BoxSet') heroMetaParts.push('系列合集');
  if (item.ProductionYear) heroMetaParts.push(String(item.ProductionYear));
  if (item.OfficialRating) heroMetaParts.push(item.OfficialRating);
  if (runtimeLabel) heroMetaParts.push(runtimeLabel);
  const hasCommunityRating =
    typeof item.CommunityRating === 'number' && item.CommunityRating > 0;
  const hasCriticRating = typeof item.CriticRating === 'number' && item.CriticRating > 0;
  const hasDoubanRating = Boolean(doubanInfo && doubanInfo.rating > 0);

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
              size={17}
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
          <MaterialCommunityIcons name="playlist-plus" size={17} color={colors.textPrimary} />
          <Text style={styles.secondaryActionTileText} numberOfLines={1}>加入片单</Text>
        </TouchableOpacity>
      </View>
    </>
  );

  const mediaInfoSectionsNode = (
    <MediaDetailInfoSections
      item={item}
      client={client}
      mediaSpecs={mediaSpecs}
      availableMediaSources={availableMediaSources}
      effectiveMediaSourceId={effectiveMediaSourceId}
      onSelectMediaSource={setSelectedMediaSourceId}
      stills={stills}
      onSelectPerson={setSelectedPerson}
      onOpenStillPreview={setPreviewStillIndex}
      onStillImageError={(thumbnailUrl) => {
        setFailedStillUrls((prev) => {
          if (prev.has(thumbnailUrl)) return prev;
          const next = new Set(prev);
          next.add(thumbnailUrl);
          return next;
        });
      }}
    />
  );

  const episodesSectionNode = item.Type === 'Series' ? (
    <EpisodesSection
      episodes={episodes}
      displayedEpisodes={displayedEpisodes}
      seasons={seasons}
      selectedSeasonId={selectedSeasonId}
      onSelectSeason={setSelectedSeasonId}
      isLoadingEpisodes={isLoadingEpisodes}
      isDescending={isDescending}
      onToggleSort={() => setIsDescending((prev) => !prev)}
      viewMode={viewMode}
      onToggleViewMode={() => setViewMode((prev) => (prev === 'grid' ? 'list' : 'grid'))}
      isAllEpisodesWatched={isAllEpisodesWatched}
      onToggleAllWatched={handleToggleAllEpisodesWatched}
      hasClient={Boolean(client)}
      onBatchSeasonDownload={handleBatchSeasonDownload}
      isWideSplit={isWideSplit}
      gridGap={gridGap}
      gridCardWidth={gridCardWidth}
      formatRuntime={formatRuntime}
      onEpisodePress={handleEpisodePress}
      onDownloadSingleEpisode={handleDownloadSingleEpisode}
      onToggleEpisodePlayed={handleToggleEpisodePlayed}
    />
  ) : null;

  return (
    <SafeAreaView style={styles.container} edges={['bottom']}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />

      {/* Full-Page Poster / Backdrop Atmospheric Background */}
      <View style={styles.pageBackgroundLayer} pointerEvents="none">
        {pageBackgroundUri ? (
          <Image
            source={{ uri: pageBackgroundUri }}
            style={styles.pageBackgroundImage}
            contentFit="cover"
            contentPosition="top"
            cachePolicy="memory-disk"
            onError={() => {
              if (pageBackgroundUri === backdropUrl) {
                setBackdropLoadFailed(true);
              } else if (pageBackgroundUri === primaryUrl) {
                setPosterLoadFailed(true);
              }
            }}
          />
        ) : (
          <View style={styles.pageBackgroundPlaceholder} />
        )}
        <View style={styles.pageBackgroundScrim} />
      </View>

      {/* Floating Top Navigation Controls */}
      <TouchableOpacity
        style={[styles.backButton, { top: Math.max(insets.top, 16) + 8 }]}
        onPress={onBack}
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityLabel="返回"
      >
        {useGlass ? (
          <BlurView intensity={70} tint={isDark ? 'dark' : 'light'} style={styles.backButtonBlur}>
            <MaterialCommunityIcons name="arrow-left" size={20} color={colors.textPrimary} />
          </BlurView>
        ) : (
          <View style={[styles.backButtonBlur, styles.backButtonOpaque]}>
            <MaterialCommunityIcons name="arrow-left" size={20} color={colors.textPrimary} />
          </View>
        )}
      </TouchableOpacity>

      <View style={[styles.topRightActions, { top: Math.max(insets.top, 16) + 8 }]}>
        <TouchableOpacity
          onPress={handleToggleFavorite}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel={isFavorite ? '取消收藏' : '收藏'}
          accessibilityState={{ selected: isFavorite }}
        >
          {useGlass ? (
            <BlurView intensity={70} tint={isDark ? 'dark' : 'light'} style={styles.backButtonBlur}>
              <MaterialCommunityIcons
                name={isFavorite ? 'heart' : 'heart-outline'}
                size={20}
                color={isFavorite ? colors.error : colors.textPrimary}
              />
            </BlurView>
          ) : (
            <View style={[styles.backButtonBlur, styles.backButtonOpaque]}>
              <MaterialCommunityIcons
                name={isFavorite ? 'heart' : 'heart-outline'}
                size={20}
                color={isFavorite ? colors.error : colors.textPrimary}
              />
            </View>
          )}
        </TouchableOpacity>

        <TouchableOpacity
          onPress={handleTogglePlayed}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel={isPlayed ? '标记为未看' : '标记为已看'}
          accessibilityState={{ checked: isPlayed }}
        >
          {useGlass ? (
            <BlurView intensity={70} tint={isDark ? 'dark' : 'light'} style={styles.backButtonBlur}>
              <MaterialCommunityIcons
                name={isPlayed ? 'check-circle' : 'check-circle-outline'}
                size={20}
                color={isPlayed ? colors.success : colors.textPrimary}
              />
            </BlurView>
          ) : (
            <View style={[styles.backButtonBlur, styles.backButtonOpaque]}>
              <MaterialCommunityIcons
                name={isPlayed ? 'check-circle' : 'check-circle-outline'}
                size={20}
                color={isPlayed ? colors.success : colors.textPrimary}
              />
            </View>
          )}
        </TouchableOpacity>

        {Boolean(client) && item.CanDelete !== false && (
          <TouchableOpacity
            onPress={handleMoreMenuPress}
            disabled={isDeletingMedia}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="更多操作"
          >
            {useGlass ? (
              <BlurView intensity={70} tint={isDark ? 'dark' : 'light'} style={styles.backButtonBlur}>
                <MaterialCommunityIcons
                  name="dots-horizontal"
                  size={20}
                  color={colors.textPrimary}
                />
              </BlurView>
            ) : (
              <View style={[styles.backButtonBlur, styles.backButtonOpaque]}>
                <MaterialCommunityIcons
                  name="dots-horizontal"
                  size={20}
                  color={colors.textPrimary}
                />
              </View>
            )}
          </TouchableOpacity>
        )}
      </View>

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Compact Header Info over Full-Page Background */}
        <View
          style={[
            styles.heroSection,
            {
              paddingTop: heroTopPadding,
            },
          ]}
        >
          {/* Full-width Title & Metadata */}
          <View style={styles.heroContent}>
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
                <Text style={styles.heroSeriesName} numberOfLines={1}>
                  {item.SeriesName}
                </Text>
              )
            )}

            {(heroMetaParts.length > 0 || hasCommunityRating || hasCriticRating || hasDoubanRating) && (
              <View style={styles.heroMetaRow}>
                {heroMetaParts.map((part, idx) => (
                  <React.Fragment key={`${part}_${idx}`}>
                    {idx > 0 && <Text style={styles.heroMetaDot}>·</Text>}
                    <Text style={styles.heroMetaText}>{part}</Text>
                  </React.Fragment>
                ))}
                {hasCommunityRating && (
                  <>
                    {heroMetaParts.length > 0 && <Text style={styles.heroMetaDot}>·</Text>}
                    <View style={styles.heroMetaInlineItem}>
                      <MaterialCommunityIcons name="star" size={13} color={colors.warning} />
                      <Text style={styles.heroMetaText}>
                        {item.CommunityRating!.toFixed(1)}
                      </Text>
                    </View>
                  </>
                )}
                {hasCriticRating && (
                  <>
                    {(heroMetaParts.length > 0 || hasCommunityRating) && (
                      <Text style={styles.heroMetaDot}>·</Text>
                    )}
                    <View style={styles.heroMetaInlineItem}>
                      <MaterialCommunityIcons
                        name="thumb-up-outline"
                        size={12}
                        color={colors.textSecondary}
                      />
                      <Text style={styles.heroMetaText}>
                        {Math.round(item.CriticRating!)}%
                      </Text>
                    </View>
                  </>
                )}
                {hasDoubanRating && doubanInfo && (
                  <>
                    {(heroMetaParts.length > 0 || hasCommunityRating || hasCriticRating) && (
                      <Text style={styles.heroMetaDot}>·</Text>
                    )}
                    <TouchableOpacity
                      style={styles.heroMetaInlineItem}
                      onPress={() => doubanService.openInDouban(doubanInfo.id)}
                      activeOpacity={0.7}
                      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                    >
                      <Text style={[styles.doubanLogoText, { color: colors.success }]}>豆</Text>
                      <Text style={styles.heroMetaText}>{doubanInfo.rating.toFixed(1)}</Text>
                    </TouchableOpacity>
                  </>
                )}
              </View>
            )}

            {heroSubMetaLine ? (
              <Text style={styles.heroSubMetaText} numberOfLines={1}>
                {heroSubMetaLine}
              </Text>
            ) : null}
          </View>
        </View>

        {/* Main Content Body */}
        <View style={styles.mainInfoSection}>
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
            <BoxSetCollectionSection
              client={client}
              collectionItems={collectionItems}
              isLoadingCollection={isLoadingCollection}
              formatRuntime={formatRuntime}
              onSelectMovie={handleSelectPersonWork}
              onPlayMovie={(movie, nextMovie) =>
                onPlay(movie, undefined, nextMovie, collectionItems)
              }
            />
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
                      <MaterialCommunityIcons name="play" size={12} color={colors.warning} />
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
            <DoubanReviewsSection doubanInfo={doubanInfo} />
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
      <StillsLightboxModal
        stills={stills}
        previewStillIndex={previewStillIndex}
        onChangeIndex={setPreviewStillIndex}
      />
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors, isDark: boolean) => {
  const glassSurface = isDark ? 'rgba(22, 27, 36, 0.72)' : 'rgba(255, 255, 255, 0.78)';
  const glassSurfaceSub = isDark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(15, 23, 42, 0.05)';
  const glassBorder = isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.07)';

  return StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  pageBackgroundLayer: {
    ...StyleSheet.absoluteFill,
    zIndex: 0,
  },
  pageBackgroundImage: {
    ...StyleSheet.absoluteFill,
  },
  pageBackgroundPlaceholder: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.background,
  },
  pageBackgroundScrim: {
    ...StyleSheet.absoluteFill,
    experimental_backgroundImage: isDark
      ? 'linear-gradient(to bottom, rgba(11, 14, 20, 0.34) 0%, rgba(11, 14, 20, 0.14) 18%, rgba(11, 14, 20, 0.62) 40%, rgba(11, 14, 20, 0.92) 58%, rgba(11, 14, 20, 0.98) 76%, #0B0E14 100%)'
      : 'linear-gradient(to bottom, rgba(15, 23, 42, 0.26) 0%, rgba(242, 244, 248, 0.08) 18%, rgba(242, 244, 248, 0.68) 38%, rgba(242, 244, 248, 0.94) 56%, rgba(242, 244, 248, 0.99) 74%, #F2F4F8 100%)',
  },
  scrollView: {
    flex: 1,
    zIndex: 2,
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
    paddingBottom: 4,
    zIndex: 1,
  },
  backButton: {
    position: 'absolute',
    top: 48,
    left: 20,
    zIndex: 20,
  },
  backButtonBlur: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: isDark ? 'rgba(255, 255, 255, 0.22)' : 'rgba(15, 23, 42, 0.12)',
    overflow: 'hidden',
  },
  backButtonOpaque: {
    backgroundColor: colors.surface,
  },
  topRightActions: {
    position: 'absolute',
    top: 48,
    right: 20,
    zIndex: 20,
    flexDirection: 'row',
    gap: 10,
  },
  heroContent: {
    width: '100%',
    paddingHorizontal: 20,
    paddingBottom: 8,
    zIndex: 5,
  },
  heroTitle: {
    width: '100%',
    color: colors.textPrimary,
    fontSize: 24,
    fontWeight: '800',
    lineHeight: 30,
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
  heroMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    marginTop: 8,
    gap: 6,
  },
  heroMetaDot: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '600',
  },
  heroMetaInlineItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  heroMetaText: {
    color: colors.textSecondary,
    fontSize: 12.5,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  heroSubMetaText: {
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 5,
    fontWeight: '500',
  },
  mainInfoSection: {
    paddingHorizontal: 20,
    paddingTop: 16,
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
    backgroundColor: glassSurfaceSub,
    borderRadius: 12,
    padding: 4,
    borderWidth: 1,
    borderColor: glassBorder,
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
    backgroundColor: glassSurface,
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
    backgroundColor: glassSurface,
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: glassBorder,
  },
  playButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    paddingVertical: 13,
    borderRadius: 14,
    marginTop: 4,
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
    backgroundColor: glassSurface,
    borderWidth: 1,
    borderColor: glassBorder,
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
    alignItems: 'center',
    marginTop: 10,
    gap: 6,
  },
  secondaryActionTile: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 44,
    backgroundColor: glassSurface,
    borderWidth: 1,
    borderColor: glassBorder,
    borderRadius: 12,
    paddingHorizontal: 10,
    gap: 6,
  },
  secondaryActionTileText: {
    color: colors.textPrimary,
    fontSize: 12.5,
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
    fontWeight: '700',
    marginLeft: 6,
  },
  sectionHeader: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 8,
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
    fontSize: 11,
    fontWeight: '800',
    marginRight: 2,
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
    backgroundColor: glassSurface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: glassBorder,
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
    color: colors.warning,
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
};
