import React, { useEffect, useState } from 'react';
import { View, Text, ActivityIndicator, StyleSheet, StatusBar } from 'react-native';
import { NavigationContainer, StackActions } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import * as SplashScreen from 'expo-splash-screen';
import { Image } from 'expo-image';
import { useAuthStore } from '../stores/auth-store';
import { useLicenseStore } from '../stores/license-store';
import { LicenseModal } from '../components/license/LicenseModal';
import { LoginScreen } from '../screens/auth/LoginScreen';
import { MainTabNavigator } from './MainTabNavigator';
import { MediaDetailScreen } from '../screens/media/MediaDetailScreen';
import { VideoPlayerScreen } from '../screens/player/VideoPlayerScreen';
import { FloatingPiPPlayer } from '../components/player/FloatingPiPPlayer';
import { usePiPStore, PiPSession } from '../stores/pip-store';
import { MusicScreen } from '../screens/music/MusicScreen';
import { MusicPlayerScreen } from '../screens/music/MusicPlayerScreen';
import { JellyfinItem } from '../services/api/jellyfin-client';
import { UnifiedMediaItem } from '../services/media-source/types';
import { networkService } from '../services/network/network-service';
import { CellularWarningModal } from '../components/common/CellularWarningModal';
import { Pan115PlayPayload } from '../screens/pan115/Pan115Screen';
import { navigationRef } from './navigation-service';
import { DownloadItem, useDownloadStore } from '../services/storage/download-store';
import { LocalVideoFile, formatFileSize } from '../services/playback/local-video-helper';
import { ThemeColors, useAppTheme } from '../theme';
import { BRAND_ASSETS } from '../theme/brand-assets';

SplashScreen.preventAutoHideAsync().catch(() => {});

export interface VideoPlayerRoutePayload {
  item: JellyfinItem | UnifiedMediaItem;
  episode?: JellyfinItem | UnifiedMediaItem;
  previousEpisode?: JellyfinItem | UnifiedMediaItem;
  nextEpisode?: JellyfinItem | UnifiedMediaItem;
  seriesEpisodes?: (JellyfinItem | UnifiedMediaItem)[];
  customStreamUrl?: string;
  customHeaders?: Record<string, string>;
  initialStartTimeSeconds?: number;
}

export type RootStackParamList = {
  MainTabs: undefined;
  MediaDetail: {
    itemId: string;
    initialItem?: JellyfinItem;
  };
  VideoPlayer: VideoPlayerRoutePayload;
  Music: undefined;
  Login: undefined;
};

const Stack = createNativeStackNavigator<RootStackParamList>();

