import { View, StyleSheet, Platform } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { HomeScreen } from '../screens/home/HomeScreen';
import { LibrariesScreen } from '../screens/library/LibrariesScreen';
import { Pan115Screen, Pan115PlayPayload } from '../screens/pan115/Pan115Screen';
import { MusicScreen } from '../screens/music/MusicScreen';
import { SettingsScreen } from '../screens/settings/SettingsScreen';
import { MiniPlayer } from '../components/player/MiniPlayer';
import { MusicPlayerScreen } from '../screens/music/MusicPlayerScreen';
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
  return (
    <View style={styles.container}>
      <Tab.Navigator
        screenOptions={{
          headerShown: false,
          tabBarStyle: styles.tabBar,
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
        {() => (
          <HomeScreen
            onSelectMedia={onSelectMedia}
            onAddNewServer={onAddNewServer}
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
        {() => <SettingsScreen onAddNewServer={onAddNewServer} />}
      </Tab.Screen>
    </Tab.Navigator>

    {/* Global Floating MiniPlayer (AC-AUDIO-01, AC-AUDIO-02) */}
    <MiniPlayer />

    {/* Fullscreen Vinyl & Lyrics Music Player Modal (AC-AUDIO-02, AC-AUDIO-03) */}
    <MusicPlayerScreen />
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
    backgroundColor: colors.tabBarBg,
    borderTopWidth: 1,
    borderTopColor: colors.tabBarBorder,
    height: Platform.OS === 'ios' ? 84 : 64,
    paddingBottom: Platform.OS === 'ios' ? 24 : 10,
    paddingTop: 8,
  },
  tabBarLabel: {
    fontSize: 10,
    fontWeight: '500',
  },
});
