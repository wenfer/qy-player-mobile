import React, { useState, useEffect, useCallback } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  SafeAreaView,
  FlatList,
  ActivityIndicator,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { LanDiscoveryService, DiscoveredServer } from '../../services/discovery/lan-discovery';
import { ServerType } from '../../services/storage/types';
import { colors } from '../../theme';

interface LanDiscoveryModalProps {
  visible: boolean;
  targetUrl?: string;
  onClose: () => void;
  onSelectServer: (server: DiscoveredServer) => void;
}

export const LanDiscoveryModal: React.FC<LanDiscoveryModalProps> = ({
  visible,
  targetUrl,
  onClose,
  onSelectServer,
}) => {
  const [isScanning, setIsScanning] = useState(false);
  const [servers, setServers] = useState<DiscoveredServer[]>([]);

  const startScan = useCallback(async () => {
    setIsScanning(true);
    setServers([]);
    try {
      const results = await LanDiscoveryService.probeLocalServers(targetUrl);
      setServers(results);
    } catch {
      // Ignore discovery errors
    } finally {
      setIsScanning(false);
    }
  }, [targetUrl]);

  useEffect(() => {
    let isMounted = true;
    if (visible) {
      LanDiscoveryService.probeLocalServers(targetUrl)
        .then((results) => {
          if (isMounted) {
            setServers(results);
            setIsScanning(false);
          }
        })
        .catch(() => {
          if (isMounted) {
            setIsScanning(false);
          }
        });
    }
    return () => {
      isMounted = false;
    };
  }, [visible, targetUrl]);

  const renderBadge = (type: ServerType) => {
    const isEmby = type === 'emby';
    return (
      <View
        style={[
          styles.badge,
          { backgroundColor: isEmby ? 'rgba(16, 185, 129, 0.15)' : 'rgba(59, 130, 246, 0.15)' },
        ]}
      >
        <Text style={[styles.badgeText, { color: isEmby ? '#34D399' : '#60A5FA' }]}>
          {isEmby ? 'Emby' : 'Jellyfin'}
        </Text>
      </View>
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
          {/* Apple Sheet Grabber */}
          <View style={styles.grabberContainer}>
            <View style={styles.grabber} />
          </View>

          {/* Header */}
          <View style={styles.header}>
            <View>
              <Text style={styles.title}>局域网服务器探测</Text>
              <Text style={styles.subtitle}>
                {isScanning ? '正在扫描局域网常见节点...' : `发现 ${servers.length} 个可用服务`}
              </Text>
            </View>

            <TouchableOpacity
              style={styles.closeBtn}
              onPress={onClose}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <MaterialCommunityIcons name="close" size={18} color="#8E8E93" />
            </TouchableOpacity>
          </View>

          {/* List or Loading */}
          {isScanning && servers.length === 0 ? (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={styles.loadingText}>正在探测局域网内的媒体服务...</Text>
            </View>
          ) : servers.length === 0 ? (
            <View style={styles.emptyContainer}>
              <MaterialCommunityIcons name="server-network-off" size={44} color={colors.textMuted} />
              <Text style={styles.emptyTitle}>未发现局域网服务器</Text>
              <Text style={styles.emptyDesc}>
                请确保手机与服务器处于同一 Wi-Fi 局域网，或者通过上方输入框手动输入 IP 地址。
              </Text>
              <TouchableOpacity
                style={styles.rescanBtn}
                onPress={startScan}
                activeOpacity={0.8}
              >
                <MaterialCommunityIcons name="refresh" size={16} color="#FFFFFF" />
                <Text style={styles.rescanBtnText}>重新探测</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <FlatList
              data={servers}
              keyExtractor={(item) => item.id + item.url}
              contentContainerStyle={styles.listContent}
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={styles.serverItem}
                  activeOpacity={0.7}
                  onPress={() => {
                    onSelectServer(item);
                    onClose();
                  }}
                >
                  <View style={styles.serverIconBox}>
                    <MaterialCommunityIcons name="server" size={20} color={colors.primary} />
                  </View>

                  <View style={styles.serverInfo}>
                    <View style={styles.serverNameRow}>
                      <Text style={styles.serverName} numberOfLines={1}>
                        {item.name}
                      </Text>
                      {renderBadge(item.serverType)}
                    </View>
                    <Text style={styles.serverUrl} numberOfLines={1}>
                      {item.url}
                    </Text>
                    {item.version && (
                      <Text style={styles.serverVersion}>版本: {item.version}</Text>
                    )}
                  </View>

                  <MaterialCommunityIcons name="chevron-right" size={20} color={colors.textMuted} />
                </TouchableOpacity>
              )}
            />
          )}

          {/* Footer Action */}
          {!isScanning && servers.length > 0 && (
            <View style={styles.footer}>
              <TouchableOpacity
                style={styles.footerRescan}
                onPress={startScan}
                activeOpacity={0.8}
              >
                <MaterialCommunityIcons name="refresh" size={16} color={colors.primary} />
                <Text style={styles.footerRescanText}>刷新探测</Text>
              </TouchableOpacity>
            </View>
          )}
        </SafeAreaView>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
    justifyContent: 'flex-end',
  },
  sheetContainer: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    maxHeight: '80%',
    minHeight: 380,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(0, 0, 0, 0.08)',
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
    backgroundColor: 'rgba(0, 0, 0, 0.15)',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(0, 0, 0, 0.08)',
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
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 40,
  },
  loadingText: {
    color: colors.textSecondary,
    fontSize: 13,
    marginTop: 14,
  },
  emptyContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
  },
  emptyTitle: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '600',
    marginTop: 14,
  },
  emptyDesc: {
    color: colors.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 18,
    marginBottom: 20,
  },
  rescanBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primary,
    paddingVertical: 11,
    paddingHorizontal: 22,
    borderRadius: 12,
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 3,
  },
  rescanBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
    marginLeft: 6,
  },
  listContent: {
    padding: 16,
  },
  serverItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceSub,
    padding: 14,
    borderRadius: 14,
    marginBottom: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(0, 0, 0, 0.06)',
  },
  serverIconBox: {
    width: 42,
    height: 42,
    borderRadius: 11,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  serverInfo: {
    flex: 1,
  },
  serverNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  serverName: {
    color: colors.textPrimary,
    fontSize: 15,
    fontWeight: '600',
    marginRight: 8,
    maxWidth: '70%',
  },
  badge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '600',
  },
  serverUrl: {
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 3,
  },
  serverVersion: {
    color: colors.textMuted,
    fontSize: 11,
    marginTop: 2,
  },
  footer: {
    paddingVertical: 12,
    alignItems: 'center',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(0, 0, 0, 0.08)',
  },
  footerRescan: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 8,
  },
  footerRescanText: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: '600',
    marginLeft: 4,
  },
});
