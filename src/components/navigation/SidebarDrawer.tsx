import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Animated,
  Dimensions,
  TouchableWithoutFeedback,
  ScrollView,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useDrawerStore } from '../../stores/drawer-store';
import { useAuthStore } from '../../stores/auth-store';
import { navigateTab } from '../../navigation/navigation-service';
import { colors } from '../../theme';
import { APP_NAME, APP_VERSION } from '../../core/constants/version';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const DRAWER_WIDTH = Math.min(320, SCREEN_WIDTH * 0.82);

interface SidebarDrawerProps {
  currentTab?: string;
  onOpenSourceSwitcher?: () => void;
  onOpenLibrariesMode?: (mode: 'server' | 'custom') => void;
}

export const SidebarDrawer: React.FC<SidebarDrawerProps> = ({
  currentTab = 'HomeTab',
  onOpenSourceSwitcher,
  onOpenLibrariesMode,
}) => {
  const { isOpen, closeDrawer } = useDrawerStore();
  const { activeServer, logout, reconnectStatus } = useAuthStore();

  const [animValue] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (isOpen) {
      Animated.timing(animValue, {
        toValue: 1,
        duration: 260,
        useNativeDriver: true,
      }).start();
    } else {
      Animated.timing(animValue, {
        toValue: 0,
        duration: 220,
        useNativeDriver: true,
      }).start();
    }
  }, [isOpen, animValue]);

  if (!isOpen) {
    return null;
  }

  const translateX = animValue.interpolate({
    inputRange: [0, 1],
    outputRange: [-DRAWER_WIDTH, 0],
  });

  const backdropOpacity = animValue.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 1],
  });

  const handleNavigate = (
    tab: 'HomeTab' | 'LibrariesTab' | 'Pan115Tab' | 'MusicTab' | 'SettingsTab',
    extraMode?: 'server' | 'custom'
  ) => {
    closeDrawer();
    setTimeout(() => {
      navigateTab(tab);
      if (extraMode && onOpenLibrariesMode) {
        onOpenLibrariesMode(extraMode);
      }
    }, 150);
  };

  const handleConfirmLogout = () => {
    Alert.alert('退出登录', '确定要退出当前服务器账号吗？', [
      { text: '取消', style: 'cancel' },
      {
        text: '退出',
        style: 'destructive',
        onPress: () => {
          closeDrawer();
          logout();
        },
      },
    ]);
  };

  const menuSections = [
    {
      title: '流媒体与发现',
      items: [
        {
          id: 'HomeTab',
          label: '首页发现',
          subtitle: '精选轮播与最近更新',
          icon: 'home-variant-outline' as const,
          activeIcon: 'home-variant' as const,
          onPress: () => handleNavigate('HomeTab'),
        },
        {
          id: 'LibrariesTab',
          label: '影视片库',
          subtitle: '电影、电视剧集与动漫分类',
          icon: 'movie-open-outline' as const,
          activeIcon: 'movie-open' as const,
          onPress: () => handleNavigate('LibrariesTab', 'server'),
        },
        {
          id: 'MusicTab',
          label: '音乐大厅',
          subtitle: '无损专辑与流媒体音频',
          icon: 'music-circle-outline' as const,
          activeIcon: 'music-circle' as const,
          onPress: () => handleNavigate('MusicTab'),
        },
      ],
    },
    {
      title: '个人播放记录',
      items: [
        {
          id: 'History',
          label: '继续观看与历史',
          subtitle: '上次未看完的影视记录',
          icon: 'history' as const,
          activeIcon: 'history' as const,
          onPress: () => handleNavigate('HomeTab'),
        },
      ],
    },
    {
      title: '网盘与网络挂载',
      items: [
        {
          id: 'Pan115Tab',
          label: '115 云盘',
          subtitle: '直链播放与扫库转码',
          icon: 'cloud-outline' as const,
          activeIcon: 'cloud' as const,
          onPress: () => handleNavigate('Pan115Tab'),
        },
        {
          id: 'CustomMounts',
          label: '网络挂载源 (WebDAV / AList)',
          subtitle: '多源聚合私有挂载',
          icon: 'folder-network-outline' as const,
          activeIcon: 'folder-network' as const,
          onPress: () => handleNavigate('LibrariesTab', 'custom'),
        },
      ],
    },
    {
      title: '系统与偏好',
      items: [
        {
          id: 'SettingsTab',
          label: '偏好设置',
          subtitle: '画质解码、网络与缓存配置',
          icon: 'cog-outline' as const,
          activeIcon: 'cog' as const,
          onPress: () => handleNavigate('SettingsTab'),
        },
      ],
    },
  ];

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {/* Semi-transparent blur backdrop */}
      <TouchableWithoutFeedback onPress={closeDrawer}>
        <Animated.View
          style={[
            styles.backdrop,
            { opacity: backdropOpacity },
          ]}
        />
      </TouchableWithoutFeedback>

      {/* Slide-out Drawer Container */}
      <Animated.View
        style={[
          styles.drawerContainer,
          { width: DRAWER_WIDTH, transform: [{ translateX }] },
        ]}
      >
        <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'bottom']}>
          {/* Top Brand & Close Button */}
          <View style={styles.drawerHeader}>
            <View style={styles.brandRow}>
              <View style={styles.logoBadge}>
                <MaterialCommunityIcons name="play-circle" size={20} color={colors.primary} />
              </View>
              <View>
                <Text style={styles.brandTitle}>QY Player</Text>
                <Text style={styles.brandTag}>影音播放器</Text>
              </View>
            </View>

            <TouchableOpacity
              style={styles.closeBtn}
              onPress={closeDrawer}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              activeOpacity={0.7}
            >
              <MaterialCommunityIcons name="close" size={20} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          {/* Active Server Info Card */}
          <TouchableOpacity
            style={styles.serverCard}
            onPress={() => {
              closeDrawer();
              onOpenSourceSwitcher?.();
            }}
            activeOpacity={0.75}
          >
            <View style={styles.serverCardLeft}>
              <View style={styles.serverAvatar}>
                <MaterialCommunityIcons
                  name={
                    !activeServer
                      ? 'plus-circle-outline'
                      : activeServer.serverType === 'emby'
                      ? 'server-network'
                      : 'nas'
                  }
                  size={20}
                  color={colors.primary}
                />
              </View>
              <View style={styles.serverInfo}>
                <View style={styles.serverNameRow}>
                  <Text style={styles.serverName} numberOfLines={1}>
                    {activeServer?.name || '未连接媒体服务'}
                  </Text>
                  <View
                    style={[
                      styles.statusDot,
                      {
                        backgroundColor: !activeServer
                          ? colors.primary
                          : reconnectStatus === 'connected'
                          ? colors.success
                          : colors.warning,
                      },
                    ]}
                  />
                </View>
                <Text style={styles.serverUser} numberOfLines={1}>
                  {activeServer
                    ? `账号: ${activeServer.username} · 点击切换媒体源`
                    : '点击快速添加 Emby / 115 / WebDAV'}
                </Text>
              </View>
            </View>

            <MaterialCommunityIcons name="chevron-right" size={18} color={colors.textMuted} />
          </TouchableOpacity>

          {/* Navigation Menu Scroll List */}
          <ScrollView
            style={styles.menuScroll}
            contentContainerStyle={styles.menuScrollContent}
            showsVerticalScrollIndicator={false}
          >
            {menuSections.map((section, sIdx) => (
              <View key={`sec_${sIdx}`} style={styles.sectionBox}>
                <Text style={styles.sectionHeaderTitle}>{section.title}</Text>
                <View style={styles.sectionItemsList}>
                  {section.items.map((item) => {
                    const isActive = currentTab === item.id;
                    return (
                      <TouchableOpacity
                        key={item.id}
                        style={[
                          styles.menuItem,
                          isActive && styles.menuItemActive,
                        ]}
                        onPress={item.onPress}
                        activeOpacity={0.7}
                      >
                        <View
                          style={[
                            styles.menuIconWrapper,
                            isActive && styles.menuIconWrapperActive,
                          ]}
                        >
                          <MaterialCommunityIcons
                            name={isActive ? item.activeIcon : item.icon}
                            size={20}
                            color={isActive ? colors.primary : colors.textSecondary}
                          />
                        </View>
                        <View style={styles.menuTextCol}>
                          <Text
                            style={[
                              styles.menuItemLabel,
                              isActive && styles.menuItemLabelActive,
                            ]}
                          >
                            {item.label}
                          </Text>
                          <Text style={styles.menuItemSubtitle} numberOfLines={1}>
                            {item.subtitle}
                          </Text>
                        </View>
                        {isActive && (
                          <View style={styles.activeIndicatorDot} />
                        )}
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            ))}
          </ScrollView>

          {/* Bottom Actions & Version */}
          <View style={styles.drawerFooter}>
            <View style={styles.footerButtonsRow}>
              <TouchableOpacity
                style={styles.sourceSwitcherAction}
                onPress={() => {
                  closeDrawer();
                  onOpenSourceSwitcher?.();
                }}
                activeOpacity={0.8}
              >
                <MaterialCommunityIcons name="swap-horizontal" size={18} color={colors.primary} />
                <Text style={styles.sourceSwitcherActionText}>
                  {activeServer ? '切换媒体源' : '＋ 添加媒体源'}
                </Text>
              </TouchableOpacity>

              {activeServer && (
                <TouchableOpacity
                  style={styles.logoutAction}
                  onPress={handleConfirmLogout}
                  activeOpacity={0.8}
                >
                  <MaterialCommunityIcons name="power" size={18} color={colors.error} />
                  <Text style={styles.logoutActionText}>退出</Text>
                </TouchableOpacity>
              )}
            </View>

            <Text style={styles.versionText}>
              {APP_NAME} v{APP_VERSION}
            </Text>
          </View>
        </SafeAreaView>
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.42)',
    zIndex: 998,
  },
  drawerContainer: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    backgroundColor: colors.surface,
    zIndex: 999,
    shadowColor: '#000',
    shadowOffset: { width: 4, height: 0 },
    shadowOpacity: 0.16,
    shadowRadius: 18,
    elevation: 20,
    borderRightWidth: 1,
    borderRightColor: 'rgba(0, 0, 0, 0.05)',
  },
  safeArea: {
    flex: 1,
    flexDirection: 'column',
  },
  drawerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0, 0, 0, 0.04)',
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  logoBadge: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(0, 113, 227, 0.15)',
  },
  brandTitle: {
    color: colors.textPrimary,
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  brandTag: {
    color: colors.textSecondary,
    fontSize: 11,
    fontWeight: '500',
    marginTop: 1,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.surfaceSub,
    alignItems: 'center',
    justifyContent: 'center',
  },
  serverCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 16,
    marginTop: 12,
    marginBottom: 8,
    padding: 12,
    backgroundColor: colors.surfaceSub,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.04)',
  },
  serverCardLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: 10,
  },
  serverAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  serverInfo: {
    flex: 1,
  },
  serverNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  serverName: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  serverUser: {
    color: colors.textSecondary,
    fontSize: 11,
    marginTop: 2,
  },
  menuScroll: {
    flex: 1,
  },
  menuScrollContent: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 20,
  },
  sectionBox: {
    marginBottom: 20,
  },
  sectionHeaderTitle: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  sectionItemsList: {
    gap: 4,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: 'transparent',
  },
  menuItemActive: {
    backgroundColor: colors.primaryLight,
  },
  menuIconWrapper: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: colors.surfaceSub,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  menuIconWrapperActive: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 2,
    elevation: 1,
  },
  menuTextCol: {
    flex: 1,
  },
  menuItemLabel: {
    color: colors.textPrimary,
    fontSize: 14.5,
    fontWeight: '600',
  },
  menuItemLabelActive: {
    color: colors.primary,
    fontWeight: '700',
  },
  menuItemSubtitle: {
    color: colors.textSecondary,
    fontSize: 11,
    marginTop: 2,
  },
  activeIndicatorDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.primary,
    marginLeft: 6,
  },
  drawerFooter: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 16,
    borderTopWidth: 1,
    borderTopColor: 'rgba(0, 0, 0, 0.05)',
  },
  footerButtonsRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 10,
  },
  sourceSwitcherAction: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.primaryLight,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(0, 113, 227, 0.15)',
  },
  sourceSwitcherActionText: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: '600',
  },
  logoutAction: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.errorLight,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 59, 48, 0.15)',
  },
  logoutActionText: {
    color: colors.error,
    fontSize: 13,
    fontWeight: '600',
  },
  versionText: {
    color: colors.textMuted,
    fontSize: 10.5,
    textAlign: 'center',
    fontWeight: '500',
  },
});
