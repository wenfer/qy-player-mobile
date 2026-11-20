import React, { useEffect, useState } from 'react';
import { View, Text, ActivityIndicator, StyleSheet, StatusBar } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useAuthStore } from '../stores/auth-store';
import { LoginScreen } from '../screens/auth/LoginScreen';
import { MainTabNavigator } from './MainTabNavigator';
import { MediaDetailScreen } from '../screens/media/MediaDetailScreen';
import { VideoPlayerScreen } from '../screens/player/VideoPlayerScreen';
import { JellyfinItem } from '../services/api/jellyfin-client';
import { UnifiedMediaItem } from '../services/media-source/types';
import { networkService } from '../services/network/network-service';
import { CellularWarningModal } from '../components/common/CellularWarningModal';
import { Pan115PlayPayload } from '../screens/pan115/Pan115Screen';
import { navigationRef } from './navigation-service';
import { colors } from '../theme';

const Stack = createNativeStackNavigator();

export const RootNavigator: React.FC = () => {
  const { isInitialized, initAuth } = useAuthStore();

  const [selectedMedia, setSelectedMedia] = useState<JellyfinItem | null>(null);
  const [playingMedia, setPlayingMedia] = useState<{
    item: JellyfinItem | UnifiedMediaItem;
    episode?: JellyfinItem | UnifiedMediaItem;
    previousEpisode?: JellyfinItem | UnifiedMediaItem;
    nextEpisode?: JellyfinItem | UnifiedMediaItem;
    seriesEpisodes?: (JellyfinItem | UnifiedMediaItem)[];
    customStreamUrl?: string;
    customHeaders?: Record<string, string>;
  } | null>(null);
  const [pendingPlayMedia, setPendingPlayMedia] = useState<{
    item: JellyfinItem | UnifiedMediaItem;
    episode?: JellyfinItem | UnifiedMediaItem;
    previousEpisode?: JellyfinItem | UnifiedMediaItem;
    nextEpisode?: JellyfinItem | UnifiedMediaItem;
    seriesEpisodes?: (JellyfinItem | UnifiedMediaItem)[];
    customStreamUrl?: string;
    customHeaders?: Record<string, string>;
  } | null>(null);
  const [showCellularWarning, setShowCellularWarning] = useState(false);

  useEffect(() => {
    initAuth();
  }, [initAuth]);

  const handleSelectMedia = (item: JellyfinItem) => {
    setSelectedMedia(item);
  };

  const handleBackFromDetail = () => {
    setSelectedMedia(null);
  };

  const handlePlayMedia = async (
    item: JellyfinItem,
    episode?: JellyfinItem,
    nextEpisode?: JellyfinItem,
    seriesEpisodes?: JellyfinItem[]
  ) => {
    let previousEpisode: JellyfinItem | undefined;
    if (episode && seriesEpisodes && seriesEpisodes.length > 0) {
      const idx = seriesEpisodes.findIndex((e) => e.Id === episode.Id);
      if (idx > 0) {
        previousEpisode = seriesEpisodes[idx - 1];
      }
    }
    const playData = { item, episode, previousEpisode, nextEpisode, seriesEpisodes };
    const shouldWarn = await networkService.shouldWarnForCellular();
    if (shouldWarn) {
      setPendingPlayMedia(playData);
      setShowCellularWarning(true);
    } else {
      setPlayingMedia(playData);
    }
  };

  const handlePlay115Video = async (payload: Pan115PlayPayload) => {
    const syntheticItem: JellyfinItem = {
      Id: `115_${payload.pickcode}`,
      Name: payload.name,
      Type: 'Movie',
      Overview: payload.overview,
      ProductionYear: payload.year,
      ImageTags: payload.posterUrl ? { Primary: payload.posterUrl } : undefined,
    };

    const playData = {
      item: syntheticItem,
      customStreamUrl: payload.streamUrl,
      customHeaders: payload.headers,
    };

    const shouldWarn = await networkService.shouldWarnForCellular();
    if (shouldWarn) {
      setPendingPlayMedia(playData);
      setShowCellularWarning(true);
    } else {
      setPlayingMedia(playData);
    }
  };

  const handlePlayUnifiedMedia = async (
    item: UnifiedMediaItem,
    customStreamUrl?: string,
    customHeaders?: Record<string, string>,
    seriesEpisodes?: UnifiedMediaItem[]
  ) => {
    let previousEpisode: UnifiedMediaItem | undefined;
    let nextEpisode: UnifiedMediaItem | undefined;
    if (seriesEpisodes && seriesEpisodes.length > 0) {
      const idx = seriesEpisodes.findIndex((e) => e.id === item.id);
      if (idx > 0) previousEpisode = seriesEpisodes[idx - 1];
      if (idx >= 0 && idx + 1 < seriesEpisodes.length) nextEpisode = seriesEpisodes[idx + 1];
    }
    const playData = {
      item,
      previousEpisode,
      nextEpisode,
      seriesEpisodes,
      customStreamUrl,
      customHeaders,
    };
    const shouldWarn = await networkService.shouldWarnForCellular();
    if (shouldWarn) {
      setPendingPlayMedia(playData);
      setShowCellularWarning(true);
    } else {
      setPlayingMedia(playData);
    }
  };

  // Cold start splash screen (< 500ms transition)
  if (!isInitialized) {
    return (
      <View style={styles.splashContainer}>
        <StatusBar barStyle="dark-content" backgroundColor={colors.background} />
        <View style={styles.splashBadge}>
          <MaterialCommunityIcons name="play-circle" size={48} color={colors.primary} />
        </View>
        <Text style={styles.splashTitle}>QY Player</Text>
        <Text style={styles.splashSubtitle}>正在恢复服务器连接...</Text>
        <ActivityIndicator size="small" color={colors.primary} style={styles.spinner} />
      </View>
    );
  }

  // 1. Full-screen Video Player (AC-VIDEO-01 ~ AC-VIDEO-05)
  if (playingMedia) {
    const activeItem = playingMedia.episode || playingMedia.item;
    const activeKey = 'Id' in activeItem ? activeItem.Id : activeItem.id;

    // Calculate previous & next episodes from seriesEpisodes if available
    let calculatedPrevEpisode = playingMedia.previousEpisode;
    let calculatedNextEpisode = playingMedia.nextEpisode;

    if (playingMedia.seriesEpisodes && playingMedia.seriesEpisodes.length > 0) {
      const currentIdx = playingMedia.seriesEpisodes.findIndex((e) => {
        const eId = 'Id' in e ? e.Id : e.id;
        return eId === activeKey;
      });
      if (currentIdx >= 0) {
        calculatedPrevEpisode =
          currentIdx > 0 ? playingMedia.seriesEpisodes[currentIdx - 1] : undefined;
        calculatedNextEpisode =
          currentIdx + 1 < playingMedia.seriesEpisodes.length
            ? playingMedia.seriesEpisodes[currentIdx + 1]
            : undefined;
      }
    }

    return (
      <VideoPlayerScreen
        key={activeKey}
        item={activeItem}
        customStreamUrl={playingMedia.customStreamUrl}
        customHeaders={playingMedia.customHeaders}
        previousEpisode={calculatedPrevEpisode}
        nextEpisode={calculatedNextEpisode}
        seriesEpisodes={playingMedia.seriesEpisodes}
        onClose={() => setPlayingMedia(null)}
        onPlayPreviousEpisode={(prevEp) => {
          let upcomingPrev: JellyfinItem | UnifiedMediaItem | undefined;
          let upcomingNext: JellyfinItem | UnifiedMediaItem | undefined = activeItem;
          const prevEpId = 'Id' in prevEp ? prevEp.Id : prevEp.id;
          if (playingMedia.seriesEpisodes) {
            const idx = playingMedia.seriesEpisodes.findIndex((e) => {
              const eId = 'Id' in e ? e.Id : e.id;
              return eId === prevEpId;
            });
            if (idx > 0) {
              upcomingPrev = playingMedia.seriesEpisodes[idx - 1];
            }
            if (idx >= 0 && idx + 1 < playingMedia.seriesEpisodes.length) {
              upcomingNext = playingMedia.seriesEpisodes[idx + 1];
            }
          }
          setPlayingMedia({
            item: playingMedia.item,
            episode: prevEp,
            previousEpisode: upcomingPrev,
            nextEpisode: upcomingNext,
            seriesEpisodes: playingMedia.seriesEpisodes,
            customStreamUrl: playingMedia.customStreamUrl,
            customHeaders: playingMedia.customHeaders,
          });
        }}
        onPlayNextEpisode={(nextEp) => {
          let upcomingPrev: JellyfinItem | UnifiedMediaItem | undefined = activeItem;
          let upcomingNext: JellyfinItem | UnifiedMediaItem | undefined;
          const nextEpId = 'Id' in nextEp ? nextEp.Id : nextEp.id;
          if (playingMedia.seriesEpisodes) {
            const idx = playingMedia.seriesEpisodes.findIndex((e) => {
              const eId = 'Id' in e ? e.Id : e.id;
              return eId === nextEpId;
            });
            if (idx > 0) {
              upcomingPrev = playingMedia.seriesEpisodes[idx - 1];
            }
            if (idx >= 0 && idx + 1 < playingMedia.seriesEpisodes.length) {
              upcomingNext = playingMedia.seriesEpisodes[idx + 1];
            }
          }
          setPlayingMedia({
            item: playingMedia.item,
            episode: nextEp,
            previousEpisode: upcomingPrev,
            nextEpisode: upcomingNext,
            seriesEpisodes: playingMedia.seriesEpisodes,
            customStreamUrl: playingMedia.customStreamUrl,
            customHeaders: playingMedia.customHeaders,
          });
        }}
      />
    );
  }

  return (
    <>
      {selectedMedia ? (
        <MediaDetailScreen
          itemId={selectedMedia.Id}
          initialItem={selectedMedia}
          onBack={handleBackFromDetail}
          onPlay={handlePlayMedia}
        />
      ) : (
        <NavigationContainer ref={navigationRef}>
          <Stack.Navigator
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: colors.background },
              animation: 'fade',
            }}
          >
            <Stack.Screen name="MainTabs">
              {() => (
                <MainTabNavigator
                  onSelectMedia={handleSelectMedia}
                  onPlay115Video={handlePlay115Video}
                  onPlayUnifiedMedia={handlePlayUnifiedMedia}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="Login" component={LoginScreen} />
          </Stack.Navigator>
        </NavigationContainer>
      )}

      {/* Cellular Data Traffic Warning Modal */}
      <CellularWarningModal
        visible={showCellularWarning}
        onConfirm={() => {
          setShowCellularWarning(false);
          if (pendingPlayMedia) {
            setPlayingMedia(pendingPlayMedia);
            setPendingPlayMedia(null);
          }
        }}
        onCancel={() => {
          setShowCellularWarning(false);
          setPendingPlayMedia(null);
        }}
      />
    </>
  );
};

const styles = StyleSheet.create({
  splashContainer: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  splashBadge: {
    width: 80,
    height: 80,
    borderRadius: 24,
    backgroundColor: colors.primaryLight,
    borderWidth: 1,
    borderColor: '#DBEAFE',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  splashTitle: {
    color: colors.textPrimary,
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  splashSubtitle: {
    color: colors.textSecondary,
    fontSize: 13,
    marginTop: 6,
  },
  spinner: {
    marginTop: 24,
  },
});
