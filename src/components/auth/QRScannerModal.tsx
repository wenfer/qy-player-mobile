import React, { useState } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  Alert,
  KeyboardAvoidingView,
  ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CameraView, useCameraPermissions, BarcodeScanningResult } from 'expo-camera';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { normalizeServerUrl } from '../../services/api/url-helper';

interface QRScannerModalProps {
  visible: boolean;
  onClose: () => void;
  onScanSuccess: (url: string) => void;
}

export const QRScannerModal: React.FC<QRScannerModalProps> = ({
  visible,
  onClose,
  onScanSuccess,
}) => {
  const [permission, requestPermission] = useCameraPermissions();
  const [torchEnabled, setTorchEnabled] = useState(false);
  const [hasScanned, setHasScanned] = useState(false);
  const [manualInput, setManualInput] = useState('');
  const [showManualFallback, setShowManualFallback] = useState(false);

  const handleClose = () => {
    setHasScanned(false);
    setTorchEnabled(false);
    setShowManualFallback(false);
    setManualInput('');
    onClose();
  };

  const handleBarcodeScanned = (result: BarcodeScanningResult) => {
    if (hasScanned) return;
    const rawData = result.data;
    if (!rawData) return;

    setHasScanned(true);

    try {
      // 1. Try if data is JSON config like {"url": "http://..."}
      let targetUrl = rawData;
      if (rawData.trim().startsWith('{')) {
        try {
          const parsed = JSON.parse(rawData);
          if (parsed.url || parsed.serverUrl || parsed.address) {
            targetUrl = parsed.url || parsed.serverUrl || parsed.address;
          }
        } catch {
          // not JSON, use raw
        }
      }

      const normalized = normalizeServerUrl(targetUrl);
      onScanSuccess(normalized);
      handleClose();
    } catch {
      Alert.alert('识别失败', '二维码内容不是有效的服务器地址');
      setHasScanned(false);
    }
  };

  const handleManualSubmit = () => {
    if (!manualInput.trim()) return;
    const normalized = normalizeServerUrl(manualInput);
    onScanSuccess(normalized);
    handleClose();
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={handleClose}
    >
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
        {/* Top Header Bar */}
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.headerButton}
            onPress={handleClose}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            accessibilityLabel="关闭扫码"
          >
            <MaterialCommunityIcons name="close" size={20} color="#eef0f5" />
          </TouchableOpacity>

          <Text style={styles.headerTitle}>扫码连接</Text>

          <TouchableOpacity
            style={[styles.headerButton, torchEnabled && styles.headerButtonActive]}
            onPress={() => setTorchEnabled((prev) => !prev)}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            accessibilityLabel={torchEnabled ? '关闭闪光灯' : '打开闪光灯'}
          >
            <MaterialCommunityIcons
              name={torchEnabled ? 'flashlight' : 'flashlight-off'}
              size={20}
              color={torchEnabled ? '#eef0f5' : '#8a90a0'}
            />
          </TouchableOpacity>
        </View>

        {/* Camera or Fallback View */}
        {!permission?.granted ? (
          <View style={styles.permissionContainer}>
            <MaterialCommunityIcons name="camera-off" size={48} color="#6B7280" />
            <Text style={styles.permissionTitle}>需要相机访问权限</Text>
            <Text style={styles.permissionSubtitle}>
              需要相机权限以扫描服务器二维码
            </Text>
            <TouchableOpacity
              style={styles.permissionButton}
              onPress={requestPermission}
              activeOpacity={0.8}
            >
              <Text style={styles.permissionButtonText}>授权相机</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.manualSwitchButton}
              onPress={() => setShowManualFallback(true)}
            >
              <Text style={styles.manualSwitchText}>手动粘贴/输入二维码内容</Text>
            </TouchableOpacity>
          </View>
        ) : showManualFallback ? (
          <KeyboardAvoidingView style={styles.fallbackKeyboardView} behavior="padding">
            <ScrollView
              contentContainerStyle={styles.fallbackContainer}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              <Text style={styles.fallbackTitle}>粘贴或输入二维码内容</Text>
              <TextInput
                style={styles.fallbackInput}
                placeholder="例如: http://192.168.1.100:8096"
                placeholderTextColor="#6B7280"
                value={manualInput}
                onChangeText={setManualInput}
                autoCapitalize="none"
                autoCorrect={false}
              />
              <TouchableOpacity
                style={styles.primaryButton}
                onPress={handleManualSubmit}
                activeOpacity={0.8}
              >
                <Text style={styles.primaryButtonText}>使用该地址</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.secondaryButton}
                onPress={() => setShowManualFallback(false)}
              >
                <Text style={styles.secondaryButtonText}>返回相机扫描</Text>
              </TouchableOpacity>
            </ScrollView>
          </KeyboardAvoidingView>
        ) : (
          <View style={styles.cameraWrapper}>
            <CameraView
              style={StyleSheet.absoluteFill}
              facing="back"
              enableTorch={torchEnabled}
              barcodeScannerSettings={{
                barcodeTypes: ['qr'],
              }}
              onBarcodeScanned={hasScanned ? undefined : handleBarcodeScanned}
            />

            {/* Viewfinder Overlay with 4 Corners */}
            <View style={styles.overlay}>
              <View style={styles.viewfinder}>
                {/* 4 Corner Accents */}
                <View style={[styles.corner, styles.cornerTL]} />
                <View style={[styles.corner, styles.cornerTR]} />
                <View style={[styles.corner, styles.cornerBL]} />
                <View style={[styles.corner, styles.cornerBR]} />
              </View>

              <Text style={styles.tipText}>对准二维码即可自动扫描</Text>
            </View>

            {/* Bottom Actions */}
            <View style={styles.bottomBar}>
              <TouchableOpacity
                style={styles.bottomActionBtn}
                onPress={() => setShowManualFallback(true)}
              >
                <MaterialCommunityIcons name="keyboard-outline" size={16} color="#8a90a0" />
                <Text style={styles.bottomActionText}>手动输入地址</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      </SafeAreaView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#07080d',
  },
  header: {
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    backgroundColor: '#07080d',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(238, 240, 245, 0.08)',
  },
  headerTitle: {
    color: '#eef0f5',
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  headerButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#161922',
    borderWidth: 1,
    borderColor: 'rgba(238, 240, 245, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerButtonActive: {
    backgroundColor: '#202636',
    borderColor: 'rgba(238, 240, 245, 0.2)',
  },
  cameraWrapper: {
    flex: 1,
    position: 'relative',
  },
  overlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(7, 8, 13, 0.55)',
  },
  viewfinder: {
    width: 240,
    height: 240,
    position: 'relative',
    backgroundColor: 'transparent',
  },
  corner: {
    position: 'absolute',
    width: 24,
    height: 24,
    borderColor: '#eef0f5',
  },
  cornerTL: {
    top: 0,
    left: 0,
    borderTopWidth: 2.5,
    borderLeftWidth: 2.5,
    borderTopLeftRadius: 2,
  },
  cornerTR: {
    top: 0,
    right: 0,
    borderTopWidth: 2.5,
    borderRightWidth: 2.5,
    borderTopRightRadius: 2,
  },
  cornerBL: {
    bottom: 0,
    left: 0,
    borderBottomWidth: 2.5,
    borderLeftWidth: 2.5,
    borderBottomLeftRadius: 2,
  },
  cornerBR: {
    bottom: 0,
    right: 0,
    borderBottomWidth: 2.5,
    borderRightWidth: 2.5,
    borderBottomRightRadius: 2,
  },
  tipText: {
    color: '#c5c9d3',
    fontSize: 12,
    marginTop: 24,
    backgroundColor: 'rgba(17, 20, 28, 0.85)',
    borderWidth: 1,
    borderColor: 'rgba(238, 240, 245, 0.08)',
    paddingHorizontal: 14,
    paddingVertical: 5,
    borderRadius: 12,
  },
  bottomBar: {
    position: 'absolute',
    bottom: 30,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  bottomActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#161922',
    paddingVertical: 9,
    paddingHorizontal: 16,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(238, 240, 245, 0.08)',
  },
  bottomActionText: {
    color: '#c5c9d3',
    fontSize: 13,
    marginLeft: 6,
  },
  permissionContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  permissionTitle: {
    color: '#eef0f5',
    fontSize: 17,
    fontWeight: '600',
    marginTop: 16,
  },
  permissionSubtitle: {
    color: '#8a90a0',
    fontSize: 13,
    textAlign: 'center',
    marginTop: 8,
    marginBottom: 24,
    lineHeight: 19,
  },
  permissionButton: {
    backgroundColor: '#2563EB',
    paddingVertical: 11,
    paddingHorizontal: 28,
    borderRadius: 10,
  },
  permissionButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
  manualSwitchButton: {
    marginTop: 18,
    padding: 8,
  },
  manualSwitchText: {
    color: '#8a90a0',
    fontSize: 13,
  },
  fallbackKeyboardView: {
    flex: 1,
  },
  fallbackContainer: {
    flexGrow: 1,
    padding: 24,
    justifyContent: 'center',
  },
  fallbackTitle: {
    color: '#eef0f5',
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 16,
  },
  fallbackInput: {
    backgroundColor: '#11141c',
    borderColor: 'rgba(238, 240, 245, 0.12)',
    borderWidth: 1,
    borderRadius: 10,
    color: '#eef0f5',
    padding: 12,
    fontSize: 14,
    marginBottom: 16,
  },
  primaryButton: {
    backgroundColor: '#2563EB',
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
    marginBottom: 12,
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
  secondaryButton: {
    alignItems: 'center',
    paddingVertical: 10,
  },
  secondaryButtonText: {
    color: '#8a90a0',
    fontSize: 13,
  },
});
