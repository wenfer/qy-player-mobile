import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  TextInput,
  ActivityIndicator,
  RefreshControl,
  Dimensions,
  StatusBar,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { JellyfinItem } from '../../services/api/jellyfin-client';
import { clientManager } from '../../services/api/client-manager';
import { useMusicStore } from '../../stores/music-player-store';
import { useToast } from '../../components/common/Toast';
import { colors } from '../../theme';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

type MusicTab = 'songs' | 'albums' | 'artists';

export const MusicScreen: React.FC = () => {
  const { currentTrack, isPlaying, playSong, playAll } = useMusicStore();
  const { showError, showInfo } = useToast();
  const client = clientManager.getActiveClient();

  const [activeTab, setActiveTab] = useState<MusicTab>('songs');
  const [songs, setSongs] = useState<JellyfinItem[]>([]);
  const [albums, setAlbums] = useState<JellyfinItem[]>([]);
  const [artists, setArtists] = useState<JellyfinItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const fetchMusicData = useCallback(async () => {
    if (!client) return;

    try {
      // Parallel query for songs, albums, and artists
      const [songsRes, albumsRes, artistsRes] = await Promise.allSettled([
        client.getMusicSongs(undefined, 200),
        client.getMusicAlbums(undefined, 60),
        client.getMusicArtists(undefined, 60),
      ]);

      if (songsRes.status === 'fulfilled') {
        setSongs(songsRes.value);
      }
      if (albumsRes.status === 'fulfilled') {
        setAlbums(albumsRes.value);
      }
      if (artistsRes.status === 'fulfilled') {
        setArtists(artistsRes.value);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '获取音乐库失败';
      showError(msg);
    } finally {
      setIsLoading(false);
      setRefreshing(false);
    }
  }, [client, showError]);

  useEffect(() => {
    let isMounted = true;
    if (client) {
      Promise.allSettled([
        client.getMusicSongs(undefined, 200),
        client.getMusicAlbums(undefined, 60),
        client.getMusicArtists(undefined, 60),
      ])
        .then(([songsRes, albumsRes, artistsRes]) => {
          if (!isMounted) return;
          if (songsRes.status === 'fulfilled') {
            setSongs(songsRes.value);
          }
          if (albumsRes.status === 'fulfilled') {
            setAlbums(albumsRes.value);
          }
          if (artistsRes.status === 'fulfilled') {
            setArtists(artistsRes.value);
          }
          setIsLoading(false);
          setRefreshing(false);
        })
        .catch((err: unknown) => {
          if (!isMounted) return;
          setIsLoading(false);
          setRefreshing(false);
          const msg = err instanceof Error ? err.message : '获取音乐库失败';
          showError(msg);
        });
    }
    return () => {
      isMounted = false;
    };
  }, [client, showError]);

  const handleRefresh = () => {
    setRefreshing(true);
    fetchMusicData();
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

  const handlePlayAlbum = async (album: JellyfinItem) => {
    if (!client) return;
    try {
      showInfo(`正在加载专辑: ${album.Name}`);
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

  const handlePlayArtist = async (artist: JellyfinItem) => {
    if (!client) return;
    try {
      showInfo(`正在加载歌手曲目: ${artist.Name}`);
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
      <StatusBar barStyle="dark-content" backgroundColor={colors.background} />

      {/* Header & Title */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>音乐库</Text>
        <Text style={styles.headerSubtitle}>
          {songs.length} 首歌曲 · {albums.length} 张专辑
        </Text>
      </View>

      {/* Search Input */}
      <View style={styles.searchBar}>
        <MaterialCommunityIcons name="magnify" size={20} color={colors.textMuted} />
        <TextInput
          style={styles.searchInput}
          placeholder="搜索歌曲、歌手或专辑..."
          placeholderTextColor={colors.textMuted}
          value={searchQuery}
          onChangeText={setSearchQuery}
          clearButtonMode="while-editing"
        />
        {searchQuery.length > 0 && (
          <TouchableOpacity onPress={() => setSearchQuery('')}>
            <MaterialCommunityIcons name="close-circle" size={18} color={colors.textMuted} />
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
      {isLoading ? (
        <View style={styles.loadingBox}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loadingText}>正在载入音乐库...</Text>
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
              <Text style={styles.emptyTitle}>暂无音乐音轨</Text>
              <Text style={styles.emptySubtitle}>请确认服务端已配置音乐媒体库</Text>
            </View>
          }
          renderItem={({ item, index }) => {
            const isCurrent = currentTrack?.Id === item.Id;
            const artistName =
              item.Artists?.join(', ') || item.AlbumArtist || '未知歌手';
            const artworkUrl = client
              ? client.getImageUrl(item.AlbumId || item.Id, 'Primary', 150)
              : undefined;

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
                      <MaterialCommunityIcons name="music" size={18} color="#60A5FA" />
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
            const albumCover = client
              ? client.getImageUrl(item.Id, 'Primary', 300)
              : undefined;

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
                      <MaterialCommunityIcons name="album" size={40} color="#4B5563" />
                    </View>
                  )}
                  {/* Floating Play Badge */}
                  <View style={styles.albumPlayBadge}>
                    <MaterialCommunityIcons name="play" size={14} color="#eef0f5" />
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
              <Text style={styles.emptyTitle}>暂无歌手分类</Text>
            </View>
          }
          renderItem={({ item }) => {
            const artistImg = client
              ? client.getImageUrl(item.Id, 'Primary', 200)
              : undefined;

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
                    <MaterialCommunityIcons name="account" size={28} color="#6B7280" />
                  )}
                </View>

                <View style={styles.artistInfo}>
                  <Text style={styles.artistNameText}>{item.Name}</Text>
                  <Text style={styles.artistSubtitle}>点击点播歌手所有歌曲</Text>
                </View>

                <MaterialCommunityIcons name="chevron-right" size={20} color="#4B5563" />
              </TouchableOpacity>
            );
          }}
        />
      )}
    </SafeAreaView>
  );
};

const ALBUM_CARD_WIDTH = (SCREEN_WIDTH - 44) / 2;

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 8,
  },
  headerTitle: {
    color: colors.textPrimary,
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  headerSubtitle: {
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 2,
    fontWeight: '500',
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    marginHorizontal: 16,
    marginVertical: 10,
    paddingHorizontal: 12,
    height: 42,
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
    borderColor: '#BFDBFE',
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
  artistSubtitle: {
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 2,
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
