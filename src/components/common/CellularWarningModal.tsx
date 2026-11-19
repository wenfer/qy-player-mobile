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
            <MaterialCommunityIcons name="signal-cellular-3" size={24} color="#f59e0b" />
          </View>

          <Text style={styles.title}>蜂窝流量播放提醒</Text>
          <Text style={styles.message}>
            当前处于移动数据网络，继续播放将消耗移动流量。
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
    backgroundColor: 'rgba(5, 6, 9, 0.78)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 320,
    backgroundColor: '#11141c',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(238, 240, 245, 0.08)',
    padding: 22,
    alignItems: 'center',
  },
  iconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(245, 158, 11, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  title: {
    color: '#eef0f5',
    fontSize: 17,
    fontWeight: '600',
    textAlign: 'center',
    marginBottom: 6,
    letterSpacing: -0.2,
  },
  message: {
    color: '#8a90a0',
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    marginBottom: 18,
  },
  actionsColumn: {
    width: '100%',
    gap: 8,
  },
  confirmBtn: {
    backgroundColor: '#eef0f5',
    borderRadius: 10,
    paddingVertical: 11,
    alignItems: 'center',
  },
  confirmBtnText: {
    color: '#0b0d14',
    fontSize: 14,
    fontWeight: '600',
  },
  secondaryBtn: {
    backgroundColor: '#161922',
    borderRadius: 10,
    paddingVertical: 11,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(238, 240, 245, 0.08)',
  },
  secondaryBtnText: {
    color: '#c5c9d3',
    fontSize: 13,
    fontWeight: '500',
  },
  cancelBtn: {
    paddingVertical: 8,
    alignItems: 'center',
  },
  cancelBtnText: {
    color: '#5e6573',
    fontSize: 13,
  },
});
