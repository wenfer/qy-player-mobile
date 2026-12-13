import React, { useState } from 'react';
import { View, StyleSheet, Platform } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { HomeScreen } from '../screens/home/HomeScreen';
import {
  LibrariesScreen,
  LibrariesScreenProps,
  LibrarySourceTabMode,
} from '../screens/library/LibrariesScreen';
import { MusicScreen } from '../screens/music/MusicScreen';
import { MediaDetailTarget, PlayMediaRequest } from '../services/playback/playable-media';
import { resolveLibraryOpenTarget } from '../core/utils/media-navigation-helpers';
import { SettingsScreen } from '../screens/settings/SettingsScreen';
import { UnifiedSourceManagerModal } from '../components/media-source/UnifiedSourceManagerModal';
import { MiniPlayer } from '../components/player/MiniPlayer';
import { ThemeColors, useAppTheme } from '../theme';

const Tab = createBottomTabNavigator();

const LibrariesTabScene: React.FC<LibrariesScreenProps> = (props) => {
  const isFocused = useIsFocused();
  return <LibrariesScreen {...props} isFocused={isFocused} />;
};

interface MainTabNavigatorProps {
  onOpenDetail: (target: MediaDetailTarget) => void;
  onPlayRequest: (request: PlayMediaRequest) => void;
  onAddNewServer?: () => void;
}

