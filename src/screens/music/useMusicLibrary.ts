import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Alert, BackHandler } from 'react-native';
import { clientManager } from '../../services/api/client-manager';
import { useAuthStore } from '../../stores/auth-store';
import { useMusicStore } from '../../stores/music-player-store';
import { guardProFeature, useLicenseStore } from '../../stores/license-store';
import { useMusicSourceStore } from '../../services/music-source/music-source-store';
import {
  isManagedCacheFile,
  LOCAL_MUSIC_CACHE_DIR,
  useLocalMusicStore,
} from '../../services/music-source/local-music-store';
import {
  LocalAudioScanStats,
  scanAllDeviceAudio,
} from '../../services/music-source/local-music-scanner';
import {
  LocalMusicScanSettings,
  useLocalMusicScanSettingsStore,
} from '../../services/storage/local-music-scan-settings';
import { audioPlayerService } from '../../services/playback/audio-player-service';
import { SubsonicClient } from '../../services/music-source/subsonic-client';
import {
  fetchAndParseLxMusicSource,
  searchLxSourceTracks,
  verifyLxMusicSource,
} from '../../services/music-source/lx-music-source';
import { LxMusicSourceConfig, MusicTrackItem } from '../../services/music-source/types';

export type MusicTab = 'songs' | 'albums' | 'artists';

export interface UseMusicLibraryParams {
  showError: (msg: string) => void;
  showInfo: (msg: string) => void;
  showSuccess: (msg: string) => void;
}

/**
 * Encapsulates multi-source music library loading, search, LX management, and local playlist actions.
 */