export const RootNavigator: React.FC = () => {
  const { isInitialized, initAuth } = useAuthStore();
  const { colors, isDark } = useAppTheme();
  const styles = React.useMemo(() => createStyles(colors), [colors]);

  const [pendingPlayMedia, setPendingPlayMedia] = useState<VideoPlayerRoutePayload | null>(null);
  const [showCellularWarning, setShowCellularWarning] = useState(false);

  useEffect(() => {
    initAuth();
    void useLicenseStore.getState().init();
  }, [initAuth]);

  useEffect(() => {
    if (isInitialized) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [isInitialized]);

  const handleSelectMedia = (item: JellyfinItem) => {
    if (navigationRef.isReady()) {
      navigationRef.dispatch(
        StackActions.push('MediaDetail', {
          itemId: item.Id,
          initialItem: item,
        })
      );
    }
  };

  const launchPlayerScreen = (playData: VideoPlayerRoutePayload) => {
    usePiPStore.getState().closePiP({ syncProgress: false });
    if (navigationRef.isReady()) {
      (navigationRef as any).navigate('VideoPlayer', playData);
    }
  };

  const handleExpandPiP = (pipSession: PiPSession) => {
    usePiPStore.getState().closePiP({ syncProgress: false });
    launchPlayerScreen({
      item: pipSession.item,
      episode: pipSession.episode,
      previousEpisode: pipSession.previousEpisode,
      nextEpisode: pipSession.nextEpisode,
      seriesEpisodes: pipSession.seriesEpisodes,
      customStreamUrl: pipSession.customStreamUrl,
      customHeaders: pipSession.customHeaders,
      initialStartTimeSeconds: pipSession.positionSeconds,
    });
  };

  const handleOpenMusic = () => {
    if (navigationRef.isReady()) {
      (navigationRef as any).navigate('Music');
    }
  };

  const handlePlayMedia = async (
    item: JellyfinItem,
    episode?: JellyfinItem,
    nextEpisode?: JellyfinItem,
    seriesEpisodes?: JellyfinItem[],
    options?: { initialStartTimeSeconds?: number }
  ) => {
    let previousEpisode: JellyfinItem | undefined;
    if (episode && seriesEpisodes && seriesEpisodes.length > 0) {
      const idx = seriesEpisodes.findIndex((e) => e.Id === episode.Id);
      if (idx > 0) {
        previousEpisode = seriesEpisodes[idx - 1];
      }
    }
    const targetItem = episode || item;
    const download = useDownloadStore.getState().getItemDownload(targetItem.Id);
    const isOfflineReady = download?.status === 'completed' && Boolean(download.localUri);
    const playData: VideoPlayerRoutePayload = {
      item,
      episode,
      previousEpisode,
      nextEpisode,
      seriesEpisodes,
      customStreamUrl: isOfflineReady ? download?.localUri : undefined,
      ...(options?.initialStartTimeSeconds !== undefined
        ? { initialStartTimeSeconds: options.initialStartTimeSeconds }
        : {}),
    };

    if (isOfflineReady) {
      launchPlayerScreen(playData);
      return;
    }

    const shouldWarn = await networkService.shouldWarnForCellular();
    if (shouldWarn) {
      setPendingPlayMedia(playData);
      setShowCellularWarning(true);
    } else {
      launchPlayerScreen(playData);
    }
  };

  const handlePlayOffline = (download: DownloadItem) => {
    if (!download.localUri) return;
    const syntheticItem: JellyfinItem = {
      Id: download.id,
      Name: download.title,
      SeriesName: download.seriesName,
      Type: 'Movie',
      ImageTags: download.posterUrl ? { Primary: download.posterUrl } : undefined,
    };
    launchPlayerScreen({
      item: syntheticItem,
      customStreamUrl: download.localUri,
    });
  };

  const handlePlayLocalVideo = (video: LocalVideoFile) => {
    if (!video.uri) return;
    const syntheticItem: JellyfinItem = {
      Id: video.id,
      Name: video.title,
      Type: 'Movie',
      ProductionYear: video.year,
      Overview: `本地视频 · ${video.name} · ${formatFileSize(video.size)}`,
    };
    launchPlayerScreen({
      item: syntheticItem,
      customStreamUrl: video.uri,
    });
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

    const playData: VideoPlayerRoutePayload = {
      item: syntheticItem,
      customStreamUrl: payload.streamUrl,
      customHeaders: payload.headers,
    };

    const shouldWarn = await networkService.shouldWarnForCellular();
    if (shouldWarn) {
      setPendingPlayMedia(playData);
      setShowCellularWarning(true);
    } else {
      launchPlayerScreen(playData);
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
    const playData: VideoPlayerRoutePayload = {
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
      launchPlayerScreen(playData);
    }
  };

  // Cold start splash screen (< 500ms transition)
  if (!isInitialized) {
    return (
      <View style={styles.splashContainer}>
        <StatusBar
          barStyle={isDark ? 'light-content' : 'dark-content'}
          backgroundColor={colors.background}
        />
        <View style={styles.splashBadge}>
          <Image
            source={isDark ? BRAND_ASSETS.mark.dark : BRAND_ASSETS.mark.light}
            style={styles.splashLogo}
            contentFit="contain"
          />
        </View>
        <Text style={styles.splashTitle}>QY-PLAYER</Text>
        <Text style={styles.splashSubtitle}>正在恢复服务器连接...</Text>
        <ActivityIndicator size="small" color={colors.primary} style={styles.spinner} />
      </View>
    );
  }

  return (
    <>
      <NavigationContainer ref={navigationRef}>
        <Stack.Navigator
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: colors.background },
            animation: 'slide_from_right',
          }}
        >
          <Stack.Screen name="MainTabs">
            {() => (
              <MainTabNavigator
                onSelectMedia={handleSelectMedia}
                onPlayMedia={handlePlayMedia}
                onPlay115Video={handlePlay115Video}
                onPlayUnifiedMedia={handlePlayUnifiedMedia}
                onPlayOffline={handlePlayOffline}
                onPlayLocalVideo={handlePlayLocalVideo}
                onOpenMusic={handleOpenMusic}
              />
            )}
          </Stack.Screen>

          <Stack.Screen
            name="MediaDetail"
            options={{
              animation: 'slide_from_right',
              gestureEnabled: true,
            }}
          >
            {({ route, navigation }) => (
              <MediaDetailScreen
                itemId={route.params.itemId}
                initialItem={route.params.initialItem}
                onBack={() => navigation.goBack()}
                onPlay={handlePlayMedia}
                onSelectMedia={handleSelectMedia}
              />
            )}
          </Stack.Screen>

          <Stack.Screen
            name="VideoPlayer"
            options={{
              animation: 'fade',
              gestureEnabled: false,
            }}
          >
            {({ route, navigation }) => {
              const playingMedia = route.params;
              const activeItem = playingMedia.episode || playingMedia.item;
              const activeKey = 'Id' in activeItem ? activeItem.Id : activeItem.id;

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

              const switchEpisode = (targetEp: JellyfinItem | UnifiedMediaItem) => {
                let upcomingPrev: JellyfinItem | UnifiedMediaItem | undefined;
                let upcomingNext: JellyfinItem | UnifiedMediaItem | undefined;
                const targetEpId = 'Id' in targetEp ? targetEp.Id : targetEp.id;
                if (playingMedia.seriesEpisodes) {
                  const idx = playingMedia.seriesEpisodes.findIndex((e) => {
                    const eId = 'Id' in e ? e.Id : e.id;
                    return eId === targetEpId;
                  });
                  if (idx > 0) {
                    upcomingPrev = playingMedia.seriesEpisodes[idx - 1];
                  }
                  if (idx >= 0 && idx + 1 < playingMedia.seriesEpisodes.length) {
                    upcomingNext = playingMedia.seriesEpisodes[idx + 1];
                  }
                }
                navigation.setParams({
                  ...playingMedia,
                  episode: targetEp,
                  previousEpisode: upcomingPrev,
                  nextEpisode: upcomingNext,
                  initialStartTimeSeconds: undefined,
                });
              };

              return (
                <VideoPlayerScreen
                  key={activeKey}
                  item={activeItem}
                  customStreamUrl={playingMedia.customStreamUrl}
                  customHeaders={playingMedia.customHeaders}
                  previousEpisode={calculatedPrevEpisode}
                  nextEpisode={calculatedNextEpisode}
                  seriesEpisodes={playingMedia.seriesEpisodes}
                  initialStartTimeSeconds={playingMedia.initialStartTimeSeconds}
                  onClose={() => navigation.goBack()}
                  onPlayPreviousEpisode={switchEpisode}
                  onPlayNextEpisode={switchEpisode}
                  onSelectEpisode={switchEpisode}
                />
              );
            }}
          </Stack.Screen>

          <Stack.Screen
            name="Music"
            options={{
              animation: 'slide_from_right',
              gestureEnabled: true,
            }}
          >
            {({ navigation }) => <MusicScreen onBack={() => navigation.goBack()} />}
          </Stack.Screen>

          <Stack.Screen name="Login" component={LoginScreen} />
        </Stack.Navigator>
      </NavigationContainer>

      {/* Global Music Player Modal (Vinyl / Lyrics) */}
      <MusicPlayerScreen />

      {/* Global In-App Floating PiP Player */}
      <FloatingPiPPlayer onExpand={handleExpandPiP} />

      {/* Global Pro License Modal */}
      <LicenseModal />

      {/* Cellular Data Traffic Warning Modal */}
      <CellularWarningModal
        visible={showCellularWarning}
        onConfirm={() => {
          setShowCellularWarning(false);
          if (pendingPlayMedia) {
            launchPlayerScreen(pendingPlayMedia);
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

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  splashContainer: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  splashBadge: {
    width: 88,
    height: 88,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  splashLogo: {
    width: 88,
    height: 88,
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
