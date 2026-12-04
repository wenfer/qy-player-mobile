import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  ScrollView,
  TextInput,
  ActivityIndicator,
  RefreshControl,
  useWindowDimensions,
  StatusBar,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { clientManager } from '../../services/api/client-manager';
import { useAuthStore } from '../../stores/auth-store';
import { useMusicStore } from '../../stores/music-player-store';
import { guardProFeature } from '../../stores/license-store';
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
  formatMinFileSizeLabel,
  LocalMusicScanSettings,
  useLocalMusicScanSettingsStore,
} from '../../services/storage/local-music-scan-settings';
import { formatBytes } from '../../services/storage/download-store';
import { audioPlayerService } from '../../services/playback/audio-player-service';
import { SubsonicClient } from '../../services/music-source/subsonic-client';
import {
  fetchAndParseLxMusicSource,
  searchLxSourceTracks,
  verifyLxMusicSource,
} from '../../services/music-source/lx-music-source';
import { LxMusicSourceConfig, MusicTrackItem } from '../../services/music-source/types';
import { ImportMusicSourceModal } from '../../components/music/ImportMusicSourceModal';
import { LocalMusicScanFilterModal } from '../../components/music/LocalMusicScanFilterModal';
import { useToast } from '../../components/common/Toast';
import { ThemeColors, useAppTheme } from '../../theme';

type MusicTab = 'songs' | 'albums' | 'artists';

const LX_PLATFORM_LABELS: Record<string, string> = {
  wy: '网易',
  tx: 'QQ',
  kg: '酷狗',
  kw: '酷我',
  mg: '咪咕',
};

function getLxPlatformLabel(platform?: string): string {
  if (!platform) return '';
  return LX_PLATFORM_LABELS[platform] || platform.toUpperCase();
}

export interface MusicScreenProps {
  onBack?: () => void;
}

