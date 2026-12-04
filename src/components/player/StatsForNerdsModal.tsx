import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ScrollView,
  Platform,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { getReduceTransparencyEnabled } from '../../theme';

export interface StatsForNerdsData {
  mediaTitle?: string;
  streamMode: 'direct' | 'transcode';
  qualityLabel?: string;
  resolution?: string;
  videoCodec?: string;
  hdr?: string;
  container?: string;
  bitrate?: string;
  audioCodec?: string;
  audioChannels?: string;
  audioBoost?: number;
  nightMode?: boolean;
  audioDelay?: number;
  bufferStrategy?: string;
  playSessionId: string;
  ttffMs?: number;
  bufferCount: number;
  bufferedDurationSeconds: number;
  currentTimeSeconds: number;
  totalDurationSeconds: number;
  playbackRate: number;
  subtitleDelaySeconds?: number;
  danmakuOffsetSeconds?: number;
  isMirrored?: boolean;
}

interface StatsForNerdsModalProps {
  visible: boolean;
  onClose: () => void;
  data: StatsForNerdsData;
}

function formatSeconds(secs: number): string {
  const s = Math.max(0, Math.floor(secs));
  const m = Math.floor(s / 60);
  const h = Math.floor(m / 60);
  const remainM = m % 60;
  const remainS = s % 60;
  const pad = (n: number) => n.toString().padStart(2, '0');
  return h > 0 ? `${pad(h)}:${pad(remainM)}:${pad(remainS)}` : `${pad(remainM)}:${pad(remainS)}`;
}

