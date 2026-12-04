import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  Platform,
  Share,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useToast } from '../common/Toast';
import { useAppTheme } from '../../theme';

interface CastModalProps {
  visible: boolean;
  mediaTitle: string;
  streamUrl: string;
  onClose: () => void;
}

export const CastModal: React.FC<CastModalProps> = ({
  visible,
  mediaTitle,
  streamUrl,
  onClose,
}) => {
  const { colors } = useAppTheme();
  const { showError } = useToast();

  const handleShareStreamUrl = async () => {
    if (!streamUrl) return;
    try {
      await Share.share({
        title: mediaTitle || '投屏直链',
        message: streamUrl,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '分享失败';
      showError(msg);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <TouchableOpacity
          style={StyleSheet.absoluteFill}
          activeOpacity={1}
          onPress={onClose}
        />

        <View style={styles.content}>
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <MaterialCommunityIcons name="share-variant-outline" size={22} color={colors.primary} />
              <Text style={styles.title}>分享直链与投屏</Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <MaterialCommunityIcons name="close" size={20} color="#9CA3AF" />
            </TouchableOpacity>
          </View>

          <Text style={styles.mediaTitleText} numberOfLines={1}>
            {mediaTitle || '当前影片'}
          </Text>

          {/* AirPlay Section (iOS only) */}
          {Platform.OS === 'ios' && (
            <View style={styles.sectionCard}>
              <View style={styles.sectionIconBox}>
                <MaterialCommunityIcons name="apple" size={20} color="#F3F4F6" />
              </View>
              <View style={styles.sectionInfo}>
                <Text style={styles.sectionTitle}>AirPlay 隔空播放</Text>
                <Text style={styles.sectionDesc}>
                  下滑控制中心点击隔空播放图标即可投屏
                </Text>
              </View>
            </View>
          )}

          {/* Stream URL Share Section */}
          <View style={styles.sectionCard}>
            <View style={styles.sectionIconBox}>
              <MaterialCommunityIcons name="television-play" size={20} color="#60A5FA" />
            </View>
            <View style={styles.sectionInfo}>
              <Text style={styles.sectionTitle}>分享播放直链</Text>
              <Text style={styles.sectionDesc}>
                发送直链至电视盒子、Kodi、VLC 或其他外部播放器播放
              </Text>

              {streamUrl ? (
                <TouchableOpacity
                  style={[styles.copyBtn, { backgroundColor: colors.primary }]}
                  onPress={handleShareStreamUrl}
                  activeOpacity={0.8}
                >
                  <MaterialCommunityIcons name="share-variant" size={14} color="#FFFFFF" />
                  <Text style={styles.copyBtnText}>分享 / 复制流地址</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          </View>

          {/* WiFi Notice */}
          <View style={styles.wifiNotice}>
            <MaterialCommunityIcons name="wifi" size={16} color="#9CA3AF" />
            <Text style={styles.wifiNoticeText}>
              请确保设备处于同一局域网 Wi-Fi 下
            </Text>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  content: {
    width: '100%',
    maxWidth: 460,
    backgroundColor: '#131722',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    padding: 18,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.5,
    shadowRadius: 16,
    elevation: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    color: '#F3F4F6',
    fontSize: 16,
    fontWeight: '700',
  },
  closeBtn: {
    padding: 4,
  },
  mediaTitleText: {
    color: '#9CA3AF',
    fontSize: 12,
    marginBottom: 14,
  },
  sectionCard: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderRadius: 12,
    padding: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
  },
  sectionIconBox: {
    width: 36,
    height: 36,
    borderRadius: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  sectionInfo: {
    flex: 1,
  },
  sectionTitle: {
    color: '#F3F4F6',
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 3,
  },
  sectionDesc: {
    color: '#9CA3AF',
    fontSize: 11,
    lineHeight: 16,
  },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 8,
    marginTop: 10,
    gap: 6,
    alignSelf: 'flex-start',
  },
  copyBtnText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  wifiNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
    borderRadius: 8,
    padding: 10,
    marginTop: 4,
    gap: 8,
  },
  wifiNoticeText: {
    color: '#9CA3AF',
    fontSize: 11,
    flex: 1,
  },
});
