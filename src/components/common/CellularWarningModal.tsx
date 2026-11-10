import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Modal,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { networkService } from '../../services/network/network-service';

export interface CellularWarningModalProps {
  visible: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const CellularWarningModal: React.FC<CellularWarningModalProps> = ({
  visible,
  onConfirm,
  onCancel,
}) => {
  if (!visible) return null;

  const handleAllowOnce = () => {
    networkService.allowCellularForSession();
    onConfirm();
  };

  const handleNeverRemind = () => {
    networkService.setWarnOnCellular(false);
    networkService.allowCellularForSession();
    onConfirm();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onCancel}
    >
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.iconCircle}>
            <MaterialCommunityIcons name="signal-cellular-3" size={32} color="#F59E0B" />
          </View>

          <Text style={styles.title}>移动蜂窝流量播放提醒</Text>
          <Text style={styles.message}>
            您当前处于蜂窝移动数据网络，继续播放视频预计消耗数百兆至数 GB 流量。
          </Text>

          <View style={styles.actionsColumn}>
            <TouchableOpacity
              style={styles.confirmBtn}
              onPress={handleAllowOnce}
              activeOpacity={0.8}
            >
              <Text style={styles.confirmBtnText}>本次允许播放</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.secondaryBtn}
              onPress={handleNeverRemind}
              activeOpacity={0.8}
            >
              <Text style={styles.secondaryBtnText}>不再提醒（永久允许）</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.cancelBtn}
              onPress={onCancel}
              activeOpacity={0.8}
            >
              <Text style={styles.cancelBtnText}>取消播放</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: '#151A22',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#263449',
    padding: 24,
    alignItems: 'center',
  },
  iconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: 'rgba(245, 158, 11, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  title: {
    color: '#F9FAFB',
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 8,
  },
  message: {
    color: '#9CA3AF',
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 20,
  },
  actionsColumn: {
    width: '100%',
    gap: 10,
  },
  confirmBtn: {
    backgroundColor: '#3B82F6',
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  confirmBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
  },
  secondaryBtn: {
    backgroundColor: '#1E293B',
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#374151',
  },
  secondaryBtnText: {
    color: '#D1D5DB',
    fontSize: 14,
    fontWeight: '500',
  },
  cancelBtn: {
    paddingVertical: 10,
    alignItems: 'center',
  },
  cancelBtnText: {
    color: '#6B7280',
    fontSize: 14,
  },
});
