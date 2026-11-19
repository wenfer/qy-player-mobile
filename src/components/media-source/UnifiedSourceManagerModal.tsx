import React, { useState, useEffect } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  SafeAreaView,
  ScrollView,
  TextInput,
  ActivityIndicator,
  Alert,
  Switch,
  Platform,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useAuthStore } from '../../stores/auth-store';
import { CustomSourceStorageService } from '../../services/storage/storage-service';
import { CustomSourceConfig, ServerConfig, ServerType, CustomSourceType } from '../../services/storage/types';
import { mediaSourceManager } from '../../services/media-source/media-source-manager';
import { WebDavSourceProvider } from '../../services/media-source/providers/webdav-provider';
import { OpenListSourceProvider } from '../../services/media-source/providers/openlist-provider';
import { WebDavClient } from '../../services/webdav/webdav-client';
import { OpenListClient } from '../../services/openlist/openlist-client';
import { pan115Client } from '../../services/pan115/pan115-client';
import { useNfoSettingsStore } from '../../services/storage/nfo-settings';
import { maskIpAddress, normalizeServerUrl } from '../../services/api/url-helper';
import { useToast } from '../common/Toast';
import { colors } from '../../theme';

interface UnifiedSourceManagerModalProps {
  visible: boolean;
  onClose: () => void;
  initialTab?: 'sources' | 'add' | 'nfo';
  initialAddType?: 'emby' | 'pan115' | 'webdav' | 'openlist';
}

