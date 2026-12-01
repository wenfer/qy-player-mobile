import React, { useState, useEffect, useMemo } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  TextInput,
  ActivityIndicator,
  Alert,
  Switch,
  Platform,
  KeyboardAvoidingView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useAuthStore } from '../../stores/auth-store';
import { FREE_MAX_SERVERS } from '../../services/license';
import { useLicenseStore } from '../../stores/license-store';
import { CustomSourceStorageService } from '../../services/storage/storage-service';
import { useCustomSources } from '../../services/storage/use-custom-sources';
import { CustomSourceConfig, ServerConfig, ServerType, CustomSourceType } from '../../services/storage/types';
import { mediaSourceManager } from '../../services/media-source/media-source-manager';
import { WebDavSourceProvider } from '../../services/media-source/providers/webdav-provider';
import { OpenListSourceProvider } from '../../services/media-source/providers/openlist-provider';
import { WebDavClient } from '../../services/webdav/webdav-client';
import { OpenListClient } from '../../services/openlist/openlist-client';
import { pan115Client } from '../../services/pan115/pan115-client';
import { usePan115Store } from '../../stores/pan115-store';
import { Pan115LoginModal } from '../pan115/Pan115LoginModal';
import { useNfoSettingsStore } from '../../services/storage/nfo-settings';
import { maskIpAddress, normalizeServerUrl } from '../../services/api/url-helper';
import { useToast } from '../common/Toast';
import { ThemeColors, useAppTheme } from '../../theme';

interface UnifiedSourceManagerModalProps {
  visible: boolean;
  onClose: () => void;
  initialTab?: 'sources' | 'add' | 'nfo';
  initialAddType?: 'emby' | 'pan115' | 'webdav' | 'openlist';
  initialEditCustomSourceId?: string | null;
}

