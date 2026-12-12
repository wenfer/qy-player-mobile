import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  ScrollView,
  ActivityIndicator,
  StatusBar,
  useWindowDimensions,
} from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import {
  JellyfinItem,
} from '../../services/api/jellyfin-client';
import { UnifiedMediaItem } from '../../services/media-source/types';
import { MemoMediaCard } from '../../components/media/MediaCard';
import { MediaQuickActionModal } from '../../components/media/MediaQuickActionModal';
import { GlobalSearchModal } from '../../components/media/GlobalSearchModal';
import { AddToPlaylistModal } from '../../components/media/AddToPlaylistModal';
import { ExternalPlayerModal } from '../../components/player/ExternalPlayerModal';
import { Pan115Screen, Pan115PlayPayload } from '../pan115/Pan115Screen';
import { useDownloadStore } from '../../services/storage/download-store';
import {
  SORT_OPTIONS,
} from '../../services/api/library-filter-helper';
import { useToast } from '../../components/common/Toast';
import { ThemeColors, useAppTheme } from '../../theme';
import { useTabContentBottomPadding } from '../../theme/useTabContentBottomPadding';
import { LibraryFilterModal } from './components/LibraryFilterModal';
import { CustomSourceActionModal } from './components/CustomSourceActionModal';
import { LibraryBatchActionBar } from './components/LibraryBatchActionBar';
import { CustomMountsBrowser } from './components/CustomMountsBrowser';
import {
  LIBRARY_VIEW_MODE_KEY,
  LibrarySourceTabMode,
  LibraryViewMode,
  useLibrariesData,
} from './useLibrariesData';

export { LIBRARY_VIEW_MODE_KEY };
export type { LibrarySourceTabMode, LibraryViewMode };

export interface LibrariesScreenProps {
  onSelectMedia: (item: JellyfinItem) => void;
  onSelectUnifiedMedia?: (
    item: UnifiedMediaItem,
    seriesEpisodes?: UnifiedMediaItem[]
  ) => void;
  onPlayMedia?: (item: JellyfinItem) => void;
  onPlay115Video?: (payload: Pan115PlayPayload) => void;
  onPlayUnifiedMedia?: (
    item: UnifiedMediaItem,
    streamUrl?: string,
    headers?: Record<string, string>,
    seriesEpisodes?: UnifiedMediaItem[]
  ) => void;
  initialMode?: LibrarySourceTabMode;
  initialLibraryId?: string | null;
  onOpenSourceCenter?: () => void;
  onBatchModeChange?: (active: boolean) => void;
  isFocused?: boolean;
}

