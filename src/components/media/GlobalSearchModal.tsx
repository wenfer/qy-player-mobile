import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TextInput,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Keyboard,
  useWindowDimensions,
} from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { storageService } from '../../services/storage/storage-service';
import { clientManager } from '../../services/api/client-manager';
import { JellyfinItem } from '../../services/api/jellyfin-client';
import { mediaSourceManager } from '../../services/media-source/media-source-manager';
import { IMediaSourceProvider, UnifiedMediaItem } from '../../services/media-source/types';
import { JellyfinSourceProvider } from '../../services/media-source/providers/jellyfin-provider';
import { MemoMediaCard } from './MediaCard';
import { ThemeColors, useAppTheme } from '../../theme';

const SEARCH_HISTORY_KEY = '@qy_search_history_v1';
const MAX_HISTORY_ITEMS = 10;

export interface GlobalSearchModalProps {
  visible: boolean;
  onClose: () => void;
  onSelectMedia: (item: JellyfinItem) => void;
  onSelectUnifiedMedia?: (
    item: UnifiedMediaItem,
    seriesEpisodes?: UnifiedMediaItem[]
  ) => void;
  onPlayUnifiedMedia?: (
    item: UnifiedMediaItem,
    streamUrl?: string,
    headers?: Record<string, string>,
    seriesEpisodes?: UnifiedMediaItem[]
  ) => void;
}

type SearchItem = JellyfinItem & {
  _unifiedItem?: UnifiedMediaItem;
  _sourceType?: string;
  _sourceId?: string;
  _posterUrl?: string;
};

function unifiedToJellyfinItem(u: UnifiedMediaItem): SearchItem {
  return {
    Id: u.id,
    Name: u.title,
    Type:
      u.type === 'movie'
        ? 'Movie'
        : u.type === 'series'
        ? 'Series'
        : u.type === 'episode'
        ? 'Episode'
        : 'Video',
    Overview: u.overview,
    ProductionYear: u.year,
    CommunityRating: u.rating,
    RunTimeTicks: u.durationSeconds ? u.durationSeconds * 10000000 : undefined,
    UserData: u.playbackPositionSeconds
      ? {
          PlaybackPositionTicks: u.playbackPositionSeconds * 10000000,
        }
      : undefined,
    _unifiedItem: u,
    _sourceType: u.sourceType,
    _sourceId: u.sourceId,
    _posterUrl: u.posterUrl,
  } as SearchItem;
}

function getProviderIcon(type: string): keyof typeof MaterialCommunityIcons.glyphMap {
  switch (type) {
    case 'webdav':
      return 'folder-network';
    case 'openlist':
      return 'cloud-tags';
    case 'pan115':
      return 'cloud';
    case 'emby':
      return 'play-box';
    case 'jellyfin':
    default:
      return 'server-network';
  }
}