export const MainTabNavigator: React.FC<MainTabNavigatorProps> = ({
  onOpenDetail,
  onPlayRequest,
  onAddNewServer,
}) => {
  const { colors, isDark, reduceTransparency } = useAppTheme();
  const insets = useSafeAreaInsets();
  const useGlass = Platform.OS === 'ios' && !reduceTransparency;
  const tabBottomOffset = Math.max(insets.bottom, 12);
  const styles = React.useMemo(
    () => createStyles(colors, isDark, tabBottomOffset, useGlass),
    [colors, isDark, tabBottomOffset, useGlass]
  );
  const [showSourceSwitcher, setShowSourceSwitcher] = useState(false);
  const [sourceManagerOptions, setSourceManagerOptions] = useState<{
    initialTab?: 'sources' | 'add';
    editCustomSourceId?: string | null;
  }>({});
  const [librariesMode, setLibrariesMode] = useState<LibrarySourceTabMode>('server');

  const openSourceCenter = (options?: {
    initialTab?: 'sources' | 'add';
    editCustomSourceId?: string;
  }) => {
    setSourceManagerOptions({
      initialTab: options?.initialTab,
      editCustomSourceId: options?.editCustomSourceId ?? null,
    });
    setShowSourceSwitcher(true);
  };
  const [selectedLibraryId, setSelectedLibraryId] = useState<string | null>(null);
  const [isLibrariesBatchMode, setIsLibrariesBatchMode] = useState(false);

  return (
    <View style={styles.container}>
      <Tab.Navigator
        screenOptions={{
          headerShown: false,
          tabBarStyle: styles.tabBar,
          tabBarBackground: () =>
            useGlass ? (
              <BlurView
                intensity={isDark ? 72 : 85}
                tint={isDark ? 'dark' : 'systemThinMaterialLight'}
                style={StyleSheet.absoluteFill}
              />
            ) : (
              <View style={[StyleSheet.absoluteFill, styles.tabBarOpaqueFill]} />
            ),
          tabBarActiveTintColor: colors.tabBarActive,
          tabBarInactiveTintColor: colors.tabBarInactive,
          tabBarLabelStyle: styles.tabBarLabel,
        }}
      >
      <Tab.Screen
        name="HomeTab"
        options={{
          tabBarLabel: '放映',
          tabBarIcon: ({ color, size, focused }) => (
            <MaterialCommunityIcons
              name={focused ? 'home' : 'home-outline'}
              size={size}
              color={color}
            />
          ),
        }}
      >
        {({ navigation }) => (
          <HomeScreen
            onSelectMedia={(item) => onOpenDetail({ kind: 'server', item })}
            onSelectUnifiedMedia={(item, seriesEpisodes) =>
              onOpenDetail({ kind: 'unified', item, seriesEpisodes })
            }
            onPlayMedia={(item) => onPlayRequest({ kind: 'server', item })}
            onAddNewServer={onAddNewServer}
            onOpenSourceCenter={() => openSourceCenter()}
            onPlayUnifiedMedia={(item, customStreamUrl, customHeaders, seriesEpisodes) =>
              onPlayRequest({
                kind: 'unified',
                item,
                customStreamUrl,
                customHeaders,
                seriesEpisodes,
              })
            }
            onPlayOffline={(download) => onPlayRequest({ kind: 'offline', download })}
            onPlayLocalVideo={(video) => onPlayRequest({ kind: 'local', video })}
            onOpenLibraries={(lib) => {
              const target = resolveLibraryOpenTarget(lib);
              if (target.targetTab === 'MusicTab') {
                (navigation as any).navigate('MusicTab');
                return;
              }
              setSelectedLibraryId(target.selectedLibraryId);
              if (target.librariesMode) {
                setLibrariesMode(target.librariesMode);
              }
              (navigation as any).navigate(target.targetTab);
            }}
            onOpenLibrariesMode={(mode) => {
              setLibrariesMode(mode);
              (navigation as any).navigate('LibrariesTab');
            }}
            onNavigateToTab={(tab) => {
              (navigation as any).navigate(tab);
            }}
          />
        )}
      </Tab.Screen>

      <Tab.Screen
        name="LibrariesTab"
        options={{
          tabBarLabel: '片库',
          tabBarStyle: isLibrariesBatchMode ? { display: 'none' } : styles.tabBar,
          tabBarIcon: ({ color, size, focused }) => (
            <MaterialCommunityIcons
              name={focused ? 'filmstrip-box' : 'filmstrip-box-multiple'}
              size={size}
              color={color}
            />
          ),
        }}
      >
        {() => (
          <LibrariesTabScene
            onSelectMedia={(item) => onOpenDetail({ kind: 'server', item })}
            onSelectUnifiedMedia={(item, seriesEpisodes) =>
              onOpenDetail({ kind: 'unified', item, seriesEpisodes })
            }
            onPlayMedia={(item) => onPlayRequest({ kind: 'server', item })}
            onPlay115Video={(payload) => onPlayRequest({ kind: 'pan115', payload })}
            onPlayUnifiedMedia={(item, customStreamUrl, customHeaders, seriesEpisodes) =>
              onPlayRequest({
                kind: 'unified',
                item,
                customStreamUrl,
                customHeaders,
                seriesEpisodes,
              })
            }
            initialMode={librariesMode}
            initialLibraryId={selectedLibraryId}
            onOpenSourceCenter={() => openSourceCenter({ initialTab: 'add' })}
            onBatchModeChange={setIsLibrariesBatchMode}
          />
        )}
      </Tab.Screen>

      <Tab.Screen
        name="MusicTab"
        options={{
          tabBarLabel: '音乐',
          tabBarIcon: ({ color, size, focused }) => (
            <MaterialCommunityIcons
              name={focused ? 'music-circle' : 'music-circle-outline'}
              size={size}
              color={color}
            />
          ),
        }}
      >
        {() => <MusicScreen />}
      </Tab.Screen>

      <Tab.Screen
        name="SettingsTab"
        options={{
          tabBarLabel: '设置',
          tabBarIcon: ({ color, size, focused }) => (
            <MaterialCommunityIcons
              name={focused ? 'cog' : 'cog-outline'}
              size={size}
              color={color}
            />
          ),
        }}
      >
        {() => (
          <SettingsScreen
            onSelectMedia={(item) => onOpenDetail({ kind: 'server', item })}
            onSelectUnifiedMedia={(item) => onOpenDetail({ kind: 'unified', item })}
            onPlayMedia={(item) => onPlayRequest({ kind: 'server', item })}
            onPlayOffline={(download) => onPlayRequest({ kind: 'offline', download })}
            onPlayLocalVideo={(video) => onPlayRequest({ kind: 'local', video })}
            onOpenSourceCenter={() => openSourceCenter()}
          />
        )}
      </Tab.Screen>
    </Tab.Navigator>

    {/* Floating Mini Audio Player (Renders only when a track is loaded) */}
    {!isLibrariesBatchMode && <MiniPlayer />}

    {/* Global Unified Media Source Center Modal (Emby, 115, WebDAV, OpenList & NFO) */}
    <UnifiedSourceManagerModal
      visible={showSourceSwitcher}
      initialTab={sourceManagerOptions.initialTab}
      initialEditCustomSourceId={sourceManagerOptions.editCustomSourceId}
      onClose={() => {
        setShowSourceSwitcher(false);
        setSourceManagerOptions({});
      }}
    />
  </View>
  );
};

const createStyles = (
  colors: ThemeColors,
  isDark: boolean,
  tabBottomOffset: number,
  useGlass: boolean
) => StyleSheet.create({
  container: {
    flex: 1,
    position: 'relative',
    backgroundColor: colors.background,
  },
  tabBar: {
    position: 'absolute',
    bottom: tabBottomOffset,
    left: 16,
    right: 16,
    height: 64,
    borderRadius: 24,
    backgroundColor: useGlass ? 'transparent' : colors.surface,
    borderTopWidth: 0,
    borderWidth: 1,
    borderColor: isDark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(15, 23, 42, 0.08)',
    paddingBottom: 8,
    paddingTop: 8,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: isDark ? 0.35 : 0.08,
    shadowRadius: 16,
    elevation: 8,
    overflow: 'hidden',
  },
  tabBarOpaqueFill: {
    backgroundColor: colors.surface,
  },
  tabBarLabel: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: -0.1,
  },
});
