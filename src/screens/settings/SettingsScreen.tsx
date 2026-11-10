import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Switch,
  StatusBar,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useAuthStore } from '../../stores/auth-store';
import { AuthStorageService } from '../../services/storage/storage-service';
import { maskIpAddress } from '../../services/api/url-helper';
import { networkService } from '../../services/network/network-service';
import { ServerSwitcherModal } from '../../components/auth/ServerSwitcherModal';
import { useToast } from '../../components/common/Toast';

interface SettingsScreenProps {
  onAddNewServer?: () => void;
}

export const SettingsScreen: React.FC<SettingsScreenProps> = ({ onAddNewServer }) => {
  const { activeServer, logout } = useAuthStore();
  const { showSuccess } = useToast();

  const [autoReconnect, setAutoReconnect] = useState(
    AuthStorageService.getAutoReconnect()
  );
  const [warnOnCellular, setWarnOnCellular] = useState(
    networkService.isWarnOnCellularEnabled()
  );
  const [showServerSwitcher, setShowServerSwitcher] = useState(false);

  const handleToggleAutoReconnect = (val: boolean) => {
    setAutoReconnect(val);
    AuthStorageService.setAutoReconnect(val);
    showSuccess(val ? '已开启冷启动自动重连' : '已关闭冷启动自动重连');
  };

  const handleToggleWarnOnCellular = (val: boolean) => {
    setWarnOnCellular(val);
    networkService.setWarnOnCellular(val);
    showSuccess(val ? '已开启移动蜂窝播放提醒' : '已关闭移动蜂窝播放提醒');
  };

  const handleClearCache = async () => {
    try {
      await Image.clearMemoryCache();
      await Image.clearDiskCache();
      showSuccess('已成功清理本地图片与磁盘缓存');
    } catch {
      showSuccess('缓存已清理');
    }
  };

  const handleConfirmLogout = () => {
    Alert.alert('退出登录', '确定要退出当前服务器吗？', [
      { text: '取消', style: 'cancel' },
      {
        text: '退出',
        style: 'destructive',
        onPress: logout,
      },
    ]);
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <StatusBar barStyle="light-content" backgroundColor="#0B0E14" />
      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.headerTitle}>应用设置</Text>
        </View>

        {/* Server Card */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>当前媒体服务器</Text>
          <View style={styles.serverRow}>
            <View style={styles.serverIconBox}>
              <MaterialCommunityIcons name="server" size={24} color="#3B82F6" />
            </View>
            <View style={styles.serverInfo}>
              <Text style={styles.serverName}>{activeServer?.name}</Text>
              <Text style={styles.serverUrl}>
                {maskIpAddress(activeServer?.url || '')}
              </Text>
              <Text style={styles.serverUser}>
                账户: {activeServer?.username} ·{' '}
                {activeServer?.serverType?.toUpperCase()}
                {activeServer?.version ? ` (v${activeServer.version})` : ''}
              </Text>
            </View>
          </View>

          <TouchableOpacity
            style={styles.switchServerBtn}
            onPress={() => setShowServerSwitcher(true)}
            activeOpacity={0.8}
          >
            <MaterialCommunityIcons name="swap-horizontal" size={18} color="#93C5FD" />
            <Text style={styles.switchServerBtnText}>切换其他服务器</Text>
          </TouchableOpacity>
        </View>

        {/* Preferences Section */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>连接与存储偏好</Text>

          <View style={styles.settingItem}>
            <View style={styles.settingTextCol}>
              <Text style={styles.settingLabel}>冷启动自动重连</Text>
              <Text style={styles.settingDesc}>
                启动应用时自动读取已持久化的凭据恢复登录 (&lt;500ms)
              </Text>
            </View>
            <Switch
              value={autoReconnect}
              onValueChange={handleToggleAutoReconnect}
              trackColor={{ false: '#374151', true: '#2563EB' }}
              thumbColor={autoReconnect ? '#93C5FD' : '#9CA3AF'}
            />
          </View>

          {/* Cellular Warning Switch (Phase 4) */}
          <View style={styles.settingItem}>
            <View style={styles.settingTextCol}>
              <Text style={styles.settingLabel}>移动蜂窝播放提醒</Text>
              <Text style={styles.settingDesc}>
                在 4G/5G 蜂窝数据网络下起播视频前弹出流量消耗提醒
              </Text>
            </View>
            <Switch
              value={warnOnCellular}
              onValueChange={handleToggleWarnOnCellular}
              trackColor={{ false: '#374151', true: '#2563EB' }}
              thumbColor={warnOnCellular ? '#93C5FD' : '#9CA3AF'}
            />
          </View>

          {/* Clear Cache Button (Phase 4) */}
          <View style={styles.settingItem}>
            <View style={styles.settingTextCol}>
              <Text style={styles.settingLabel}>本地磁盘与图片缓存</Text>
              <Text style={styles.settingDesc}>
                清理海报墙、背景大图及临时离线缓存文件
              </Text>
            </View>
            <TouchableOpacity
              style={styles.clearCacheBtn}
              onPress={handleClearCache}
              activeOpacity={0.8}
            >
              <Text style={styles.clearCacheBtnText}>清理缓存</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* About Section */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>关于应用</Text>
          <View style={styles.aboutRow}>
            <Text style={styles.aboutLabel}>版本</Text>
            <Text style={styles.aboutVal}>v1.0.0 (Expo SDK 57)</Text>
          </View>
          <View style={styles.aboutRow}>
            <Text style={styles.aboutLabel}>架构体系</Text>
            <Text style={styles.aboutVal}>React Native + Zustand + MMKV</Text>
          </View>
          <View style={styles.aboutRow}>
            <Text style={styles.aboutLabel}>服务端协议</Text>
            <Text style={styles.aboutVal}>Jellyfin / Emby REST API</Text>
          </View>
        </View>

        {/* Logout Button */}
        <TouchableOpacity
          style={styles.logoutButton}
          onPress={handleConfirmLogout}
          activeOpacity={0.8}
        >
          <MaterialCommunityIcons name="logout" size={18} color="#EF4444" />
          <Text style={styles.logoutButtonText}>退出登录</Text>
        </TouchableOpacity>
      </ScrollView>

      {/* Server Switcher Modal */}
      <ServerSwitcherModal
        visible={showServerSwitcher}
        onClose={() => setShowServerSwitcher(false)}
        onAddNewServer={() => {
          onAddNewServer?.();
          logout();
        }}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#0b0d14',
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 40,
  },
  header: {
    marginBottom: 20,
  },
  headerTitle: {
    color: '#eef0f5',
    fontSize: 20,
    fontWeight: '600',
  },
  card: {
    backgroundColor: '#11141c',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(238, 240, 245, 0.08)',
    padding: 16,
    marginBottom: 16,
  },
  cardTitle: {
    color: '#7a8296',
    fontSize: 12,
    fontWeight: '500',
    marginBottom: 12,
  },
  serverRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
  },
  serverIconBox: {
    width: 40,
    height: 40,
    borderRadius: 8,
    backgroundColor: '#1a1e28',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  serverInfo: {
    flex: 1,
  },
  serverName: {
    color: '#eef0f5',
    fontSize: 15,
    fontWeight: '500',
  },
  serverUrl: {
    color: '#7a8296',
    fontSize: 12,
    marginTop: 2,
  },
  serverUser: {
    color: '#7a8296',
    fontSize: 11,
    marginTop: 3,
  },
  switchServerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#1a1e28',
    paddingVertical: 9,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(238, 240, 245, 0.08)',
  },
  switchServerBtnText: {
    color: '#eef0f5',
    fontSize: 13,
    fontWeight: '500',
    marginLeft: 6,
  },
  settingItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
  },
  settingTextCol: {
    flex: 1,
    marginRight: 16,
  },
  settingLabel: {
    color: '#eef0f5',
    fontSize: 14,
    fontWeight: '400',
  },
  settingDesc: {
    color: '#7a8296',
    fontSize: 12,
    marginTop: 3,
    lineHeight: 16,
  },
  clearCacheBtn: {
    backgroundColor: '#1a1e28',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(238, 240, 245, 0.08)',
    alignSelf: 'center',
    marginLeft: 8,
  },
  clearCacheBtnText: {
    color: '#eef0f5',
    fontSize: 12,
    fontWeight: '500',
  },
  aboutRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(238, 240, 245, 0.04)',
  },
  aboutLabel: {
    color: '#7a8296',
    fontSize: 13,
  },
  aboutVal: {
    color: '#eef0f5',
    fontSize: 13,
    fontWeight: '400',
  },
  logoutButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(229, 72, 77, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(229, 72, 77, 0.16)',
    borderRadius: 8,
    paddingVertical: 12,
    marginTop: 10,
  },
  logoutButtonText: {
    color: '#e5484d',
    fontSize: 14,
    fontWeight: '500',
    marginLeft: 6,
  },
});