export const StatsForNerdsModal: React.FC<StatsForNerdsModalProps> = ({
  visible,
  onClose,
  data,
}) => {
  const useGlass = Platform.OS === 'ios' && !getReduceTransparencyEnabled();

  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <View style={[styles.hudCard, !useGlass && styles.hudCardOpaque]}>
          {useGlass && <BlurView intensity={70} tint="dark" style={StyleSheet.absoluteFill} />}

          {/* Header */}
          <View style={styles.headerRow}>
            <View style={styles.headerTitleRow}>
              <MaterialCommunityIcons name="chart-timeline-variant" size={18} color="#60A5FA" />
              <Text style={styles.headerTitle}>播放统计信息</Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              style={styles.closeBtn}
              accessibilityRole="button"
              accessibilityLabel="关闭播放统计"
            >
              <MaterialCommunityIcons name="close" size={18} color="#E2E8F0" />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.scrollBody} showsVerticalScrollIndicator={false}>
            {/* Section 1: Video & Stream */}
            <View style={styles.section}>
              <Text style={styles.sectionTag}>视频与流信息</Text>
              <View style={styles.grid}>
                <View style={styles.row}>
                  <Text style={styles.label}>播放方式 / 画质:</Text>
                  <Text style={[styles.value, styles.valueHighlight]}>
                    {data.qualityLabel ||
                      (data.streamMode === 'direct'
                        ? 'DirectPlay (直链原画)'
                        : 'Transcode (服务端转码)')}
                  </Text>
                </View>
                <View style={styles.row}>
                  <Text style={styles.label}>分辨率:</Text>
                  <Text style={styles.value}>{data.resolution || '未知'}</Text>
                </View>
                <View style={styles.row}>
                  <Text style={styles.label}>视频编码:</Text>
                  <Text style={styles.value}>{data.videoCodec || 'H.264 / AVC'}</Text>
                </View>
                <View style={styles.row}>
                  <Text style={styles.label}>动态范围:</Text>
                  <Text style={[styles.value, data.hdr && styles.valueGold]}>
                    {data.hdr || 'SDR (标准色彩)'}
                  </Text>
                </View>
                <View style={styles.row}>
                  <Text style={styles.label}>码率 / 封装:</Text>
                  <Text style={styles.value}>
                    {data.bitrate || '自适应'} / {data.container || 'MP4'}
                  </Text>
                </View>
              </View>
            </View>

            {/* Section 2: Audio */}
            <View style={styles.section}>
              <Text style={styles.sectionTag}>音频流与特效</Text>
              <View style={styles.grid}>
                <View style={styles.row}>
                  <Text style={styles.label}>音频编码:</Text>
                  <Text style={styles.value}>
                    {data.audioCodec || 'AAC'}
                    {data.audioChannels ? ` (${data.audioChannels})` : ''}
                  </Text>
                </View>
                <View style={styles.row}>
                  <Text style={styles.label}>音量增益:</Text>
                  <Text style={styles.value}>
                    {data.audioBoost && data.audioBoost > 1.0
                      ? `${Math.round(data.audioBoost * 100)}% (增强已启用)`
                      : '100% (标准)'}
                  </Text>
                </View>
                <View style={styles.row}>
                  <Text style={styles.label}>夜间 DRC:</Text>
                  <Text style={styles.value}>{data.nightMode ? '开启 (动态防炸耳)' : '关闭'}</Text>
                </View>
                <View style={styles.row}>
                  <Text style={styles.label}>音频延迟 / 音画校准:</Text>
                  <Text
                    style={[
                      styles.value,
                      data.audioDelay !== undefined && Math.abs(data.audioDelay) > 0.01
                        ? styles.valueHighlight
                        : undefined,
                    ]}
                  >
                    {data.audioDelay !== undefined && Math.abs(data.audioDelay) > 0.01
                      ? `${data.audioDelay > 0 ? `+${data.audioDelay.toFixed(1)}` : data.audioDelay.toFixed(1)}s`
                      : '0.0s (标准)'}
                  </Text>
                </View>
              </View>
            </View>

            {/* Section 3: QoS & Real-time Metrics */}
            <View style={styles.section}>
              <Text style={styles.sectionTag}>网络传输与缓存 (QoS)</Text>
              <View style={styles.grid}>
                <View style={styles.row}>
                  <Text style={styles.label}>缓冲预载策略:</Text>
                  <Text style={[styles.value, styles.valueHighlight]}>
                    {data.bufferStrategy || '均衡模式 (15s~50s)'}
                  </Text>
                </View>
                <View style={styles.row}>
                  <Text style={styles.label}>缓存健康度:</Text>
                  <Text style={[styles.value, styles.valueGreen]}>
                    {data.bufferedDurationSeconds.toFixed(1)} 秒 (
                    {data.bufferedDurationSeconds > 10 ? '优良' : '充能中'})
                  </Text>
                </View>
                <View style={styles.row}>
                  <Text style={styles.label}>首帧耗时 (TTFF):</Text>
                  <Text style={styles.value}>
                    {data.ttffMs ? `${Math.round(data.ttffMs)} ms` : '< 500 ms'}
                  </Text>
                </View>
                <View style={styles.row}>
                  <Text style={styles.label}>卡顿缓冲次数:</Text>
                  <Text style={styles.value}>{data.bufferCount} 次</Text>
                </View>
                <View style={styles.row}>
                  <Text style={styles.label}>当前进度 / 总长:</Text>
                  <Text style={styles.value}>
                    {formatSeconds(data.currentTimeSeconds)} / {formatSeconds(data.totalDurationSeconds)}
                  </Text>
                </View>
                <View style={styles.row}>
                  <Text style={styles.label}>会话 ID:</Text>
                  <Text style={[styles.value, styles.valueMono]} numberOfLines={1}>
                    {data.playSessionId}
                  </Text>
                </View>
              </View>
            </View>

            {/* Section 4: Sync & Customization */}
            <View style={styles.section}>
              <Text style={styles.sectionTag}>同步与画面</Text>
              <View style={styles.grid}>
                <View style={styles.row}>
                  <Text style={styles.label}>当前倍速:</Text>
                  <Text style={styles.value}>{data.playbackRate.toFixed(2)}x</Text>
                </View>
                <View style={styles.row}>
                  <Text style={styles.label}>字幕偏移校准:</Text>
                  <Text style={styles.value}>
                    {data.subtitleDelaySeconds
                      ? `${data.subtitleDelaySeconds > 0 ? '+' : ''}${data.subtitleDelaySeconds.toFixed(1)}s`
                      : '0.0s (标准)'}
                  </Text>
                </View>
                <View style={styles.row}>
                  <Text style={styles.label}>弹幕时间同步:</Text>
                  <Text style={styles.value}>
                    {data.danmakuOffsetSeconds
                      ? `${data.danmakuOffsetSeconds > 0 ? '+' : ''}${data.danmakuOffsetSeconds.toFixed(1)}s`
                      : '0.0s (标准)'}
                  </Text>
                </View>
                <View style={styles.row}>
                  <Text style={styles.label}>水平镜像翻转:</Text>
                  <Text style={styles.value}>{data.isMirrored ? '已开启' : '关闭'}</Text>
                </View>
              </View>
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  hudCard: {
    width: '100%',
    maxWidth: 520,
    maxHeight: '85%',
    backgroundColor: 'rgba(15, 23, 42, 0.88)',
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
    paddingTop: 16,
    paddingBottom: 20,
    paddingHorizontal: 18,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.35,
    shadowRadius: 20,
    elevation: 20,
  },
  hudCardOpaque: {
    backgroundColor: '#12161F',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255, 255, 255, 0.12)',
    marginBottom: 8,
  },
  headerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerTitle: {
    color: '#F8FAFC',
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  closeBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollBody: {
    marginTop: 4,
  },
  section: {
    marginBottom: 14,
  },
  sectionTag: {
    color: '#94A3B8',
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 6,
  },
  grid: {
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 6,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  label: {
    color: '#94A3B8',
    fontSize: 12,
    fontFamily: 'monospace',
  },
  value: {
    color: '#F1F5F9',
    fontSize: 12,
    fontWeight: '600',
    fontFamily: 'monospace',
    textAlign: 'right',
  },
  valueHighlight: {
    color: '#60A5FA',
  },
  valueGold: {
    color: '#FBBF24',
  },
  valueGreen: {
    color: '#34D399',
  },
  valueMono: {
    maxWidth: 180,
    fontSize: 11,
  },
});
