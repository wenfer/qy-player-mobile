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

interface LanDiscoveryModalProps {
  visible: boolean;
  onClose: () => void;
  onSelectServer: (server: DiscoveredServer) => void;
}

export const LanDiscoveryModal: React.FC<LanDiscoveryModalProps> = ({
  visible,
  onClose,
  onSelectServer,
}) => {
  const [isScanning, setIsScanning] = useState(false);
  const [servers, setServers] = useState<DiscoveredServer[]>([]);

  const startScan = useCallback(async () => {
    setIsScanning(true);
    setServers([]);
    try {
      const results = await LanDiscoveryService.probeLocalServers();
      setServers(results);
    } catch {
      // Ignore discovery errors
    } finally {
      setIsScanning(false);
    }
  }, []);

  useEffect(() => {
    let isMounted = true;
    if (visible) {
      LanDiscoveryService.probeLocalServers()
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
  }, [visible]);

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
              <MaterialCommunityIcons name="close" size={22} color="#9CA3AF" />
            </TouchableOpacity>
          </View>

          {/* List or Loading */}
          {isScanning && servers.length === 0 ? (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="large" color="#3B82F6" />
              <Text style={styles.loadingText}>正在探测局域网内的媒体服务...</Text>
            </View>
          ) : servers.length === 0 ? (
            <View style={styles.emptyContainer}>
              <MaterialCommunityIcons name="server-network-off" size={48} color="#4B5563" />
              <Text style={styles.emptyTitle}>未发现局域网服务器</Text>
              <Text style={styles.emptyDesc}>
                请确保手机与服务器处于同一 Wi-Fi 局域网，或者通过上方输入框手动输入 IP 地址。
              </Text>
              <TouchableOpacity
                style={styles.rescanBtn}
                onPress={startScan}
                activeOpacity={0.8}
              >
                <MaterialCommunityIcons name="refresh" size={18} color="#FFFFFF" />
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
                    <MaterialCommunityIcons name="server" size={24} color="#3B82F6" />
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

                  <MaterialCommunityIcons name="chevron-right" size={22} color="#6B7280" />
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
                <MaterialCommunityIcons name="refresh" size={16} color="#9CA3AF" />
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
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    justifyContent: 'flex-end',
  },
  sheetContainer: {
    backgroundColor: '#111620',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '80%',
    minHeight: 380,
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
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 40,
  },
  loadingText: {
    color: '#9CA3AF',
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
    color: '#E5E7EB',
    fontSize: 16,
    fontWeight: '600',
    marginTop: 14,
  },
  emptyDesc: {
    color: '#9CA3AF',
    fontSize: 13,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 18,
    marginBottom: 20,
  },
  rescanBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#2563EB',
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 8,
  },
  rescanBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
    marginLeft: 6,
  },
  listContent: {
    padding: 16,
  },
  serverItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1A2230',
    padding: 14,
    borderRadius: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#263449',
  },
  serverIconBox: {
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: 'rgba(59, 130, 246, 0.1)',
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
    color: '#F9FAFB',
    fontSize: 15,
    fontWeight: '600',
    marginRight: 8,
    maxWidth: '70%',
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
  serverVersion: {
    color: '#6B7280',
    fontSize: 11,
    marginTop: 2,
  },
  footer: {
    paddingVertical: 12,
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: '#1F2937',
  },
  footerRescan: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 8,
  },
  footerRescanText: {
    color: '#9CA3AF',
    fontSize: 13,
    marginLeft: 4,
  },
});