export function useMusicLibrary({
  showError,
  showInfo,
  showSuccess,
}: UseMusicLibraryParams) {
  const currentTrack = useMusicStore((s) => s.currentTrack);
  const isPlaying = useMusicStore((s) => s.isPlaying);
  const playSong = useMusicStore((s) => s.playSong);
  const playAll = useMusicStore((s) => s.playAll);

  const activeServer = useAuthStore((s) => s.activeServer);
  const activeServerId = activeServer?.id;
  const activeServerKey = activeServer
    ? `${activeServer.id}|${activeServer.url}|${activeServer.serverType}`
    : '__active__';
  const client = clientManager.getActiveClient();

  const importedSources = useMusicSourceStore((s) => s.sources);
  const activeSourceId = useMusicSourceStore((s) => s.activeSourceId);
  const setActiveSourceId = useMusicSourceStore((s) => s.setActiveSourceId);
  const updateLxSource = useMusicSourceStore((s) => s.updateLxSource);
  const removeSource = useMusicSourceStore((s) => s.removeSource);

  const localEntries = useLocalMusicStore((s) => s.entries);
  const removeLocalTrack = useLocalMusicStore((s) => s.removeTrack);
  const removeLocalTracks = useLocalMusicStore((s) => s.removeTracks);
  const clearLocalPlaylist = useLocalMusicStore((s) => s.clearPlaylist);
  const retryLocalDownload = useLocalMusicStore((s) => s.retryDownload);
  const addScannedTracks = useLocalMusicStore((s) => s.addScannedTracks);
  const pruneFilteredScannedTracks = useLocalMusicStore((s) => s.pruneFilteredScannedTracks);
  const getTotalCachedBytes = useLocalMusicStore((s) => s.getTotalCachedBytes);
  const minFileSizeKB = useLocalMusicScanSettingsStore((s) => s.minFileSizeKB);
  const isLocalSource = activeSourceId === 'local';

  const activeImportedSource = useMemo(
    () =>
      activeSourceId === 'emby' || activeSourceId === 'local'
        ? undefined
        : importedSources.find((s) => s.id === activeSourceId),
    [activeSourceId, importedSources]
  );

  const [isScanningLocal, setIsScanningLocal] = useState(false);
  const [isRefreshingLxSource, setIsRefreshingLxSource] = useState(false);
  const [isLocalMultiSelect, setIsLocalMultiSelect] = useState(false);
  const [selectedLocalIds, setSelectedLocalIds] = useState<string[]>([]);
  const [lxPlatformFilter, setLxPlatformFilter] = useState<string>('all');
  const [activeTab, setActiveTab] = useState<MusicTab>('songs');
  const [songs, setSongs] = useState<MusicTrackItem[]>([]);
  const [albums, setAlbums] = useState<MusicTrackItem[]>([]);
  const [artists, setArtists] = useState<MusicTrackItem[]>([]);
  const [loadedSourceKey, setLoadedSourceKey] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const effectiveSourceKey = isLocalSource
    ? 'local'
    : activeImportedSource
      ? `imported:${activeImportedSource.id}`
      : client
        ? `emby:${activeServerKey || activeServerId || '__active__'}`
        : null;

  const [prevSourceKeyForFilter, setPrevSourceKeyForFilter] = useState<string | null>(
    effectiveSourceKey
  );
  if (prevSourceKeyForFilter !== effectiveSourceKey) {
    setPrevSourceKeyForFilter(effectiveSourceKey);
    setLxPlatformFilter('all');
    setIsLocalMultiSelect(false);
    setSelectedLocalIds([]);
    if (activeImportedSource?.type === 'lx' || isLocalSource) {
      setActiveTab('songs');
    }
  }

  const isLoading = Boolean(
    !isLocalSource && effectiveSourceKey && loadedSourceKey !== effectiveSourceKey
  );

  const localEntryMap = useMemo(
    () => new Map(localEntries.map((entry) => [entry.id, entry])),
    [localEntries]
  );

  const localTracks = useMemo(() => {
    return localEntries.map((entry) => {
      const usableUrl =
        entry.localUri || entry.remoteUrl || entry.track.ExternalAudioStreamUrl;
      return {
        ...entry.track,
        ExternalAudioStreamUrl: usableUrl,
        LocalAudioUri: entry.localUri,
        LocalFileSize: entry.fileSize,
        ExternalLazyResolve: !usableUrl,
        ExternalSourceType:
          entry.track.ExternalSourceType || (entry.origin === 'scanned' ? 'local' : undefined),
      };
    });
  }, [localEntries]);

  const activeSongsList = isLocalSource ? localTracks : songs;
  const fetchSeqRef = useRef(0);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (isLocalMultiSelect) {
        setIsLocalMultiSelect(false);
        setSelectedLocalIds([]);
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [isLocalMultiSelect]);

  const fetchMusicData = useCallback(async () => {
    const seq = ++fetchSeqRef.current;

    if (isLocalSource) {
      setAlbums([]);
      setArtists([]);
      setLoadedSourceKey('local');
      setRefreshing(false);
      return;
    }

    if (activeImportedSource?.type === 'subsonic') {
      try {
        const subClient = new SubsonicClient(activeImportedSource);
        const [songsRes, albumsRes, artistsRes] = await Promise.allSettled([
          subClient.getRandomSongs(100),
          subClient.getAlbums(60),
          subClient.getArtists(),
        ]);
        if (seq !== fetchSeqRef.current) return;
        setSongs(songsRes.status === 'fulfilled' ? songsRes.value : []);
        setAlbums(albumsRes.status === 'fulfilled' ? albumsRes.value : []);
        setArtists(artistsRes.status === 'fulfilled' ? artistsRes.value : []);
      } catch (err: unknown) {
        if (seq !== fetchSeqRef.current) return;
        const msg = err instanceof Error ? err.message : '加载 Subsonic 曲库失败';
        showError(msg);
      } finally {
        if (seq === fetchSeqRef.current) {
          setLoadedSourceKey(effectiveSourceKey);
          setRefreshing(false);
        }
      }
      return;
    }

    if (activeImportedSource?.type === 'lx') {
      setAlbums([]);
      setArtists([]);
      if (searchQuery.trim() && useLicenseStore.getState().hasFeature('lx-music-source')) {
        try {
          const found = await searchLxSourceTracks(
            activeImportedSource,
            searchQuery,
            lxPlatformFilter === 'all' ? undefined : lxPlatformFilter
          );
          if (seq !== fetchSeqRef.current) return;
          setSongs(found);
        } catch {
          if (seq !== fetchSeqRef.current) return;
          setSongs([]);
        }
      } else {
        setSongs([]);
      }
      if (seq === fetchSeqRef.current) {
        setLoadedSourceKey(effectiveSourceKey);
        setRefreshing(false);
      }
      return;
    }

    if (!client) {
      setSongs([]);
      setAlbums([]);
      setArtists([]);
      setLoadedSourceKey(null);
      setRefreshing(false);
      return;
    }

    try {
      const [songsRes, albumsRes, artistsRes] = await Promise.allSettled([
        client.getMusicSongs(undefined, 200),
        client.getMusicAlbums(undefined, 60),
        client.getMusicArtists(undefined, 60),
      ]);
      if (seq !== fetchSeqRef.current) return;

      setSongs(songsRes.status === 'fulfilled' ? songsRes.value : []);
      setAlbums(albumsRes.status === 'fulfilled' ? albumsRes.value : []);
      setArtists(artistsRes.status === 'fulfilled' ? artistsRes.value : []);
    } catch (err: unknown) {
      if (seq !== fetchSeqRef.current) return;
      const msg = err instanceof Error ? err.message : '获取音乐库失败';
      showError(msg);
    } finally {
      if (seq === fetchSeqRef.current) {
        setLoadedSourceKey(effectiveSourceKey);
        setRefreshing(false);
      }
    }
  }, [
    activeImportedSource,
    client,
    effectiveSourceKey,
    isLocalSource,
    lxPlatformFilter,
    searchQuery,
    showError,
  ]);

  useEffect(() => {
    let isMounted = true;
    Promise.resolve().then(() => {
      if (!isMounted) return;
      void fetchMusicData();
    });
    return () => {
      isMounted = false;
    };
  }, [effectiveSourceKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleRefresh = useCallback(() => {
    setRefreshing(true);
    void fetchMusicData();
  }, [fetchMusicData]);

  const handleRemoteSearch = useCallback(async () => {
    if (!activeImportedSource) return;
    if (activeImportedSource.type === 'subsonic') {
      setRefreshing(true);
      try {
        const subClient = new SubsonicClient(activeImportedSource);
        const res = await subClient.search(searchQuery);
        setSongs(res);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : '搜索失败';
        showError(msg);
      } finally {
        setRefreshing(false);
      }
    } else if (activeImportedSource.type === 'lx') {
      if (!guardProFeature('lx-music-source')) return;
      if (!searchQuery.trim()) return;
      setRefreshing(true);
      try {
        const res = await searchLxSourceTracks(
          activeImportedSource,
          searchQuery,
          lxPlatformFilter === 'all' ? undefined : lxPlatformFilter
        );
        setSongs(res);
        if (res.length === 0) {
          showInfo('未搜索到匹配曲目，请更换关键词重试');
        }
      } catch {
        showError('洛雪源搜索失败');
      } finally {
        setRefreshing(false);
      }
    }
  }, [activeImportedSource, lxPlatformFilter, searchQuery, showError, showInfo]);

  const handleSelectLxPlatform = useCallback(
    async (plat: string) => {
      if (activeImportedSource?.type === 'lx' && !guardProFeature('lx-music-source')) {
        return;
      }
      setLxPlatformFilter(plat);
      if (activeImportedSource?.type !== 'lx' || !searchQuery.trim()) {
        return;
      }
      setRefreshing(true);
      try {
        const res = await searchLxSourceTracks(
          activeImportedSource,
          searchQuery,
          plat === 'all' ? undefined : plat
        );
        setSongs(res);
      } catch {
        showError('洛雪源搜索失败');
      } finally {
        setRefreshing(false);
      }
    },
    [activeImportedSource, searchQuery, showError]
  );

  const handleRefreshLxSourceLink = useCallback(async () => {
    if (!guardProFeature('lx-music-source')) {
      return;
    }
    if (
      activeImportedSource?.type !== 'lx' ||
      !activeImportedSource.scriptUrl ||
      isRefreshingLxSource
    ) {
      return;
    }
    setIsRefreshingLxSource(true);
    try {
      showInfo('正在从链接更新音乐源...');
      const parsed = await fetchAndParseLxMusicSource(activeImportedSource.scriptUrl);
      const candidate: LxMusicSourceConfig = {
        ...activeImportedSource,
        name: activeImportedSource.name || parsed.name,
        version: parsed.version,
        author: parsed.author,
        description: parsed.description,
        supportedPlatforms: parsed.supportedPlatforms,
        apiEndpoint: parsed.apiEndpoint,
        rawScript: parsed.rawScript,
        scriptUrl: parsed.scriptUrl || activeImportedSource.scriptUrl,
      };
      const verify = await verifyLxMusicSource(candidate);
      if (!verify.ok) {
        showError(verify.error || '更新校验失败');
        return;
      }
      const platforms =
        verify.platforms.length > 0 ? verify.platforms : parsed.supportedPlatforms;
      updateLxSource(activeImportedSource.id, {
        version: parsed.version,
        author: parsed.author,
        description: parsed.description,
        supportedPlatforms: platforms,
        apiEndpoint: parsed.apiEndpoint,
        rawScript: parsed.rawScript,
        scriptUrl: candidate.scriptUrl,
      });
      showSuccess(`已更新「${candidate.name}」（${platforms.join(' / ')}）`);
    } catch (err: unknown) {
      showError(err instanceof Error ? err.message : '更新音乐源失败');
    } finally {
      setIsRefreshingLxSource(false);
    }
  }, [
    activeImportedSource,
    isRefreshingLxSource,
    showError,
    showInfo,
    showSuccess,
    updateLxSource,
  ]);

  const filteredSongs = useMemo(() => {
    if (activeImportedSource?.type === 'lx' || activeImportedSource?.type === 'subsonic') {
      return activeSongsList;
    }
    const trimmed = searchQuery.trim().toLowerCase();
    if (!trimmed) return activeSongsList;
    return activeSongsList.filter((s) => {
      const nameMatch = s.Name?.toLowerCase().includes(trimmed);
      const artistMatch = s.Artists?.some((a) => a.toLowerCase().includes(trimmed));
      const albumMatch = s.Album?.toLowerCase().includes(trimmed);
      return nameMatch || artistMatch || albumMatch;
    });
  }, [activeImportedSource?.type, activeSongsList, searchQuery]);

  const runLocalMusicScan = useCallback(
    async (overrideSettings?: LocalMusicScanSettings) => {
      if (isScanningLocal) return;
      setIsScanningLocal(true);
      try {
        const cfg = overrideSettings ?? useLocalMusicScanSettingsStore.getState();
        const minFileSizeBytes = Math.max(0, cfg.minFileSizeKB) * 1024;
        let scanStats: LocalAudioScanStats | undefined;

        showInfo('正在扫描本地音乐...');
        const files = await scanAllDeviceAudio({
          cacheDir: LOCAL_MUSIC_CACHE_DIR,
          excludeCallRecordings: cfg.excludeCallRecordings,
          minFileSizeBytes,
          onStats: (stats) => {
            scanStats = stats;
          },
        });
        const { removed } = await pruneFilteredScannedTracks({
          excludeCallRecordings: cfg.excludeCallRecordings,
          minFileSizeBytes,
        });
        const { added, skipped } = addScannedTracks(files);
        setActiveSourceId('local');
        setActiveTab('songs');

        const filteredCount =
          (scanStats?.filteredByFeature ?? 0) + (scanStats?.filteredBySize ?? 0);
        const filterSummaryParts: string[] = [];
        if (filteredCount > 0) {
          filterSummaryParts.push(`已过滤 ${filteredCount} 个非音乐/过小文件`);
        }
        if (removed > 0) {
          filterSummaryParts.push(`清理 ${removed} 条旧记录`);
        }
        const suffix =
          filterSummaryParts.length > 0 ? `（${filterSummaryParts.join('，')}）` : '';

        if (added > 0) {
          showSuccess(`扫描完成：新增 ${added} 首本地音乐${suffix}`);
        } else if (skipped > 0) {
          showInfo(`共扫描到 ${skipped} 首歌曲，均已在本地列表中${suffix}`);
        } else if (filteredCount > 0 || removed > 0) {
          showInfo(`未发现符合条件的音乐${suffix}`);
        } else {
          showInfo('未在设备上发现本地音频文件');
        }
      } catch (err: unknown) {
        showError(err instanceof Error ? err.message : '扫描本地音乐失败');
      } finally {
        setIsScanningLocal(false);
      }
    },
    [
      addScannedTracks,
      isScanningLocal,
      pruneFilteredScannedTracks,
      setActiveSourceId,
      showError,
      showInfo,
      showSuccess,
    ]
  );

  const handleScanLocalMusic = useCallback(() => runLocalMusicScan(), [runLocalMusicScan]);

  const handleRemoveLocalEntry = useCallback(
    (item: MusicTrackItem) => {
      const entry = localEntryMap.get(item.Id);
      const isCachedFile = entry?.origin === 'cached';
      Alert.alert(
        '移除本地歌曲',
        isCachedFile
          ? `确定移除「${item.Name}」吗？将同时删除已下载的本地音频文件。`
          : `确定从本地播放列表中移除「${item.Name}」吗？（外部本地文件不会被删除）`,
        [
          { text: '取消', style: 'cancel' },
          {
            text: '移除',
            style: 'destructive',
            onPress: () => {
              void (async () => {
                if (currentTrack?.Id === item.Id) {
                  await audioPlayerService.stop().catch(() => {});
                  useMusicStore.setState({ isPlaying: false, isBuffering: false });
                }
                const res = await removeLocalTrack(item.Id);
                showSuccess(
                  res.deletedFile ? '已移除并删除本地音频文件' : '已从本地播放列表移除'
                );
              })();
            },
          },
        ]
      );
    },
    [currentTrack?.Id, localEntryMap, removeLocalTrack, showSuccess]
  );

  const selectedLocalIdSet = useMemo(() => new Set(selectedLocalIds), [selectedLocalIds]);

  const toggleSelectLocalId = useCallback((id: string) => {
    setSelectedLocalIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }, []);

  const handleExitLocalMultiSelect = useCallback(() => {
    setIsLocalMultiSelect(false);
    setSelectedLocalIds([]);
  }, []);

  const handleClearLocalPlaylist = useCallback(() => {
    if (localEntries.length === 0) return;
    Alert.alert(
      '清空本地播放列表',
      '确定清空本地播放列表吗？（仅清空列表记录，不会删除本地音频文件）',
      [
        { text: '取消', style: 'cancel' },
        {
          text: '清空列表',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              if (currentTrack && localEntryMap.has(currentTrack.Id)) {
                await audioPlayerService.stop().catch(() => {});
                useMusicStore.setState({ isPlaying: false, isBuffering: false });
              }
              await clearLocalPlaylist();
              setIsLocalMultiSelect(false);
              setSelectedLocalIds([]);
              showSuccess('已清空本地播放列表（本地文件已保留）');
            })();
          },
        },
      ]
    );
  }, [clearLocalPlaylist, currentTrack, localEntries.length, localEntryMap, showSuccess]);

  const handleBatchRemoveLocalEntries = useCallback(() => {
    const targetIds = selectedLocalIds.filter((id) => localEntryMap.has(id));
    if (targetIds.length === 0) return;

    const cachedCount = targetIds.filter((id) => {
      const entry = localEntryMap.get(id);
      return Boolean(
        entry?.localUri && (entry.origin === 'cached' || isManagedCacheFile(entry.localUri))
      );
    }).length;

    Alert.alert(
      '批量删除本地歌曲',
      cachedCount > 0
        ? `确定删除选中的 ${targetIds.length} 首歌曲吗？其中 ${cachedCount} 首已下载的本地音频文件将被一并删除。`
        : `确定从本地播放列表中移除选中的 ${targetIds.length} 首歌曲吗？（外部本地文件不会被删除）`,
      [
        { text: '取消', style: 'cancel' },
        {
          text: '删除',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              if (currentTrack && targetIds.includes(currentTrack.Id)) {
                await audioPlayerService.stop().catch(() => {});
                useMusicStore.setState({ isPlaying: false, isBuffering: false });
              }
              const { removedCount, deletedFiles } = await removeLocalTracks(targetIds);
              setIsLocalMultiSelect(false);
              setSelectedLocalIds([]);
              showSuccess(
                deletedFiles > 0
                  ? `已删除 ${removedCount} 首歌曲及 ${deletedFiles} 个本地音频文件`
                  : `已从本地列表移除 ${removedCount} 首歌曲`
              );
            })();
          },
        },
      ]
    );
  }, [currentTrack, localEntryMap, removeLocalTracks, selectedLocalIds, showSuccess]);

  const filteredAlbums = useMemo(() => {
    const trimmed = searchQuery.trim().toLowerCase();
    if (!trimmed) return albums;
    return albums.filter(
      (a) =>
        a.Name?.toLowerCase().includes(trimmed) ||
        a.AlbumArtist?.toLowerCase().includes(trimmed)
    );
  }, [albums, searchQuery]);

  const filteredArtists = useMemo(() => {
    const trimmed = searchQuery.trim().toLowerCase();
    if (!trimmed) return artists;
    return artists.filter((ar) => ar.Name?.toLowerCase().includes(trimmed));
  }, [artists, searchQuery]);

  const formatDuration = useCallback((ticks?: number) => {
    if (!ticks) return '--:--';
    const totalSecs = Math.floor(ticks / 10000000);
    const mins = Math.floor(totalSecs / 60);
    const secs = totalSecs % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }, []);

  const handlePlayAlbum = useCallback(
    async (album: MusicTrackItem) => {
      try {
        if (activeImportedSource?.type === 'subsonic') {
          const subClient = new SubsonicClient(activeImportedSource);
          const albumSongs = await subClient.getAlbumSongs(album.Id);
          if (albumSongs.length > 0) {
            await playAll(albumSongs, 0, false);
          } else {
            showInfo('该专辑暂无音轨');
          }
          return;
        }
        if (!client) return;
        const albumSongs = await client.getItems(album.Id, {
          includeItemTypes: 'Audio',
          sortBy: 'IndexNumber',
          sortOrder: 'Ascending',
        });
        if (albumSongs.length > 0) {
          await playAll(albumSongs, 0, false);
        } else {
          showInfo('该专辑暂无音轨');
        }
      } catch {
        showError('加载专辑歌曲失败');
      }
    },
    [activeImportedSource, client, playAll, showError, showInfo]
  );

  const handlePlayArtist = useCallback(
    async (artist: MusicTrackItem) => {
      try {
        if (activeImportedSource?.type === 'subsonic') {
          const subClient = new SubsonicClient(activeImportedSource);
          const artistSongs = await subClient.getArtistSongs(artist.Id);
          if (artistSongs.length > 0) {
            await playAll(artistSongs, 0, false);
          } else {
            showInfo('该歌手暂无曲目');
          }
          return;
        }
        if (!client) return;
        const artistSongs = await client.getItems(artist.Id, {
          includeItemTypes: 'Audio',
          recursive: true,
          limit: 100,
        });
        if (artistSongs.length > 0) {
          await playAll(artistSongs, 0, false);
        } else {
          showInfo('该歌手暂无曲目');
        }
      } catch {
        showError('加载歌手曲目失败');
      }
    },
    [activeImportedSource, client, playAll, showError, showInfo]
  );

  return {
    client,
    currentTrack,
    isPlaying,
    playSong,
    playAll,
    importedSources,
    activeSourceId,
    setActiveSourceId,
    removeSource,
    localEntries,
    localEntryMap,
    retryLocalDownload,
    getTotalCachedBytes,
    minFileSizeKB,
    isLocalSource,
    effectiveSourceKey,
    activeImportedSource,
    isScanningLocal,
    isRefreshingLxSource,
    isLocalMultiSelect,
    setIsLocalMultiSelect,
    selectedLocalIds,
    setSelectedLocalIds,
    selectedLocalIdSet,
    lxPlatformFilter,
    activeTab,
    setActiveTab,
    isLoading,
    refreshing,
    searchQuery,
    setSearchQuery,
    filteredSongs,
    filteredAlbums,
    filteredArtists,
    formatDuration,
    handleRefresh,
    handleRemoteSearch,
    handleSelectLxPlatform,
    handleRefreshLxSourceLink,
    runLocalMusicScan,
    handleScanLocalMusic,
    handleRemoveLocalEntry,
    toggleSelectLocalId,
    handleExitLocalMultiSelect,
    handleClearLocalPlaylist,
    handleBatchRemoveLocalEntries,
    handlePlayAlbum,
    handlePlayArtist,
  };
}
