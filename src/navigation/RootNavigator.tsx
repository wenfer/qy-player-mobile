import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, ActivityIndicator, StyleSheet, StatusBar } from 'react-native';
import {
  DarkTheme,
  DefaultTheme,
  NavigationContainer,
  StackActions,
} from '@react-navigation/native';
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
import { MusicPlayerScreen } from '../screens/music/MusicPlayerScreen';
import { JellyfinItem } from '../services/api/jellyfin-client';
import { UnifiedMediaItem } from '../services/media-source/types';
import { networkService } from '../services/network/network-service';
import { CellularWarningModal } from '../components/common/CellularWarningModal';
import {
  Pan115PlayPayload,
  PlayMediaRequest,
  VideoPlayerRoutePayload,
  resolveEpisodeNeighbors,
  resolveEpisodeSwitchPayload,
  resolvePlayMediaRequest,
} from '../services/playback/playable-media';
import { resolveUnifiedPlayStream } from '../screens/media/media-detail-adapter';
import { navigationRef } from './navigation-service';
import { DownloadItem, useDownloadStore } from '../services/storage/download-store';
import { LocalVideoFile } from '../services/playback/local-video-helper';
import { ThemeColors, useAppTheme } from '../theme';
import { BRAND_ASSETS } from '../theme/brand-assets';

export type { VideoPlayerRoutePayload };

SplashScreen.preventAutoHideAsync().catch(() => {});

export type RootStackParamList = {
  MainTabs: undefined;
  MediaDetail: {
    itemId: string;
    initialItem?: JellyfinItem;
    unifiedItem?: UnifiedMediaItem;
    unifiedSeriesEpisodes?: UnifiedMediaItem[];
  };
  VideoPlayer: VideoPlayerRoutePayload;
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

  const handleSelectUnifiedMedia = (
    unifiedItem: UnifiedMediaItem,
    unifiedSeriesEpisodes?: UnifiedMediaItem[]
  ) => {
    if (navigationRef.isReady()) {
      navigationRef.dispatch(
        StackActions.push('MediaDetail', {
          itemId: unifiedItem.id,
          unifiedItem,
          unifiedSeriesEpisodes,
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

  const handlePlayRequest = async (request: PlayMediaRequest) => {
    const resolved = resolvePlayMediaRequest(request);
    if (!resolved) return;

    if (resolved.skipCellularWarning) {
      launchPlayerScreen(resolved.playData);
      return;
    }

    const shouldWarn = await networkService.shouldWarnForCellular();
    if (shouldWarn) {
      setPendingPlayMedia(resolved.playData);
      setShowCellularWarning(true);
    } else {
      launchPlayerScreen(resolved.playData);
    }
  };

  const handlePlayMedia = (
    item: JellyfinItem,
    episode?: JellyfinItem,
    nextEpisode?: JellyfinItem,
    seriesEpisodes?: JellyfinItem[],
    options?: { initialStartTimeSeconds?: number }
  ) => {
    const targetItem = episode || item;
    const download = useDownloadStore.getState().getItemDownload(targetItem.Id);
    void handlePlayRequest({
      kind: 'server',
      item,
      episode,
      nextEpisode,
      seriesEpisodes,
      offlineDownload: download,
      options,
    });
  };

  const handlePlayOffline = (download: DownloadItem) => {
    void handlePlayRequest({ kind: 'offline', download });
  };

  const handlePlayLocalVideo = (video: LocalVideoFile) => {
    void handlePlayRequest({ kind: 'local', video });
  };

  const handlePlay115Video = (payload: Pan115PlayPayload) => {
    void handlePlayRequest({ kind: 'pan115', payload });
  };

  const handlePlayUnifiedMedia = (
    item: UnifiedMediaItem,
    customStreamUrl?: string,
    customHeaders?: Record<string, string>,
    seriesEpisodes?: UnifiedMediaItem[],
    options?: { initialStartTimeSeconds?: number }
  ) => {
    void handlePlayRequest({
      kind: 'unified',
      item,
      customStreamUrl,
      customHeaders,
      seriesEpisodes,
      options,
    });
  };

  // Cold start splash screen (< 500ms transition)
  const navTheme = useMemo(() => {
    const base = isDark ? DarkTheme : DefaultTheme;
    return {
      ...base,
      dark: isDark,
      colors: {
        ...base.colors,
        primary: colors.primary,
        background: colors.background,
        card: colors.surface,
        text: colors.textPrimary,
        border: colors.border,
        notification: colors.error,
      },
    };
  }, [isDark, colors]);

  if (!isInitialized) {
    return (
      <View style={styles.splashContainer}>
        <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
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
      <NavigationContainer ref={navigationRef} theme={navTheme}>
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
                onSelectUnifiedMedia={handleSelectUnifiedMedia}
                onPlayMedia={handlePlayMedia}
                onPlay115Video={handlePlay115Video}
                onPlayUnifiedMedia={handlePlayUnifiedMedia}
                onPlayOffline={handlePlayOffline}
                onPlayLocalVideo={handlePlayLocalVideo}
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
                unifiedItem={route.params.unifiedItem}
                unifiedSeriesEpisodes={route.params.unifiedSeriesEpisodes}
                onBack={() => navigation.goBack()}
                onPlay={handlePlayMedia}
                onPlayUnifiedMedia={handlePlayUnifiedMedia}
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

              const { previousEpisode: calculatedPrevEpisode, nextEpisode: calculatedNextEpisode } =
                resolveEpisodeNeighbors(
                  playingMedia.seriesEpisodes,
                  activeKey,
                  playingMedia.previousEpisode,
                  playingMedia.nextEpisode
                );

              const switchEpisode = (targetEp: JellyfinItem | UnifiedMediaItem) => {
                void (async () => {
                  try {
                    const nextParams = await resolveEpisodeSwitchPayload({
                      currentPayload: playingMedia,
                      targetEpisode: targetEp,
                      resolveUnifiedStream: resolveUnifiedPlayStream,
                      getOfflineDownload: (id) => useDownloadStore.getState().getItemDownload(id),
                    });
                    navigation.setParams(nextParams);
                  } catch {
                    // Ignore transient stream resolution error during episode switch
                  }
                })();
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
