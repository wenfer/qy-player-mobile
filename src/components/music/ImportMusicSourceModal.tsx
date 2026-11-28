import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import { SubsonicClient } from '../../services/music-source/subsonic-client';
import {
  fetchAndParseLxMusicSource,
  parseLxMusicSource,
} from '../../services/music-source/lx-music-source';
import { useMusicSourceStore } from '../../services/music-source/music-source-store';
import { useToast } from '../common/Toast';
import { ThemeColors, useAppTheme } from '../../theme';

interface ImportMusicSourceModalProps {
  visible: boolean;
  onClose: () => void;
}

type ImportTab = 'subsonic' | 'lx';

export const ImportMusicSourceModal: React.FC<ImportMusicSourceModalProps> = ({
  visible,
  onClose,
}) => {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { showSuccess, showError, showInfo } = useToast();
  const addSubsonicSource = useMusicSourceStore((s) => s.addSubsonicSource);
  const addLxSource = useMusicSourceStore((s) => s.addLxSource);

  const [tab, setTab] = useState<ImportTab>('subsonic');
  const [formError, setFormError] = useState<string | null>(null);
  const [prevVisible, setPrevVisible] = useState(visible);

  if (prevVisible !== visible) {
    setPrevVisible(visible);
    if (!visible) {
      setFormError(null);
    }
  }

  // Subsonic form state
  const [subName, setSubName] = useState('');
  const [subUrl, setSubUrl] = useState('');
  const [subUser, setSubUser] = useState('');
  const [subPassword, setSubPassword] = useState('');
  const [isSubSubmitting, setIsSubSubmitting] = useState(false);

  // LX Music form state
  const [lxMode, setLxMode] = useState<'url' | 'paste'>('url');
  const [lxUrl, setLxUrl] = useState('');
  const [lxRawContent, setLxRawContent] = useState('');
  const [lxCustomName, setLxCustomName] = useState('');
  const [isLxSubmitting, setIsLxSubmitting] = useState(false);

  const handleSaveSubsonic = async () => {
    setFormError(null);
    const cleanUrl = subUrl.trim().replace(/\/+$/, '');
    if (!cleanUrl || !/^https?:\/\//i.test(cleanUrl)) {
      const msg = '请输入有效的服务器地址（以 http:// 或 https:// 开头）';
      setFormError(msg);
      showError(msg);
      return;
    }
    if (!subUser.trim()) {
      const msg = '请输入用户名';
      setFormError(msg);
      showError(msg);
      return;
    }

    setIsSubSubmitting(true);
    showInfo('正在连接 Subsonic 服务...');
    try {
      const client = new SubsonicClient({
        id: 'test',
        url: cleanUrl,
        username: subUser.trim(),
        password: subPassword,
      });
      await client.ping();

      addSubsonicSource({
        name: subName.trim() || cleanUrl.replace(/^https?:\/\//i, ''),
        url: cleanUrl,
        username: subUser.trim(),
        password: subPassword,
      });
      showSuccess('已导入 Subsonic 音乐源');
      setSubName('');
      setSubUrl('');
      setSubUser('');
      setSubPassword('');
      onClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '连接验证失败';
      const formatted = `连接失败: ${msg}`;
      setFormError(formatted);
      showError(formatted);
    } finally {
      setIsSubSubmitting(false);
    }
  };

  const handleImportLxFromUrlOrPaste = async () => {
    setFormError(null);
    setIsLxSubmitting(true);
    try {
      const parsed =
        lxMode === 'url'
          ? await fetchAndParseLxMusicSource(lxUrl)
          : parseLxMusicSource(lxRawContent);

      addLxSource({
        name: lxCustomName.trim() || parsed.name,
        version: parsed.version,
        author: parsed.author,
        description: parsed.description,
        supportedPlatforms: parsed.supportedPlatforms,
        apiEndpoint: parsed.apiEndpoint,
        rawScript: parsed.rawScript,
        scriptUrl: parsed.scriptUrl,
      });
      showSuccess(`已导入洛雪源「${lxCustomName.trim() || parsed.name}」`);
      setLxUrl('');
      setLxRawContent('');
      setLxCustomName('');
      onClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '解析失败';
      setFormError(msg);
      showError(msg);
    } finally {
      setIsLxSubmitting(false);
    }
  };

  const handlePickLxFile = async () => {
    setFormError(null);
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['application/javascript', 'text/javascript', 'application/json', 'text/plain', '*/*'],
        copyToCacheDirectory: true,
      });
      if (result.canceled || !result.assets || result.assets.length === 0) return;
      const asset = result.assets[0];
      const file = new FileSystem.File(asset.uri);
      const content = await file.text();
      const parsed = parseLxMusicSource(content);
      addLxSource({
        name: lxCustomName.trim() || parsed.name || asset.name.replace(/\.(js|json)$/i, ''),
        version: parsed.version,
        author: parsed.author,
        description: parsed.description,
        supportedPlatforms: parsed.supportedPlatforms,
        apiEndpoint: parsed.apiEndpoint,
        rawScript: parsed.rawScript,
      });
      showSuccess(`已从文件导入「${lxCustomName.trim() || parsed.name}」`);
      setLxCustomName('');
      onClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '文件导入失败';
      setFormError(msg);
      showError(msg);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={onClose} />
        <SafeAreaView style={styles.sheetContainer} edges={['bottom']}>
          <View style={styles.grabberContainer}>
            <View style={styles.grabber} />
          </View>

          <View style={styles.header}>
            <Text style={styles.title}>导入音乐源</Text>
            <TouchableOpacity
              style={styles.closeBtn}
              onPress={onClose}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <MaterialCommunityIcons name="close" size={18} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <View style={styles.tabRow}>
            <TouchableOpacity
              style={[styles.tabBtn, tab === 'subsonic' && styles.tabBtnActive]}
              onPress={() => {
                setTab('subsonic');
                setFormError(null);
              }}
              activeOpacity={0.8}
            >
              <MaterialCommunityIcons
                name="server-network"
                size={16}
                color={tab === 'subsonic' ? colors.primary : colors.textSecondary}
              />
              <Text style={[styles.tabText, tab === 'subsonic' && styles.tabTextActive]}>
                Subsonic / Navidrome
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.tabBtn, tab === 'lx' && styles.tabBtnActive]}
              onPress={() => {
                setTab('lx');
                setFormError(null);
              }}
              activeOpacity={0.8}
            >
              <MaterialCommunityIcons
                name="script-text-outline"
                size={16}
                color={tab === 'lx' ? colors.primary : colors.textSecondary}
              />
              <Text style={[styles.tabText, tab === 'lx' && styles.tabTextActive]}>
                洛雪音乐源
              </Text>
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
            {formError ? (
              <View style={styles.inlineErrorBanner}>
                <MaterialCommunityIcons name="alert-circle" size={16} color="#EF4444" />
                <Text style={styles.inlineErrorText}>{formError}</Text>
              </View>
            ) : null}
            {tab === 'subsonic' ? (
              <View style={styles.formSection}>
                <Text style={styles.fieldLabel}>名称（可选）</Text>
                <TextInput
                  style={styles.input}
                  placeholder="例如：Navidrome 曲库"
                  placeholderTextColor={colors.textMuted}
                  value={subName}
                  onChangeText={setSubName}
                />

                <Text style={styles.fieldLabel}>服务器地址</Text>
                <TextInput
                  style={styles.input}
                  placeholder="https://music.example.com"
                  placeholderTextColor={colors.textMuted}
                  value={subUrl}
                  onChangeText={setSubUrl}
                  autoCapitalize="none"
                  keyboardType="url"
                />

                <Text style={styles.fieldLabel}>用户名</Text>
                <TextInput
                  style={styles.input}
                  placeholder="输入账号"
                  placeholderTextColor={colors.textMuted}
                  value={subUser}
                  onChangeText={setSubUser}
                  autoCapitalize="none"
                />

                <Text style={styles.fieldLabel}>密码</Text>
                <TextInput
                  style={styles.input}
                  placeholder="输入密码"
                  placeholderTextColor={colors.textMuted}
                  value={subPassword}
                  onChangeText={setSubPassword}
                  secureTextEntry
                />

                <TouchableOpacity
                  style={styles.submitBtn}
                  onPress={handleSaveSubsonic}
                  disabled={isSubSubmitting}
                  activeOpacity={0.8}
                >
                  {isSubSubmitting ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.submitBtnText}>测试并导入</Text>
                  )}
                </TouchableOpacity>
              </View>
            ) : (
              <View style={styles.formSection}>
                <View style={styles.modeSwitchRow}>
                  <TouchableOpacity
                    style={[styles.modeChip, lxMode === 'url' && styles.modeChipActive]}
                    onPress={() => setLxMode('url')}
                  >
                    <Text
                      style={[styles.modeChipText, lxMode === 'url' && styles.modeChipTextActive]}
                    >
                      在线链接导入
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.modeChip, lxMode === 'paste' && styles.modeChipActive]}
                    onPress={() => setLxMode('paste')}
                  >
                    <Text
                      style={[styles.modeChipText, lxMode === 'paste' && styles.modeChipTextActive]}
                    >
                      粘贴脚本 / JSON
                    </Text>
                  </TouchableOpacity>
                </View>

                <Text style={styles.fieldLabel}>显示名称（可选，默认读取源名称）</Text>
                <TextInput
                  style={styles.input}
                  placeholder="留空自动识别 @name"
                  placeholderTextColor={colors.textMuted}
                  value={lxCustomName}
                  onChangeText={setLxCustomName}
                />

                {lxMode === 'url' ? (
                  <>
                    <Text style={styles.fieldLabel}>洛雪源脚本链接 (.js / .json)</Text>
                    <TextInput
                      style={styles.input}
                      placeholder="https://example.com/lx-source.js"
                      placeholderTextColor={colors.textMuted}
                      value={lxUrl}
                      onChangeText={setLxUrl}
                      autoCapitalize="none"
                      keyboardType="url"
                    />
                  </>
                ) : (
                  <>
                    <Text style={styles.fieldLabel}>洛雪源脚本或 JSON 内容</Text>
                    <TextInput
                      style={[styles.input, styles.multilineInput]}
                      placeholder="粘贴 @name ... 的洛雪源脚本或 JSON 配置"
                      placeholderTextColor={colors.textMuted}
                      value={lxRawContent}
                      onChangeText={setLxRawContent}
                      multiline
                      textAlignVertical="top"
                    />
                  </>
                )}

                <View style={styles.lxActionRow}>
                  <TouchableOpacity
                    style={[styles.submitBtn, styles.lxPrimaryBtn]}
                    onPress={handleImportLxFromUrlOrPaste}
                    disabled={isLxSubmitting}
                    activeOpacity={0.8}
                  >
                    {isLxSubmitting ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Text style={styles.submitBtnText}>解析并导入</Text>
                    )}
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.fileBtn}
                    onPress={handlePickLxFile}
                    activeOpacity={0.8}
                  >
                    <MaterialCommunityIcons name="file-upload-outline" size={18} color={colors.primary} />
                    <Text style={styles.fileBtnText}>本地文件</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}
          </ScrollView>
        </SafeAreaView>
      </KeyboardAvoidingView>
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
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      maxHeight: '85%',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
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
      paddingTop: 8,
      paddingBottom: 12,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    title: {
      color: colors.textPrimary,
      fontSize: 18,
      fontWeight: '700',
    },
    closeBtn: {
      width: 30,
      height: 30,
      borderRadius: 15,
      backgroundColor: 'rgba(118, 118, 128, 0.12)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    tabRow: {
      flexDirection: 'row',
      marginHorizontal: 16,
      marginTop: 12,
      backgroundColor: colors.background,
      borderRadius: 10,
      padding: 4,
      gap: 4,
    },
    tabBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 9,
      borderRadius: 8,
      gap: 6,
    },
    tabBtnActive: {
      backgroundColor: colors.surface,
    },
    tabText: {
      color: colors.textSecondary,
      fontSize: 13,
      fontWeight: '600',
    },
    tabTextActive: {
      color: colors.primary,
    },
    body: {
      padding: 18,
    },
    formSection: {
      gap: 10,
    },
    fieldLabel: {
      color: colors.textSecondary,
      fontSize: 12,
      fontWeight: '600',
      marginTop: 2,
    },
    input: {
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 10,
      paddingHorizontal: 12,
      paddingVertical: 10,
      color: colors.textPrimary,
      fontSize: 14,
    },
    multilineInput: {
      minHeight: 110,
    },
    modeSwitchRow: {
      flexDirection: 'row',
      gap: 8,
    },
    modeChip: {
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 8,
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.border,
    },
    modeChipActive: {
      borderColor: colors.primary,
      backgroundColor: colors.primaryLight,
    },
    modeChipText: {
      color: colors.textSecondary,
      fontSize: 12.5,
      fontWeight: '600',
    },
    modeChipTextActive: {
      color: colors.primary,
    },
    lxActionRow: {
      flexDirection: 'row',
      gap: 10,
      marginTop: 8,
    },
    submitBtn: {
      backgroundColor: colors.primary,
      borderRadius: 10,
      paddingVertical: 12,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: 6,
    },
    lxPrimaryBtn: {
      flex: 1,
      marginTop: 0,
    },
    submitBtnText: {
      color: '#FFFFFF',
      fontSize: 14,
      fontWeight: '700',
    },
    fileBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 14,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.primary,
      backgroundColor: colors.primaryLight,
      gap: 6,
    },
    fileBtnText: {
      color: colors.primary,
      fontSize: 13,
      fontWeight: '600',
    },
    inlineErrorBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: 'rgba(239, 68, 68, 0.1)',
      borderWidth: 1,
      borderColor: 'rgba(239, 68, 68, 0.3)',
      borderRadius: 9,
      paddingHorizontal: 10,
      paddingVertical: 8,
      marginBottom: 12,
      gap: 8,
    },
    inlineErrorText: {
      color: '#EF4444',
      fontSize: 12,
      flex: 1,
    },
  });