export const UnifiedSourceManagerModal: React.FC<UnifiedSourceManagerModalProps> = ({
  visible,
  onClose,
  initialTab = 'sources',
  initialAddType = 'emby',
  initialEditCustomSourceId = null,
}) => {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { showSuccess, showError, showInfo } = useToast();
  const { servers, activeServerId, switchServer, removeServer, login, updateServer } = useAuthStore();
  const {
    enableNfoScraping,
    preferNfoPoster,
    setEnableNfoScraping,
    setPreferNfoPoster,
  } = useNfoSettingsStore();

  const [userTab, setUserTab] = useState<'sources' | 'add' | 'nfo' | null>(null);
  const [userAddType, setUserAddType] = useState<'emby' | 'pan115' | 'webdav' | 'openlist' | null>(null);
  const [prevVisible, setPrevVisible] = useState(visible);

  const activeTab = userTab ?? initialTab;
  const setActiveTab = (tab: 'sources' | 'add' | 'nfo') => setUserTab(tab);

  const addType = userAddType ?? initialAddType;
  const setAddType = (t: 'emby' | 'pan115' | 'webdav' | 'openlist') => setUserAddType(t);

  // Custom Mount Sources state
  const customSources = useCustomSources();

  // 115 State
  const [is115LoggedIn, setIs115LoggedIn] = useState(false);
  const [cookie115, setCookie115] = useState('');
  const [is115Loading, setIs115Loading] = useState(false);
  const [showPan115LoginModal, setShowPan115LoginModal] = useState(false);
  const { loginWithCookies } = usePan115Store();

  // Emby / Jellyfin Form State
  const [embyName, setEmbyName] = useState('');
  const [embyUrl, setEmbyUrl] = useState('');
  const [embyUser, setEmbyUser] = useState('');
  const [embyPass, setEmbyPass] = useState('');
  const [embyType, setEmbyType] = useState<ServerType | 'auto'>('auto');
  const [isEmbySubmitting, setIsEmbySubmitting] = useState(false);

  // WebDAV / OpenList Form State
  const [mountName, setMountName] = useState('');
  const [mountUrl, setMountUrl] = useState('');
  const [mountUser, setMountUser] = useState('');
  const [mountPass, setMountPass] = useState('');
  const [mountToken, setMountToken] = useState('');
  const [mountPath, setMountPath] = useState('/');
  const [isMountSubmitting, setIsMountSubmitting] = useState(false);

  // Editing State & Inline Form Error
  const [editingServerId, setEditingServerId] = useState<string | null>(null);
  const [editingCustomSourceId, setEditingCustomSourceId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const resetEditAndForms = () => {
    setEditingServerId(null);
    setEditingCustomSourceId(null);
    setFormError(null);
    setEmbyName('');
    setEmbyUrl('');
    setEmbyUser('');
    setEmbyPass('');
    setEmbyType('auto');
    setMountName('');
    setMountUrl('');
    setMountUser('');
    setMountPass('');
    setMountToken('');
    setMountPath('/');
  };

  if (prevVisible !== visible) {
    setPrevVisible(visible);
    if (visible) {
      const targetEdit = initialEditCustomSourceId
        ? customSources.find((s) => s.id === initialEditCustomSourceId)
        : undefined;
      if (targetEdit) {
        setEditingServerId(null);
        setEditingCustomSourceId(targetEdit.id);
        setFormError(null);
        setMountName(targetEdit.name);
        setMountUrl(targetEdit.url);
        setMountPath(targetEdit.basePath || '/');
        setMountUser(targetEdit.username || '');
        setMountPass(targetEdit.password || '');
        setMountToken(targetEdit.token || '');
        setUserAddType(targetEdit.type);
        setUserTab('add');
      } else {
        setUserTab(null);
        setUserAddType(null);
      }
    } else {
      resetEditAndForms();
    }
  }

  useEffect(() => {
    if (visible) {
      pan115Client.checkLoginStatus().then(setIs115LoggedIn).catch(() => {});
    }
  }, [visible]);

  // Switch Emby Server
  const handleSwitchServer = async (server: ServerConfig) => {
    if (server.id === activeServerId) {
      onClose();
      return;
    }
    await switchServer(server.id);
    showSuccess(`已切换到服务器「${server.name}」`);
    onClose();
  };

  // Remove Emby Server
  const handleRemoveServer = (server: ServerConfig) => {
    Alert.alert(
      '移除服务器',
      `确定要移除服务器「${server.name}」吗？`,
      [
        { text: '取消', style: 'cancel' },
        {
          text: '移除',
          style: 'destructive',
          onPress: () => {
            removeServer(server.id);
            showSuccess('已移除服务器');
          },
        },
      ]
    );
  };

  // Remove Custom Source
  const handleRemoveCustomSource = (source: CustomSourceConfig) => {
    Alert.alert(
      '移除挂载源',
      `确定要移除挂载源「${source.name}」吗？`,
      [
        { text: '取消', style: 'cancel' },
        {
          text: '移除',
          style: 'destructive',
          onPress: () => {
            mediaSourceManager.unregisterProvider(source.id);
            CustomSourceStorageService.removeCustomSource(source.id);
            showSuccess(`已移除挂载源「${source.name}」`);
          },
        },
      ]
    );
  };

  const handleStartEditServer = (server: ServerConfig) => {
    setEditingCustomSourceId(null);
    setEditingServerId(server.id);
    setFormError(null);
    setEmbyName(server.name);
    setEmbyUrl(server.url);
    setEmbyUser(server.username);
    setEmbyPass('');
    setEmbyType(server.serverType);
    setAddType('emby');
    setActiveTab('add');
  };

  const handleStartEditCustomSource = (source: CustomSourceConfig) => {
    setEditingServerId(null);
    setEditingCustomSourceId(source.id);
    setFormError(null);
    setMountName(source.name);
    setMountUrl(source.url);
    setMountPath(source.basePath || '/');
    setMountUser(source.username || '');
    setMountPass(source.password || '');
    setMountToken(source.token || '');
    setAddType(source.type);
    setActiveTab('add');
  };

  const isEditing = Boolean(editingServerId || editingCustomSourceId);
  const editingDisplayName = editingServerId
    ? servers.find((s) => s.id === editingServerId)?.name || '服务器'
    : editingCustomSourceId
    ? customSources.find((s) => s.id === editingCustomSourceId)?.name || '挂载源'
    : '';

  // Add or Update Emby / Jellyfin Server
  const handleAddEmbyServer = async () => {
    setFormError(null);
    if (!embyUrl.trim()) {
      const msg = '请输入服务器地址';
      setFormError(msg);
      showError(msg);
      return;
    }
    if (!embyUser.trim()) {
      const msg = '请输入用户名';
      setFormError(msg);
      showError(msg);
      return;
    }

    const normalizedCandidate = normalizeServerUrl(embyUrl.trim());
    if (!normalizedCandidate) {
      const msg = '请输入有效的服务器地址';
      setFormError(msg);
      showError(msg);
      return;
    }

    if (!editingServerId) {
      const alreadySaved = servers.some((s) => s.url === normalizedCandidate);
      if (
        !alreadySaved &&
        servers.length >= FREE_MAX_SERVERS &&
        !useLicenseStore.getState().hasFeature('unlimited-servers')
      ) {
        onClose();
        setTimeout(() => useLicenseStore.getState().openModal('unlimited-servers'), 150);
        return;
      }
    }

    setIsEmbySubmitting(true);
    showInfo(editingServerId ? '正在保存并验证连接...' : '正在连接...');

    try {
      const serverTypeParam = embyType === 'auto' ? undefined : embyType;
      if (editingServerId) {
        const updated = await updateServer({
          id: editingServerId,
          name: embyName.trim() || undefined,
          url: normalizedCandidate,
          username: embyUser.trim(),
          password: embyPass || undefined,
          serverType: serverTypeParam,
        });
        showSuccess(`已更新服务器「${updated.name}」`);
        resetEditAndForms();
        setActiveTab('sources');
      } else {
        const created = await login({
          url: normalizedCandidate,
          username: embyUser.trim(),
          password: embyPass,
          serverType: serverTypeParam,
          rememberMe: true,
        });
        if (embyName.trim() && embyName.trim() !== created.name) {
          await updateServer({
            id: created.id,
            name: embyName.trim(),
            url: created.url,
            username: created.username,
            serverType: created.serverType,
          });
        }
        showSuccess('连接成功');
        resetEditAndForms();
        setActiveTab('sources');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '连接错误';
      const formatted = editingServerId ? `更新失败: ${msg}` : `连接失败: ${msg}`;
      setFormError(formatted);
      showError(formatted);
    } finally {
      setIsEmbySubmitting(false);
    }
  };

  // Save 115 Cookie
  const handleSave115 = async () => {
    setFormError(null);
    if (!useLicenseStore.getState().hasFeature('remote-mounts')) {
      onClose();
      setTimeout(() => useLicenseStore.getState().openModal('remote-mounts'), 150);
      return;
    }
    if (!cookie115.trim()) {
      const msg = '请输入 115 网盘 Cookie';
      setFormError(msg);
      showError(msg);
      return;
    }

    setIs115Loading(true);
    showInfo('正在验证...');

    try {
      const isOk = await loginWithCookies(cookie115.trim());
      if (isOk) {
        setIs115LoggedIn(true);
        showSuccess('115 网盘已绑定');
        setCookie115('');
        setActiveTab('sources');
      } else {
        const msg = usePan115Store.getState().errorMessage || 'Cookie 无效，请确认包含 UID/CID/SEID';
        setFormError(msg);
        showError(msg);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '保存失败';
      const formatted = `绑定失败: ${msg}`;
      setFormError(formatted);
      showError(formatted);
    } finally {
      setIs115Loading(false);
    }
  };

  // Add or Update WebDAV or OpenList Mount
  const handleAddMount = async () => {
    setFormError(null);
    if (!editingCustomSourceId && !useLicenseStore.getState().hasFeature('remote-mounts')) {
      onClose();
      setTimeout(() => useLicenseStore.getState().openModal('remote-mounts'), 150);
      return;
    }
    if (!mountName.trim()) {
      const msg = '请输入挂载源名称';
      setFormError(msg);
      showError(msg);
      return;
    }
    if (!mountUrl.trim()) {
      const msg = '请输入服务地址';
      setFormError(msg);
      showError(msg);
      return;
    }

    setIsMountSubmitting(true);
    showInfo('正在测试连接...');

    const isWebDav = addType === 'webdav';
    const targetType: CustomSourceType = isWebDav ? 'webdav' : 'openlist';
    const existingSource = editingCustomSourceId
      ? customSources.find((s) => s.id === editingCustomSourceId)
      : undefined;
    const sourceId = existingSource?.id || `${targetType}_${Date.now()}`;
    const cleanUrl = mountUrl.trim().replace(/\/+$/, '');
    const rawPath = mountPath.trim() || '/';
    const cleanPath = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;

    try {
      if (isWebDav) {
        const client = new WebDavClient({
          url: cleanUrl,
          username: mountUser.trim() || undefined,
          password: mountPass || undefined,
        });
        await client.testConnection(cleanPath);

        const config: CustomSourceConfig = {
          id: sourceId,
          name: mountName.trim(),
          type: 'webdav',
          url: cleanUrl,
          username: mountUser.trim() || undefined,
          password: mountPass || undefined,
          basePath: cleanPath,
          createdAt: existingSource?.createdAt ?? Date.now(),
        };

        if (editingCustomSourceId) {
          CustomSourceStorageService.updateCustomSource(config);
          mediaSourceManager.unregisterProvider(config.id);
        } else {
          CustomSourceStorageService.addCustomSource(config);
        }
        mediaSourceManager.registerProvider(
          new WebDavSourceProvider(config.id, config.name, {
            url: config.url,
            username: config.username,
            password: config.password,
          })
        );
      } else {
        // OpenList / AList
        const trimmedToken = mountToken.trim() || undefined;
        const client = new OpenListClient({
          url: cleanUrl,
          token: trimmedToken,
          username: mountUser.trim() || undefined,
          password: mountPass || undefined,
        });

        let resolvedToken = trimmedToken;
        if (mountUser.trim() && mountPass) {
          resolvedToken = await client.login();
        } else {
          await client.listFiles(cleanPath, 1, 1);
        }

        const config: CustomSourceConfig = {
          id: sourceId,
          name: mountName.trim(),
          type: 'openlist',
          url: cleanUrl,
          username: mountUser.trim() || undefined,
          password: mountPass || undefined,
          token: resolvedToken,
          basePath: cleanPath,
          createdAt: existingSource?.createdAt ?? Date.now(),
        };

        if (editingCustomSourceId) {
          CustomSourceStorageService.updateCustomSource(config);
          mediaSourceManager.unregisterProvider(config.id);
        } else {
          CustomSourceStorageService.addCustomSource(config);
        }
        mediaSourceManager.registerProvider(
          new OpenListSourceProvider(config.id, config.name, {
            url: config.url,
            token: config.token,
            username: config.username,
            password: config.password,
          })
        );
      }

      showSuccess(
        editingCustomSourceId
          ? `已更新挂载源「${mountName.trim()}」！`
          : `已成功挂载「${mountName.trim()}」！`
      );
      resetEditAndForms();
      setActiveTab('sources');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '连接错误';
      const formatted = editingCustomSourceId ? `更新失败: ${msg}` : `挂载失败: ${msg}`;
      setFormError(formatted);
      showError(formatted);
    } finally {
      setIsMountSubmitting(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <TouchableOpacity
          style={StyleSheet.absoluteFill}
          activeOpacity={1}
          onPress={onClose}
        />
        <SafeAreaView style={styles.sheetContainer} edges={['bottom']}>
          {/* Apple Sheet Grabber */}
          <View style={styles.grabberContainer}>
            <View style={styles.grabber} />
          </View>

          {/* Modal Header */}
          <View style={styles.header}>
            <Text style={styles.title}>媒体源</Text>

            <TouchableOpacity
              style={styles.closeBtn}
              onPress={onClose}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <MaterialCommunityIcons name="close" size={18} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          {/* Segmented Control Bar */}
          <View style={styles.segmentedBar}>
            <TouchableOpacity
              style={[styles.segmentBtn, activeTab === 'sources' && styles.segmentBtnActive]}
              onPress={() => setActiveTab('sources')}
              activeOpacity={0.8}
            >
              <MaterialCommunityIcons
                name="server-network"
                size={16}
                color={activeTab === 'sources' ? colors.primary : colors.textSecondary}
              />
              <Text
                style={[
                  styles.segmentBtnText,
                  activeTab === 'sources' && styles.segmentBtnTextActive,
                ]}
              >
                已连接 ({servers.length + customSources.length + (is115LoggedIn ? 1 : 0)})
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.segmentBtn, activeTab === 'add' && styles.segmentBtnActive]}
              onPress={() => setActiveTab('add')}
              activeOpacity={0.8}
            >
              <MaterialCommunityIcons
                name={isEditing ? 'pencil-outline' : 'plus-circle-outline'}
                size={16}
                color={activeTab === 'add' ? colors.primary : colors.textSecondary}
              />
              <Text
                style={[styles.segmentBtnText, activeTab === 'add' && styles.segmentBtnTextActive]}
              >
                {isEditing ? '编辑' : '添加'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.segmentBtn, activeTab === 'nfo' && styles.segmentBtnActive]}
              onPress={() => setActiveTab('nfo')}
              activeOpacity={0.8}
            >
              <MaterialCommunityIcons
                name="file-document-outline"
                size={16}
                color={activeTab === 'nfo' ? colors.primary : colors.textSecondary}
              />
              <Text
                style={[styles.segmentBtnText, activeTab === 'nfo' && styles.segmentBtnTextActive]}
              >
                刮削设置
              </Text>
            </TouchableOpacity>
          </View>

          {/* Tab 1: ACTIVE SOURCES LIST */}
          {activeTab === 'sources' && (
            <ScrollView contentContainerStyle={styles.tabContent} showsVerticalScrollIndicator={false}>
              {/* Emby / Jellyfin Server Section */}
              <View style={styles.sourceSection}>
                <View style={styles.sectionHeaderRow}>
                  <Text style={styles.sectionTitle}>Emby / Jellyfin</Text>
                  <TouchableOpacity
                    onPress={() => {
                      setAddType('emby');
                      setActiveTab('add');
                    }}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Text style={styles.sectionActionText}>＋ 添加</Text>
                  </TouchableOpacity>
                </View>

                {servers.length === 0 ? (
                  <View style={styles.emptyCard}>
                    <MaterialCommunityIcons name="server-network-off" size={24} color={colors.textMuted} />
                    <Text style={styles.emptyCardText}>暂无服务器</Text>
                  </View>
                ) : (
                  servers.map((server) => {
                    const isActive = server.id === activeServerId;
                    return (
                      <TouchableOpacity
                        key={server.id}
                        style={[styles.sourceItemCard, isActive && styles.sourceItemCardActive]}
                        activeOpacity={0.75}
                        onPress={() => handleSwitchServer(server)}
                      >
                        <View style={styles.sourceItemLeft}>
                          <View
                            style={[
                              styles.sourceIconBox,
                              isActive && { backgroundColor: colors.primaryLight },
                            ]}
                          >
                            <MaterialCommunityIcons
                              name={server.serverType === 'emby' ? 'server-network' : 'nas'}
                              size={20}
                              color={isActive ? colors.primary : colors.textSecondary}
                            />
                          </View>
                          <View style={styles.sourceDetailsCol}>
                            <View style={styles.sourceNameRow}>
                              <Text style={styles.sourceName}>{server.name}</Text>
                              {isActive && (
                                <View style={styles.activePill}>
                                  <View style={styles.activeDot} />
                                  <Text style={styles.activePillText}>当前使用</Text>
                                </View>
                              )}
                            </View>
                            <Text style={styles.sourceMeta} numberOfLines={1}>
                              {server.serverType.toUpperCase()} · {maskIpAddress(server.url)} · {server.username}
                            </Text>
                          </View>
                        </View>

                        <View style={styles.sourceItemRight}>
                          <TouchableOpacity
                            style={styles.deleteIconButton}
                            onPress={() => handleStartEditServer(server)}
                            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                            accessibilityLabel="编辑服务器"
                          >
                            <MaterialCommunityIcons name="pencil-outline" size={17} color={colors.primary} />
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={styles.deleteIconButton}
                            onPress={() => handleRemoveServer(server)}
                            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                            accessibilityLabel="移除服务器"
                          >
                            <MaterialCommunityIcons name="trash-can-outline" size={17} color={colors.textMuted} />
                          </TouchableOpacity>
                        </View>
                      </TouchableOpacity>
                    );
                  })
                )}
              </View>

              {/* WebDAV & OpenList Custom Mounts Section */}
              <View style={styles.sourceSection}>
                <View style={styles.sectionHeaderRow}>
                  <Text style={styles.sectionTitle}>WebDAV / OpenList</Text>
                  <TouchableOpacity
                    onPress={() => {
                      setAddType('webdav');
                      setActiveTab('add');
                    }}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Text style={styles.sectionActionText}>＋ 挂载</Text>
                  </TouchableOpacity>
                </View>

                {customSources.length === 0 ? (
                  <View style={styles.emptyCard}>
                    <MaterialCommunityIcons name="folder-network-outline" size={24} color={colors.textMuted} />
                    <Text style={styles.emptyCardText}>暂无挂载源</Text>
                  </View>
                ) : (
                  customSources.map((source) => (
                    <View key={source.id} style={styles.sourceItemCard}>
                      <View style={styles.sourceItemLeft}>
                        <View style={styles.sourceIconBox}>
                          <MaterialCommunityIcons
                            name={source.type === 'webdav' ? 'folder-network' : 'cloud'}
                            size={20}
                            color={colors.primary}
                          />
                        </View>
                        <View style={styles.sourceDetailsCol}>
                          <Text style={styles.sourceName}>{source.name}</Text>
                          <Text style={styles.sourceMeta} numberOfLines={1}>
                            {source.type.toUpperCase()} · {maskIpAddress(source.url)}
                            {source.basePath ? ` (${source.basePath})` : ''}
                          </Text>
                        </View>
                      </View>

                      <View style={styles.sourceItemRight}>
                        <TouchableOpacity
                          style={styles.deleteIconButton}
                          onPress={() => handleStartEditCustomSource(source)}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                          accessibilityLabel="编辑挂载源"
                        >
                          <MaterialCommunityIcons name="pencil-outline" size={17} color={colors.primary} />
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.deleteIconButton}
                          onPress={() => handleRemoveCustomSource(source)}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                          accessibilityLabel="移除挂载源"
                        >
                          <MaterialCommunityIcons name="trash-can-outline" size={17} color={colors.textMuted} />
                        </TouchableOpacity>
                      </View>
                    </View>
                  ))
                )}
              </View>

              {/* 115 Cloud Drive Section */}
              <View style={styles.sourceSection}>
                <View style={styles.sectionHeaderRow}>
                  <Text style={styles.sectionTitle}>115 网盘</Text>
                  <TouchableOpacity
                    onPress={() => {
                      setAddType('pan115');
                      setActiveTab('add');
                    }}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Text style={styles.sectionActionText}>
                      {is115LoggedIn ? '重新配置' : '＋ 绑定'}
                    </Text>
                  </TouchableOpacity>
                </View>

                <View style={styles.sourceItemCard}>
                  <View style={styles.sourceItemLeft}>
                    <View style={styles.sourceIconBox}>
                      <MaterialCommunityIcons name="cloud" size={20} color={colors.primary} />
                    </View>
                    <View style={styles.sourceDetailsCol}>
                      <View style={styles.sourceNameRow}>
                        <Text style={styles.sourceName}>115 网盘</Text>
                        <View
                          style={[
                            styles.statusBadge,
                            is115LoggedIn ? styles.statusBadgeSuccess : styles.statusBadgeWarning,
                          ]}
                        >
                          <Text
                            style={[
                              styles.statusBadgeText,
                              is115LoggedIn && styles.statusBadgeTextSuccess,
                            ]}
                          >
                            {is115LoggedIn ? '已连接' : '未连接'}
                          </Text>
                        </View>
                      </View>
                      {is115LoggedIn && (
                        <Text style={styles.sourceMeta}>已登录个人网盘</Text>
                      )}
                    </View>
                  </View>
                </View>
              </View>
            </ScrollView>
          )}

          {/* Tab 2: ADD / EDIT SOURCE */}
          {activeTab === 'add' && (
            <ScrollView
              contentContainerStyle={styles.tabContent}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              {isEditing && (
                <View style={styles.editModeBanner}>
                  <Text style={styles.editModeBannerText} numberOfLines={1}>
                    正在编辑「{editingDisplayName}」
                  </Text>
                  <TouchableOpacity
                    onPress={() => {
                      resetEditAndForms();
                      setActiveTab('sources');
                    }}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Text style={styles.editModeCancelText}>取消编辑</Text>
                  </TouchableOpacity>
                </View>
              )}

              {/* Type Switcher Pills */}
              <Text style={styles.fieldSectionLabel}>类型</Text>
              <View style={styles.typeSelectorRow}>
                <TouchableOpacity
                  style={[styles.typeOptionCard, addType === 'emby' && styles.typeOptionCardActive]}
                  onPress={() => {
                    if (!isEditing) {
                      setFormError(null);
                      setAddType('emby');
                    }
                  }}
                  disabled={isEditing}
                  activeOpacity={0.8}
                >
                  <MaterialCommunityIcons
                    name="server-network"
                    size={22}
                    color={addType === 'emby' ? colors.primary : colors.textSecondary}
                  />
                  <Text
                    style={[
                      styles.typeOptionCardTitle,
                      addType === 'emby' && styles.typeOptionCardTitleActive,
                    ]}
                  >
                    Emby / Jellyfin
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.typeOptionCard, addType === 'webdav' && styles.typeOptionCardActive]}
                  onPress={() => {
                    if (!isEditing) {
                      setFormError(null);
                      setAddType('webdav');
                    }
                  }}
                  disabled={isEditing}
                  activeOpacity={0.8}
                >
                  <MaterialCommunityIcons
                    name="folder-network"
                    size={22}
                    color={addType === 'webdav' ? colors.primary : colors.textSecondary}
                  />
                  <Text
                    style={[
                      styles.typeOptionCardTitle,
                      addType === 'webdav' && styles.typeOptionCardTitleActive,
                    ]}
                  >
                    WebDAV
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.typeOptionCard, addType === 'openlist' && styles.typeOptionCardActive]}
                  onPress={() => {
                    if (!isEditing) {
                      setFormError(null);
                      setAddType('openlist');
                    }
                  }}
                  disabled={isEditing}
                  activeOpacity={0.8}
                >
                  <MaterialCommunityIcons
                    name="cloud"
                    size={22}
                    color={addType === 'openlist' ? colors.primary : colors.textSecondary}
                  />
                  <Text
                    style={[
                      styles.typeOptionCardTitle,
                      addType === 'openlist' && styles.typeOptionCardTitleActive,
                    ]}
                  >
                    OpenList
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.typeOptionCard, addType === 'pan115' && styles.typeOptionCardActive]}
                  onPress={() => {
                    if (!isEditing) {
                      setFormError(null);
                      setAddType('pan115');
                    }
                  }}
                  disabled={isEditing}
                  activeOpacity={0.8}
                >
                  <MaterialCommunityIcons
                    name="cloud-upload"
                    size={22}
                    color={addType === 'pan115' ? colors.primary : colors.textSecondary}
                  />
                  <Text
                    style={[
                      styles.typeOptionCardTitle,
                      addType === 'pan115' && styles.typeOptionCardTitleActive,
                    ]}
                  >
                    115 网盘
                  </Text>
                </TouchableOpacity>
              </View>

              {/* Form 1: Emby / Jellyfin Server */}
              {addType === 'emby' && (
                <View style={styles.formContainer}>
                  {formError ? (
                    <View style={styles.inlineErrorBanner}>
                      <MaterialCommunityIcons name="alert-circle" size={16} color="#EF4444" />
                      <Text style={styles.inlineErrorText}>{formError}</Text>
                    </View>
                  ) : null}

                  <Text style={styles.inputLabel}>名称 (可选)</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="例如: 家庭媒体库"
                    placeholderTextColor={colors.textMuted}
                    value={embyName}
                    onChangeText={setEmbyName}
                  />

                  <Text style={styles.inputLabel}>服务器地址</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="http://192.168.1.100:8096"
                    placeholderTextColor={colors.textMuted}
                    value={embyUrl}
                    onChangeText={setEmbyUrl}
                    autoCapitalize="none"
                    autoCorrect={false}
                  />

                  <Text style={styles.inputLabel}>用户名</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="admin"
                    placeholderTextColor={colors.textMuted}
                    value={embyUser}
                    onChangeText={setEmbyUser}
                    autoCapitalize="none"
                  />

                  <Text style={styles.inputLabel}>密码</Text>
                  <TextInput
                    style={styles.input}
                    placeholder={editingServerId ? '留空则保持原密码' : '•••••••• (可选)'}
                    placeholderTextColor={colors.textMuted}
                    value={embyPass}
                    onChangeText={setEmbyPass}
                    secureTextEntry
                  />

                  <Text style={styles.inputLabel}>协议类型</Text>
                  <View style={styles.typeToggleRow}>
                    {(['auto', 'emby', 'jellyfin'] as const).map((t) => (
                      <TouchableOpacity
                        key={t}
                        style={[styles.typeToggleBtn, embyType === t && styles.typeToggleBtnActive]}
                        onPress={() => setEmbyType(t)}
                      >
                        <Text
                          style={[
                            styles.typeToggleBtnText,
                            embyType === t && styles.typeToggleBtnTextActive,
                          ]}
                        >
                          {t === 'auto' ? '自动' : t.toUpperCase()}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>

                  <TouchableOpacity
                    style={[styles.primarySubmitBtn, isEmbySubmitting && { opacity: 0.7 }]}
                    onPress={handleAddEmbyServer}
                    disabled={isEmbySubmitting}
                    activeOpacity={0.8}
                  >
                    {isEmbySubmitting ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <>
                        <MaterialCommunityIcons name="server-network" size={18} color="#FFFFFF" />
                        <Text style={styles.primarySubmitBtnText}>
                          {editingServerId ? '保存修改' : '连接服务器'}
                        </Text>
                      </>
                    )}
                  </TouchableOpacity>
                </View>
              )}

              {/* Form 2: WebDAV Mount */}
              {addType === 'webdav' && (
                <View style={styles.formContainer}>
                  {formError ? (
                    <View style={styles.inlineErrorBanner}>
                      <MaterialCommunityIcons name="alert-circle" size={16} color="#EF4444" />
                      <Text style={styles.inlineErrorText}>{formError}</Text>
                    </View>
                  ) : null}

                  <Text style={styles.inputLabel}>名称</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="群晖 WebDAV (可选)"
                    placeholderTextColor={colors.textMuted}
                    value={mountName}
                    onChangeText={setMountName}
                  />

                  <Text style={styles.inputLabel}>服务地址</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="http://192.168.1.5:5005"
                    placeholderTextColor={colors.textMuted}
                    value={mountUrl}
                    onChangeText={setMountUrl}
                    autoCapitalize="none"
                    autoCorrect={false}
                  />

                  <Text style={styles.inputLabel}>根路径</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="/ (默认为根目录)"
                    placeholderTextColor={colors.textMuted}
                    value={mountPath}
                    onChangeText={setMountPath}
                    autoCapitalize="none"
                  />

                  <Text style={styles.inputLabel}>账号</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="admin (可选)"
                    placeholderTextColor={colors.textMuted}
                    value={mountUser}
                    onChangeText={setMountUser}
                    autoCapitalize="none"
                  />

                  <Text style={styles.inputLabel}>密码</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="•••••••• (可选)"
                    placeholderTextColor={colors.textMuted}
                    value={mountPass}
                    onChangeText={setMountPass}
                    secureTextEntry
                  />

                  <TouchableOpacity
                    style={[styles.primarySubmitBtn, isMountSubmitting && { opacity: 0.7 }]}
                    onPress={handleAddMount}
                    disabled={isMountSubmitting}
                    activeOpacity={0.8}
                  >
                    {isMountSubmitting ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <>
                        <MaterialCommunityIcons name="folder-network" size={18} color="#FFFFFF" />
                        <Text style={styles.primarySubmitBtnText}>
                          {editingCustomSourceId ? '保存修改' : '添加挂载'}
                        </Text>
                      </>
                    )}
                  </TouchableOpacity>
                </View>
              )}

              {/* Form 3: OpenList Mount */}
              {addType === 'openlist' && (
                <View style={styles.formContainer}>
                  {formError ? (
                    <View style={styles.inlineErrorBanner}>
                      <MaterialCommunityIcons name="alert-circle" size={16} color="#EF4444" />
                      <Text style={styles.inlineErrorText}>{formError}</Text>
                    </View>
                  ) : null}

                  <Text style={styles.inputLabel}>名称</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="OpenList (可选)"
                    placeholderTextColor={colors.textMuted}
                    value={mountName}
                    onChangeText={setMountName}
                  />

                  <Text style={styles.inputLabel}>服务地址</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="http://192.168.1.20:5244"
                    placeholderTextColor={colors.textMuted}
                    value={mountUrl}
                    onChangeText={setMountUrl}
                    autoCapitalize="none"
                    autoCorrect={false}
                  />

                  <Text style={styles.inputLabel}>根路径</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="/ (默认为根目录)"
                    placeholderTextColor={colors.textMuted}
                    value={mountPath}
                    onChangeText={setMountPath}
                    autoCapitalize="none"
                  />

                  <Text style={styles.inputLabel}>账号</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="admin (可选)"
                    placeholderTextColor={colors.textMuted}
                    value={mountUser}
                    onChangeText={setMountUser}
                    autoCapitalize="none"
                  />

                  <Text style={styles.inputLabel}>密码</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="•••••••• (可选)"
                    placeholderTextColor={colors.textMuted}
                    value={mountPass}
                    onChangeText={setMountPass}
                    secureTextEntry
                  />

                  <Text style={styles.inputLabel}>Token (可选)</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="alist-eyJhbGciOi... (可选)"
                    placeholderTextColor={colors.textMuted}
                    value={mountToken}
                    onChangeText={setMountToken}
                    autoCapitalize="none"
                    autoCorrect={false}
                  />

                  <TouchableOpacity
                    style={[styles.primarySubmitBtn, isMountSubmitting && { opacity: 0.7 }]}
                    onPress={handleAddMount}
                    disabled={isMountSubmitting}
                    activeOpacity={0.8}
                  >
                    {isMountSubmitting ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <>
                        <MaterialCommunityIcons name="cloud" size={18} color="#FFFFFF" />
                        <Text style={styles.primarySubmitBtnText}>
                          {editingCustomSourceId ? '保存修改' : '添加挂载'}
                        </Text>
                      </>
                    )}
                  </TouchableOpacity>
                </View>
              )}

              {/* Form 4: 115 Cloud Drive */}
              {addType === 'pan115' && (
                <View style={styles.formContainer}>
                  {formError ? (
                    <View style={styles.inlineErrorBanner}>
                      <MaterialCommunityIcons name="alert-circle" size={16} color="#EF4444" />
                      <Text style={styles.inlineErrorText}>{formError}</Text>
                    </View>
                  ) : null}

                  <TouchableOpacity
                    style={[styles.primarySubmitBtn, { marginBottom: 14 }]}
                    onPress={() => setShowPan115LoginModal(true)}
                    activeOpacity={0.8}
                  >
                    <MaterialCommunityIcons name="web" size={18} color="#FFFFFF" />
                    <Text style={styles.primarySubmitBtnText}>网页 / 扫码快捷绑定（推荐）</Text>
                  </TouchableOpacity>

                  <Text style={styles.inputLabel}>或手动粘贴 Cookie</Text>
                  <TextInput
                    style={[styles.input, styles.textArea]}
                    placeholder="粘贴包含 UID、CID、SEID 的完整 115 Cookie"
                    placeholderTextColor={colors.textMuted}
                    value={cookie115}
                    onChangeText={setCookie115}
                    multiline
                    numberOfLines={3}
                    autoCapitalize="none"
                    autoCorrect={false}
                  />

                  <Text style={styles.cookieHint}>
                    从浏览器复制登录后的 115 Cookie 粘贴于此
                  </Text>

                  <TouchableOpacity
                    style={[styles.primarySubmitBtn, is115Loading && { opacity: 0.7 }]}
                    onPress={handleSave115}
                    disabled={is115Loading}
                    activeOpacity={0.8}
                  >
                    {is115Loading ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <>
                        <MaterialCommunityIcons name="check-circle-outline" size={18} color="#FFFFFF" />
                        <Text style={styles.primarySubmitBtnText}>绑定网盘</Text>
                      </>
                    )}
                  </TouchableOpacity>
                </View>
              )}
            </ScrollView>
          )}

          {/* Tab 3: NFO & METADATA SETTINGS */}
          {activeTab === 'nfo' && (
            <ScrollView contentContainerStyle={styles.tabContent} showsVerticalScrollIndicator={false}>
              <View style={styles.settingsGroupCard}>
                <View style={styles.settingRow}>
                  <View style={styles.settingTextCol}>
                    <Text style={styles.settingLabel}>读取本地 NFO</Text>
                    <Text style={styles.settingDesc}>
                      解析同级 .nfo 影视元数据
                    </Text>
                  </View>
                  <Switch
                    value={enableNfoScraping}
                    onValueChange={setEnableNfoScraping}
                    trackColor={{ false: colors.border, true: colors.primary }}
                    thumbColor={Platform.OS === 'android' ? '#FFFFFF' : undefined}
                  />
                </View>

                <View style={styles.rowDivider} />

                <View style={styles.settingRow}>
                  <View style={styles.settingTextCol}>
                    <Text style={styles.settingLabel}>优先提取 NFO 海报</Text>
                    <Text style={styles.settingDesc}>
                      优先使用 NFO 海报或同级 poster.jpg / fanart.jpg
                    </Text>
                  </View>
                  <Switch
                    value={preferNfoPoster}
                    onValueChange={setPreferNfoPoster}
                    disabled={!enableNfoScraping}
                    trackColor={{ false: colors.border, true: colors.primary }}
                    thumbColor={Platform.OS === 'android' ? '#FFFFFF' : undefined}
                  />
                </View>
              </View>
            </ScrollView>
          )}
        </SafeAreaView>
      </KeyboardAvoidingView>

      <Pan115LoginModal
        visible={showPan115LoginModal}
        onClose={() => setShowPan115LoginModal(false)}
        onSuccess={() => {
          setShowPan115LoginModal(false);
          setIs115LoggedIn(true);
          setActiveTab('sources');
        }}
      />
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
    maxHeight: '90%',
    minHeight: '75%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -6 },
    shadowOpacity: 0.12,
    shadowRadius: 16,
    elevation: 20,
  },
  grabberContainer: {
    alignItems: 'center',
    paddingTop: 10,
    paddingBottom: 6,
  },
  grabber: {
    width: 38,
    height: 4.5,
    borderRadius: 3,
    backgroundColor: colors.border,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  title: {
    color: colors.textPrimary,
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.surfaceSub,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentedBar: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceSub,
    marginHorizontal: 16,
    marginTop: 12,
    marginBottom: 8,
    padding: 4,
    borderRadius: 12,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: 9,
    gap: 5,
  },
  segmentBtnActive: {
    backgroundColor: colors.surface,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 2,
  },
  segmentBtnText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  segmentBtnTextActive: {
    color: colors.primary,
    fontWeight: '700',
  },
  tabContent: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 40,
  },
  sourceSection: {
    marginBottom: 20,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  sectionTitle: {
    color: colors.textPrimary,
    fontSize: 13.5,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  sectionActionText: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '600',
  },
  emptyCard: {
    paddingVertical: 18,
    paddingHorizontal: 16,
    backgroundColor: colors.surfaceSub,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  emptyCardText: {
    color: colors.textMuted,
    fontSize: 12,
    marginTop: 6,
  },
  sourceItemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surfaceSub,
    borderRadius: 14,
    padding: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: colors.border,
  },
  sourceItemCardActive: {
    backgroundColor: colors.surface,
    borderColor: colors.primary,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  sourceItemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: 10,
    marginRight: 8,
  },
  sourceIconBox: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: colors.surfaceSub,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sourceDetailsCol: {
    flex: 1,
  },
  sourceNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sourceName: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  activePill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.successLight,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    gap: 4,
  },
  activeDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: colors.success,
  },
  activePillText: {
    color: colors.success,
    fontSize: 10,
    fontWeight: '700',
  },
  statusBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: colors.surfaceHover,
  },
  statusBadgeSuccess: {
    backgroundColor: colors.successLight,
  },
  statusBadgeWarning: {
    backgroundColor: colors.warningLight,
  },
  statusBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  statusBadgeTextSuccess: {
    color: colors.success,
  },
  sourceMeta: {
    color: colors.textSecondary,
    fontSize: 11,
    marginTop: 2,
  },
  sourceItemRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  switchButton: {
    backgroundColor: colors.primaryLight,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  switchButtonText: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '600',
  },
  deleteIconButton: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.03)',
  },
  fieldSectionLabel: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  typeSelectorRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  typeOptionCard: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 4,
    backgroundColor: colors.surfaceSub,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.04)',
    gap: 4,
  },
  typeOptionCardActive: {
    backgroundColor: colors.primaryLight,
    borderColor: 'rgba(0, 113, 227, 0.3)',
  },
  typeOptionCardTitle: {
    color: colors.textSecondary,
    fontSize: 11,
    fontWeight: '600',
    textAlign: 'center',
  },
  typeOptionCardTitleActive: {
    color: colors.primary,
    fontWeight: '700',
  },
  formContainer: {
    backgroundColor: colors.surfaceSub,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.04)',
  },
  inputLabel: {
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 4,
  },
  input: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.08)',
    borderRadius: 9,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13.5,
    color: colors.textPrimary,
    marginBottom: 10,
  },
  textArea: {
    height: 64,
    textAlignVertical: 'top',
  },
  cookieHint: {
    color: colors.textMuted,
    fontSize: 11,
    lineHeight: 15,
    marginBottom: 12,
  },
  typeToggleRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
  },
  typeToggleBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.08)',
  },
  typeToggleBtnActive: {
    backgroundColor: colors.primaryLight,
    borderColor: colors.primary,
  },
  typeToggleBtnText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  typeToggleBtnTextActive: {
    color: colors.primary,
    fontWeight: '700',
  },
  primarySubmitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    paddingVertical: 11,
    borderRadius: 10,
    gap: 6,
    marginTop: 4,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
    elevation: 2,
  },
  primarySubmitBtnText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '700',
  },
  settingsGroupCard: {
    backgroundColor: colors.surfaceSub,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
  },
  settingTextCol: {
    flex: 1,
    marginRight: 14,
  },
  settingLabel: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  settingDesc: {
    color: colors.textSecondary,
    fontSize: 11.5,
    lineHeight: 16,
    marginTop: 3,
  },
  rowDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
    marginVertical: 8,
  },
  editModeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.primaryLight,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: 'rgba(0, 113, 227, 0.22)',
  },
  editModeBannerText: {
    color: colors.primary,
    fontSize: 12.5,
    fontWeight: '600',
    flex: 1,
    marginRight: 8,
  },
  editModeCancelText: {
    color: colors.primary,
    fontSize: 12.5,
    fontWeight: '700',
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
    marginBottom: 10,
    gap: 8,
  },
  inlineErrorText: {
    color: '#EF4444',
    fontSize: 12,
    flex: 1,
  },
  });