export const LibrariesScreen: React.FC<LibrariesScreenProps> = ({
  onSelectMedia,
  onSelectUnifiedMedia,
  onPlayMedia,
  onPlay115Video,
  onPlayUnifiedMedia,
  initialMode = 'server',
  initialLibraryId = null,
  onOpenSourceCenter,
  onBatchModeChange,
  isFocused = true,
}) => {
  const { colors, isDark } = useAppTheme();
  const tabBottomPadding = useTabContentBottomPadding(110);
  const styles = React.useMemo(() => createStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  const { showError, showSuccess, showInfo } = useToast();

  const { width: rawWindowWidth } = useWindowDimensions();
  const [focusedWindowWidth, setFocusedWindowWidth] = useState(rawWindowWidth);
  if (isFocused && rawWindowWidth > 0 && focusedWindowWidth !== rawWindowWidth) {
    setFocusedWindowWidth(rawWindowWidth);
  }
  const windowWidth = isFocused ? rawWindowWidth : focusedWindowWidth;

  const [showSearch, setShowSearch] = useState(false);
  const [showFilterModal, setShowFilterModal] = useState(false);
  const [showBatchAddToPlaylist, setShowBatchAddToPlaylist] = useState(false);

  const {
    client,
    viewMode,
    handleSetViewMode,
    gridPadding,
    gridGap,
    effectiveColumns,
    cardWidth,
    tabMode,
    setTabMode,
    libraries,
    selectedLibraryId,
    setSelectedLibraryId,
    items,
    visibleServerItems,
    isLoading,
    isLoadingMore,
    serverListRef,
    customListRef,
    restoreServerScrollPosition,
    restoreCustomScrollPosition,
    handleServerListScroll,
    handleCustomListScroll,
    selectedSort,
    setSelectedSort,
    sortOrder,
    setSortOrder,
    selectedGenre,
    setSelectedGenre,
    selectedStatus,
    setSelectedStatus,
    selectedYearRange,
    setSelectedYearRange,
    selectedMinRating,
    setSelectedMinRating,
    activeFilterCount,
    handleResetFilters,
    customSources,
    selectedSourceId,
    setUserSelectedSourceId,
    currentPath,
    setCurrentPath,
    pathHistory,
    setPathHistory,
    customItems,
    isCustomLoading,
    quickActionItem,
    setQuickActionItem,
    playlistTargetItem,
    setPlaylistTargetItem,
    isBatchMode,
    setIsBatchMode,
    selectedItemIds,
    selectedItemsList,
    handleToggleItemSelection,
    handleSelectAll,
    handleDeselectAll,
    handleExitBatchMode,
    handleBatchMarkPlayed,
    handleBatchMarkUnplayed,
    handleBatchDownload,
    handleCardLongPress,
    handleTogglePlayedFromQuickAction,
    handleToggleFavoriteFromQuickAction,
    handleLoadMore,
    handleOpenFolder,
    handleNavigateBack,
    customExternalTarget,
    setCustomExternalTarget,
    customQuickActionItem,
    setCustomQuickActionItem,
    handlePlayCustomItem,
    handlePressCustomItem,
    handleCustomItemLongPress,
    handleCustomExternalPlay,
    handleCustomOfflineDownload,
  } = useLibrariesData({
    initialMode,
    initialLibraryId,
    isFocused,
    windowWidth,
    onSelectUnifiedMedia,
    onPlayUnifiedMedia,
    onBatchModeChange,
    showError,
    showSuccess,
    showInfo,
  });

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <View style={styles.container}>
        {/* Header with Segmented Source Mode Toggle & Search / Batch Mode */}
        <View style={styles.header}>
          {isBatchMode ? (
            <View style={styles.batchHeaderRow}>
              <View style={styles.batchCountBadge}>
                <MaterialCommunityIcons
                  name="checkbox-multiple-marked"
                  size={16}
                  color={colors.primary}
                />
                <Text style={styles.batchCountText}>已选 {selectedItemIds.size} 项</Text>
              </View>
              <View style={styles.batchHeaderActions}>
                <TouchableOpacity
                  style={styles.batchHeaderBtn}
                  onPress={
                    selectedItemIds.size === items.length && items.length > 0
                      ? handleDeselectAll
                      : handleSelectAll
                  }
                  activeOpacity={0.7}
                >
                  <Text style={styles.batchHeaderBtnText}>
                    {selectedItemIds.size === items.length && items.length > 0
                      ? '取消全选'
                      : '全选'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.batchHeaderBtn, styles.batchDoneBtn]}
                  onPress={handleExitBatchMode}
                  activeOpacity={0.7}
                >
                  <Text style={styles.batchDoneBtnText}>完成</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            <View style={styles.headerTopRow}>
              <View style={styles.segmentToggle}>
                <TouchableOpacity
                  style={[
                    styles.segmentBtn,
                    tabMode === 'server' && styles.segmentBtnActive,
                  ]}
                  onPress={() => setTabMode('server')}
                  activeOpacity={0.8}
                >
                  <Text
                    style={[
                      styles.segmentBtnText,
                      tabMode === 'server' && styles.segmentBtnTextActive,
                    ]}
                  >
                    服务器
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.segmentBtn,
                    tabMode === 'custom' && styles.segmentBtnActive,
                  ]}
                  onPress={() => {
                    if (isBatchMode) handleExitBatchMode();
                    setTabMode('custom');
                  }}
                  activeOpacity={0.8}
                >
                  <Text
                    style={[
                      styles.segmentBtnText,
                      tabMode === 'custom' && styles.segmentBtnTextActive,
                    ]}
                  >
                    挂载源
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.segmentBtn,
                    tabMode === 'pan115' && styles.segmentBtnActive,
                  ]}
                  onPress={() => {
                    if (isBatchMode) handleExitBatchMode();
                    setTabMode('pan115');
                  }}
                  activeOpacity={0.8}
                >
                  <Text
                    style={[
                      styles.segmentBtnText,
                      tabMode === 'pan115' && styles.segmentBtnTextActive,
                    ]}
                  >
                    115网盘
                  </Text>
                </TouchableOpacity>
              </View>

              <View style={styles.headerActionsRow}>
                {tabMode === 'server' && Boolean(client) && items.length > 0 && (
                  <TouchableOpacity
                    style={styles.headerBatchBtn}
                    onPress={() => setIsBatchMode(true)}
                    activeOpacity={0.75}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    accessibilityRole="button"
                    accessibilityLabel="批量管理"
                  >
                    <MaterialCommunityIcons
                      name="checkbox-multiple-marked-outline"
                      size={18}
                      color={colors.textPrimary}
                    />
                  </TouchableOpacity>
                )}

                {tabMode === 'custom' && (
                  <TouchableOpacity
                    style={styles.headerBatchBtn}
                    onPress={onOpenSourceCenter}
                    activeOpacity={0.75}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    accessibilityRole="button"
                    accessibilityLabel="添加挂载源"
                  >
                    <MaterialCommunityIcons
                      name="plus"
                      size={20}
                      color={colors.primary}
                    />
                  </TouchableOpacity>
                )}

                <TouchableOpacity
                  style={styles.headerSearchBtn}
                  onPress={() => setShowSearch(true)}
                  activeOpacity={0.75}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  accessibilityRole="button"
                  accessibilityLabel="搜索"
                >
                  <MaterialCommunityIcons name="magnify" size={20} color={colors.textPrimary} />
                </TouchableOpacity>
              </View>
            </View>
          )}
        </View>

        {/* 1. SERVER MEDIA MODE (Jellyfin/Emby) */}
        {tabMode === 'server' && (
          <>
            {/* Library Selector Pills */}
            <View style={styles.librariesSelector}>
              <FlatList
                horizontal
                showsHorizontalScrollIndicator={false}
                data={libraries}
                keyExtractor={(lib) => lib.Id}
                contentContainerStyle={styles.librariesScroll}
                renderItem={({ item: lib }) => {
                  const isSelected = lib.Id === selectedLibraryId;
                  return (
                    <TouchableOpacity
                      style={[styles.libPill, isSelected && styles.libPillActive]}
                      onPress={() => setSelectedLibraryId(lib.Id)}
                      activeOpacity={0.8}
                    >
                      <Text
                        style={[
                          styles.libPillText,
                          isSelected && styles.libPillTextActive,
                        ]}
                      >
                        {lib.Name}
                      </Text>
                    </TouchableOpacity>
                  );
                }}
              />
            </View>

            {/* Compact Filter, Sort & View Toolbar */}
            {selectedLibraryId && (
              <View style={styles.compactToolbarRow}>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.compactToolbarScroll}
                >
                  <View style={styles.viewModeToggleGroup}>
                    <TouchableOpacity
                      style={[
                        styles.viewModeBtn,
                        viewMode === 'poster' && styles.viewModeBtnActive,
                      ]}
                      onPress={() => handleSetViewMode('poster')}
                      activeOpacity={0.7}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      accessibilityRole="button"
                      accessibilityLabel="海报网格视图"
                    >
                      <MaterialCommunityIcons
                        name="view-grid-outline"
                        size={15}
                        color={viewMode === 'poster' ? colors.primary : colors.textMuted}
                      />
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[
                        styles.viewModeBtn,
                        viewMode === 'backdrop' && styles.viewModeBtnActive,
                      ]}
                      onPress={() => handleSetViewMode('backdrop')}
                      activeOpacity={0.7}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      accessibilityRole="button"
                      accessibilityLabel="剧照画幅视图"
                    >
                      <MaterialCommunityIcons
                        name="view-compact-outline"
                        size={15}
                        color={viewMode === 'backdrop' ? colors.primary : colors.textMuted}
                      />
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[
                        styles.viewModeBtn,
                        viewMode === 'list' && styles.viewModeBtnActive,
                      ]}
                      onPress={() => handleSetViewMode('list')}
                      activeOpacity={0.7}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      accessibilityRole="button"
                      accessibilityLabel="图文列表视图"
                    >
                      <MaterialCommunityIcons
                        name="format-list-bulleted"
                        size={15}
                        color={viewMode === 'list' ? colors.primary : colors.textMuted}
                      />
                    </TouchableOpacity>
                  </View>

                  {/* Current Sort Pill */}
                  <TouchableOpacity
                    style={[styles.compactToolBtn, styles.compactToolBtnActive]}
                    onPress={() =>
                      setSortOrder((prev) => (prev === 'Ascending' ? 'Descending' : 'Ascending'))
                    }
                    onLongPress={() => setShowFilterModal(true)}
                    activeOpacity={0.75}
                  >
                    <MaterialCommunityIcons name="sort" size={14} color={colors.primary} />
                    <Text style={styles.compactToolTextActive} numberOfLines={1}>
                      {SORT_OPTIONS.find((s) => s.key === selectedSort)?.label || '排序'}
                    </Text>
                    <MaterialCommunityIcons
                      name={sortOrder === 'Ascending' ? 'arrow-up' : 'arrow-down'}
                      size={12}
                      color={colors.primary}
                    />
                  </TouchableOpacity>

                  {/* Unified Filter Sheet Trigger */}
                  <TouchableOpacity
                    style={[
                      styles.compactToolBtn,
                      activeFilterCount > 0 && styles.compactToolBtnActive,
                    ]}
                    onPress={() => setShowFilterModal(true)}
                    activeOpacity={0.75}
                  >
                    <MaterialCommunityIcons
                      name="tune-variant"
                      size={14}
                      color={activeFilterCount > 0 ? colors.primary : colors.textSecondary}
                    />
                    <Text
                      style={[
                        styles.compactToolText,
                        activeFilterCount > 0 && styles.compactToolTextActive,
                      ]}
                      numberOfLines={1}
                    >
                      筛选
                      {selectedGenre !== '全部' ? ` · ${selectedGenre}` : ''}
                    </Text>
                    {activeFilterCount > 0 && (
                      <View style={styles.advFilterCountBadge}>
                        <Text style={styles.advFilterCountText}>{activeFilterCount}</Text>
                      </View>
                    )}
                  </TouchableOpacity>
                </ScrollView>
              </View>
            )}

            {/* Media Grid */}
            {!client ? (
              <View style={styles.emptyBox}>
                <MaterialCommunityIcons
                  name="server-network-off"
                  size={44}
                  color={colors.textMuted}
                />
                <Text style={styles.emptyTitle}>未连接媒体服务器</Text>
                <Text style={styles.emptySubtitle}>
                  连接 Emby / Jellyfin 服务器以浏览片库，或切换至挂载源
                </Text>
                <TouchableOpacity
                  style={styles.connectServerSmallBtn}
                  onPress={onOpenSourceCenter}
                  activeOpacity={0.8}
                >
                  <MaterialCommunityIcons name="plus-circle" size={16} color="#FFFFFF" />
                  <Text style={styles.connectServerSmallBtnText}>添加服务器</Text>
                </TouchableOpacity>
              </View>
            ) : isLoading && items.length === 0 ? (
              <View style={styles.loadingBox}>
                <ActivityIndicator size="small" color={colors.primary} />
                <Text style={styles.loadingText}>加载中...</Text>
              </View>
            ) : visibleServerItems.length === 0 ? (
              <View style={styles.emptyBox}>
                <MaterialCommunityIcons
                  name="folder-outline"
                  size={40}
                  color="#7a8296"
                />
                <Text style={styles.emptyTitle}>
                  {activeFilterCount > 0 ? '没有符合当前筛选条件的媒体' : '暂无内容'}
                </Text>
                {activeFilterCount > 0 && (
                  <TouchableOpacity
                    style={styles.connectServerSmallBtn}
                    onPress={handleResetFilters}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityLabel="重置筛选"
                  >
                    <MaterialCommunityIcons name="filter-remove-outline" size={16} color="#FFFFFF" />
                    <Text style={styles.connectServerSmallBtnText}>重置筛选</Text>
                  </TouchableOpacity>
                )}
              </View>
            ) : (
              <FlashList
                ref={serverListRef}
                key={`media_grid_${viewMode}_${effectiveColumns}`}
                data={visibleServerItems}
                keyExtractor={(item) => item.Id}
                numColumns={effectiveColumns}
                contentContainerStyle={{
                  paddingTop: 8,
                  paddingBottom: tabBottomPadding,
                  paddingHorizontal: effectiveColumns > 1 ? gridPadding - gridGap / 2 : gridPadding,
                }}
                onScroll={handleServerListScroll}
                scrollEventThrottle={16}
                onLayout={restoreServerScrollPosition}
                renderItem={({ item }) => (
                  <View
                    style={{
                      width: '100%',
                      paddingHorizontal: effectiveColumns > 1 ? gridGap / 2 : 0,
                      marginBottom: effectiveColumns > 1 ? 16 : 10,
                    }}
                  >
                    <MemoMediaCard
                      item={item}
                      variant={viewMode}
                      columns={effectiveColumns}
                      onPress={
                        isBatchMode
                          ? () => handleToggleItemSelection(item.Id)
                          : onSelectMedia
                      }
                      onLongPress={isBatchMode ? undefined : handleCardLongPress}
                      isSelectable={isBatchMode}
                      isSelected={selectedItemIds.has(item.Id)}
                      style={
                        effectiveColumns > 1
                          ? { width: cardWidth ?? '100%', marginRight: 0 }
                          : undefined
                      }
                    />
                  </View>
                )}
                onEndReached={handleLoadMore}
                onEndReachedThreshold={0.5}
                ListFooterComponent={
                  isLoadingMore ? (
                    <ActivityIndicator
                      size="small"
                      color={colors.primary}
                      style={{ marginVertical: 16 }}
                    />
                  ) : undefined
                }
              />
            )}
          </>
        )}

        {/* 2. CUSTOM MOUNTS MODE (WebDAV / OpenList) */}
        {tabMode === 'custom' && (
          <CustomMountsBrowser
            customSources={customSources}
            selectedSourceId={selectedSourceId}
            currentPath={currentPath}
            hasPathHistory={pathHistory.length > 0}
            isCustomLoading={isCustomLoading}
            customItems={customItems}
            customListRef={customListRef}
            onSelectSource={(source) => {
              setUserSelectedSourceId(source.id);
              setCurrentPath(source.basePath || '/');
              setPathHistory([]);
            }}
            onOpenSourceCenter={onOpenSourceCenter}
            onNavigateBack={handleNavigateBack}
            onOpenFolder={handleOpenFolder}
            onPlayCustomItem={handlePressCustomItem}
            onCustomItemLongPress={handleCustomItemLongPress}
            onListScroll={handleCustomListScroll}
            onListLayout={restoreCustomScrollPosition}
          />
        )}

        {/* 3. 115 CLOUD MODE */}
        {tabMode === 'pan115' && (
          <View style={styles.customContainer}>
            <Pan115Screen
              embedded
              isFocused={isFocused}
              onPlayVideo={(payload) => onPlay115Video?.(payload)}
              onSelectUnifiedMedia={onSelectUnifiedMedia}
            />
          </View>
        )}

        {/* Floating Batch Action Bar */}
        {isBatchMode && (
          <LibraryBatchActionBar
            selectedCount={selectedItemIds.size}
            insets={insets}
            onMarkPlayed={handleBatchMarkPlayed}
            onMarkUnplayed={handleBatchMarkUnplayed}
            onAddToPlaylist={() => setShowBatchAddToPlaylist(true)}
            onDownload={handleBatchDownload}
          />
        )}
      </View>

      {/* Global Search Modal */}
      <GlobalSearchModal
        visible={showSearch}
        onClose={() => setShowSearch(false)}
        onSelectMedia={onSelectMedia}
        onSelectUnifiedMedia={onSelectUnifiedMedia}
        onPlayUnifiedMedia={onPlayUnifiedMedia}
      />

      {/* Quick Action Bottom Sheet for Card Long-Press */}
      <MediaQuickActionModal
        visible={Boolean(quickActionItem)}
        item={quickActionItem}
        onClose={() => setQuickActionItem(null)}
        onPlay={(item) => {
          if (onPlayMedia) {
            onPlayMedia(item);
          } else {
            onSelectMedia(item);
          }
        }}
        onViewDetail={onSelectMedia}
        onTogglePlayed={handleTogglePlayedFromQuickAction}
        onToggleFavorite={handleToggleFavoriteFromQuickAction}
        onAddToPlaylist={(item) => setPlaylistTargetItem(item)}
        onDownload={async (item) => {
          if (!client) return;
          try {
            showInfo(`正在建立「${item.Name}」离线下载任务...`);
            const mediaSourceId = item.MediaSources?.[0]?.Id || item.Id;
            const streamUrl = client.getStreamingUrl(item.Id, mediaSourceId, 'direct');
            const posterUrl = client.getImageUrl(item.Id, 'Primary', 400);
            await useDownloadStore.getState().addDownload(item, streamUrl, {
              headers: client.accessToken ? { 'X-Emby-Token': client.accessToken } : undefined,
              posterUrl,
            });
            showSuccess(`已添加「${item.Name}」至离线下载队列`);
          } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : '未知错误';
            showError(`下载任务创建失败: ${msg}`);
          }
        }}
      />

      {/* Add To Custom Playlist Modal */}
      <AddToPlaylistModal
        visible={Boolean(playlistTargetItem)}
        item={playlistTargetItem}
        posterUrl={
          client && playlistTargetItem?.Id
            ? client.getImageUrl(playlistTargetItem.Id, 'Primary', 300)
            : undefined
        }
        onClose={() => setPlaylistTargetItem(null)}
      />

      {/* Batch Add To Custom Playlist Modal */}
      <AddToPlaylistModal
        visible={showBatchAddToPlaylist}
        items={selectedItemsList}
        onClose={() => {
          setShowBatchAddToPlaylist(false);
          handleExitBatchMode();
        }}
      />

      {/* External Player Launcher for WebDAV / OpenList */}
      <ExternalPlayerModal
        visible={Boolean(customExternalTarget)}
        mediaTitle={customExternalTarget?.title || ''}
        streamUrl={customExternalTarget?.url || ''}
        onClose={() => setCustomExternalTarget(null)}
      />

      {/* Unified Sort & Filter Sheet Modal */}
      <LibraryFilterModal
        visible={showFilterModal}
        insets={insets}
        activeFilterCount={activeFilterCount}
        selectedSort={selectedSort}
        sortOrder={sortOrder}
        selectedStatus={selectedStatus}
        selectedYearRange={selectedYearRange}
        selectedMinRating={selectedMinRating}
        selectedGenre={selectedGenre}
        onResetFilters={handleResetFilters}
        onSelectSort={(key, defaultOrder) => {
          setSelectedSort(key);
          setSortOrder(defaultOrder);
        }}
        onToggleSortOrder={() =>
          setSortOrder((prev) => (prev === 'Ascending' ? 'Descending' : 'Ascending'))
        }
        onSelectStatus={setSelectedStatus}
        onSelectYearRange={setSelectedYearRange}
        onSelectMinRating={setSelectedMinRating}
        onSelectGenre={setSelectedGenre}
        onClose={() => setShowFilterModal(false)}
      />

      {/* Custom Mount Item Long-Press Quick Action Sheet */}
      <CustomSourceActionModal
        item={customQuickActionItem}
        insets={insets}
        onClose={() => setCustomQuickActionItem(null)}
        onPlay={handlePlayCustomItem}
        onExternalPlay={handleCustomExternalPlay}
        onOfflineDownload={handleCustomOfflineDownload}
      />
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  container: {
    flex: 1,
  },
  header: {
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 6,
  },
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  headerActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  viewModeToggleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(118, 118, 128, 0.12)',
    borderRadius: 8,
    padding: 2,
  },
  viewModeBtn: {
    paddingHorizontal: 6,
    paddingVertical: 4,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewModeBtnActive: {
    backgroundColor: colors.surface,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 1.5,
    elevation: 1,
  },
  densityCycleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: colors.primaryLight,
    borderRadius: 8,
    paddingHorizontal: 7,
    paddingVertical: 4.5,
  },
  densityCycleText: {
    color: colors.primary,
    fontSize: 11,
    fontWeight: '700',
  },
  headerSearchBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 2,
    position: 'relative',
  },
  headerBatchBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 2,
  },
  batchHeaderRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  batchCountBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.primaryLight,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
  },
  batchCountText: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.primary,
  },
  batchHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  batchHeaderBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: 'rgba(118, 118, 128, 0.12)',
  },
  batchHeaderBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  batchDoneBtn: {
    backgroundColor: colors.primary,
  },
  batchDoneBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  segmentToggle: {
    flexDirection: 'row',
    backgroundColor: 'rgba(118, 118, 128, 0.12)',
    borderRadius: 9,
    padding: 2,
  },
  segmentBtn: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 7,
  },
  segmentBtnActive: {
    backgroundColor: colors.surface,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.12,
    shadowRadius: 2.5,
    elevation: 2,
  },
  segmentBtnText: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '500',
  },
  segmentBtnTextActive: {
    color: colors.textPrimary,
    fontWeight: '600',
  },
  librariesSelector: {
    paddingBottom: 6,
  },
  librariesScroll: {
    paddingHorizontal: 16,
  },
  libPill: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: 'rgba(118, 118, 128, 0.1)',
    marginRight: 8,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  libPillActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  libPillText: {
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '500',
  },
  libPillTextActive: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
  compactToolbarRow: {
    paddingBottom: 6,
  },
  compactToolbarScroll: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    gap: 6,
  },
  compactToolBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: 'rgba(118, 118, 128, 0.1)',
    maxWidth: 150,
  },
  compactToolBtnActive: {
    backgroundColor: colors.primaryLight,
  },
  compactToolText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '500',
    flexShrink: 1,
  },
  compactToolTextActive: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '600',
    flexShrink: 1,
  },
  shufflePill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: colors.primaryLight,
    gap: 4,
  },
  shufflePillText: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '600',
  },
  advFilterCountBadge: {
    backgroundColor: colors.primary,
    borderRadius: 8,
    minWidth: 15,
    height: 15,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  advFilterCountText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  resetFiltersBtn: {
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: colors.errorLight,
  },
  resetFiltersText: {
    color: colors.error,
    fontSize: 11,
    fontWeight: '600',
  },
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
  emptySubtitle: {
    color: colors.textSecondary,
    fontSize: 12.5,
    marginTop: 6,
    textAlign: 'center',
    lineHeight: 18,
    paddingHorizontal: 20,
  },
  connectServerSmallBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primary,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    marginTop: 16,
    gap: 6,
  },
  connectServerSmallBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  gridContent: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 110,
  },
  customContainer: {
    flex: 1,
  },
});

