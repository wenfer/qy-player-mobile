import React, { useState, useEffect } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useAuthStore } from '../../stores/auth-store';
import { ServerConfig } from '../../services/storage/types';
import { maskIpAddress } from '../../services/api/url-helper';
import { pingAllServers, getPingStatusInfo, PingResult } from '../../services/network/server-ping';
import { ThemeColors, useAppTheme } from '../../theme';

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
  const { colors } = useAppTheme();
  const styles = React.useMemo(() => createStyles(colors), [colors]);
  const { servers, activeServerId, switchServer, removeServer } = useAuthStore();
  const [pingMap, setPingMap] = useState<Record<string, PingResult>>({});
  const [isPinging, setIsPinging] = useState(false);

  const handleRetestAll = async () => {
    if (isPinging || !servers || servers.length === 0) return;
    setIsPinging(true);
    try {
      const results = await pingAllServers(servers);
      setPingMap(results);
    } finally {
      setIsPinging(false);
    }
  };

  useEffect(() => {
    if (visible && servers.length > 0) {
      let isMounted = true;
      pingAllServers(servers).then((results) => {
        if (isMounted) {
          setPingMap(results);
        }
      });
      return () => {
        isMounted = false;
      };
    }
  }, [visible, servers]);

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
        <SafeAreaView style={styles.sheetContainer} edges={['bottom']}>
          {/* Apple Sheet Grabber */}
          <View style={styles.grabberContainer}>
            <View style={styles.grabber} />
          </View>

          {/* Header */}
          <View style={styles.header}>
            <View>
              <Text style={styles.title}>切换服务器</Text>
              <Text style={styles.subtitle}>
                共 {servers.length} 个服务器
              </Text>
            </View>

            <View style={styles.headerRight}>
              <TouchableOpacity
                style={styles.retestBtn}
                onPress={handleRetestAll}
                disabled={isPinging}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <MaterialCommunityIcons
                  name="speedometer"
                  size={15}
                  color={isPinging ? '#6B7280' : colors.primary}
                />
                <Text style={[styles.retestText, isPinging && styles.retestTextDisabled]}>
                  {isPinging ? '测速中...' : '测速'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.closeBtn}
                onPress={onClose}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <MaterialCommunityIcons name="close" size={18} color="#8E8E93" />
              </TouchableOpacity>
            </View>
          </View>

          {/* Servers list */}
          <FlatList
            data={servers}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.listContent}
            ListEmptyComponent={
              <View style={styles.emptyContainer}>
                <Text style={styles.emptyText}>暂无服务器</Text>
              </View>
            }
            renderItem={({ item }) => {
              const isActive = item.id === activeServerId;
              const isEmby = item.serverType === 'emby';
              const pingResult = pingMap[item.id];
              const pingInfo = pingResult
                ? getPingStatusInfo(pingResult.latencyMs, pingResult.online)
                : null;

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
                        <View style={styles.badge}>
                          <Text style={styles.badgeText}>
                            {isEmby ? 'Emby' : 'Jellyfin'}
                          </Text>
                        </View>
                      </View>

                      <Text style={styles.serverUrl} numberOfLines={1}>
                        {maskIpAddress(item.url)}
                      </Text>
                      <View style={styles.metaRow}>
                        <Text style={styles.usernameText}>用户: {item.username}</Text>
                        {pingInfo && (
                          <View style={styles.pingBadge}>
                            <View style={[styles.pingDot, { backgroundColor: pingInfo.color }]} />
                            <Text style={[styles.pingText, { color: pingInfo.color }]}>
                              {pingInfo.label}
                            </Text>
                          </View>
                        )}
                        {isPinging && !pingInfo && (
                          <View style={styles.pingBadge}>
                            <View style={[styles.pingDot, { backgroundColor: '#8E8E93' }]} />
                            <Text style={[styles.pingText, { color: '#8E8E93' }]}>测速中...</Text>
                          </View>
                        )}
                      </View>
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
              <Text style={styles.addBtnText}>添加服务器</Text>
            </TouchableOpacity>
          </View>
        </SafeAreaView>
      </View>
    </Modal>
  );
};

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'flex-end',
  },
  sheetContainer: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    maxHeight: '85%',
    minHeight: 400,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.1,
    shadowRadius: 16,
    elevation: 8,
  },
  grabberContainer: {
    alignItems: 'center',
    paddingTop: 10,
    paddingBottom: 4,
  },
  grabber: {
    width: 36,
    height: 4.5,
    borderRadius: 2.25,
    backgroundColor: 'rgba(142, 142, 147, 0.35)',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  title: {
    color: colors.textPrimary,
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  subtitle: {
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 3,
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(118, 118, 128, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  retestBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 12,
    backgroundColor: 'rgba(0, 113, 227, 0.08)',
  },
  retestText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.primary,
    marginLeft: 4,
  },
  retestTextDisabled: {
    color: '#8E8E93',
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
    borderRadius: 14,
    marginBottom: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(0, 0, 0, 0.06)',
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  activeServerCard: {
    borderColor: 'rgba(0, 113, 227, 0.3)',
    backgroundColor: colors.primaryLight,
  },
  cardMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  iconBox: {
    width: 42,
    height: 42,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(0, 0, 0, 0.06)',
  },
  iconBoxActive: {
    backgroundColor: colors.primaryLight,
    borderColor: 'rgba(0, 113, 227, 0.25)',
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
    fontSize: 15,
    fontWeight: '600',
    marginRight: 8,
    maxWidth: '65%',
  },
  badge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: colors.surfaceSub,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '600',
    color: colors.textSecondary,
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
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  pingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: 'rgba(0, 0, 0, 0.04)',
  },
  pingDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: 4,
  },
  pingText: {
    fontSize: 10,
    fontWeight: '600',
  },
  cardActions: {
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: 10,
  },
  activeTag: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(52, 199, 89, 0.12)',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
    marginRight: 8,
  },
  onlineDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#34C759',
    marginRight: 5,
  },
  activeTagText: {
    color: '#34C759',
    fontSize: 11,
    fontWeight: '600',
  },
  switchBtn: {
    backgroundColor: colors.surface,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    marginRight: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(0, 0, 0, 0.1)',
  },
  switchBtnText: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '600',
  },
  deleteBtn: {
    padding: 6,
  },
  footer: {
    padding: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(0, 0, 0, 0.08)',
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    paddingVertical: 12,
    borderRadius: 14,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
    elevation: 2,
  },
  addBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
    marginLeft: 6,
  },
});
