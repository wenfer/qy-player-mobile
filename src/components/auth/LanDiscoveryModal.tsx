import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { LanDiscoveryService, DiscoveredServer } from '../../services/discovery/lan-discovery';
import { ServerType } from '../../services/storage/types';
import { ThemeColors, useAppTheme } from '../../theme';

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
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [scanTrigger, setScanTrigger] = useState(0);
  const [completedScanKey, setCompletedScanKey] = useState<string | null>(null);
  const [servers, setServers] = useState<DiscoveredServer[]>([]);
  const [prevVisible, setPrevVisible] = useState(visible);

  if (prevVisible !== visible) {
    setPrevVisible(visible);
    if (visible) {
      setServers([]);
      setScanTrigger((c) => c + 1);
    }
  }

  const activeScanKey = visible ? `${scanTrigger}|${targetUrl || ''}` : null;
  const isScanning = Boolean(activeScanKey && completedScanKey !== activeScanKey);

  const startScan = useCallback(() => {
    setServers([]);
    setScanTrigger((c) => c + 1);
  }, []);

  useEffect(() => {
    if (!visible || !activeScanKey) return;
    let isMounted = true;
    const controller = new AbortController();

    LanDiscoveryService.probeLocalServers(targetUrl, undefined, { signal: controller.signal })
      .then((results) => {
        if (isMounted) {
          setServers(results);
          setCompletedScanKey(activeScanKey);
        }
      })
      .catch(() => {
        if (isMounted) {
          setCompletedScanKey(activeScanKey);
        }
      });

    return () => {
      isMounted = false;
      controller.abort();
    };
  }, [visible, targetUrl, activeScanKey]);

  const renderBadge = (type: ServerType) => {
    const isEmby = type === 'emby';
    return (
      <View
        style={[
          styles.badge,
          { backgroundColor: isEmby ? colors.successLight : colors.primaryLight },
        ]}
      >
        <Text style={[styles.badgeText, { color: isEmby ? colors.success : colors.primary }]}>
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
        <SafeAreaView style={styles.sheetContainer} edges={['bottom']}>
          {/* Apple Sheet Grabber */}
          <View style={styles.grabberContainer}>
            <View style={styles.grabber} />
          </View>

          {/* Header */}
          <View style={styles.header}>
            <View>
              <Text style={styles.title}>局域网发现</Text>
              <Text style={styles.subtitle}>
                {isScanning ? '扫描中...' : `发现 ${servers.length} 个服务`}
              </Text>
            </View>

            <TouchableOpacity
              style={styles.closeBtn}
              onPress={onClose}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <MaterialCommunityIcons name="close" size={18} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          {/* List or Loading */}
          {isScanning && servers.length === 0 ? (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={styles.loadingText}>搜索中...</Text>
            </View>
          ) : servers.length === 0 ? (
            <View style={styles.emptyContainer}>
              <MaterialCommunityIcons name="server-network-off" size={44} color={colors.textMuted} />
              <Text style={styles.emptyTitle}>未发现局域网服务器</Text>
              <Text style={styles.emptyDesc}>
                请确认手机与服务器在同一局域网，或手动输入地址
              </Text>
              <TouchableOpacity
                style={styles.rescanBtn}
                onPress={startScan}
                activeOpacity={0.8}
              >
                <MaterialCommunityIcons name="refresh" size={16} color="#FFFFFF" />
                <Text style={styles.rescanBtnText}>重新搜索</Text>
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
                <Text style={styles.footerRescanText}>重新搜索</Text>
              </TouchableOpacity>
            </View>
          )}
        </SafeAreaView>
      </View>
    </Modal>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'flex-end',
  },
  sheetContainer: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    maxHeight: '80%',
    minHeight: 380,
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
    backgroundColor: colors.border,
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
    backgroundColor: colors.surfaceSub,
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
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
    elevation: 2,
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
    borderColor: colors.border,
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
    fontSize: 11,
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
    borderTopColor: colors.border,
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
