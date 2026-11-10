import React from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  SafeAreaView,
  FlatList,
  Alert,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useAuthStore } from '../../stores/auth-store';
import { ServerConfig } from '../../services/storage/types';
import { maskIpAddress } from '../../services/api/url-helper';

interface ServerSwitcherModalProps {
  visible: boolean;
  onClose: () => void;
  onAddNewServer: () => void;
}

export const ServerSwitcherModal: React.FC<ServerSwitcherModalProps> = ({
  visible,
  onClose,
  onAddNewServer,
}) => {
  const { servers, activeServerId, switchServer, removeServer } = useAuthStore();

  const handleSwitch = async (server: ServerConfig) => {
    if (server.id === activeServerId) {
      onClose();
      return;
    }
    await switchServer(server.id);
    onClose();
  };

  const handleConfirmDelete = (server: ServerConfig) => {
    Alert.alert(
      '移除服务器',
      `确定要从设备中移除服务器「${server.name}」吗？相关凭证将被删除。`,
      [
        { text: '取消', style: 'cancel' },
        {
          text: '移除',
          style: 'destructive',
          onPress: () => {
            removeServer(server.id);
          },
        },
      ]
    );
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <SafeAreaView style={styles.sheetContainer}>
          {/* Header */}
          <View style={styles.header}>
            <View>
              <Text style={styles.title}>服务器管理</Text>
              <Text style={styles.subtitle}>
                共保存 {servers.length} 个服务器，点击可快速切换活跃源
              </Text>
            </View>

            <TouchableOpacity
              style={styles.closeBtn}
              onPress={onClose}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <MaterialCommunityIcons name="close" size={22} color="#9CA3AF" />
            </TouchableOpacity>
          </View>

          {/* Servers list */}
          <FlatList
            data={servers}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.listContent}
            ListEmptyComponent={
              <View style={styles.emptyContainer}>
                <Text style={styles.emptyText}>暂无已保存的服务器</Text>
              </View>
            }
            renderItem={({ item }) => {
              const isActive = item.id === activeServerId;
              const isEmby = item.serverType === 'emby';

              return (
                <View style={[styles.serverCard, isActive && styles.activeServerCard]}>
                  <TouchableOpacity
                    style={styles.cardMain}
                    activeOpacity={0.7}
                    onPress={() => handleSwitch(item)}
                  >
                    <View
                      style={[
                        styles.iconBox,
                        isActive ? styles.iconBoxActive : styles.iconBoxInactive,
                      ]}
                    >
                      <MaterialCommunityIcons
                        name="server"
                        size={22}
                        color={isActive ? '#3B82F6' : '#9CA3AF'}
                      />
                    </View>

                    <View style={styles.infoBox}>
                      <View style={styles.titleRow}>
                        <Text style={styles.serverName} numberOfLines={1}>
                          {item.name}
                        </Text>
                        <View
                          style={[
                            styles.badge,
                            {
                              backgroundColor: isEmby
                                ? 'rgba(16, 185, 129, 0.15)'
                                : 'rgba(59, 130, 246, 0.15)',
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.badgeText,
                              { color: isEmby ? '#34D399' : '#60A5FA' },
                            ]}
                          >
                            {isEmby ? 'Emby' : 'Jellyfin'}
                          </Text>
                        </View>
                      </View>

                      <Text style={styles.serverUrl} numberOfLines={1}>
                        {maskIpAddress(item.url)}
                      </Text>
                      <Text style={styles.usernameText}>用户: {item.username}</Text>
                    </View>
                  </TouchableOpacity>

                  <View style={styles.cardActions}>
                    {isActive ? (
                      <View style={styles.activeTag}>
                        <View style={styles.onlineDot} />
                        <Text style={styles.activeTagText}>当前使用</Text>
                      </View>
                    ) : (
                      <TouchableOpacity
                        style={styles.switchBtn}
                        onPress={() => handleSwitch(item)}
                      >
                        <Text style={styles.switchBtnText}>切换</Text>
                      </TouchableOpacity>
                    )}

                    <TouchableOpacity
                      style={styles.deleteBtn}
                      onPress={() => handleConfirmDelete(item)}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <MaterialCommunityIcons name="trash-can-outline" size={18} color="#EF4444" />
                    </TouchableOpacity>
                  </View>
                </View>
              );
            }}
          />

          {/* Footer: Add new server button */}
          <View style={styles.footer}>
            <TouchableOpacity
              style={styles.addBtn}
              activeOpacity={0.8}
              onPress={() => {
                onClose();
                onAddNewServer();
              }}
            >
              <MaterialCommunityIcons name="plus" size={20} color="#FFFFFF" />
              <Text style={styles.addBtnText}>添加新服务器</Text>
            </TouchableOpacity>
          </View>
        </SafeAreaView>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    justifyContent: 'flex-end',
  },
  sheetContainer: {
    backgroundColor: '#111620',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '85%',
    minHeight: 400,
    borderWidth: 1,
    borderColor: '#1F2937',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#1F2937',
  },
  title: {
    color: '#F9FAFB',
    fontSize: 17,
    fontWeight: '700',
  },
  subtitle: {
    color: '#9CA3AF',
    fontSize: 12,
    marginTop: 4,
  },
  closeBtn: {
    padding: 6,
    borderRadius: 16,
    backgroundColor: '#1E293B',
  },
  listContent: {
    padding: 16,
  },
  emptyContainer: {
    padding: 30,
    alignItems: 'center',
  },
  emptyText: {
    color: '#6B7280',
    fontSize: 14,
  },
  serverCard: {
    backgroundColor: '#161E2E',
    borderRadius: 12,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#263449',
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  activeServerCard: {
    borderColor: '#3B82F6',
    backgroundColor: '#172338',
  },
  cardMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  iconBox: {
    width: 42,
    height: 42,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  iconBoxActive: {
    backgroundColor: 'rgba(59, 130, 246, 0.15)',
  },
  iconBoxInactive: {
    backgroundColor: '#1F2937',
  },
  infoBox: {
    flex: 1,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  serverName: {
    color: '#F9FAFB',
    fontSize: 15,
    fontWeight: '600',
    marginRight: 8,
    maxWidth: '65%',
  },
  badge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  serverUrl: {
    color: '#9CA3AF',
    fontSize: 12,
    marginTop: 3,
  },
  usernameText: {
    color: '#6B7280',
    fontSize: 11,
    marginTop: 2,
  },
  cardActions: {
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: 10,
  },
  activeTag: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(16, 185, 129, 0.12)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    marginRight: 8,
  },
  onlineDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#10B981',
    marginRight: 5,
  },
  activeTagText: {
    color: '#34D399',
    fontSize: 11,
    fontWeight: '600',
  },
  switchBtn: {
    backgroundColor: '#1E293B',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    marginRight: 8,
    borderWidth: 1,
    borderColor: '#374151',
  },
  switchBtnText: {
    color: '#60A5FA',
    fontSize: 12,
    fontWeight: '600',
  },
  deleteBtn: {
    padding: 6,
  },
  footer: {
    padding: 16,
    borderTopWidth: 1,
    borderTopColor: '#1F2937',
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#2563EB',
    paddingVertical: 13,
    borderRadius: 10,
  },
  addBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
    marginLeft: 6,
  },
});
