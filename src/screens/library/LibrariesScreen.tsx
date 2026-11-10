import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  ActivityIndicator,
  StatusBar,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { clientManager } from '../../services/api/client-manager';
import {
  JellyfinLibrary,
  JellyfinItem,
} from '../../services/api/jellyfin-client';
import { MediaCard } from '../../components/media/MediaCard';
import { useToast } from '../../components/common/Toast';

interface LibrariesScreenProps {
  onSelectMedia: (item: JellyfinItem) => void;
}

export const LibrariesScreen: React.FC<LibrariesScreenProps> = ({ onSelectMedia }) => {
  const { showError } = useToast();
  const client = clientManager.getActiveClient();

  const [libraries, setLibraries] = useState<JellyfinLibrary[]>([]);
  const [selectedLibraryId, setSelectedLibraryId] = useState<string | null>(null);
  const [items, setItems] = useState<JellyfinItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  // Load libraries
  useEffect(() => {
    let isMounted = true;
    if (client) {
      client
        .getViews()
        .then((views) => {
          if (isMounted) {
            setLibraries(views);
            if (views.length > 0) {
              setSelectedLibraryId(views[0].Id);
            }
          }
        })
        .catch(() => {});
    }
    return () => {
      isMounted = false;
    };
  }, [client]);

  // Load items when selected library changes
  useEffect(() => {
    let isMounted = true;
    if (client && selectedLibraryId) {
      client
        .getItems(selectedLibraryId, {
          recursive: true,
          includeItemTypes: 'Movie,Series',
          sortBy: 'SortName',
          sortOrder: 'Ascending',
          limit: 30,
        })
        .then((fetchedItems) => {
          if (isMounted) {
            setItems(fetchedItems);
            setIsLoading(false);
          }
        })
        .catch((err: unknown) => {
          if (isMounted) {
            setIsLoading(false);
            const msg = err instanceof Error ? err.message : '加载媒体列表失败';
            showError(msg);
          }
        });
    }
    return () => {
      isMounted = false;
    };
  }, [client, selectedLibraryId, showError]);

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <StatusBar barStyle="light-content" backgroundColor="#0b0d14" />
      <View style={styles.container}>
        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.headerTitle}>媒体库</Text>
        </View>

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

        {/* Media Grid */}
        {isLoading && items.length === 0 ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator size="small" color="#3B82F6" />
            <Text style={styles.loadingText}>正在检索库内媒体...</Text>
          </View>
        ) : items.length === 0 ? (
          <View style={styles.emptyBox}>
            <MaterialCommunityIcons name="folder-outline" size={40} color="#7a8296" />
            <Text style={styles.emptyTitle}>当前分类暂无影视条目</Text>
          </View>
        ) : (
          <FlatList
            data={items}
            keyExtractor={(item) => item.Id}
            numColumns={2}
            contentContainerStyle={styles.gridContent}
            columnWrapperStyle={styles.columnWrapper}
            renderItem={({ item }) => (
              <MediaCard
                item={item}
                variant="poster"
                onPress={onSelectMedia}
                style={styles.gridCard}
              />
            )}
          />
        )}
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#0b0d14',
  },
  container: {
    flex: 1,
  },
  header: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 10,
  },
  headerTitle: {
    color: '#eef0f5',
    fontSize: 20,
    fontWeight: '600',
  },
  librariesSelector: {
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(238, 240, 245, 0.08)',
  },
  librariesScroll: {
    paddingHorizontal: 20,
  },
  libPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    backgroundColor: '#11141c',
    marginRight: 8,
    borderWidth: 1,
    borderColor: 'rgba(238, 240, 245, 0.08)',
  },
  libPillActive: {
    backgroundColor: '#1a1e28',
    borderColor: 'rgba(238, 240, 245, 0.16)',
  },
  libPillText: {
    color: '#7a8296',
    fontSize: 12,
    fontWeight: '400',
  },
  libPillTextActive: {
    color: '#eef0f5',
    fontWeight: '500',
  },
  loadingBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: {
    color: '#7a8296',
    fontSize: 13,
    marginTop: 12,
  },
  emptyBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    color: '#7a8296',
    fontSize: 13,
    marginTop: 12,
  },
  gridContent: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 40,
  },
  columnWrapper: {
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  gridCard: {
    marginRight: 0,
    width: '48%',
  },
});
