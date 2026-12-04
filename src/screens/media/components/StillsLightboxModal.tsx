import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Modal,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { MediaStillImage } from '../../../services/api/media-stills-helper';

export interface StillsLightboxModalProps {
  stills: MediaStillImage[];
  previewStillIndex: number | null;
  onChangeIndex: (index: number | null) => void;
}

export const StillsLightboxModal: React.FC<StillsLightboxModalProps> = ({
  stills,
  previewStillIndex,
  onChangeIndex,
}) => {
  return (
    <Modal
      visible={previewStillIndex !== null && stills.length > 0}
      transparent
      animationType="fade"
      onRequestClose={() => onChangeIndex(null)}
    >
      <View style={styles.stillLightboxBackdrop}>
        <SafeAreaView style={styles.stillLightboxSafe}>
          <View style={styles.stillLightboxHeader}>
            <Text style={styles.stillLightboxCounter}>
              {previewStillIndex !== null ? `${previewStillIndex + 1} / ${stills.length}` : ''}
            </Text>
            <TouchableOpacity
              style={styles.stillLightboxCloseBtn}
              onPress={() => onChangeIndex(null)}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <MaterialCommunityIcons name="close" size={22} color="#FFFFFF" />
            </TouchableOpacity>
          </View>

          {previewStillIndex !== null && stills[previewStillIndex] && (
            <View style={styles.stillLightboxBody}>
              <Image
                source={{ uri: stills[previewStillIndex].fullUrl }}
                style={styles.stillLightboxImage}
                contentFit="contain"
                cachePolicy="memory-disk"
              />
            </View>
          )}

          {stills.length > 1 && previewStillIndex !== null && (
            <View style={styles.stillLightboxNavRow}>
              <TouchableOpacity
                style={styles.stillLightboxNavBtn}
                onPress={() =>
                  onChangeIndex((previewStillIndex - 1 + stills.length) % stills.length)
                }
                activeOpacity={0.8}
              >
                <MaterialCommunityIcons name="chevron-left" size={26} color="#FFFFFF" />
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.stillLightboxNavBtn}
                onPress={() =>
                  onChangeIndex((previewStillIndex + 1) % stills.length)
                }
                activeOpacity={0.8}
              >
                <MaterialCommunityIcons name="chevron-right" size={26} color="#FFFFFF" />
              </TouchableOpacity>
            </View>
          )}
        </SafeAreaView>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  stillLightboxBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.94)',
  },
  stillLightboxSafe: {
    flex: 1,
    justifyContent: 'space-between',
  },
  stillLightboxHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  stillLightboxCounter: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
  stillLightboxCloseBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stillLightboxBody: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 12,
  },
  stillLightboxImage: {
    width: '100%',
    height: '100%',
  },
  stillLightboxNavRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    paddingBottom: 24,
  },
  stillLightboxNavBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