export const GlobalSearchModal: React.FC<GlobalSearchModalProps> = ({
  visible,
  onClose,
  onSelectMedia,
  onSelectUnifiedMedia,
  onPlayUnifiedMedia,
}) => {
  const { colors } = useAppTheme();
  const { width: windowWidth } = useWindowDimensions();
  const searchColumns = windowWidth >= 768 ? 5 : 3;
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchItem[]>([]);
  const [history, setHistory] = useState<string[]>(() => {
    const raw = storageService.preferences.getString(SEARCH_HISTORY_KEY);
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [isLoading, setIsLoading] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [selectedProviderId, setSelectedProviderId] = useState<string>('all');

  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchRequestIdRef = useRef(0);

  useEffect(() => {
    if (!visible && debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };
  }, [visible]);

  // Compute registered providers dynamically when modal becomes visible
  const providers = useMemo<IMediaSourceProvider[]>(() => {
    if (!visible) return [];
    try {
      mediaSourceManager.initCustomSources();
      const activeClient = clientManager.getActiveClient();
      if (activeClient && !mediaSourceManager.getProvider('active_client')) {
        const currentId = clientManager.getCurrentServerId() || 'active_client';
        if (!mediaSourceManager.getProvider(currentId)) {
          const defaultProvider = new JellyfinSourceProvider(
            currentId,
            '主媒体库',
            activeClient
          );
          mediaSourceManager.registerProvider(defaultProvider, true);
        }
      }
      return mediaSourceManager.getAllProviders();
    } catch {
      return [];
    }
  }, [visible]);

  const saveHistoryKeyword = useCallback(
    async (keyword: string) => {
      const trimmed = keyword.trim();
      if (!trimmed) return;
      setHistory((prev) => {
        const filtered = prev.filter((k) => k !== trimmed);
        const updated = [trimmed, ...filtered].slice(0, MAX_HISTORY_ITEMS);
        storageService.preferences.setString(SEARCH_HISTORY_KEY, JSON.stringify(updated));
        return updated;
      });
    },
    []
  );

  const clearHistory = useCallback(async () => {
    setHistory([]);
    storageService.preferences.delete(SEARCH_HISTORY_KEY);
  }, []);

  const performSearch = useCallback(
    async (searchTerm: string, providerFilterId?: string) => {
      const requestId = ++searchRequestIdRef.current;
      const q = searchTerm.trim();
      if (!q) {
        setResults([]);
        setHasSearched(false);
        setIsLoading(false);
        return;
      }

      const targetFilter = providerFilterId !== undefined ? providerFilterId : selectedProviderId;

      setIsLoading(true);
      try {
        const collectedItems: SearchItem[] = [];
        const seenIds = new Set<string>();

        // 1. Multi-source search via MediaSourceManager
        const allRegistered = mediaSourceManager.getAllProviders();
        if (allRegistered.length > 0) {
          const unifiedItems = await mediaSourceManager.searchUnified(
            q,
            targetFilter === 'all' ? undefined : targetFilter
          );

          for (const u of unifiedItems) {
            const key = `${u.sourceType}_${u.id}`;
            if (!seenIds.has(key)) {
              seenIds.add(key);
              collectedItems.push(unifiedToJellyfinItem(u));
            }
          }
        }

        // 2. Fallback to active Jellyfin/Emby client if not covered by manager
        const client = clientManager.getActiveClient();
        if (
          client &&
          (targetFilter === 'all' || targetFilter === clientManager.getCurrentServerId()) &&
          collectedItems.length === 0
        ) {
          const directItems = await client.getItems(undefined, {
            searchTerm: q,
            recursive: true,
            includeItemTypes: 'Movie,Series',
            limit: 40,
          });

          for (const item of directItems) {
            if (!seenIds.has(item.Id)) {
              seenIds.add(item.Id);
              collectedItems.push(item as SearchItem);
            }
          }
        }

        if (requestId !== searchRequestIdRef.current) return;
        setResults(collectedItems);
        setHasSearched(true);
      } catch (err) {
        if (requestId !== searchRequestIdRef.current) return;
        console.warn('Search query failed:', err);
        setResults([]);
        setHasSearched(true);
      } finally {
        if (requestId === searchRequestIdRef.current) {
          setIsLoading(false);
        }
      }
    },
    [selectedProviderId]
  );

  const handleQueryChange = (text: string) => {
    setQuery(text);
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    if (!text.trim()) {
      setResults([]);
      setHasSearched(false);
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    debounceTimerRef.current = setTimeout(() => {
      performSearch(text, selectedProviderId);
    }, 300);
  };

  const handleSelectHistoryTag = (tag: string) => {
    setQuery(tag);
    performSearch(tag, selectedProviderId);
  };

  const handleClearInput = () => {
    setQuery('');
    setResults([]);
    setHasSearched(false);
    setIsLoading(false);
  };

  const handleSelectSourceFilter = (providerId: string) => {
    setSelectedProviderId(providerId);
    if (query.trim()) {
      performSearch(query, providerId);
    }
  };

  const handleItemPress = async (item: SearchItem) => {
    if (query.trim()) {
      saveHistoryKeyword(query);
    }
    Keyboard.dismiss();

    // Check if item is from a custom mount (WebDAV / OpenList / 115)
    if (
      item._sourceType &&
      item._sourceType !== 'jellyfin' &&
      item._sourceType !== 'emby' &&
      item._unifiedItem
    ) {
      if (onSelectUnifiedMedia) {
        onClose();
        onSelectUnifiedMedia(item._unifiedItem);
        return;
      }
      if (onPlayUnifiedMedia && item._sourceId) {
        const provider = mediaSourceManager.getProvider(item._sourceId);
        if (provider) {
          try {
            const streamInfo = await provider.getStreamInfo(
              item._unifiedItem.id,
              item._unifiedItem.path
            );
            onClose();
            onPlayUnifiedMedia(item._unifiedItem, streamInfo.url, streamInfo.headers);
            return;
          } catch (err) {
            console.warn('Failed to resolve custom media stream:', err);
          }
        }
      }
    }

    onClose();
    onSelectMedia(item);
  };

  const handleClose = () => {
    Keyboard.dismiss();
    onClose();
  };

  const listEmptyComponent = useMemo(() => {
    if (isLoading) {
      return (
        <View style={styles.emptyPromptBox}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loadingText}>搜索中...</Text>
        </View>
      );
    }
    if (hasSearched) {
      return (
        <View style={styles.emptyPromptBox}>
          <MaterialCommunityIcons
            name="file-search-outline"
            size={48}
            color={colors.textMuted}
          />
          <Text style={styles.emptyPromptText}>
            未找到与 &quot;{query}&quot; 相关的影视内容
          </Text>
        </View>
      );
    }
    return undefined;
  }, [isLoading, hasSearched, query, styles, colors.primary, colors.textMuted]);

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent={false}
      onRequestClose={handleClose}
    >
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
        {/* Search Header Bar */}
        <View style={styles.searchHeader}>
          <TouchableOpacity
            style={styles.backBtn}
            onPress={handleClose}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <MaterialCommunityIcons name="arrow-left" size={24} color={colors.textPrimary} />
          </TouchableOpacity>

          <View style={styles.inputWrapper}>
            <MaterialCommunityIcons
              name="magnify"
              size={20}
              color={colors.textMuted}
              style={styles.searchIcon}
            />
            <TextInput
              style={styles.input}
              placeholder="搜索片名、剧集或文件..."
              placeholderTextColor={colors.textMuted}
              value={query}
              onChangeText={handleQueryChange}
              autoFocus
              returnKeyType="search"
              onSubmitEditing={() => {
                if (query.trim()) {
                  performSearch(query);
                  saveHistoryKeyword(query);
                }
              }}
            />
            {query.length > 0 && (
              <TouchableOpacity
                onPress={handleClearInput}
                style={styles.clearBtn}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <MaterialCommunityIcons name="close-circle" size={18} color={colors.textMuted} />
              </TouchableOpacity>
            )}
          </View>

          {isLoading && (
            <ActivityIndicator size="small" color={colors.primary} style={styles.headerSpinner} />
          )}
        </View>

        {/* Source Filter Chips (Shown when 2+ providers registered) */}
        {providers.length > 1 && (
          <View style={styles.filterBar}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filterScroll}
            >
              <TouchableOpacity
                style={[
                  styles.filterChip,
                  selectedProviderId === 'all' && styles.filterChipActive,
                ]}
                onPress={() => handleSelectSourceFilter('all')}
                activeOpacity={0.7}
              >
                <MaterialCommunityIcons
                  name="layers-triple-outline"
                  size={14}
                  color={selectedProviderId === 'all' ? '#FFFFFF' : colors.textSecondary}
                />
                <Text
                  style={[
                    styles.filterChipText,
                    selectedProviderId === 'all' && styles.filterChipTextActive,
                  ]}
                >
                  全部源
                </Text>
              </TouchableOpacity>

              {providers.map((p) => {
                const isSelected = selectedProviderId === p.id;
                return (
                  <TouchableOpacity
                    key={p.id}
                    style={[styles.filterChip, isSelected && styles.filterChipActive]}
                    onPress={() => handleSelectSourceFilter(p.id)}
                    activeOpacity={0.7}
                  >
                    <MaterialCommunityIcons
                      name={getProviderIcon(p.type)}
                      size={14}
                      color={isSelected ? '#FFFFFF' : colors.textSecondary}
                    />
                    <Text
                      style={[
                        styles.filterChipText,
                        isSelected && styles.filterChipTextActive,
                      ]}
                      numberOfLines={1}
                    >
                      {p.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        )}

        {/* Content Body */}
        {query.trim().length === 0 ? (
          /* History & Recommendations */
          <View style={styles.historyContainer}>
            {history.length > 0 ? (
              <>
                <View style={styles.historyTitleRow}>
                  <Text style={styles.sectionTitle}>最近搜索</Text>
                  <TouchableOpacity
                    onPress={clearHistory}
                    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  >
                    <Text style={styles.clearHistoryText}>清除</Text>
                  </TouchableOpacity>
                </View>
                <View style={styles.historyTagsWrapper}>
                  {history.map((tag) => (
                    <TouchableOpacity
                      key={tag}
                      style={styles.historyTag}
                      onPress={() => handleSelectHistoryTag(tag)}
                      activeOpacity={0.7}
                    >
                      <MaterialCommunityIcons name="history" size={14} color={colors.textSecondary} />
                      <Text style={styles.historyTagText}>{tag}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </>
            ) : (
              <View style={styles.emptyPromptBox}>
                <MaterialCommunityIcons
                  name="movie-search-outline"
                  size={48}
                  color={colors.textMuted}
                />
                <Text style={styles.emptyPromptText}>输入片名或关键词搜索</Text>
              </View>
            )}
          </View>
        ) : (
          /* Search Results */
          <FlashList
            key={`search_cols_${searchColumns}`}
            data={results}
            keyExtractor={(item) => `${item._sourceType || 'server'}_${item.Id}`}
            numColumns={searchColumns}
            contentContainerStyle={styles.resultsList}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => (
              <View style={styles.cardItemWrapper}>
                <MemoMediaCard
                  item={item}
                  onPress={handleItemPress}
                  aspectRatio={0.67}
                  style={{ width: '100%', marginRight: 0 }}
                />
              </View>
            )}
            ListEmptyComponent={listEmptyComponent}
          />
        )}
      </SafeAreaView>
    </Modal>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    searchHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 16,
      paddingVertical: 10,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
      backgroundColor: colors.surface,
    },
    backBtn: {
      paddingRight: 12,
    },
    inputWrapper: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surfaceSub,
      borderRadius: 10,
      paddingHorizontal: 10,
      height: 40,
      borderWidth: 1,
      borderColor: colors.border,
    },
    searchIcon: {
      marginRight: 6,
    },
    input: {
      flex: 1,
      color: colors.textPrimary,
      fontSize: 14,
      paddingVertical: 0,
    },
    clearBtn: {
      padding: 4,
    },
    headerSpinner: {
      marginLeft: 10,
    },
    filterBar: {
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
      backgroundColor: colors.surface,
    },
    filterScroll: {
      paddingHorizontal: 16,
      paddingVertical: 8,
      gap: 8,
      flexDirection: 'row',
      alignItems: 'center',
    },
    filterChip: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surfaceSub,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 14,
      gap: 5,
      borderWidth: 1,
      borderColor: colors.border,
    },
    filterChipActive: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    filterChipText: {
      color: colors.textSecondary,
      fontSize: 12,
      fontWeight: '500',
    },
    filterChipTextActive: {
      color: '#FFFFFF',
      fontWeight: '600',
    },
    historyContainer: {
      padding: 18,
    },
    historyTitleRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 12,
    },
    sectionTitle: {
      color: colors.textSecondary,
      fontSize: 13,
      fontWeight: '600',
      letterSpacing: 0.2,
    },
    clearHistoryText: {
      color: colors.textMuted,
      fontSize: 12,
    },
    historyTagsWrapper: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
    },
    historyTag: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 8,
      paddingHorizontal: 10,
      paddingVertical: 6,
      gap: 6,
    },
    historyTagText: {
      color: colors.textPrimary,
      fontSize: 13,
    },
    emptyPromptBox: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 70,
      gap: 10,
    },
    emptyPromptText: {
      color: colors.textSecondary,
      fontSize: 14,
      fontWeight: '500',
    },
    loadingText: {
      color: colors.textSecondary,
      fontSize: 13,
    },
    resultsList: {
      paddingHorizontal: 12,
      paddingTop: 12,
      paddingBottom: 24,
    },
    cardItemWrapper: {
      width: '100%',
      padding: 4,
    },
  });
