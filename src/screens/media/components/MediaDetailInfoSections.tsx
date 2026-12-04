import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
} from 'react-native';
import { Image } from 'expo-image';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import {
  JellyfinClient,
  JellyfinItem,
  JellyfinMediaSource,
  JellyfinPerson,
} from '../../../services/api/jellyfin-client';
import {
  MediaSpecs,
  extractSourceSpecs,
  formatSourceLabel,
} from '../../../services/playback/media-spec-helper';
import { formatBytes } from '../../../services/storage/download-store';
import { MediaStillImage } from '../../../services/api/media-stills-helper';
import { ThemeColors, useAppTheme } from '../../../theme';

export interface MediaDetailInfoSectionsProps {
  item: JellyfinItem;
  client: JellyfinClient | null;
  mediaSpecs: MediaSpecs;
  availableMediaSources: JellyfinMediaSource[];
  effectiveMediaSourceId: string | null;
  onSelectMediaSource: (sourceId: string) => void;
  stills: MediaStillImage[];
  onSelectPerson: (person: JellyfinPerson) => void;
  onOpenStillPreview: (index: number) => void;
  onStillImageError: (thumbnailUrl: string) => void;
}

export const MediaDetailInfoSections: React.FC<MediaDetailInfoSectionsProps> = ({
  item,
  client,
  mediaSpecs,
  availableMediaSources,
  effectiveMediaSourceId,
  onSelectMediaSource,
  stills,
  onSelectPerson,
  onOpenStillPreview,
  onStillImageError,
}) => {
  const { colors, isDark } = useAppTheme();
  const styles = React.useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const [isOverviewExpanded, setIsOverviewExpanded] = useState(false);

  return (
    <>
      {/* Technical Specs Badges */}
      {(mediaSpecs.resolution || mediaSpecs.hdr || mediaSpecs.audioCodec || mediaSpecs.videoCodec) && (
        <View style={styles.techSpecsRow}>
          {mediaSpecs.resolution && (
            <View style={styles.techSpecPill}>
              <Text style={styles.techSpecText}>{mediaSpecs.resolution}</Text>
            </View>
          )}
          {mediaSpecs.hdr && (
            <View style={styles.techSpecPill}>
              <Text style={styles.techSpecText}>{mediaSpecs.hdr}</Text>
            </View>
          )}
          {mediaSpecs.videoCodec && (
            <View style={styles.techSpecPill}>
              <Text style={styles.techSpecText}>{mediaSpecs.videoCodec}</Text>
            </View>
          )}
          {mediaSpecs.audioCodec && (
            <View style={styles.techSpecPill}>
              <Text style={styles.techSpecText}>
                {mediaSpecs.audioCodec}
                {mediaSpecs.audioChannels ? ` ${mediaSpecs.audioChannels}` : ''}
              </Text>
            </View>
          )}
          {mediaSpecs.bitrate && (
            <View style={styles.techSpecPill}>
              <Text style={styles.techSpecText}>{mediaSpecs.bitrate}</Text>
            </View>
          )}
        </View>
      )}

      {/* Multi-Version Media Selector (多版本选择) */}
      {availableMediaSources.length > 1 && (
        <View style={styles.versionCard}>
          <View style={styles.versionHeader}>
            <View style={styles.versionHeaderLeft}>
              <MaterialCommunityIcons name="layers-triple-outline" size={16} color={colors.primary} />
              <Text style={styles.versionHeaderTitle}>
                片源版本 ({availableMediaSources.length})
              </Text>
            </View>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.versionChipsRow}
          >
            {availableMediaSources.map((src, idx) => {
              const isSelected = effectiveMediaSourceId === src.Id;
              const label = formatSourceLabel(src, idx);
              const specs = extractSourceSpecs(src);
              const sizeText = src.Size && src.Size > 0 ? formatBytes(src.Size) : null;

              return (
                <TouchableOpacity
                  key={src.Id || idx}
                  style={[
                    styles.versionChip,
                    isSelected && styles.versionChipSelected,
                  ]}
                  onPress={() => onSelectMediaSource(src.Id)}
                  activeOpacity={0.7}
                >
                  <View style={styles.versionChipTop}>
                    {isSelected && (
                      <MaterialCommunityIcons
                        name="check-circle"
                        size={13}
                        color={colors.primary}
                        style={{ marginRight: 4 }}
                      />
                    )}
                    <Text
                      style={[
                        styles.versionChipTitle,
                        isSelected && styles.versionChipTitleSelected,
                      ]}
                      numberOfLines={1}
                    >
                      {label}
                    </Text>
                  </View>
                  <View style={styles.versionChipMeta}>
                    {specs.resolution && (
                      <Text style={styles.versionChipMetaTag}>{specs.resolution}</Text>
                    )}
                    {specs.videoCodec && (
                      <Text style={styles.versionChipMetaTag}>{specs.videoCodec}</Text>
                    )}
                    {specs.hdr && specs.hdr !== 'SDR' && (
                      <Text style={[styles.versionChipMetaTag, { color: colors.warning }]}>
                        {specs.hdr}
                      </Text>
                    )}
                    {sizeText && (
                      <Text style={styles.versionChipMetaTag}>{sizeText}</Text>
                    )}
                  </View>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      )}

      {/* Overview */}
      {item.Overview && (
        <View style={styles.overviewSection}>
          <View style={styles.overviewHeaderRow}>
            <Text style={styles.sectionHeader}>剧情简介</Text>
            {item.Overview.length > 90 && (
              <TouchableOpacity
                onPress={() => setIsOverviewExpanded((prev) => !prev)}
                activeOpacity={0.7}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                style={styles.expandOverviewBtn}
              >
                <Text style={styles.expandOverviewBtnText}>
                  {isOverviewExpanded ? '收起' : '展开全文'}
                </Text>
                <MaterialCommunityIcons
                  name={isOverviewExpanded ? 'chevron-up' : 'chevron-down'}
                  size={14}
                  color={colors.primary}
                />
              </TouchableOpacity>
            )}
          </View>
          <Text
            style={styles.overviewText}
            numberOfLines={isOverviewExpanded ? undefined : 3}
          >
            {item.Overview}
          </Text>
        </View>
      )}

      {/* People / Cast Section */}
      {item.People && item.People.length > 0 && (
        <View style={styles.castSection}>
          <Text style={styles.sectionHeader}>演职员</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.castScroll}
          >
            {item.People.map((person: JellyfinPerson, idx: number) => {
              const personImg =
                client && person.Id && person.PrimaryImageTag
                  ? client.getImageUrl(person.Id, 'Primary', 150)
                  : undefined;
              return (
                <TouchableOpacity
                  key={person.Id ?? `${person.Name}_${idx}`}
                  style={styles.personCard}
                  onPress={() => onSelectPerson(person)}
                  activeOpacity={0.75}
                >
                  <View style={styles.personAvatarBox}>
                    {personImg ? (
                      <Image
                        source={{ uri: personImg }}
                        style={styles.personAvatar}
                        contentFit="cover"
                        cachePolicy="memory-disk"
                      />
                    ) : (
                      <MaterialCommunityIcons name="account" size={26} color={colors.textMuted} />
                    )}
                  </View>
                  <Text style={styles.personName} numberOfLines={1}>
                    {person.Name}
                  </Text>
                  {person.Role && (
                    <Text style={styles.personRole} numberOfLines={1}>
                      {person.Role}
                    </Text>
                  )}
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      )}

      {/* Stills / 剧照 Section (only shown when stills exist) */}
      {stills.length > 0 && (
        <View style={styles.stillsSection}>
          <View style={styles.stillsHeaderRow}>
            <Text style={[styles.sectionHeader, { marginBottom: 0 }]}>剧照</Text>
            <Text style={styles.stillsCountText}>{stills.length} 张</Text>
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.stillsScroll}
          >
            {stills.map((still, index) => (
              <TouchableOpacity
                key={still.key}
                style={styles.stillCard}
                onPress={() => onOpenStillPreview(index)}
                activeOpacity={0.85}
              >
                <Image
                  source={{ uri: still.thumbnailUrl }}
                  style={styles.stillImage}
                  contentFit="cover"
                  cachePolicy="memory-disk"
                  onError={() => onStillImageError(still.thumbnailUrl)}
                />
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      )}
    </>
  );
};

const createStyles = (colors: ThemeColors, isDark: boolean) => {
  const glassSurface = isDark ? 'rgba(22, 27, 36, 0.72)' : 'rgba(255, 255, 255, 0.78)';
  const glassSurfaceSub = isDark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(15, 23, 42, 0.05)';
  const glassBorder = isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.07)';

  return StyleSheet.create({
    versionCard: {
      backgroundColor: glassSurface,
      borderRadius: 12,
      padding: 12,
      marginTop: 14,
      borderWidth: 1,
      borderColor: glassBorder,
    },
    versionHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 10,
    },
    versionHeaderLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    versionHeaderTitle: {
      color: colors.textPrimary,
      fontSize: 13,
      fontWeight: '600',
    },
    versionChipsRow: {
      gap: 8,
    },
    versionChip: {
      backgroundColor: glassSurfaceSub,
      borderRadius: 8,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderWidth: 1,
      borderColor: glassBorder,
      minWidth: 120,
    },
    versionChipSelected: {
      backgroundColor: colors.primaryLight,
      borderColor: colors.primary,
    },
    versionChipTop: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    versionChipTitle: {
      color: colors.textPrimary,
      fontSize: 12,
      fontWeight: '600',
    },
    versionChipTitleSelected: {
      color: colors.primary,
    },
    versionChipMeta: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 4,
      marginTop: 4,
    },
    versionChipMetaTag: {
      color: colors.textSecondary,
      fontSize: 11,
    },
    techSpecsRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 6,
      marginTop: 14,
    },
    techSpecPill: {
      backgroundColor: glassSurfaceSub,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 6,
      borderWidth: 1,
      borderColor: glassBorder,
    },
    techSpecText: {
      color: colors.textSecondary,
      fontSize: 11,
      fontWeight: '600',
      letterSpacing: 0.2,
    },
    overviewSection: {
      marginTop: 20,
    },
    sectionHeader: {
      color: colors.textPrimary,
      fontSize: 16,
      fontWeight: '700',
      marginBottom: 8,
    },
    overviewHeaderRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 8,
    },
    expandOverviewBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 2,
    },
    expandOverviewBtnText: {
      color: colors.primary,
      fontSize: 12,
      fontWeight: '600',
    },
    overviewText: {
      color: colors.textSecondary,
      fontSize: 13,
      lineHeight: 20,
    },
    castSection: {
      marginTop: 22,
    },
    stillsSection: {
      marginTop: 22,
    },
    stillsHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 10,
    },
    stillsCountText: {
      color: colors.textMuted,
      fontSize: 12,
      fontWeight: '500',
    },
    stillsScroll: {
      paddingRight: 10,
      gap: 10,
    },
    stillCard: {
      width: 224,
      height: 126,
      borderRadius: 12,
      overflow: 'hidden',
      backgroundColor: glassSurfaceSub,
      borderWidth: 1,
      borderColor: glassBorder,
    },
    stillImage: {
      width: '100%',
      height: '100%',
    },
    castScroll: {
      paddingRight: 10,
    },
    personCard: {
      width: 74,
      alignItems: 'center',
      marginRight: 12,
    },
    personAvatarBox: {
      width: 56,
      height: 56,
      borderRadius: 28,
      backgroundColor: glassSurfaceSub,
      overflow: 'hidden',
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: glassBorder,
      marginBottom: 6,
    },
    personAvatar: {
      width: '100%',
      height: '100%',
    },
    personName: {
      color: colors.textPrimary,
      fontSize: 11,
      fontWeight: '500',
      textAlign: 'center',
    },
    personRole: {
      color: colors.textSecondary,
      fontSize: 11,
      textAlign: 'center',
      marginTop: 1,
    },
  });
};
