import React, { useState } from 'react';
import { View, StyleSheet, Platform } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { HomeScreen } from '../screens/home/HomeScreen';
import { LibrariesScreen } from '../screens/library/LibrariesScreen';
import { Pan115Screen, Pan115PlayPayload } from '../screens/pan115/Pan115Screen';
import { MusicScreen } from '../screens/music/MusicScreen';
import { SettingsScreen } from '../screens/settings/SettingsScreen';
import { MiniPlayer } from '../components/player/MiniPlayer';
import { MusicPlayerScreen } from '../screens/music/MusicPlayerScreen';
import { SidebarDrawer } from '../components/navigation/SidebarDrawer';
import { UnifiedSourceManagerModal } from '../components/media-source/UnifiedSourceManagerModal';
import { JellyfinItem } from '../services/api/jellyfin-client';
import { UnifiedMediaItem } from '../services/media-source/types';
import { colors } from '../theme';

const Tab = createBottomTabNavigator();

interface MainTabNavigatorProps {
  onSelectMedia: (item: JellyfinItem) => void;
  onAddNewServer?: () => void;
  onPlay115Video?: (payload: Pan115PlayPayload) => void;
  onPlayUnifiedMedia?: (
    item: UnifiedMediaItem,
    streamUrl?: string,
    headers?: Record<string, string>
  ) => void;
}

export const MainTabNavigator: React.FC<MainTabNavigatorProps> = ({
  onSelectMedia,
  onAddNewServer,
  onPlay115Video,
  onPlayUnifiedMedia,
}) => {
  const [showSourceSwitcher, setShowSourceSwitcher] = useState(false);
  const [librariesMode, setLibrariesMode] = useState<'server' | 'custom'>('server');
  const [selectedLibraryId, setSelectedLibraryId] = useState<string | null>(null);

  return (
    <View style={styles.container}>
      <Tab.Navigator
        screenOptions={{
          headerShown: false,
          tabBarStyle: styles.tabBar,
          tabBarBackground: () => (
            <BlurView
              intensity={85}
              tint="systemThinMaterialLight"
              style={[StyleSheet.absoluteFill, styles.tabBarBlur]}
            />
          ),
          tabBarActiveTintColor: colors.tabBarActive,
          tabBarInactiveTintColor: colors.tabBarInactive,
          tabBarLabelStyle: styles.tabBarLabel,
        }}
      >
      <Tab.Screen
        name="HomeTab"
        options={{
          tabBarLabel: '首页',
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
            onSelectMedia={onSelectMedia}
            onAddNewServer={onAddNewServer}
            onOpenSourceCenter={() => setShowSourceSwitcher(true)}
            onOpenLibraries={(lib) => {
              if (lib?.CollectionType?.toLowerCase() === 'music') {
                (navigation as any).navigate('MusicTab');
                return;
              }
              setLibrariesMode('server');
              if (lib?.Id) {
                setSelectedLibraryId(lib.Id);
              }
              (navigation as any).navigate('LibrariesTab');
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
          tabBarLabel: '媒体库',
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
          <LibrariesScreen
            onSelectMedia={onSelectMedia}
            onPlayUnifiedMedia={onPlayUnifiedMedia}
            initialMode={librariesMode}
            initialLibraryId={selectedLibraryId}
            onOpenSourceCenter={() => setShowSourceSwitcher(true)}
          />
        )}
      </Tab.Screen>

      <Tab.Screen
        name="Pan115Tab"
        options={{
          tabBarLabel: '115网盘',
          tabBarIcon: ({ color, size, focused }) => (
            <MaterialCommunityIcons
              name={focused ? 'cloud' : 'cloud-outline'}
              size={size}
              color={color}
            />
          ),
        }}
      >
        {() => <Pan115Screen onPlayVideo={(p) => onPlay115Video?.(p)} />}
      </Tab.Screen>

      <Tab.Screen
        name="MusicTab"
        component={MusicScreen}
        options={{
          tabBarLabel: '音乐',
          tabBarIcon: ({ color, size, focused }) => (
            <MaterialCommunityIcons
              name={focused ? 'music' : 'music-note'}
              size={size}
              color={color}
            />
          ),
        }}
      />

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
            onAddNewServer={onAddNewServer}
            onOpenSourceCenter={() => setShowSourceSwitcher(true)}
          />
        )}
      </Tab.Screen>
    </Tab.Navigator>

    {/* Global Floating MiniPlayer (AC-AUDIO-01, AC-AUDIO-02) */}
    <MiniPlayer />

    {/* Fullscreen Vinyl & Lyrics Music Player Modal (AC-AUDIO-02, AC-AUDIO-03) */}
    <MusicPlayerScreen />

    {/* Global Left Sidebar Navigation Drawer (Apple HIG Sheet Drawer) */}
    <SidebarDrawer
      onOpenSourceSwitcher={() => setShowSourceSwitcher(true)}
      onOpenLibrariesMode={(mode) => setLibrariesMode(mode)}
    />

    {/* Global Unified Media Source Center Modal (Emby, 115, WebDAV, AList & NFO) */}
    <UnifiedSourceManagerModal
      visible={showSourceSwitcher}
      onClose={() => setShowSourceSwitcher(false)}
    />
  </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    position: 'relative',
    backgroundColor: colors.background,
  },
  tabBar: {
    position: 'absolute',
    bottom: Platform.OS === 'ios' ? 24 : 16,
    left: 16,
    right: 16,
    height: 64,
    borderRadius: 24,
    backgroundColor: 'rgba(255, 255, 255, 0.72)',
    borderTopWidth: 0,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.85)',
    paddingBottom: 8,
    paddingTop: 8,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.08,
    shadowRadius: 16,
    elevation: 8,
    overflow: 'hidden',
  },
  tabBarBlur: {
    backgroundColor: 'rgba(255, 255, 255, 0.7)',
  },
  tabBarLabel: {
    fontSize: 10,
    fontWeight: '600',
    letterSpacing: -0.1,
  },
});