export const MusicScreen: React.FC<MusicScreenProps> = ({ onBack }) => {
  const { colors, isDark } = useAppTheme();
  const { width: windowWidth } = useWindowDimensions();
  const albumCardWidth = Math.max(120, (windowWidth - 44) / 2);
  const styles = useMemo(() => createStyles(colors, albumCardWidth), [colors, albumCardWidth]);
  const { currentTrack, isPlaying, playSong, playAll } = useMusicStore();
  const { showError, showInfo, showSuccess } = useToast();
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

  const [showImportModal, setShowImportModal] = useState(false);
  const [showScanFilterModal, setShowScanFilterModal] = useState(false);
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

  const isLoading = Boolean(!isLocalSource && effectiveSourceKey && loadedSourceKey !== effectiveSourceKey);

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

  const fetchMusicData = useCallback(async () => {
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
        setSongs(songsRes.status === 'fulfilled' ? songsRes.value : []);
        setAlbums(albumsRes.status === 'fulfilled' ? albumsRes.value : []);
        setArtists(artistsRes.status === 'fulfilled' ? artistsRes.value : []);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : '加载 Subsonic 曲库失败';
        showError(msg);
      } finally {
        setLoadedSourceKey(effectiveSourceKey);
        setRefreshing(false);
      }
      return;
    }

    if (activeImportedSource?.type === 'lx') {
      setAlbums([]);
      setArtists([]);
      if (searchQuery.trim()) {
        try {
          const found = await searchLxSourceTracks(
            activeImportedSource,
            searchQuery,
            lxPlatformFilter === 'all' ? undefined : lxPlatformFilter
          );
          setSongs(found);
        } catch {
          setSongs([]);
        }
      } else {
        setSongs([]);
      }
      setLoadedSourceKey(effectiveSourceKey);
      setRefreshing(false);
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

      setSongs(songsRes.status === 'fulfilled' ? songsRes.value : []);
      setAlbums(albumsRes.status === 'fulfilled' ? albumsRes.value : []);
      setArtists(artistsRes.status === 'fulfilled' ? artistsRes.value : []);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '获取音乐库失败';
      showError(msg);
    } finally {
      setLoadedSourceKey(effectiveSourceKey);
      setRefreshing(false);
    }
  }, [activeImportedSource, client, effectiveSourceKey, isLocalSource, lxPlatformFilter, searchQuery, showError]);

  useEffect(() => {
    let isMounted = true;
    Promise.resolve().then(() => {
      if (!isMounted) return;
      fetchMusicData();
    });
    return () => {
      isMounted = false;
    };
  }, [effectiveSourceKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleRefresh = () => {
    setRefreshing(true);
    fetchMusicData();
  };

  const handleRemoteSearch = async () => {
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
  };

  const handleSelectLxPlatform = useCallback(
    async (plat: string) => {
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
  }, [activeImportedSource, isRefreshingLxSource, showError, showInfo, showSuccess, updateLxSource]);

  // Keep remote search results intact for LX & Subsonic sources; apply substring filter for Emby/local libraries
  const filteredSongs =
    activeImportedSource?.type === 'lx' || activeImportedSource?.type === 'subsonic'
      ? activeSongsList
      : activeSongsList.filter((s) => {
          if (!searchQuery.trim()) return true;
          const q = searchQuery.toLowerCase();
          const nameMatch = s.Name?.toLowerCase().includes(q);
          const artistMatch = s.Artists?.some((a) => a.toLowerCase().includes(q));
          const albumMatch = s.Album?.toLowerCase().includes(q);
          return nameMatch || artistMatch || albumMatch;
        });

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

  const handleScanLocalMusic = useCallback(
    () => runLocalMusicScan(),
    [runLocalMusicScan]
  );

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

  const filteredAlbums = albums.filter((a) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      a.Name?.toLowerCase().includes(q) ||
      a.AlbumArtist?.toLowerCase().includes(q)
    );
  });

  const filteredArtists = artists.filter((ar) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return ar.Name?.toLowerCase().includes(q);
  });

  const formatDuration = (ticks?: number) => {
    if (!ticks) return '--:--';
    const totalSecs = Math.floor(ticks / 10000000);
    const mins = Math.floor(totalSecs / 60);
    const secs = totalSecs % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const handlePlayAlbum = async (album: MusicTrackItem) => {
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
  };

  const handlePlayArtist = async (artist: MusicTrackItem) => {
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
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />

      {/* Header & Title */}
      <View style={styles.header}>
        <View style={styles.headerTopRow}>
          {onBack && (
            <TouchableOpacity
              style={styles.backBtn}
              onPress={onBack}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              activeOpacity={0.75}
              accessibilityLabel="返回"
            >
              <MaterialCommunityIcons name="arrow-left" size={22} color={colors.textPrimary} />
            </TouchableOpacity>
          )}
          <View style={styles.headerTitleCol}>
            <Text style={styles.headerTitle}>音乐库</Text>
          </View>
          <TouchableOpacity
            style={styles.importSourceBtn}
            onPress={() => {
              if (!guardProFeature('subsonic-and-custom-music')) return;
              setShowImportModal(true);
            }}
            activeOpacity={0.8}
          >
            <MaterialCommunityIcons name="plus-circle-outline" size={16} color={colors.primary} />
            <Text style={styles.importSourceBtnText}>导入音乐源</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Music Source Selector Strip */}
      <View style={styles.sourceStripWrap}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.sourceStripContent}
          style={styles.sourceStrip}
        >
          <TouchableOpacity
            style={[styles.sourceChip, activeSourceId === 'emby' && styles.sourceChipActive]}
            onPress={() => setActiveSourceId('emby')}
            activeOpacity={0.8}
          >
            <MaterialCommunityIcons
              name="server"
              size={14}
              color={activeSourceId === 'emby' ? colors.primary : colors.textSecondary}
            />
            <Text
              numberOfLines={1}
              style={[
                styles.sourceChipText,
                activeSourceId === 'emby' && styles.sourceChipTextActive,
              ]}
            >
              媒体服务器
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.sourceChip, isLocalSource && styles.sourceChipActive]}
            onPress={() => {
              setActiveSourceId('local');
              setActiveTab('songs');
            }}
            activeOpacity={0.8}
          >
            <MaterialCommunityIcons
              name="playlist-music"
              size={14}
              color={isLocalSource ? colors.primary : colors.textSecondary}
            />
            <Text
              numberOfLines={1}
              style={[
                styles.sourceChipText,
                isLocalSource && styles.sourceChipTextActive,
              ]}
            >
              {localEntries.length > 0 ? `本地列表 (${localEntries.length})` : '本地列表'}
            </Text>
          </TouchableOpacity>

          {importedSources.map((src) => {
            const isActive = activeSourceId === src.id;
            return (
              <TouchableOpacity
                key={src.id}
                style={[styles.sourceChip, isActive && styles.sourceChipActive]}
                onPress={() => setActiveSourceId(src.id)}
                onLongPress={() => {
                  Alert.alert('移除音乐源', `确定要移除「${src.name}」吗？`, [
                    { text: '取消', style: 'cancel' },
                    {
                      text: '移除',
                      style: 'destructive',
                      onPress: () => {
                        removeSource(src.id);
                        showSuccess(`已移除「${src.name}」`);
                      },
                    },
                  ]);
                }}
                activeOpacity={0.8}
              >
                <MaterialCommunityIcons
                  name={src.type === 'subsonic' ? 'music-box-multiple-outline' : 'script-text-outline'}
                  size={14}
                  color={isActive ? colors.primary : colors.textSecondary}
                />
                <Text
                  numberOfLines={1}
                  style={[styles.sourceChipText, isActive && styles.sourceChipTextActive]}
                >
                  {src.name}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Search Input */}
      <View style={styles.searchBar}>
        <MaterialCommunityIcons name="magnify" size={20} color={colors.textMuted} />
        <TextInput
          style={styles.searchInput}
          placeholder={
            activeImportedSource?.type === 'lx'
              ? '输入歌名或歌手后回车搜索...'
              : '搜索歌曲、歌手或专辑...'
          }
          placeholderTextColor={colors.textMuted}
          value={searchQuery}
          onChangeText={setSearchQuery}
          onSubmitEditing={handleRemoteSearch}
          returnKeyType="search"
        />
        {searchQuery.length > 0 && (
          <TouchableOpacity onPress={() => setSearchQuery('')} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}>
            <MaterialCommunityIcons name="close-circle" size={18} color={colors.textMuted} />
          </TouchableOpacity>
        )}
        {activeImportedSource && searchQuery.trim().length > 0 && (
          <TouchableOpacity
            onPress={handleRemoteSearch}
            style={styles.remoteSearchBtn}
            activeOpacity={0.75}
          >
            <Text style={styles.remoteSearchBtnText}>搜索</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Category Tabs, LX Platform Toolbar, or Local Playlist Stats Bar */}
      {isLocalSource ? (
        <View style={styles.localStatsBar}>
          <Text style={styles.localStatsText} numberOfLines={1}>
            本地列表 {localEntries.length} 首 · 已缓存 {formatBytes(getTotalCachedBytes())}
          </Text>
          <View style={styles.localStatsActions}>
            <TouchableOpacity
              style={styles.localFilterInlineBtn}
              onPress={() => setShowScanFilterModal(true)}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="本地音乐扫描过滤设置"
            >
              <MaterialCommunityIcons name="tune-variant" size={14} color={colors.textSecondary} />
              <Text style={styles.localFilterInlineBtnText}>
                {minFileSizeKB > 0
                  ? formatMinFileSizeLabel(minFileSizeKB).replace(/^≥\s*/, '≥')
                  : '过滤'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.localScanInlineBtn}
              onPress={() => void handleScanLocalMusic()}
              disabled={isScanningLocal}
              activeOpacity={0.8}
            >
              {isScanningLocal ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : (
                <MaterialCommunityIcons name="folder-search-outline" size={14} color={colors.primary} />
              )}
              <Text style={styles.localScanInlineBtnText}>
                {isScanningLocal ? '扫描中...' : '扫描本地音乐'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : activeImportedSource?.type === 'lx' ? (
        <View style={styles.lxToolbar}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.lxPlatformStrip}
            style={styles.lxPlatformScroll}
          >
            <TouchableOpacity
              style={[styles.categoryTab, lxPlatformFilter === 'all' && styles.categoryTabActive]}
              onPress={() => void handleSelectLxPlatform('all')}
              activeOpacity={0.75}
            >
              <Text
                style={[styles.categoryText, lxPlatformFilter === 'all' && styles.categoryTextActive]}
              >
                全部平台
              </Text>
            </TouchableOpacity>
            {activeImportedSource.supportedPlatforms.map((plat) => {
              const isSelected = lxPlatformFilter === plat;
              return (
                <TouchableOpacity
                  key={plat}
                  style={[styles.categoryTab, isSelected && styles.categoryTabActive]}
                  onPress={() => void handleSelectLxPlatform(plat)}
                  activeOpacity={0.75}
                >
                  <Text style={[styles.categoryText, isSelected && styles.categoryTextActive]}>
                    {getLxPlatformLabel(plat)}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
          {activeImportedSource.scriptUrl ? (
            <TouchableOpacity
              style={styles.lxRefreshBtn}
              onPress={() => void handleRefreshLxSourceLink()}
              disabled={isRefreshingLxSource}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="从链接更新洛雪音乐源"
            >
              {isRefreshingLxSource ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : (
                <MaterialCommunityIcons name="refresh" size={14} color={colors.primary} />
              )}
              <Text style={styles.lxRefreshBtnText}>更新链接</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      ) : (
        <View style={styles.categoryTabs}>
          <TouchableOpacity
            style={[styles.categoryTab, activeTab === 'songs' && styles.categoryTabActive]}
            onPress={() => setActiveTab('songs')}
            activeOpacity={0.7}
          >
            <Text style={[styles.categoryText, activeTab === 'songs' && styles.categoryTextActive]}>
              单曲 ({filteredSongs.length})
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.categoryTab, activeTab === 'albums' && styles.categoryTabActive]}
            onPress={() => setActiveTab('albums')}
            activeOpacity={0.7}
          >
            <Text style={[styles.categoryText, activeTab === 'albums' && styles.categoryTextActive]}>
              专辑 ({filteredAlbums.length})
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.categoryTab, activeTab === 'artists' && styles.categoryTabActive]}
            onPress={() => setActiveTab('artists')}
            activeOpacity={0.7}
          >
            <Text style={[styles.categoryText, activeTab === 'artists' && styles.categoryTextActive]}>
              歌手 ({filteredArtists.length})
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Content Section */}
      {!effectiveSourceKey ? (
        <View style={styles.emptyBox}>
          <MaterialCommunityIcons name="music-circle-outline" size={48} color={colors.textMuted} />
          <Text style={styles.emptyTitle}>未连接音乐源</Text>
          <Text style={styles.emptySubtitle}>请先连接服务器或导入音乐源</Text>
        </View>
      ) : isLoading ? (
        <View style={styles.loadingBox}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loadingText}>加载中...</Text>
        </View>
      ) : activeTab === 'songs' ? (
        /* 1. Songs List */
        <FlatList
          data={filteredSongs}
          keyExtractor={(item) => item.Id}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor={colors.primary}
            />
          }
          ListHeaderComponent={
            filteredSongs.length > 0 ? (
              isLocalSource && isLocalMultiSelect ? (
                <View style={styles.songActionsHeader}>
                  <View style={styles.songActionsLeft}>
                    <TouchableOpacity
                      style={styles.shuffleBtn}
                      onPress={() => {
                        const visibleIds = filteredSongs.map((s) => s.Id);
                        const allSelected =
                          visibleIds.length > 0 &&
                          visibleIds.every((id) => selectedLocalIdSet.has(id));
                        setSelectedLocalIds(allSelected ? [] : visibleIds);
                      }}
                      activeOpacity={0.8}
                    >
                      <MaterialCommunityIcons
                        name={
                          filteredSongs.every((s) => selectedLocalIdSet.has(s.Id))
                            ? 'checkbox-marked-circle'
                            : 'checkbox-blank-circle-outline'
                        }
                        size={16}
                        color={colors.primary}
                      />
                      <Text style={styles.shuffleBtnText}>
                        {filteredSongs.every((s) => selectedLocalIdSet.has(s.Id)) ? '取消全选' : '全选'}
                      </Text>
                    </TouchableOpacity>
                    <Text style={styles.localMultiSelectCount}>
                      已选 {selectedLocalIds.filter((id) => localEntryMap.has(id)).length} 首
                    </Text>
                  </View>

                  <View style={styles.localStatsActions}>
                    <TouchableOpacity
                      style={[
                        styles.clearLocalBtn,
                        selectedLocalIds.length === 0 && { opacity: 0.45 },
                      ]}
                      onPress={handleBatchRemoveLocalEntries}
                      disabled={selectedLocalIds.length === 0}
                      activeOpacity={0.8}
                    >
                      <MaterialCommunityIcons name="trash-can-outline" size={16} color="#EF4444" />
                      <Text style={styles.clearLocalBtnText}>
                        删除 ({selectedLocalIds.length})
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.shuffleBtn}
                      onPress={handleExitLocalMultiSelect}
                      activeOpacity={0.8}
                    >
                      <Text style={styles.shuffleBtnText}>完成</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ) : (
                <View style={styles.songActionsHeader}>
                  <View style={styles.songActionsLeft}>
                    <TouchableOpacity
                      style={styles.playAllBtn}
                      onPress={() => {
                        void playAll(filteredSongs, 0, false).catch((err) =>
                          showError(err instanceof Error ? err.message : '播放失败')
                        );
                      }}
                      activeOpacity={0.8}
                    >
                      <MaterialCommunityIcons name="play" size={16} color="#FFFFFF" />
                      <Text style={styles.playAllBtnText}>
                        播放全部 ({filteredSongs.length})
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={styles.shuffleBtn}
                      onPress={() => {
                        void playAll(filteredSongs, 0, true).catch((err) =>
                          showError(err instanceof Error ? err.message : '播放失败')
                        );
                      }}
                      activeOpacity={0.8}
                    >
                      <MaterialCommunityIcons name="shuffle" size={16} color={colors.textSecondary} />
                      <Text style={styles.shuffleBtnText}>随机</Text>
                    </TouchableOpacity>
                  </View>

                  {isLocalSource && (
                    <View style={styles.localStatsActions}>
                      <TouchableOpacity
                        style={styles.shuffleBtn}
                        onPress={() => {
                          setIsLocalMultiSelect(true);
                          setSelectedLocalIds([]);
                        }}
                        activeOpacity={0.8}
                      >
                        <MaterialCommunityIcons
                          name="checkbox-multiple-marked-outline"
                          size={15}
                          color={colors.textSecondary}
                        />
                        <Text style={styles.shuffleBtnText}>多选</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.clearLocalBtn}
                        onPress={handleClearLocalPlaylist}
                        activeOpacity={0.8}
                      >
                        <MaterialCommunityIcons name="playlist-remove" size={16} color="#EF4444" />
                        <Text style={styles.clearLocalBtnText}>清空</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
              )
            ) : undefined
          }
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <MaterialCommunityIcons name="music-note-off" size={48} color={colors.textMuted} />
              <Text style={styles.emptyTitle}>
                {isLocalSource
                  ? '本地播放列表为空'
                  : activeImportedSource?.type === 'lx' && !searchQuery.trim()
                    ? '输入歌名或歌手搜索'
                    : '暂无歌曲'}
              </Text>
              <Text style={styles.emptySubtitle}>
                {searchQuery.trim()
                  ? '未找到匹配歌曲'
                  : isLocalSource
                    ? '播放任意歌曲将自动加入并下载到本地，也可点击上方“扫描本地音乐”全盘导入'
                    : activeImportedSource?.type === 'lx'
                      ? '输入关键词后点击搜索或回车即可匹配曲目'
                      : '当前音乐源暂无歌曲'}
              </Text>
            </View>
          }
          renderItem={({ item, index }) => {
            const isCurrent = currentTrack?.Id === item.Id;
            const isSelected = isLocalSource && isLocalMultiSelect && selectedLocalIdSet.has(item.Id);
            const artistName =
              item.Artists?.join(', ') || item.AlbumArtist || '未知歌手';
            const artworkUrl =
              item.ExternalArtworkUrl ||
              (!item.ExternalSourceType && client
                ? client.getImageUrl(item.AlbumId || item.Id, 'Primary', 150)
                : undefined);

            return (
              <TouchableOpacity
                style={[styles.songRow, (isCurrent || isSelected) && styles.songRowActive]}
                onPress={() => {
                  if (isLocalSource && isLocalMultiSelect) {
                    toggleSelectLocalId(item.Id);
                    return;
                  }
                  void playSong(item, filteredSongs).catch((err) =>
                    showError(err instanceof Error ? err.message : '播放失败')
                  );
                }}
                onLongPress={() => {
                  if (isLocalSource && !isLocalMultiSelect) {
                    setIsLocalMultiSelect(true);
                    setSelectedLocalIds([item.Id]);
                  }
                }}
                activeOpacity={0.7}
              >
                {/* Index, Multi-select Checkbox, or Playing Indicator */}
                <View style={styles.indexCol}>
                  {isLocalSource && isLocalMultiSelect ? (
                    <MaterialCommunityIcons
                      name={isSelected ? 'checkbox-marked-circle' : 'checkbox-blank-circle-outline'}
                      size={20}
                      color={isSelected ? colors.primary : colors.textMuted}
                    />
                  ) : isCurrent && isPlaying ? (
                    <MaterialCommunityIcons name="volume-high" size={20} color={colors.primary} />
                  ) : (
                    <Text style={styles.indexText}>{index + 1}</Text>
                  )}
                </View>

                {/* Album Cover Thumbnail */}
                <View style={styles.songArtworkWrapper}>
                  {artworkUrl ? (
                    <Image
                      source={{ uri: artworkUrl }}
                      style={styles.songArtwork}
                      contentFit="cover"
                      cachePolicy="memory-disk"
                    />
                  ) : (
                    <View style={styles.songPlaceholderArtwork}>
                      <MaterialCommunityIcons name="music" size={18} color={colors.primary} />
                    </View>
                  )}
                </View>

                {/* Title & Artist */}
                <View style={styles.songMetaCol}>
                  <Text
                    style={[styles.songName, isCurrent && styles.songNameActive]}
                    numberOfLines={1}
                  >
                    {item.Name}
                  </Text>
                  <Text style={styles.songSubMeta} numberOfLines={1}>
                    {artistName} · {item.Album || '未知专辑'}
                    {item.ExternalSourceType === 'lx' && item.ExternalPlatform
                      ? ` · ${getLxPlatformLabel(item.ExternalPlatform)}`
                      : ''}
                  </Text>
                  {isLocalSource && (() => {
                    const entry = localEntryMap.get(item.Id);
                    if (!entry) return null;
                    if (entry.downloadStatus === 'downloading') {
                      return (
                        <Text style={styles.localStatusDownloading}>
                          缓存中 {Math.round(entry.progress * 100)}%
                        </Text>
                      );
                    }
                    if (entry.downloadStatus === 'failed') {
                      return (
                        <TouchableOpacity
                          onPress={() => void retryLocalDownload(entry.id)}
                          hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                        >
                          <Text style={styles.localStatusFailed}>缓存失败 · 点击重试</Text>
                        </TouchableOpacity>
                      );
                    }
                    return (
                      <Text style={styles.localStatusDone}>
                        {entry.origin === 'scanned' ? '本地扫描' : '已离线缓存'}
                        {entry.fileSize ? ` · ${formatBytes(entry.fileSize)}` : ''}
                      </Text>
                    );
                  })()}
                </View>

                {/* Duration & Cached/Delete Action */}
                {!isLocalSource && localEntryMap.get(item.Id)?.downloadStatus === 'completed' && (
                  <MaterialCommunityIcons
                    name="check-circle-outline"
                    size={15}
                    color="#10B981"
                    style={styles.cachedBadgeIcon}
                  />
                )}
                <Text style={styles.durationText}>
                  {formatDuration(item.RunTimeTicks)}
                </Text>
                {isLocalSource && !isLocalMultiSelect && (
                  <TouchableOpacity
                    style={styles.localDeleteBtn}
                    onPress={() => handleRemoveLocalEntry(item)}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    activeOpacity={0.7}
                  >
                    <MaterialCommunityIcons name="trash-can-outline" size={18} color="#EF4444" />
                  </TouchableOpacity>
                )}
              </TouchableOpacity>
            );
          }}
        />
      ) : activeTab === 'albums' ? (
        /* 2. Albums Grid */
        <FlatList
          data={filteredAlbums}
          keyExtractor={(item) => item.Id}
          numColumns={2}
          columnWrapperStyle={styles.albumsGridRow}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor={colors.primary}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <MaterialCommunityIcons name="album" size={48} color={colors.textMuted} />
              <Text style={styles.emptyTitle}>暂无专辑</Text>
            </View>
          }
          renderItem={({ item }) => {
            const albumCover =
              item.ExternalArtworkUrl ||
              (client ? client.getImageUrl(item.Id, 'Primary', 300) : undefined);

            return (
              <TouchableOpacity
                style={styles.albumCard}
                onPress={() => handlePlayAlbum(item)}
                activeOpacity={0.8}
              >
                <View style={styles.albumCoverBox}>
                  {albumCover ? (
                    <Image
                      source={{ uri: albumCover }}
                      style={styles.albumCoverImg}
                      contentFit="cover"
                      cachePolicy="memory-disk"
                    />
                  ) : (
                    <View style={styles.albumPlaceholder}>
                      <MaterialCommunityIcons name="album" size={40} color={colors.textMuted} />
                    </View>
                  )}
                  {/* Floating Play Badge */}
                  <View style={styles.albumPlayBadge}>
                    <MaterialCommunityIcons name="play" size={14} color="#FFFFFF" />
                  </View>
                </View>
                <Text style={styles.albumCardTitle} numberOfLines={1}>
                  {item.Name}
                </Text>
                <Text style={styles.albumCardArtist} numberOfLines={1}>
                  {item.AlbumArtist || '未知歌手'}
                </Text>
              </TouchableOpacity>
            );
          }}
        />
      ) : (
        /* 3. Artists List */
        <FlatList
          data={filteredArtists}
          keyExtractor={(item) => item.Id}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor={colors.primary}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <MaterialCommunityIcons name="account-music" size={48} color={colors.textMuted} />
              <Text style={styles.emptyTitle}>暂无歌手</Text>
            </View>
          }
          renderItem={({ item }) => {
            const artistImg =
              item.ExternalArtworkUrl ||
              (client ? client.getImageUrl(item.Id, 'Primary', 200) : undefined);

            return (
              <TouchableOpacity
                style={styles.artistRow}
                onPress={() => handlePlayArtist(item)}
                activeOpacity={0.7}
              >
                <View style={styles.artistAvatarBox}>
                  {artistImg ? (
                    <Image
                      source={{ uri: artistImg }}
                      style={styles.artistAvatar}
                      contentFit="cover"
                      cachePolicy="memory-disk"
                    />
                  ) : (
                    <MaterialCommunityIcons name="account" size={28} color={colors.textMuted} />
                  )}
                </View>

                <View style={styles.artistInfo}>
                  <Text style={styles.artistNameText}>{item.Name}</Text>
                </View>
              </TouchableOpacity>
            );
          }}
        />
      )}

      <ImportMusicSourceModal
        visible={showImportModal}
        onClose={() => setShowImportModal(false)}
      />

      <LocalMusicScanFilterModal
        visible={showScanFilterModal}
        onClose={() => setShowScanFilterModal(false)}
        onSaveAndScan={(nextSettings) => void runLocalMusicScan(nextSettings)}
      />
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors, albumCardWidth: number) =>
  StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    flexShrink: 0,
    paddingHorizontal: 18,
    paddingTop: 6,
    paddingBottom: 4,
  },
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  backBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitleCol: {
    flex: 1,
  },
  headerTitle: {
    color: colors.textPrimary,
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  importSourceBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: colors.primaryLight,
  },
  importSourceBtnText: {
    color: colors.primary,
    fontSize: 12.5,
    fontWeight: '600',
  },
  sourceStripWrap: {
    flexShrink: 0,
    marginTop: 6,
    marginBottom: 4,
  },
  sourceStrip: {
    flexGrow: 0,
    flexShrink: 0,
  },
  sourceStripContent: {
    paddingHorizontal: 16,
    paddingVertical: 4,
    gap: 8,
    alignItems: 'center',
  },
  sourceChip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    minHeight: 34,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 17,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  sourceChipActive: {
    backgroundColor: colors.primaryLight,
    borderColor: colors.primary,
  },
  sourceChipText: {
    color: colors.textSecondary,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
    includeFontPadding: false,
  },
  sourceChipTextActive: {
    color: colors.primary,
    fontWeight: '600',
  },
  emptyImportBtn: {
    marginTop: 14,
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderRadius: 8,
    backgroundColor: colors.primary,
  },
  emptyImportBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  searchBar: {
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    marginHorizontal: 16,
    marginTop: 4,
    marginBottom: 8,
    paddingHorizontal: 12,
    minHeight: 42,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 8,
    shadowColor: '#000',
    shadowOpacity: 0.02,
    shadowRadius: 2,
  },
  searchInput: {
    flex: 1,
    color: colors.textPrimary,
    fontSize: 13,
  },
  remoteSearchBtn: {
    backgroundColor: colors.primary,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
  },
  remoteSearchBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },
  categoryTabs: {
    flexShrink: 0,
    flexDirection: 'row',
    paddingHorizontal: 16,
    marginBottom: 8,
    gap: 8,
  },
  categoryTab: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  categoryTabActive: {
    backgroundColor: colors.primaryLight,
    borderColor: colors.primary,
  },
  categoryText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '500',
  },
  categoryTextActive: {
    color: colors.primary,
    fontWeight: '600',
  },
  lxToolbar: {
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    marginBottom: 8,
    gap: 8,
  },
  lxPlatformScroll: {
    flex: 1,
  },
  lxPlatformStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  lxRefreshBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: colors.primaryLight,
  },
  lxRefreshBtnText: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '600',
  },
  listContent: {
    paddingHorizontal: 16,
    paddingBottom: 110, // Extra space for floating MiniPlayer and tab bar
  },
  songActionsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    marginBottom: 6,
    gap: 8,
  },
  songActionsLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  localStatsBar: {
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    marginBottom: 8,
    gap: 8,
  },
  localStatsText: {
    flex: 1,
    color: colors.textSecondary,
    fontSize: 12,
  },
  localStatsActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  localMultiSelectCount: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '500',
  },
  localFilterInlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  localFilterInlineBtnText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '500',
  },
  localScanInlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: colors.primaryLight,
  },
  localScanInlineBtnText: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '600',
  },
  clearLocalBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
  },
  clearLocalBtnText: {
    color: '#EF4444',
    fontSize: 12,
    fontWeight: '600',
  },
  localStatusDone: {
    color: '#10B981',
    fontSize: 11,
    marginTop: 2,
  },
  localStatusDownloading: {
    color: colors.primary,
    fontSize: 11,
    marginTop: 2,
  },
  localStatusFailed: {
    color: '#EF4444',
    fontSize: 11,
    marginTop: 2,
  },
  cachedBadgeIcon: {
    marginRight: 6,
  },
  localDeleteBtn: {
    marginLeft: 8,
    padding: 4,
  },
  playAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 8,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
    elevation: 2,
  },
  playAllBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  shuffleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.surface,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
  },
  shuffleBtnText: {
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: '500',
  },
  songRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  songRowActive: {
    backgroundColor: colors.primaryLight,
    borderRadius: 8,
    paddingHorizontal: 6,
  },
  indexCol: {
    width: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  indexText: {
    color: colors.textMuted,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  songArtworkWrapper: {
    width: 42,
    height: 42,
    borderRadius: 8,
    overflow: 'hidden',
    backgroundColor: colors.surfaceSub,
    borderWidth: 1,
    borderColor: colors.border,
    marginRight: 12,
  },
  songArtwork: {
    width: '100%',
    height: '100%',
  },
  songPlaceholderArtwork: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceSub,
  },
  songMetaCol: {
    flex: 1,
  },
  songName: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: '500',
  },
  songNameActive: {
    color: colors.primary,
    fontWeight: '600',
  },
  songSubMeta: {
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  durationText: {
    color: colors.textMuted,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
    marginLeft: 8,
  },
  albumsGridRow: {
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  albumCard: {
    width: albumCardWidth,
  },
  albumCoverBox: {
    width: albumCardWidth,
    height: albumCardWidth,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: colors.surfaceSub,
    borderWidth: 1,
    borderColor: colors.border,
    position: 'relative',
    marginBottom: 8,
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 3,
    elevation: 1,
  },
  albumCoverImg: {
    width: '100%',
    height: '100%',
  },
  albumPlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceSub,
  },
  albumPlayBadge: {
    position: 'absolute',
    bottom: 8,
    right: 8,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(15, 23, 42, 0.75)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  albumCardTitle: {
    color: colors.textPrimary,
    fontSize: 13,
    fontWeight: '600',
  },
  albumCardArtist: {
    color: colors.textSecondary,
    fontSize: 11,
    marginTop: 2,
  },
  artistRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  artistAvatarBox: {
    width: 44,
    height: 44,
    borderRadius: 22,
    overflow: 'hidden',
    backgroundColor: colors.surfaceSub,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
    borderWidth: 1,
    borderColor: colors.border,
  },
  artistAvatar: {
    width: '100%',
    height: '100%',
  },
  artistInfo: {
    flex: 1,
  },
  artistNameText: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  loadingBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  loadingText: {
    color: colors.textSecondary,
    fontSize: 13,
  },
  emptyBox: {
    paddingTop: 60,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  emptyTitle: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '600',
  },
  emptySubtitle: {
    color: colors.textSecondary,
    fontSize: 12,
  },
  });
