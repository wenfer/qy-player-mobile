import React, { useState } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { CustomSourceConfig, CustomSourceType } from '../../services/storage/types';
import { CustomSourceStorageService } from '../../services/storage/storage-service';
import { WebDavClient } from '../../services/webdav/webdav-client';
import { OpenListClient } from '../../services/openlist/openlist-client';
import { WebDavSourceProvider } from '../../services/media-source/providers/webdav-provider';
import { OpenListSourceProvider } from '../../services/media-source/providers/openlist-provider';
import { mediaSourceManager } from '../../services/media-source/media-source-manager';
import { useLicenseStore } from '../../stores/license-store';
import { ThemeColors, useAppTheme } from '../../theme';

interface AddCustomSourceModalProps {
  visible: boolean;
  onClose: () => void;
  onSuccess: (source: CustomSourceConfig) => void;
}

export const AddCustomSourceModal: React.FC<AddCustomSourceModalProps> = ({
  visible,
  onClose,
  onSuccess,
}) => {
  const { colors } = useAppTheme();
  const styles = React.useMemo(() => createStyles(colors), [colors]);
  const [sourceType, setSourceType] = useState<CustomSourceType>('webdav');
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [token, setToken] = useState('');
  const [basePath, setBasePath] = useState('/');
  const [isTesting, setIsTesting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const resetForm = () => {
    setName('');
    setUrl('');
    setUsername('');
    setPassword('');
    setToken('');
    setBasePath('/');
    setErrorMessage(null);
    setIsTesting(false);
  };

  const handleClose = () => {
    resetForm();
    onClose();
  };

  const handleTestAndSave = async () => {
    const trimmedUrl = url.trim();
    const trimmedName = name.trim();

    if (!trimmedUrl) {
      setErrorMessage('请输入服务器地址');
      return;
    }

    if (!trimmedUrl.startsWith('http://') && !trimmedUrl.startsWith('https://')) {
      setErrorMessage('服务器地址必须以 http:// 或 https:// 开头');
      return;
    }

    if (!useLicenseStore.getState().hasFeature('remote-mounts')) {
      onClose();
      setTimeout(() => useLicenseStore.getState().openModal('remote-mounts'), 150);
      return;
    }

    setIsTesting(true);
    setErrorMessage(null);

    const sourceId = `src_${Date.now()}`;
    const displayName = trimmedName || (sourceType === 'webdav' ? 'WebDAV 存储' : 'OpenList 聚合');

    try {
      if (sourceType === 'webdav') {
        const client = new WebDavClient({
          url: trimmedUrl,
          username: username.trim() || undefined,
          password: password || undefined,
        });

        // Test root PROPFIND directory listing
        await client.listDirectory('/');

        // Register provider
        const provider = new WebDavSourceProvider(sourceId, displayName, {
          url: trimmedUrl,
          username: username.trim() || undefined,
          password: password || undefined,
        });
        mediaSourceManager.registerProvider(provider);
      } else {
        const client = new OpenListClient({
          url: trimmedUrl,
          token: token.trim() || undefined,
        });

        // Test root directory listing
        await client.listFiles(basePath.trim() || '/');

        // Register provider
        const provider = new OpenListSourceProvider(sourceId, displayName, {
          url: trimmedUrl,
          token: token.trim() || undefined,
        });
        mediaSourceManager.registerProvider(provider);
      }

      const newConfig: CustomSourceConfig = {
        id: sourceId,
        name: displayName,
        type: sourceType,
        url: trimmedUrl,
        username: username.trim() || undefined,
        password: password || undefined,
        token: token.trim() || undefined,
        basePath: basePath.trim() || undefined,
        createdAt: Date.now(),
      };

      CustomSourceStorageService.addCustomSource(newConfig);
      setIsTesting(false);
      resetForm();
      onSuccess(newConfig);
      onClose();
    } catch (err: any) {
      setIsTesting(false);
      const msg = err?.message || '连接服务器失败，请检查地址、端口或认证信息';
      setErrorMessage(msg.length > 80 ? msg.slice(0, 80) + '...' : msg);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={handleClose}
    >
      <KeyboardAvoidingView
        style={styles.modalOverlay}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.modalCard}>
          {/* Header */}
          <View style={styles.headerRow}>
            <View style={styles.headerLeft}>
              <MaterialCommunityIcons
                name={sourceType === 'webdav' ? 'folder-network' : 'cloud-tags'}
                size={22}
                color={colors.primary}
              />
              <Text style={styles.modalTitle}>添加挂载媒体源</Text>
            </View>
            <TouchableOpacity
              onPress={handleClose}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <MaterialCommunityIcons name="close" size={20} color="#7a8296" />
            </TouchableOpacity>
          </View>

          {/* Type Toggle Pills */}
          <View style={styles.typeSelectorRow}>
            <TouchableOpacity
              style={[
                styles.typePill,
                sourceType === 'webdav' && styles.typePillActive,
              ]}
              onPress={() => {
                setSourceType('webdav');
                setErrorMessage(null);
              }}
              activeOpacity={0.8}
            >
              <MaterialCommunityIcons
                name="folder-network-outline"
                size={16}
                color={sourceType === 'webdav' ? colors.primary : colors.textSecondary}
              />
              <Text
                style={[
                  styles.typePillText,
                  sourceType === 'webdav' && styles.typePillTextActive,
                ]}
              >
                WebDAV
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.typePill,
                sourceType === 'openlist' && styles.typePillActive,
              ]}
              onPress={() => {
                setSourceType('openlist');
                setErrorMessage(null);
              }}
              activeOpacity={0.8}
            >
              <MaterialCommunityIcons
                name="cloud-outline"
                size={16}
                color={sourceType === 'openlist' ? colors.primary : colors.textSecondary}
              />
              <Text
                style={[
                  styles.typePillText,
                  sourceType === 'openlist' && styles.typePillTextActive,
                ]}
              >
                OpenList / AList
              </Text>
            </TouchableOpacity>
          </View>

          <ScrollView
            style={styles.formScroll}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {/* Name Input */}
            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>名称（可选）</Text>
              <TextInput
                style={styles.textInput}
                placeholder={sourceType === 'webdav' ? '例如: 家用 NAS WebDAV' : '例如: AList 聚合盘'}
                placeholderTextColor="#4b5563"
                value={name}
                onChangeText={setName}
                autoCorrect={false}
              />
            </View>

            {/* URL Input */}
            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>服务器地址 *</Text>
              <TextInput
                style={styles.textInput}
                placeholder={
                  sourceType === 'webdav'
                    ? 'http://192.168.1.100:5005/dav'
                    : 'http://192.168.1.50:5244'
                }
                placeholderTextColor="#4b5563"
                value={url}
                onChangeText={setUrl}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
              />
            </View>

            {/* WebDAV Auth Fields */}
            {sourceType === 'webdav' && (
              <>
                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>用户名（可选）</Text>
                  <TextInput
                    style={styles.textInput}
                    placeholder="WebDAV 用户名"
                    placeholderTextColor="#4b5563"
                    value={username}
                    onChangeText={setUsername}
                    autoCapitalize="none"
                    autoCorrect={false}
                  />
                </View>
                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>密码（可选）</Text>
                  <TextInput
                    style={styles.textInput}
                    placeholder="WebDAV 访问密码"
                    placeholderTextColor="#4b5563"
                    value={password}
                    onChangeText={setPassword}
                    secureTextEntry
                    autoCapitalize="none"
                    autoCorrect={false}
                  />
                </View>
              </>
            )}

            {/* OpenList Auth Fields */}
            {sourceType === 'openlist' && (
              <>
                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>Token（可选）</Text>
                  <TextInput
                    style={styles.textInput}
                    placeholder="alist-eyJhbGciOi..."
                    placeholderTextColor="#4b5563"
                    value={token}
                    onChangeText={setToken}
                    autoCapitalize="none"
                    autoCorrect={false}
                  />
                </View>
                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>根路径</Text>
                  <TextInput
                    style={styles.textInput}
                    placeholder="/"
                    placeholderTextColor="#4b5563"
                    value={basePath}
                    onChangeText={setBasePath}
                    autoCapitalize="none"
                    autoCorrect={false}
                  />
                </View>
              </>
            )}

            {/* Form validation error */}
            {errorMessage ? (
              <View style={styles.errorBanner}>
                <MaterialCommunityIcons name="alert-circle" size={16} color="#f87171" />
                <Text style={styles.errorBannerText}>{errorMessage}</Text>
              </View>
            ) : null}
          </ScrollView>

          {/* Action Buttons */}
          <View style={styles.actionsRow}>
            <TouchableOpacity
              style={styles.cancelButton}
              onPress={handleClose}
              activeOpacity={0.8}
              disabled={isTesting}
            >
              <Text style={styles.cancelButtonText}>取消</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.submitButton, isTesting && styles.submitButtonDisabled]}
              onPress={handleTestAndSave}
              activeOpacity={0.8}
              disabled={isTesting}
            >
              {isTesting ? (
                <>
                  <ActivityIndicator size="small" color="#FFFFFF" />
                  <Text style={styles.submitButtonText}>正在连接...</Text>
                </>
              ) : (
                <Text style={styles.submitButtonText}>连接</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 440,
    backgroundColor: colors.surface,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: 20,
    maxHeight: '85%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.12,
    shadowRadius: 20,
    elevation: 8,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  modalTitle: {
    color: colors.textPrimary,
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  typeSelectorRow: {
    flexDirection: 'row',
    backgroundColor: 'rgba(118, 118, 128, 0.12)',
    borderRadius: 9,
    padding: 2,
    marginBottom: 16,
  },
  typePill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: 7,
    gap: 6,
  },
  typePillActive: {
    backgroundColor: colors.surface,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.12,
    shadowRadius: 2.5,
    elevation: 2,
  },
  typePillText: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: '500',
  },
  typePillTextActive: {
    color: colors.textPrimary,
    fontWeight: '600',
  },
  formScroll: {
    maxHeight: 280,
  },
  inputGroup: {
    marginBottom: 14,
  },
  inputLabel: {
    color: colors.textPrimary,
    fontSize: 13,
    marginBottom: 6,
    fontWeight: '600',
  },
  textInput: {
    backgroundColor: colors.surfaceSub,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(0, 0, 0, 0.1)',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: colors.textPrimary,
    fontSize: 14,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECDD3',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginTop: 4,
    marginBottom: 10,
    gap: 8,
  },
  errorBannerText: {
    color: '#DC2626',
    fontSize: 12,
    flex: 1,
  },
  actionsRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 12,
    marginTop: 18,
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(0, 0, 0, 0.08)',
  },
  cancelButton: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: 'rgba(118, 118, 128, 0.08)',
  },
  cancelButtonText: {
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '500',
  },
  submitButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primary,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 10,
    gap: 8,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
    elevation: 2,
  },
  submitButtonDisabled: {
    opacity: 0.6,
  },
  submitButtonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
});
