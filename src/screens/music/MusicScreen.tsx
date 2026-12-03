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
  Dimensions,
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
import { SubsonicClient } from '../../services/music-source/subsonic-client';
import { searchLxSourceTracks } from '../../services/music-source/lx-music-source';
import { MusicTrackItem } from '../../services/music-source/types';
import { ImportMusicSourceModal } from '../../components/music/ImportMusicSourceModal';
import { useToast } from '../../components/common/Toast';
import { ThemeColors, useAppTheme } from '../../theme';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

type MusicTab = 'songs' | 'albums' | 'artists';

export interface MusicScreenProps {
  onBack?: () => void;
}

export const MusicScreen: React.FC<MusicScreenProps> = ({ onBack }) => {
  const { colors, isDark } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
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
  const removeSource = useMusicSourceStore((s) => s.removeSource);

  const activeImportedSource = useMemo(
    () => (activeSourceId === 'emby' ? undefined : importedSources.find((s) => s.id === activeSourceId)),
    [activeSourceId, importedSources]
  );

  const [showImportModal, setShowImportModal] = useState(false);
  const [activeTab, setActiveTab] = useState<MusicTab>('songs');
  const [songs, setSongs] = useState<MusicTrackItem[]>([]);
  const [albums, setAlbums] = useState<MusicTrackItem[]>([]);
  const [artists, setArtists] = useState<MusicTrackItem[]>([]);
  const [loadedSourceKey, setLoadedSourceKey] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const effectiveSourceKey = activeImportedSource
    ? `imported:${activeImportedSource.id}`
    : client
      ? `emby:${activeServerKey || activeServerId || '__active__'}`
      : null;

  const isLoading = Boolean(effectiveSourceKey && loadedSourceKey !== effectiveSourceKey);

  const fetchMusicData = useCallback(async () => {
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
          const found = await searchLxSourceTracks(activeImportedSource, searchQuery);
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
  }, [activeImportedSource, client, effectiveSourceKey, searchQuery, showError]);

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
        const res = await searchLxSourceTracks(activeImportedSource, searchQuery);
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

  // Filter songs by search query
  const filteredSongs = songs.filter((s) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    const nameMatch = s.Name?.toLowerCase().includes(q);
    const artistMatch = s.Artists?.some((a) => a.toLowerCase().includes(q));
    const albumMatch = s.Album?.toLowerCase().includes(q);
    return nameMatch || artistMatch || albumMatch;
  });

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
      showInfo(`正在加载专辑: ${album.Name}`);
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
      showInfo(`正在加载歌手曲目: ${artist.Name}`);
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
      <StatusBar
        barStyle={isDark ? 'light-content' : 'dark-content'}
        backgroundColor={colors.background}
      />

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
            style={[
              styles.sourceChipText,
              activeSourceId === 'emby' && styles.sourceChipTextActive,
            ]}
          >
            媒体服务器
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
              <Text style={[styles.sourceChipText, isActive && styles.sourceChipTextActive]}>
                {src.name}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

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

      {/* Category Tabs */}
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
              <View style={styles.songActionsHeader}>
                <TouchableOpacity
                  style={styles.playAllBtn}
                  onPress={() => playAll(filteredSongs, 0, false)}
                  activeOpacity={0.8}
                >
                  <MaterialCommunityIcons name="play" size={16} color="#FFFFFF" />
                  <Text style={styles.playAllBtnText}>
                    播放全部 ({filteredSongs.length})
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.shuffleBtn}
                  onPress={() => playAll(filteredSongs, 0, true)}
                  activeOpacity={0.8}
                >
                  <MaterialCommunityIcons name="shuffle" size={16} color={colors.textSecondary} />
                  <Text style={styles.shuffleBtnText}>随机播放</Text>
                </TouchableOpacity>
              </View>
            ) : null
          }
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <MaterialCommunityIcons name="music-note-off" size={48} color={colors.textMuted} />
              <Text style={styles.emptyTitle}>
                {activeImportedSource?.type === 'lx' && !searchQuery.trim()
                  ? '输入歌名或歌手搜索'
                  : '暂无歌曲'}
              </Text>
              <Text style={styles.emptySubtitle}>
                {searchQuery.trim()
                  ? '未找到匹配歌曲'
                  : activeImportedSource?.type === 'lx'
                    ? '输入关键词后点击搜索或回车即可匹配曲目'
                    : '当前音乐源暂无歌曲'}
              </Text>
            </View>
          }
          renderItem={({ item, index }) => {
            const isCurrent = currentTrack?.Id === item.Id;
            const artistName =
              item.Artists?.join(', ') || item.AlbumArtist || '未知歌手';
            const artworkUrl =
              item.ExternalArtworkUrl ||
              (client ? client.getImageUrl(item.AlbumId || item.Id, 'Primary', 150) : undefined);

            return (
              <TouchableOpacity
                style={[styles.songRow, isCurrent && styles.songRowActive]}
                onPress={() => playSong(item, filteredSongs)}
                activeOpacity={0.7}
              >
                {/* Index or Playing Indicator */}
                <View style={styles.indexCol}>
                  {isCurrent && isPlaying ? (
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
                  </Text>
                </View>

                {/* Duration */}
                <Text style={styles.durationText}>
                  {formatDuration(item.RunTimeTicks)}
                </Text>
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
    </SafeAreaView>
  );
};

const ALBUM_CARD_WIDTH = (SCREEN_WIDTH - 44) / 2;

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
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
  sourceStrip: {
    maxHeight: 40,
    marginTop: 4,
  },
  sourceStripContent: {
    paddingHorizontal: 16,
    gap: 8,
    alignItems: 'center',
  },
  sourceChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 16,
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
    fontSize: 12,
    fontWeight: '500',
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
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    marginHorizontal: 16,
    marginVertical: 6,
    paddingHorizontal: 12,
    height: 38,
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
    width: ALBUM_CARD_WIDTH,
  },
  albumCoverBox: {
    width: ALBUM_CARD_WIDTH,
    height: ALBUM_CARD_WIDTH,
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
