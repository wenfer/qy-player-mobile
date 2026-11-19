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
import { colors } from '../../theme';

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
              <MaterialCommunityIcons name="close" size={22} color={colors.textSecondary} />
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
                        color={isActive ? colors.primary : colors.textMuted}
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
              <MaterialCommunityIcons name="plus" size={18} color="#FFFFFF" />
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
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'flex-end',
  },
  sheetContainer: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    maxHeight: '85%',
    minHeight: 400,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 10,
    elevation: 8,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  title: {
    color: colors.textPrimary,
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  subtitle: {
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 3,
  },
  closeBtn: {
    padding: 6,
    borderRadius: 14,
    backgroundColor: colors.surfaceSub,
    borderWidth: 1,
    borderColor: colors.border,
  },
  listContent: {
    padding: 16,
  },
  emptyContainer: {
    padding: 30,
    alignItems: 'center',
  },
  emptyText: {
    color: colors.textSecondary,
    fontSize: 13,
  },
  serverCard: {
    backgroundColor: colors.surfaceSub,
    borderRadius: 10,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  activeServerCard: {
    borderColor: '#BFDBFE',
    backgroundColor: colors.primaryLight,
  },
  cardMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  iconBoxActive: {
    backgroundColor: colors.primaryLight,
    borderColor: '#BFDBFE',
  },
  iconBoxInactive: {
    backgroundColor: colors.surface,
  },
  infoBox: {
    flex: 1,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  serverName: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: '600',
    marginRight: 8,
    maxWidth: '65%',
  },
  badge: {
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 4,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '600',
  },
  serverUrl: {
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  usernameText: {
    color: colors.textSecondary,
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
    backgroundColor: 'rgba(16, 185, 129, 0.1)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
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
    color: '#059669',
    fontSize: 11,
    fontWeight: '600',
  },
  switchBtn: {
    backgroundColor: colors.surface,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
    marginRight: 8,
    borderWidth: 1,
    borderColor: colors.border,
  },
  switchBtnText: {
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: '600',
  },
  deleteBtn: {
    padding: 6,
  },
  footer: {
    padding: 16,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    paddingVertical: 12,
    borderRadius: 10,
    shadowColor: colors.primary,
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 2,
  },
  addBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
    marginLeft: 6,
  },
});
