import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  TextInput,
  Keyboard,
  KeyboardAvoidingView,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { clientManager } from '../../services/api/client-manager';
import { RemoteSubtitleInfo } from '../../services/api/jellyfin-client';
import { SubtitleTrackOption } from '../../services/playback/subtitle-helper';
import { pickLocalSubtitleFile } from '../../services/playback/local-subtitle-helper';
import { useToast } from '../common/Toast';
import { darkColors as colors } from '../../theme';

interface OnlineSubtitleModalProps {
  visible: boolean;
  itemId: string;
  mediaTitle: string;
  onClose: () => void;
  onApplySubtitle: (track: SubtitleTrackOption) => void;
}

const LANGUAGES = [
  { label: '中文 (全部)', code: 'chi' },
  { label: '简体中文', code: 'chs' },
  { label: '繁体中文', code: 'cht' },
  { label: '英文', code: 'eng' },
];

function getSubtitleTrackIndex(id: string): number {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash << 5) - hash + id.charCodeAt(i);
    hash |= 0;
  }
  return 900 + (Math.abs(hash) % 500);
}

export const OnlineSubtitleModal: React.FC<OnlineSubtitleModalProps> = ({
  visible,
  itemId,
  mediaTitle,
  onClose,
  onApplySubtitle,
}) => {
  const { showSuccess, showInfo, showError } = useToast();
  const [selectedLang, setSelectedLang] = useState('chi');
  const [subtitles, setSubtitles] = useState<RemoteSubtitleInfo[]>([]);
  const [fetchedKey, setFetchedKey] = useState<string | null>(null);
  const [isApplying, setIsApplying] = useState(false);
  const [searchKeyword, setSearchKeyword] = useState('');

  const client = clientManager.getActiveClient();
  const queryKey = visible && itemId ? `${itemId}_${selectedLang}` : null;
  const isLoading = Boolean(queryKey && fetchedKey !== queryKey);

  useEffect(() => {
    let isMounted = true;
    if (!visible || !itemId || !client || !queryKey) return;

    client
      .searchRemoteSubtitles(itemId, selectedLang)
      .then((results) => {
        if (!isMounted) return;
        setSubtitles(results);
        setFetchedKey(queryKey);
      })
      .catch(() => {
        if (isMounted) {
          setSubtitles([]);
          setFetchedKey(queryKey);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [visible, itemId, selectedLang, client, queryKey]);

  const handleApply = async (sub: RemoteSubtitleInfo) => {
    if (!client) {
      showError('当前未连接到媒体服务器，无法下载在线字幕');
      return;
    }
    setIsApplying(true);
    try {
      await client.downloadRemoteSubtitle(itemId, sub.Id);

      const refreshedItem = await client.getItemDetails(itemId);
      const mediaSourceId = refreshedItem.MediaSources?.[0]?.Id || itemId;
      const subtitleStreams = (refreshedItem.MediaStreams || []).filter(
        (s): s is NonNullable<typeof refreshedItem.MediaStreams>[number] & { Index: number } =>
          s.Type === 'Subtitle' && typeof s.Index === 'number'
      );

      const normalizedName = (sub.Name || '').trim().toLowerCase();
      const normalizedLang = (sub.Language || '').trim().toLowerCase();
      const matchedStream =
        subtitleStreams.find(
          (s) =>
            normalizedName &&
            (s.DisplayTitle || '').trim().toLowerCase().includes(normalizedName)
        ) ||
        subtitleStreams
          .slice()
          .reverse()
          .find(
            (s) =>
              Boolean(s.DeliveryUrl) &&
              (!normalizedLang || (s.Language || '').trim().toLowerCase() === normalizedLang)
          ) ||
        subtitleStreams[subtitleStreams.length - 1];

      if (!matchedStream) {
        showInfo('已提交服务器下载，请稍后重新打开字幕列表刷新');
        onClose();
        return;
      }

      const rawFormat = (sub.Format || matchedStream.Codec || 'srt').toLowerCase();
      const streamFormat: 'srt' | 'vtt' = rawFormat === 'vtt' ? 'vtt' : 'srt';
      const externalUri = client.getSubtitleStreamUrl(
        itemId,
        mediaSourceId,
        matchedStream.Index,
        streamFormat
      );

      const newTrack: SubtitleTrackOption = {
        index: getSubtitleTrackIndex(sub.Id || sub.Name),
        title: sub.Name || matchedStream.DisplayTitle || `在线字幕 (${sub.Language || '中文'})`,
        language: sub.Language || matchedStream.Language || 'chi',
        streamIndex: matchedStream.Index,
        codec: matchedStream.Codec || sub.Format,
        externalUri,
        mimeType: streamFormat === 'vtt' ? 'text/vtt' : 'application/x-subrip',
        isDefault: false,
        isForced: false,
      };

      onApplySubtitle(newTrack);
      showSuccess(`已成功加载字幕: ${sub.Name}`);
      onClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '加载字幕失败';
      showError(msg);
    } finally {
      setIsApplying(false);
    }
  };

  const filteredSubtitles = subtitles.filter((s) => {
    if (!searchKeyword.trim()) return true;
    return (s.Name || '').toLowerCase().includes(searchKeyword.trim().toLowerCase());
  });

  return (
    <Modal
      visible={visible}
      transparent
      statusBarTranslucent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <TouchableOpacity
          style={StyleSheet.absoluteFill}
          activeOpacity={1}
          onPress={() => {
            Keyboard.dismiss();
            onClose();
          }}
        />
        <KeyboardAvoidingView
          style={styles.keyboardAvoiding}
          behavior="padding"
          pointerEvents="box-none"
        >
          <View style={styles.modalContent}>
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <MaterialCommunityIcons name="subtitles-outline" size={22} color={colors.primary} />
              <Text style={styles.title}>在线字幕搜索</Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <MaterialCommunityIcons name="close" size={20} color="#9CA3AF" />
            </TouchableOpacity>
          </View>

          <Text style={styles.mediaTitleText} numberOfLines={1}>
            当前影视: {mediaTitle || '未命名'}
          </Text>

          {/* Local Subtitle File Import Banner */}
          <TouchableOpacity
            style={styles.localImportBanner}
            onPress={async () => {
              try {
                const file = await pickLocalSubtitleFile();
                if (!file) return;
                onApplySubtitle({
                  index: 999,
                  title: `[本地] ${file.name}`,
                  language: selectedLang,
                  isDefault: false,
                  isForced: false,
                  externalUri: file.uri,
                  mimeType: file.type,
                });
                showSuccess(`已成功载入本地字幕: ${file.name}`);
                onClose();
              } catch (err: unknown) {
                const msg = err instanceof Error ? err.message : '选择文件失败';
                showError(msg);
              }
            }}
            activeOpacity={0.8}
          >
            <MaterialCommunityIcons name="file-document-outline" size={17} color="#E5E7EB" />
            <Text style={styles.localImportBannerText} numberOfLines={1}>
              导入本地字幕 (.srt / .vtt / .ass)
            </Text>
            <MaterialCommunityIcons name="chevron-right" size={16} color="#9CA3AF" />
          </TouchableOpacity>

          {/* Language Selector */}
          <View style={styles.langRow}>
            {LANGUAGES.map((lang) => {
              const isSelected = selectedLang === lang.code;
              return (
                <TouchableOpacity
                  key={lang.code}
                  style={[styles.langPill, isSelected && styles.langPillActive]}
                  onPress={() => setSelectedLang(lang.code)}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.langText, isSelected && styles.langTextActive]}>
                    {lang.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Keyword Search Input */}
          <View style={styles.searchBar}>
            <MaterialCommunityIcons name="magnify" size={18} color="#6B7280" />
            <TextInput
              style={styles.searchInput}
              placeholder="按字幕名过滤..."
              placeholderTextColor="#6B7280"
              value={searchKeyword}
              onChangeText={setSearchKeyword}
              autoCorrect={false}
              autoCapitalize="none"
            />
            {searchKeyword.length > 0 && (
              <TouchableOpacity onPress={() => setSearchKeyword('')}>
                <MaterialCommunityIcons name="close-circle" size={16} color="#9CA3AF" />
              </TouchableOpacity>
            )}
          </View>

          {/* Results List */}
          {isLoading ? (
            <View style={styles.centerBox}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={styles.loadingText}>搜索中...</Text>
            </View>
          ) : filteredSubtitles.length === 0 ? (
            <View style={styles.centerBox}>
              <MaterialCommunityIcons name="cloud-search-outline" size={40} color="#4B5563" />
              <Text style={styles.emptyTitle}>未找到匹配字幕</Text>
              <Text style={styles.emptySubtitle}>
                请确认服务端已开启字幕插件，或切换语言重试
              </Text>
            </View>
          ) : (
            <ScrollView
              style={styles.list}
              contentContainerStyle={{ paddingVertical: 8 }}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {filteredSubtitles.map((sub) => (
                <View key={sub.Id} style={styles.subCard}>
                  <View style={styles.subInfo}>
                    <Text style={styles.subName} numberOfLines={2}>
                      {sub.Name}
                    </Text>
                    <View style={styles.badgeRow}>
                      {sub.Format && (
                        <View style={styles.badge}>
                          <Text style={styles.badgeText}>{sub.Format.toUpperCase()}</Text>
                        </View>
                      )}
                      {sub.Language && (
                        <View style={styles.badge}>
                          <Text style={styles.badgeText}>{sub.Language}</Text>
                        </View>
                      )}
                      {sub.ProviderName && (
                        <Text style={styles.providerText}>源: {sub.ProviderName}</Text>
                      )}
                    </View>
                  </View>

                  <TouchableOpacity
                    style={[styles.applyBtn, isApplying && styles.applyBtnDisabled]}
                    onPress={() => handleApply(sub)}
                    disabled={isApplying}
                    activeOpacity={0.8}
                  >
                    <Text style={styles.applyBtnText}>加载</Text>
                  </TouchableOpacity>
                </View>
              ))}
            </ScrollView>
          )}
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
  },
  keyboardAvoiding: {
    flex: 1,
    width: '100%',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalContent: {
    width: '100%',
    maxWidth: 480,
    maxHeight: '80%',
    backgroundColor: '#131722',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    padding: 18,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 6,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    color: '#F3F4F6',
    fontSize: 17,
    fontWeight: '700',
  },
  closeBtn: {
    padding: 4,
  },
  mediaTitleText: {
    color: '#9CA3AF',
    fontSize: 12,
    marginBottom: 12,
  },
  langRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  langPill: {
    flex: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    paddingVertical: 6,
    borderRadius: 8,
    alignItems: 'center',
  },
  langPillActive: {
    backgroundColor: 'rgba(59, 130, 246, 0.25)',
    borderWidth: 1,
    borderColor: '#60A5FA',
  },
  langText: {
    color: '#9CA3AF',
    fontSize: 12,
    fontWeight: '500',
  },
  langTextActive: {
    color: '#93C5FD',
    fontWeight: '600',
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderRadius: 8,
    paddingHorizontal: 10,
    height: 36,
    marginBottom: 10,
    gap: 6,
  },
  searchInput: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 13,
    padding: 0,
  },
  centerBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 36,
    paddingHorizontal: 16,
  },
  loadingText: {
    color: '#9CA3AF',
    fontSize: 13,
    marginTop: 10,
  },
  emptyTitle: {
    color: '#E5E7EB',
    fontSize: 15,
    fontWeight: '600',
    marginTop: 12,
  },
  emptySubtitle: {
    color: '#9CA3AF',
    fontSize: 12,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 18,
  },
  list: {
    maxHeight: 280,
  },
  subCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderRadius: 10,
    padding: 10,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
  },
  subInfo: {
    flex: 1,
    marginRight: 12,
  },
  subName: {
    color: '#E5E7EB',
    fontSize: 13,
    fontWeight: '500',
    lineHeight: 18,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 6,
    gap: 6,
  },
  badge: {
    backgroundColor: 'rgba(59, 130, 246, 0.2)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  badgeText: {
    color: '#93C5FD',
    fontSize: 11,
    fontWeight: '600',
  },
  providerText: {
    color: '#6B7280',
    fontSize: 11,
  },
  applyBtn: {
    backgroundColor: colors.primary,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 8,
  },
  applyBtnDisabled: {
    opacity: 0.5,
  },
  applyBtnText: {
    color: '#0B0D14',
    fontSize: 12,
    fontWeight: '700',
  },
  localImportBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 12,
  },
  localImportBannerText: {
    flex: 1,
    color: '#F3F4F6',
    fontSize: 12,
    fontWeight: '600',
  },
});
