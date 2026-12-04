import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  ActivityIndicator,
  NativeSyntheticEvent,
  NativeScrollEvent,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { CustomSourceConfig } from '../../../services/storage/types';
import { UnifiedMediaItem } from '../../../services/media-source/types';
import { ThemeColors, useAppTheme } from '../../../theme';

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb.toFixed(2)} GB`;
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

export interface CustomMountsBrowserProps {
  customSources: CustomSourceConfig[];
  selectedSourceId: string | null;
  currentPath: string;
  hasPathHistory: boolean;
  isCustomLoading: boolean;
  customItems: UnifiedMediaItem[];
  customListRef: React.RefObject<FlatList<UnifiedMediaItem> | null>;
  onSelectSource: (source: CustomSourceConfig) => void;
  onOpenSourceCenter?: () => void;
  onNavigateBack: () => void;
  onOpenFolder: (folder: UnifiedMediaItem) => void;
  onPlayCustomItem: (item: UnifiedMediaItem) => void;
  onCustomItemLongPress: (item: UnifiedMediaItem) => void;
  onListScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => void;
  onListLayout: () => void;
}

export const CustomMountsBrowser: React.FC<CustomMountsBrowserProps> = ({
  customSources,
  selectedSourceId,
  currentPath,
  hasPathHistory,
  isCustomLoading,
  customItems,
  customListRef,
  onSelectSource,
  onOpenSourceCenter,
  onNavigateBack,
  onOpenFolder,
  onPlayCustomItem,
  onCustomItemLongPress,
  onListScroll,
  onListLayout,
}) => {
  const { colors } = useAppTheme();
  const styles = React.useMemo(() => createStyles(colors), [colors]);

  return (
    <View style={styles.customContainer}>
      {/* Sources Selector Bar */}
      <View style={styles.customSourceBar}>
        <FlatList
          horizontal
          showsHorizontalScrollIndicator={false}
          data={customSources}
          keyExtractor={(s) => s.id}
          contentContainerStyle={styles.customSourceScroll}
          renderItem={({ item: source }) => {
            const isSelected = source.id === selectedSourceId;
            return (
              <TouchableOpacity
                style={[
                  styles.sourcePill,
                  isSelected && styles.sourcePillActive,
                ]}
                onPress={() => onSelectSource(source)}
                activeOpacity={0.8}
              >
                <MaterialCommunityIcons
                  name={source.type === 'webdav' ? 'folder-network' : 'cloud'}
                  size={14}
                  color={isSelected ? colors.primary : colors.textSecondary}
                />
                <Text
                  style={[
                    styles.sourcePillText,
                    isSelected && styles.sourcePillTextActive,
                  ]}
                >
                  {source.name}
                </Text>
              </TouchableOpacity>
            );
          }}
        />
      </View>

      {/* Empty State: No Custom Sources Added */}
      {customSources.length === 0 ? (
        <View style={styles.emptySourcesContainer}>
          <View style={styles.emptyIconCircle}>
            <MaterialCommunityIcons
              name="folder-network-outline"
              size={42}
              color={colors.textMuted}
            />
          </View>
          <Text style={styles.emptySourcesTitle}>暂无挂载源</Text>
          <Text style={styles.emptySourcesSubtitle}>
            添加 WebDAV 或 OpenList
          </Text>
          <TouchableOpacity
            style={styles.emptyAddButton}
            onPress={onOpenSourceCenter}
            activeOpacity={0.8}
          >
            <MaterialCommunityIcons name="plus" size={16} color="#FFFFFF" />
            <Text style={styles.emptyAddButtonText}>添加挂载</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <>
          {/* Path Navigation Bar */}
          <View style={styles.pathNavBar}>
            {hasPathHistory ? (
              <TouchableOpacity
                style={styles.backFolderBtn}
                onPress={onNavigateBack}
                activeOpacity={0.7}
              >
                <MaterialCommunityIcons
                  name="arrow-left"
                  size={18}
                  color={colors.textPrimary}
                />
                <Text style={styles.backFolderText}>返回上级</Text>
              </TouchableOpacity>
            ) : null}
            <Text style={styles.pathText} numberOfLines={1}>
              {currentPath}
            </Text>
          </View>

          {/* Directory Content List */}
          {isCustomLoading ? (
            <View style={styles.loadingBox}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={styles.loadingText}>加载中...</Text>
            </View>
          ) : customItems.length === 0 ? (
            <View style={styles.emptyBox}>
              <MaterialCommunityIcons
                name="folder-open-outline"
                size={40}
                color={colors.textMuted}
              />
              <Text style={styles.emptyTitle}>空目录</Text>
            </View>
          ) : (
            <FlatList
              ref={customListRef}
              data={customItems}
              keyExtractor={(item) => item.id}
              contentContainerStyle={styles.customListContent}
              onScroll={onListScroll}
              scrollEventThrottle={16}
              onLayout={onListLayout}
              renderItem={({ item }) => {
                if (item.isFolder) {
                  return (
                    <TouchableOpacity
                      style={styles.customItemCard}
                      onPress={() => onOpenFolder(item)}
                      activeOpacity={0.7}
                    >
                      <View style={styles.folderIconBox}>
                        <MaterialCommunityIcons
                          name="folder"
                          size={24}
                          color={colors.warning}
                        />
                      </View>
                      <View style={styles.customItemInfo}>
                        <Text
                          style={styles.customItemTitle}
                          numberOfLines={1}
                        >
                          {item.title}
                        </Text>
                      </View>
                      <MaterialCommunityIcons
                        name="chevron-right"
                        size={20}
                        color={colors.textMuted}
                      />
                    </TouchableOpacity>
                  );
                }

                // Media File (Video / Audio)
                const isAudio = item.type === 'audio';
                return (
                  <TouchableOpacity
                    style={styles.customItemCard}
                    onPress={() => onPlayCustomItem(item)}
                    onLongPress={() => onCustomItemLongPress(item)}
                    activeOpacity={0.7}
                  >
                    {item.posterUrl ? (
                      <Image
                        source={{ uri: item.posterUrl }}
                        style={styles.customPoster}
                        contentFit="cover"
                      />
                    ) : (
                      <View style={styles.mediaIconBox}>
                        <MaterialCommunityIcons
                          name={isAudio ? 'music-note' : 'play-circle-outline'}
                          size={24}
                          color={colors.primary}
                        />
                      </View>
                    )}
                    <View style={styles.customItemInfo}>
                      <Text
                        style={styles.customItemTitle}
                        numberOfLines={1}
                      >
                        {item.title}
                      </Text>
                      {(formatBytes(item.sizeBytes) || item.overview) ? (
                        <Text style={styles.customItemMeta}>
                          {[formatBytes(item.sizeBytes), item.overview].filter(Boolean).join(' · ')}
                        </Text>
                      ) : null}
                    </View>
                  </TouchableOpacity>
                );
              }}
            />
          )}
        </>
      )}
    </View>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    loadingBox: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    loadingText: {
      color: colors.textSecondary,
      fontSize: 13,
      marginTop: 12,
    },
    emptyBox: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 30,
    },
    emptyTitle: {
      color: colors.textPrimary,
      fontSize: 16,
      fontWeight: '700',
      marginTop: 12,
      textAlign: 'center',
    },
    customContainer: {
      flex: 1,
    },
    customSourceBar: {
      paddingBottom: 12,
    },
    customSourceScroll: {
      paddingHorizontal: 20,
    },
    sourcePill: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 14,
      paddingVertical: 7,
      borderRadius: 18,
      backgroundColor: 'rgba(118, 118, 128, 0.08)',
      marginRight: 8,
      borderWidth: 1,
      borderColor: 'transparent',
      gap: 6,
    },
    sourcePillActive: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    sourcePillText: {
      color: colors.textSecondary,
      fontSize: 12,
      fontWeight: '500',
    },
    sourcePillTextActive: {
      color: '#FFFFFF',
      fontWeight: '600',
    },
    pathNavBar: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 20,
      paddingVertical: 10,
      backgroundColor: 'rgba(118, 118, 128, 0.06)',
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: 'rgba(0, 0, 0, 0.08)',
      gap: 10,
    },
    backFolderBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surface,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 8,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: 'rgba(0, 0, 0, 0.1)',
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.05,
      shadowRadius: 1,
      elevation: 1,
      gap: 4,
    },
    backFolderText: {
      color: colors.textPrimary,
      fontSize: 12,
      fontWeight: '600',
    },
    pathText: {
      color: colors.textSecondary,
      fontSize: 12,
      flex: 1,
      fontVariant: ['tabular-nums'],
    },
    customListContent: {
      paddingHorizontal: 20,
      paddingTop: 12,
      paddingBottom: 110,
    },
    customItemCard: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surface,
      borderRadius: 14,
      padding: 12,
      marginBottom: 8,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: 'rgba(0, 0, 0, 0.06)',
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.04,
      shadowRadius: 6,
      elevation: 1,
    },
    folderIconBox: {
      width: 42,
      height: 42,
      borderRadius: 11,
      backgroundColor: colors.warningLight,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: 12,
    },
    mediaIconBox: {
      width: 42,
      height: 42,
      borderRadius: 11,
      backgroundColor: colors.primaryLight,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: 12,
    },
    customPoster: {
      width: 42,
      height: 56,
      borderRadius: 8,
      marginRight: 12,
    },
    customItemInfo: {
      flex: 1,
    },
    customItemTitle: {
      color: colors.textPrimary,
      fontSize: 14,
      fontWeight: '600',
    },
    customItemMeta: {
      color: colors.textSecondary,
      fontSize: 11,
      marginTop: 4,
    },
    emptySourcesContainer: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 32,
    },
    emptyIconCircle: {
      width: 76,
      height: 76,
      borderRadius: 38,
      backgroundColor: colors.surfaceSub,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 16,
    },
    emptySourcesTitle: {
      color: colors.textPrimary,
      fontSize: 17,
      fontWeight: '600',
      marginBottom: 6,
    },
    emptySourcesSubtitle: {
      color: colors.textSecondary,
      fontSize: 13,
      textAlign: 'center',
      lineHeight: 18,
      marginBottom: 20,
    },
    emptyAddButton: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.primary,
      paddingHorizontal: 20,
      paddingVertical: 12,
      borderRadius: 12,
      gap: 6,
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.08,
      shadowRadius: 3,
      elevation: 2,
    },
    emptyAddButtonText: {
      color: '#FFFFFF',
      fontSize: 14,
      fontWeight: '600',
    },
  });