export const UnifiedSourceManagerModal: React.FC<UnifiedSourceManagerModalProps> = ({
  visible,
  onClose,
  initialTab = 'sources',
  initialAddType = 'emby',
}) => {
  const { showSuccess, showError, showInfo } = useToast();
  const { servers, activeServerId, switchServer, removeServer, login } = useAuthStore();
  const {
    enableNfoScraping,
    preferNfoTitle,
    preferNfoPoster,
    setEnableNfoScraping,
    setPreferNfoTitle,
    setPreferNfoPoster,
  } = useNfoSettingsStore();

  const [userTab, setUserTab] = useState<'sources' | 'add' | 'nfo' | null>(null);
  const [userAddType, setUserAddType] = useState<'emby' | 'pan115' | 'webdav' | 'openlist' | null>(null);
  const [prevVisible, setPrevVisible] = useState(visible);

  if (prevVisible !== visible) {
    setPrevVisible(visible);
    if (visible) {
      setUserTab(null);
      setUserAddType(null);
    }
  }

  const activeTab = userTab ?? initialTab;
  const setActiveTab = (tab: 'sources' | 'add' | 'nfo') => setUserTab(tab);

  const addType = userAddType ?? initialAddType;
  const setAddType = (t: 'emby' | 'pan115' | 'webdav' | 'openlist') => setUserAddType(t);

  // Custom Mount Sources state
  const [customSources, setCustomSources] = useState<CustomSourceConfig[]>(() =>
    CustomSourceStorageService.getCustomSources()
  );

  // 115 State
  const [is115LoggedIn, setIs115LoggedIn] = useState(false);
  const [cookie115, setCookie115] = useState('');
  const [is115Loading, setIs115Loading] = useState(false);

  // Emby / Jellyfin Form State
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
  const [mountPath, setMountPath] = useState('/');
  const [isMountSubmitting, setIsMountSubmitting] = useState(false);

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
            setCustomSources(CustomSourceStorageService.getCustomSources());
            showSuccess(`已移除挂载源「${source.name}」`);
          },
        },
      ]
    );
  };

  // Add Emby / Jellyfin Server
  const handleAddEmbyServer = async () => {
    if (!embyUrl.trim()) {
      showError('请输入服务器地址');
      return;
    }
    if (!embyUser.trim()) {
      showError('请输入用户名');
      return;
    }

    setIsEmbySubmitting(true);
    showInfo('正在测试并连接服务器...');

    try {
      const normalizedUrl = normalizeServerUrl(embyUrl.trim());
      const serverTypeParam = embyType === 'auto' ? undefined : embyType;
      const success = await login({
        url: normalizedUrl,
        username: embyUser.trim(),
        password: embyPass,
        serverType: serverTypeParam,
        rememberMe: true,
      });

      if (success) {
        showSuccess('服务器连接成功！');
        setEmbyUrl('');
        setEmbyUser('');
        setEmbyPass('');
        setActiveTab('sources');
      } else {
        showError('连接服务器失败，请检查地址、端口与账号密码');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '连接错误';
      showError(`连接失败: ${msg}`);
    } finally {
      setIsEmbySubmitting(false);
    }
  };

  // Save 115 Cookie
  const handleSave115 = async () => {
    if (!cookie115.trim()) {
      showError('请输入 115 网盘 Cookie');
      return;
    }

    setIs115Loading(true);
    showInfo('正在校验 115 凭证...');

    try {
      pan115Client.setCookies(cookie115.trim());
      const isOk = await pan115Client.checkLoginStatus();
      if (isOk) {
        setIs115LoggedIn(true);
        showSuccess('115 网盘已成功绑定！');
        setCookie115('');
        setActiveTab('sources');
      } else {
        showError('115 Cookie 校验未通过，请检查 UID/CID/SEID 是否完整');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '保存失败';
      showError(`绑定失败: ${msg}`);
    } finally {
      setIs115Loading(false);
    }
  };

  // Add WebDAV or OpenList Mount
  const handleAddMount = async () => {
    if (!mountName.trim()) {
      showError('请输入挂载源名称');
      return;
    }
    if (!mountUrl.trim()) {
      showError('请输入服务地址');
      return;
    }

    setIsMountSubmitting(true);
    showInfo('正在测试挂载源网络连通性...');

    const isWebDav = addType === 'webdav';
    const targetType: CustomSourceType = isWebDav ? 'webdav' : 'openlist';
    const sourceId = `${targetType}_${Date.now()}`;
    const cleanUrl = mountUrl.trim().replace(/\/+$/, '');
    const cleanPath = mountPath.trim().startsWith('/') ? mountPath.trim() : `/${mountPath.trim()}`;

    try {
      if (isWebDav) {
        const client = new WebDavClient({
          url: cleanUrl,
          username: mountUser.trim() || undefined,
          password: mountPass || undefined,
        });
        const ok = await client.probe(cleanPath);
        if (!ok) {
          throw new Error('WebDAV 服务无法访问或认证失败，请检查地址与密码');
        }

        const config: CustomSourceConfig = {
          id: sourceId,
          name: mountName.trim(),
          type: 'webdav',
          url: cleanUrl,
          username: mountUser.trim() || undefined,
          password: mountPass || undefined,
          basePath: cleanPath,
          createdAt: Date.now(),
        };

        CustomSourceStorageService.addCustomSource(config);
        mediaSourceManager.registerProvider(
          new WebDavSourceProvider(config.id, config.name, {
            url: config.url,
            username: config.username,
            password: config.password,
          })
        );
      } else {
        // OpenList / AList
        const client = new OpenListClient({
          url: cleanUrl,
          username: mountUser.trim() || undefined,
          password: mountPass || undefined,
        });

        if (mountUser.trim() && mountPass) {
          await client.login();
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
          basePath: cleanPath,
          createdAt: Date.now(),
        };

        CustomSourceStorageService.addCustomSource(config);
        mediaSourceManager.registerProvider(
          new OpenListSourceProvider(config.id, config.name, {
            url: config.url,
            username: config.username,
            password: config.password,
          })
        );
      }

      showSuccess(`已成功挂载「${mountName.trim()}」！`);
      setMountName('');
      setMountUrl('');
      setMountUser('');
      setMountPass('');
      setMountPath('/');
      setCustomSources(CustomSourceStorageService.getCustomSources());
      setActiveTab('sources');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '连接错误';
      showError(`挂载失败: ${msg}`);
    } finally {
      setIsMountSubmitting(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <SafeAreaView style={styles.sheetContainer}>
          {/* Apple Sheet Grabber */}
          <View style={styles.grabberContainer}>
            <View style={styles.grabber} />
          </View>

          {/* Modal Header */}
          <View style={styles.header}>
            <View>
              <Text style={styles.title}>媒体源管理中心</Text>
              <Text style={styles.subtitle}>
                统一聚合 Emby、Jellyfin、115网盘与 WebDAV 挂载
              </Text>
            </View>

            <TouchableOpacity
              style={styles.closeBtn}
              onPress={onClose}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <MaterialCommunityIcons name="close" size={18} color="#8E8E93" />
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
                已连媒体源 ({servers.length + customSources.length + (is115LoggedIn ? 1 : 0)})
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.segmentBtn, activeTab === 'add' && styles.segmentBtnActive]}
              onPress={() => setActiveTab('add')}
              activeOpacity={0.8}
            >
              <MaterialCommunityIcons
                name="plus-circle-outline"
                size={16}
                color={activeTab === 'add' ? colors.primary : colors.textSecondary}
              />
              <Text
                style={[styles.segmentBtnText, activeTab === 'add' && styles.segmentBtnTextActive]}
              >
                添加新媒体源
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
                NFO 与刮削
              </Text>
            </TouchableOpacity>
          </View>

          {/* Tab 1: ACTIVE SOURCES LIST */}
          {activeTab === 'sources' && (
            <ScrollView contentContainerStyle={styles.tabContent} showsVerticalScrollIndicator={false}>
              {/* Emby / Jellyfin Server Section */}
              <View style={styles.sourceSection}>
                <View style={styles.sectionHeaderRow}>
                  <Text style={styles.sectionTitle}>Emby / Jellyfin 媒体服务器</Text>
                  <TouchableOpacity
                    onPress={() => {
                      setAddType('emby');
                      setActiveTab('add');
                    }}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Text style={styles.sectionActionText}>＋ 新增服务器</Text>
                  </TouchableOpacity>
                </View>

                {servers.length === 0 ? (
                  <View style={styles.emptyCard}>
                    <MaterialCommunityIcons name="server-network-off" size={24} color={colors.textMuted} />
                    <Text style={styles.emptyCardText}>尚未添加 Emby 或 Jellyfin 服务器</Text>
                  </View>
                ) : (
                  servers.map((server) => {
                    const isActive = server.id === activeServerId;
                    return (
                      <View
                        key={server.id}
                        style={[styles.sourceItemCard, isActive && styles.sourceItemCardActive]}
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
                                  <Text style={styles.activePillText}>当前活跃</Text>
                                </View>
                              )}
                            </View>
                            <Text style={styles.sourceMeta} numberOfLines={1}>
                              {server.serverType.toUpperCase()} · {maskIpAddress(server.url)} · {server.username}
                            </Text>
                          </View>
                        </View>

                        <View style={styles.sourceItemRight}>
                          {!isActive && (
                            <TouchableOpacity
                              style={styles.switchButton}
                              onPress={() => handleSwitchServer(server)}
                              activeOpacity={0.8}
                            >
                              <Text style={styles.switchButtonText}>切换</Text>
                            </TouchableOpacity>
                          )}
                          <TouchableOpacity
                            style={styles.deleteIconButton}
                            onPress={() => handleRemoveServer(server)}
                            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                          >
                            <MaterialCommunityIcons name="trash-can-outline" size={17} color={colors.textMuted} />
                          </TouchableOpacity>
                        </View>
                      </View>
                    );
                  })
                )}
              </View>

              {/* WebDAV & AList Custom Mounts Section */}
              <View style={styles.sourceSection}>
                <View style={styles.sectionHeaderRow}>
                  <Text style={styles.sectionTitle}>网络挂载源 (WebDAV / AList)</Text>
                  <TouchableOpacity
                    onPress={() => {
                      setAddType('webdav');
                      setActiveTab('add');
                    }}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Text style={styles.sectionActionText}>＋ 挂载新源</Text>
                  </TouchableOpacity>
                </View>

                {customSources.length === 0 ? (
                  <View style={styles.emptyCard}>
                    <MaterialCommunityIcons name="folder-network-outline" size={24} color={colors.textMuted} />
                    <Text style={styles.emptyCardText}>尚未挂载外部 WebDAV 或 AList</Text>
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

                      <TouchableOpacity
                        style={styles.deleteIconButton}
                        onPress={() => handleRemoveCustomSource(source)}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      >
                        <MaterialCommunityIcons name="trash-can-outline" size={17} color={colors.textMuted} />
                      </TouchableOpacity>
                    </View>
                  ))
                )}
              </View>

              {/* 115 Cloud Drive Section */}
              <View style={styles.sourceSection}>
                <View style={styles.sectionHeaderRow}>
                  <Text style={styles.sectionTitle}>115 云盘服务</Text>
                  <TouchableOpacity
                    onPress={() => {
                      setAddType('pan115');
                      setActiveTab('add');
                    }}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Text style={styles.sectionActionText}>
                      {is115LoggedIn ? '重新配置' : '＋ 绑定云盘'}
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
                        <Text style={styles.sourceName}>115 个人云盘</Text>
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
                            {is115LoggedIn ? '已授权连接' : '未绑定'}
                          </Text>
                        </View>
                      </View>
                      <Text style={styles.sourceMeta}>
                        {is115LoggedIn ? '支持扫库直链解析与 NFO 智能刮削' : '输入 Cookie 即可直接播放网盘音视频'}
                      </Text>
                    </View>
                  </View>
                </View>
              </View>
            </ScrollView>
          )}

          {/* Tab 2: ADD NEW SOURCE */}
          {activeTab === 'add' && (
            <ScrollView contentContainerStyle={styles.tabContent} showsVerticalScrollIndicator={false}>
              {/* Type Switcher Pills */}
              <Text style={styles.fieldSectionLabel}>选择媒体源类型</Text>
              <View style={styles.typeSelectorRow}>
                <TouchableOpacity
                  style={[styles.typeOptionCard, addType === 'emby' && styles.typeOptionCardActive]}
                  onPress={() => setAddType('emby')}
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
                  onPress={() => setAddType('webdav')}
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
                    WebDAV 挂载
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.typeOptionCard, addType === 'openlist' && styles.typeOptionCardActive]}
                  onPress={() => setAddType('openlist')}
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
                    AList 挂载
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.typeOptionCard, addType === 'pan115' && styles.typeOptionCardActive]}
                  onPress={() => setAddType('pan115')}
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
                    115 云盘
                  </Text>
                </TouchableOpacity>
              </View>

              {/* Form 1: Emby / Jellyfin Server */}
              {addType === 'emby' && (
                <View style={styles.formContainer}>
                  <Text style={styles.formDescription}>
                    支持主流自建 Emby 或 Jellyfin 个人媒体中心，自动探测版本并同步片库海报与播放历史。
                  </Text>

                  <Text style={styles.inputLabel}>服务器地址 (URL)</Text>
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
                    placeholder="例如: admin"
                    placeholderTextColor={colors.textMuted}
                    value={embyUser}
                    onChangeText={setEmbyUser}
                    autoCapitalize="none"
                  />

                  <Text style={styles.inputLabel}>密码 (若无留空)</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="••••••••"
                    placeholderTextColor={colors.textMuted}
                    value={embyPass}
                    onChangeText={setEmbyPass}
                    secureTextEntry
                  />

                  <Text style={styles.inputLabel}>服务器协议类型</Text>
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
                          {t === 'auto' ? '自动探测' : t.toUpperCase()}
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
                        <Text style={styles.primarySubmitBtnText}>测试并连接服务器</Text>
                      </>
                    )}
                  </TouchableOpacity>
                </View>
              )}

              {/* Form 2: WebDAV Mount */}
              {addType === 'webdav' && (
                <View style={styles.formContainer}>
                  <Text style={styles.formDescription}>
                    支持群晖 NAS、坚果云及各类标准 WebDAV 服务器，影视原画直链秒开并支持同级 NFO 自动刮削。
                  </Text>

                  <Text style={styles.inputLabel}>挂载源名称</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="例如: 群晖 WebDAV"
                    placeholderTextColor={colors.textMuted}
                    value={mountName}
                    onChangeText={setMountName}
                  />

                  <Text style={styles.inputLabel}>WebDAV 服务地址</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="http://192.168.1.5:5005"
                    placeholderTextColor={colors.textMuted}
                    value={mountUrl}
                    onChangeText={setMountUrl}
                    autoCapitalize="none"
                    autoCorrect={false}
                  />

                  <Text style={styles.inputLabel}>根目录路径 (默认为 /)</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="/video"
                    placeholderTextColor={colors.textMuted}
                    value={mountPath}
                    onChangeText={setMountPath}
                    autoCapitalize="none"
                  />

                  <Text style={styles.inputLabel}>账号 (若公开可留空)</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="admin"
                    placeholderTextColor={colors.textMuted}
                    value={mountUser}
                    onChangeText={setMountUser}
                    autoCapitalize="none"
                  />

                  <Text style={styles.inputLabel}>密码 (若无留空)</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="••••••••"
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
                        <Text style={styles.primarySubmitBtnText}>测试并挂载 WebDAV</Text>
                      </>
                    )}
                  </TouchableOpacity>
                </View>
              )}

              {/* Form 3: AList / OpenList Mount */}
              {addType === 'openlist' && (
                <View style={styles.formContainer}>
                  <Text style={styles.formDescription}>
                    支持 AList 聚合网盘系统，一网打尽夸克、天翼、百度、PikPak 及本地网盘直链。
                  </Text>

                  <Text style={styles.inputLabel}>挂载源名称</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="例如: AList 网盘聚合"
                    placeholderTextColor={colors.textMuted}
                    value={mountName}
                    onChangeText={setMountName}
                  />

                  <Text style={styles.inputLabel}>AList 服务地址</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="http://192.168.1.20:5244"
                    placeholderTextColor={colors.textMuted}
                    value={mountUrl}
                    onChangeText={setMountUrl}
                    autoCapitalize="none"
                    autoCorrect={false}
                  />

                  <Text style={styles.inputLabel}>根目录路径 (默认为 /)</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="/"
                    placeholderTextColor={colors.textMuted}
                    value={mountPath}
                    onChangeText={setMountPath}
                    autoCapitalize="none"
                  />

                  <Text style={styles.inputLabel}>管理员或访客账号 (公开免登可留空)</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="admin"
                    placeholderTextColor={colors.textMuted}
                    value={mountUser}
                    onChangeText={setMountUser}
                    autoCapitalize="none"
                  />

                  <Text style={styles.inputLabel}>密码 (若无留空)</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="••••••••"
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
                        <MaterialCommunityIcons name="cloud" size={18} color="#FFFFFF" />
                        <Text style={styles.primarySubmitBtnText}>测试并挂载 AList</Text>
                      </>
                    )}
                  </TouchableOpacity>
                </View>
              )}

              {/* Form 4: 115 Cloud Drive */}
              {addType === 'pan115' && (
                <View style={styles.formContainer}>
                  <Text style={styles.formDescription}>
                    绑定 115 个人网盘凭证，直接读取网盘影视目录并获取原画直链播放，免去下载等待。
                  </Text>

                  <Text style={styles.inputLabel}>115 账号 Cookie 字符串</Text>
                  <TextInput
                    style={[styles.input, styles.textArea]}
                    placeholder="粘贴包含 UID、CID、SEID 的完整 115 网页端 Cookie"
                    placeholderTextColor={colors.textMuted}
                    value={cookie115}
                    onChangeText={setCookie115}
                    multiline
                    numberOfLines={4}
                    autoCapitalize="none"
                    autoCorrect={false}
                  />

                  <Text style={styles.cookieHint}>
                    提示：在浏览器登录 115 网盘后，F12 打开控制台查看任意请求头中的 Cookie 并复制粘贴于此。凭证经过本地动态密钥加密存储，安全可靠。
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
                        <Text style={styles.primarySubmitBtnText}>校验并绑定 115 网盘</Text>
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
              <View style={styles.nfoHeaderBox}>
                <MaterialCommunityIcons name="movie-filter-outline" size={32} color={colors.primary} />
                <Text style={styles.nfoHeaderTitle}>本地 NFO 与影视元数据设置</Text>
                <Text style={styles.nfoHeaderDesc}>
                  针对 WebDAV 挂载源与 115 网盘，QY Player 可直接读取视频同级目录下的 .nfo 描述文件，自动呈现电影简介、年份与影院海报。
                </Text>
              </View>

              <View style={styles.settingsGroupCard}>
                <View style={styles.settingRow}>
                  <View style={styles.settingTextCol}>
                    <Text style={styles.settingLabel}>读取本地 NFO 影视信息</Text>
                    <Text style={styles.settingDesc}>
                      启用后在浏览 WebDAV 或网盘时，自动解析同级同名及 movie.nfo、tvshow.nfo 中的剧情与元数据。
                    </Text>
                  </View>
                  <Switch
                    value={enableNfoScraping}
                    onValueChange={setEnableNfoScraping}
                    trackColor={{ false: '#E5E7EB', true: colors.primary }}
                    thumbColor={Platform.OS === 'android' ? '#FFFFFF' : undefined}
                  />
                </View>

                <View style={styles.rowDivider} />

                <View style={styles.settingRow}>
                  <View style={styles.settingTextCol}>
                    <Text style={styles.settingLabel}>优先使用 NFO 中文片名</Text>
                    <Text style={styles.settingDesc}>
                      提取 NFO 文件内标注的标准影视中文译名，替代繁杂的原始视频文件名。
                    </Text>
                  </View>
                  <Switch
                    value={preferNfoTitle}
                    onValueChange={setPreferNfoTitle}
                    disabled={!enableNfoScraping}
                    trackColor={{ false: '#E5E7EB', true: colors.primary }}
                    thumbColor={Platform.OS === 'android' ? '#FFFFFF' : undefined}
                  />
                </View>

                <View style={styles.rowDivider} />

                <View style={styles.settingRow}>
                  <View style={styles.settingTextCol}>
                    <Text style={styles.settingLabel}>优先提取 NFO 海报与同级剧照</Text>
                    <Text style={styles.settingDesc}>
                      优先加载 NFO 中填写的海报链接，或同级目录下的 poster.jpg / fanart.jpg。
                    </Text>
                  </View>
                  <Switch
                    value={preferNfoPoster}
                    onValueChange={setPreferNfoPoster}
                    disabled={!enableNfoScraping}
                    trackColor={{ false: '#E5E7EB', true: colors.primary }}
                    thumbColor={Platform.OS === 'android' ? '#FFFFFF' : undefined}
                  />
                </View>
              </View>
            </ScrollView>
          )}
        </SafeAreaView>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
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
    backgroundColor: 'rgba(0, 0, 0, 0.15)',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(0, 0, 0, 0.08)',
  },
  title: {
    color: colors.textPrimary,
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  subtitle: {
    color: colors.textSecondary,
    fontSize: 11.5,
    marginTop: 2,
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
    borderColor: 'rgba(0, 0, 0, 0.03)',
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
    borderColor: 'rgba(0, 0, 0, 0.04)',
  },
  sourceItemCardActive: {
    backgroundColor: '#FFFFFF',
    borderColor: 'rgba(0, 113, 227, 0.25)',
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 3,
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
    backgroundColor: 'rgba(118, 118, 128, 0.08)',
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
    color: colors.textMuted,
    fontSize: 11.5,
    fontWeight: '700',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  typeSelectorRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 16,
  },
  typeOptionCard: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 6,
    backgroundColor: colors.surfaceSub,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.04)',
    gap: 6,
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
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.04)',
  },
  formDescription: {
    color: colors.textSecondary,
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 16,
  },
  inputLabel: {
    color: colors.textPrimary,
    fontSize: 12.5,
    fontWeight: '600',
    marginBottom: 6,
  },
  input: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.08)',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13.5,
    color: colors.textPrimary,
    marginBottom: 14,
  },
  textArea: {
    height: 80,
    textAlignVertical: 'top',
  },
  cookieHint: {
    color: colors.textMuted,
    fontSize: 11,
    lineHeight: 16,
    marginBottom: 16,
  },
  typeToggleRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 18,
  },
  typeToggleBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 8,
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
    paddingVertical: 13,
    borderRadius: 12,
    gap: 8,
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 4,
  },
  primarySubmitBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  nfoHeaderBox: {
    alignItems: 'center',
    paddingVertical: 20,
    paddingHorizontal: 16,
  },
  nfoHeaderTitle: {
    color: colors.textPrimary,
    fontSize: 17,
    fontWeight: '800',
    marginTop: 8,
    marginBottom: 6,
  },
  nfoHeaderDesc: {
    color: colors.textSecondary,
    fontSize: 12.5,
    lineHeight: 18,
    textAlign: 'center',
  },
  settingsGroupCard: {
    backgroundColor: colors.surfaceSub,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.04)',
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
    backgroundColor: 'rgba(0, 0, 0, 0.06)',
    marginVertical: 8,
  },
});
