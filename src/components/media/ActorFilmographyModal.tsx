import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  FlatList,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { clientManager } from '../../services/api/client-manager';
import { JellyfinItem, JellyfinPerson } from '../../services/api/jellyfin-client';
import { MediaCard } from './MediaCard';
import { ThemeColors, useAppTheme } from '../../theme';

interface ActorFilmographyModalProps {
  visible: boolean;
  person: JellyfinPerson | null;
  onClose: () => void;
  onSelectMedia: (item: JellyfinItem) => void;
}

export const ActorFilmographyModal: React.FC<ActorFilmographyModalProps> = ({
  visible,
  person,
  onClose,
  onSelectMedia,
}) => {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [works, setWorks] = useState<JellyfinItem[]>([]);
  const [fetchedPersonKey, setFetchedPersonKey] = useState<string | null>(null);

  const client = clientManager.getActiveClient();
  const currentPersonKey = person ? (person.Id || person.Name || '') : '';
  const isLoading = Boolean(visible && person && fetchedPersonKey !== currentPersonKey);

  useEffect(() => {
    let isMounted = true;
    if (visible && person && client) {
      // Query by PersonIds, fallback to Person name
      const queryParams: Record<string, unknown> = {
        recursive: true,
        includeItemTypes: 'Movie,Series',
        sortBy: 'PremiereDate,ProductionYear,SortName',
        sortOrder: 'Descending',
        limit: 40,
      };

      if (person.Id) {
        queryParams.PersonIds = person.Id;
      } else if (person.Name) {
        queryParams.Person = person.Name;
      }

      client
        .getItems(undefined, queryParams)
        .then((items) => {
          if (isMounted) {
            setWorks(items);
            setFetchedPersonKey(currentPersonKey);
          }
        })
        .catch(() => {
          if (isMounted) {
            setWorks([]);
            setFetchedPersonKey(currentPersonKey);
          }
        });
    }

    return () => {
      isMounted = false;
    };
  }, [visible, person, client, currentPersonKey]);

  if (!person) return null;

  const personImg =
    client && person.Id && person.PrimaryImageTag
      ? client.getImageUrl(person.Id, 'Primary', 200)
      : undefined;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent={false}
      onRequestClose={onClose}
    >
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
        {/* Header Bar */}
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.closeBtn}
            onPress={onClose}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <MaterialCommunityIcons name="arrow-left" size={24} color={colors.textPrimary} />
          </TouchableOpacity>
          <Text style={styles.headerTitle} numberOfLines={1}>
            作品集
          </Text>
          <View style={{ width: 24 }} />
        </View>

        {/* Person Profile Banner */}
        <View style={styles.profileBanner}>
          <View style={styles.avatarWrapper}>
            {personImg ? (
              <Image
                source={{ uri: personImg }}
                style={styles.avatar}
                contentFit="cover"
                cachePolicy="memory-disk"
              />
            ) : (
              <MaterialCommunityIcons name="account" size={36} color={colors.textMuted} />
            )}
          </View>
          <View style={styles.profileInfo}>
            <Text style={styles.personName}>{person.Name}</Text>
            <Text style={styles.personRole}>
              {person.Type || person.Role || '演员'} · 库内收录 {works.length} 部作品
            </Text>
          </View>
        </View>

        {/* Works Media Grid */}
        {isLoading ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={styles.loadingText}>加载中...</Text>
          </View>
        ) : (
          <FlatList
            data={works}
            keyExtractor={(item) => item.Id}
            numColumns={3}
            contentContainerStyle={styles.worksList}
            showsVerticalScrollIndicator={false}
            renderItem={({ item }) => (
              <View style={styles.cardItemWrapper}>
                <MediaCard
                  item={item}
                  onPress={(it) => {
                    onClose();
                    onSelectMedia(it);
                  }}
                  aspectRatio={0.67}
                />
              </View>
            )}
            ListEmptyComponent={() => (
              <View style={styles.emptyBox}>
                <MaterialCommunityIcons
                  name="filmstrip-off"
                  size={48}
                  color={colors.textMuted}
                />
                <Text style={styles.emptyText}>暂无更多作品</Text>
              </View>
            )}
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
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
      backgroundColor: colors.surface,
    },
    closeBtn: {
      padding: 4,
    },
    headerTitle: {
      color: colors.textPrimary,
      fontSize: 16,
      fontWeight: '700',
    },
    profileBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 20,
      paddingVertical: 16,
      backgroundColor: colors.surface,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
      gap: 16,
    },
    avatarWrapper: {
      width: 60,
      height: 60,
      borderRadius: 30,
      backgroundColor: colors.surfaceSub,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
      borderWidth: 1.5,
      borderColor: colors.border,
    },
    avatar: {
      width: '100%',
      height: '100%',
    },
    profileInfo: {
      flex: 1,
    },
    personName: {
      color: colors.textPrimary,
      fontSize: 18,
      fontWeight: '700',
      marginBottom: 4,
    },
    personRole: {
      color: colors.textSecondary,
      fontSize: 12.5,
    },
    worksList: {
      paddingHorizontal: 12,
      paddingTop: 12,
      paddingBottom: 24,
    },
    cardItemWrapper: {
      flex: 1 / 3,
      padding: 4,
    },
    loadingBox: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 12,
    },
    loadingText: {
      color: colors.textSecondary,
      fontSize: 13,
    },
    emptyBox: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 80,
      gap: 12,
    },
    emptyText: {
      color: colors.textMuted,
      fontSize: 13,
    },
  });
