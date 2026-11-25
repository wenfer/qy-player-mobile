import React, { useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import {
  getAvailableExternalPlayers,
  launchExternalPlayer,
  shareExternalStreamUrl,
  ExternalPlayerApp,
} from '../../services/playback/external-player-helper';
import { useToast } from '../common/Toast';
import { colors } from '../../theme';

export interface ExternalPlayerModalProps {
  visible: boolean;
  mediaTitle: string;
  streamUrl: string;
  onClose: () => void;
}

export const ExternalPlayerModal: React.FC<ExternalPlayerModalProps> = ({
  visible,
  mediaTitle,
  streamUrl,
  onClose,
}) => {
  const { showSuccess, showInfo, showError } = useToast();
  const [launchingId, setLaunchingId] = useState<string | null>(null);

  const availablePlayers = useMemo(() => getAvailableExternalPlayers(), []);

  const handleLaunch = async (app: ExternalPlayerApp) => {
    if (!streamUrl) {
      showError('暂无可用的直链播放地址');
      return;
    }
    setLaunchingId(app.id);
    try {
      const res = await launchExternalPlayer(app.id, {
        streamUrl,
        title: mediaTitle,
      });
      if (res.launched) {
        showSuccess(`正在调起 ${app.name} 播放...`);
        onClose();
      } else if (res.reason === 'not_installed') {
        showInfo(`未检测到 ${app.name}，您可通过下方「分享/导出直链」手动打开`);
      } else {
        showError(`调起 ${app.name} 失败，请尝试导出直链`);
      }
    } finally {
      setLaunchingId(null);
    }
  };

  const handleShareStream = async () => {
    const ok = await shareExternalStreamUrl({ streamUrl, title: mediaTitle });
    if (ok) {
      showSuccess('已唤起系统分享 / 复制直链面板');
    } else {
      showError('导出直链失败');
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <TouchableOpacity
          style={StyleSheet.absoluteFill}
          activeOpacity={1}
          onPress={onClose}
        />

        <SafeAreaView style={styles.sheetContainer} edges={['bottom']}>
          <View style={styles.handleBar} />

          {/* Header */}
          <View style={styles.headerRow}>
            <View style={styles.headerTitleCol}>
              <View style={styles.titleLine}>
                <MaterialCommunityIcons name="open-in-app" size={20} color="#60A5FA" />
                <Text style={styles.headerTitle}>外部播放器</Text>
              </View>
              <Text style={styles.mediaTitleSub} numberOfLines={1}>
                {mediaTitle || '当前视频流'}
              </Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              style={styles.closeBtn}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <MaterialCommunityIcons name="close" size={20} color="#9CA3AF" />
            </TouchableOpacity>
          </View>

          {/* Players List */}
          <ScrollView
            style={styles.listScroll}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
          >
            {availablePlayers.map((app) => {
              const isBusy = launchingId === app.id;
              return (
                <TouchableOpacity
                  key={app.id}
                  style={styles.playerCard}
                  onPress={() => handleLaunch(app)}
                  disabled={Boolean(launchingId)}
                  activeOpacity={0.75}
                >
                  <View
                    style={[
                      styles.iconTile,
                      { backgroundColor: `${app.accentColor}20` },
                    ]}
                  >
                    <MaterialCommunityIcons
                      name={app.iconName as any}
                      size={22}
                      color={app.accentColor}
                    />
                  </View>

                  <View style={styles.playerInfoCol}>
                    <Text style={styles.playerName}>{app.name}</Text>
                    <Text style={styles.playerSub} numberOfLines={1}>
                      {app.subtitle}
                    </Text>
                  </View>

                  {isBusy ? (
                    <ActivityIndicator size="small" color={colors.primary} />
                  ) : (
                    <MaterialCommunityIcons
                      name="chevron-right"
                      size={20}
                      color="#6B7280"
                    />
                  )}
                </TouchableOpacity>
              );
            })}

            {/* Stream URL Export / Share Utility */}
            <View style={styles.exportCard}>
              <View style={styles.exportInfoRow}>
                <MaterialCommunityIcons name="link-variant" size={16} color="#93C5FD" />
                <Text style={styles.exportUrlPreview} numberOfLines={1}>
                  {streamUrl || '暂无有效流地址'}
                </Text>
              </View>
              <TouchableOpacity
                style={styles.exportBtn}
                onPress={handleShareStream}
                activeOpacity={0.8}
              >
                <MaterialCommunityIcons name="export-variant" size={16} color="#FFFFFF" />
                <Text style={styles.exportBtnText}>复制或分享流地址</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </SafeAreaView>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.62)',
    justifyContent: 'flex-end',
  },
  sheetContainer: {
    backgroundColor: '#111827',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingTop: 10,
    maxHeight: '78%',
    borderTopWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
  },
  handleBar: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    alignSelf: 'center',
    marginBottom: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.08)',
  },
  headerTitleCol: {
    flex: 1,
    marginRight: 12,
  },
  titleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 3,
  },
  headerTitle: {
    color: '#F9FAFB',
    fontSize: 17,
    fontWeight: '700',
  },
  mediaTitleSub: {
    color: '#9CA3AF',
    fontSize: 12,
  },
  closeBtn: {
    padding: 4,
  },
  listScroll: {
    maxHeight: 440,
  },
  listContent: {
    padding: 16,
    gap: 10,
  },
  playerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
  },
  iconTile: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  playerInfoCol: {
    flex: 1,
  },
  playerName: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
    marginBottom: 2,
  },
  playerSub: {
    color: '#9CA3AF',
    fontSize: 11.5,
  },
  exportCard: {
    marginTop: 6,
    backgroundColor: 'rgba(59, 130, 246, 0.08)',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(59, 130, 246, 0.25)',
    gap: 10,
  },
  exportInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  exportUrlPreview: {
    flex: 1,
    color: '#93C5FD',
    fontSize: 11,
  },
  exportBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  exportBtnText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '600',
  },
});
