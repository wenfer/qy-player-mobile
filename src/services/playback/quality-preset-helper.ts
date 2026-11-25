export interface QualityPreset {
  id: string;
  label: string;
  shortLabel: string;
  mode: 'direct' | 'transcode';
  maxBitrate?: number; // in bps
}

export const QUALITY_PRESETS: QualityPreset[] = [
  {
    id: 'direct',
    label: '原始画质 (直链无损)',
    shortLabel: '原画',
    mode: 'direct',
  },
  {
    id: '1080p_10m',
    label: '1080P · 10.0 Mbps (超清)',
    shortLabel: '1080P 10M',
    mode: 'transcode',
    maxBitrate: 10000000,
  },
  {
    id: '1080p_6m',
    label: '1080P · 6.0 Mbps (推荐)',
    shortLabel: '1080P 6M',
    mode: 'transcode',
    maxBitrate: 6000000,
  },
  {
    id: '720p_4m',
    label: '720P · 4.0 Mbps (流畅)',
    shortLabel: '720P 4M',
    mode: 'transcode',
    maxBitrate: 4000000,
  },
  {
    id: '720p_2m',
    label: '720P · 2.0 Mbps (省流量)',
    shortLabel: '720P 2M',
    mode: 'transcode',
    maxBitrate: 2000000,
  },
  {
    id: '480p_1m',
    label: '480P · 1.0 Mbps (弱网畅享)',
    shortLabel: '480P 1M',
    mode: 'transcode',
    maxBitrate: 1000000,
  },
];

export function getQualityPresetById(id?: string): QualityPreset {
  return QUALITY_PRESETS.find((p) => p.id === id) || QUALITY_PRESETS[0];
}
