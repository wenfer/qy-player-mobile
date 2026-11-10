import React from 'react';
import { View, Text, StyleSheet, StatusBar } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useAuthStore } from '../../stores/auth-store';

export const MusicPlaceholderScreen: React.FC = () => {
  const { activeServer } = useAuthStore();

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <StatusBar barStyle="light-content" backgroundColor="#0B0E14" />
      <View style={styles.container}>
        <View style={styles.iconCircle}>
          <MaterialCommunityIcons name="music-circle" size={64} color="#3B82F6" />
        </View>

        <Text style={styles.title}>音乐与歌词系统</Text>
        <Text style={styles.subtitle}>
          基于 react-native-track-player 的后台保活播放器与逐字滚动歌词系统正在开发中
        </Text>

        <View style={styles.badgeBox}>
          <Text style={styles.badgeText}>里程碑 M3 规划特性</Text>
        </View>

        <View style={styles.infoCard}>
          <View style={styles.featureItem}>
            <MaterialCommunityIcons name="check-circle" size={16} color="#10B981" />
            <Text style={styles.featureText}>LRC 逐行/逐字歌词解析与二分匹配核心算法 (已就绪)</Text>
          </View>
          <View style={styles.featureItem}>
            <MaterialCommunityIcons name="clock-outline" size={16} color="#60A5FA" />
            <Text style={styles.featureText}>Android Foreground Service 后台常驻保活</Text>
          </View>
          <View style={styles.featureItem}>
            <MaterialCommunityIcons name="clock-outline" size={16} color="#60A5FA" />
            <Text style={styles.featureText}>MediaSession 锁屏封面与通知栏控制器</Text>
          </View>
          <View style={styles.featureItem}>
            <MaterialCommunityIcons name="clock-outline" size={16} color="#60A5FA" />
            <Text style={styles.featureText}>全局底部 MiniPlayer 常驻条</Text>
          </View>
        </View>

        <Text style={styles.serverHint}>
          当前连接服务器: {activeServer?.name}
        </Text>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#0B0E14',
  },
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  iconCircle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: 'rgba(59, 130, 246, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#263449',
  },
  title: {
    color: '#F9FAFB',
    fontSize: 20,
    fontWeight: '800',
  },
  subtitle: {
    color: '#9CA3AF',
    fontSize: 13,
    textAlign: 'center',
    marginTop: 8,
    lineHeight: 18,
  },
  badgeBox: {
    marginTop: 14,
    backgroundColor: 'rgba(59, 130, 246, 0.15)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#3B82F6',
  },
  badgeText: {
    color: '#93C5FD',
    fontSize: 11,
    fontWeight: '700',
  },
  infoCard: {
    width: '100%',
    backgroundColor: '#151A22',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#263449',
    padding: 16,
    marginTop: 24,
  },
  featureItem: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 6,
  },
  featureText: {
    color: '#D1D5DB',
    fontSize: 12,
    marginLeft: 8,
    flex: 1,
  },
  serverHint: {
    color: '#6B7280',
    fontSize: 11,
    marginTop: 20,
  },
});
