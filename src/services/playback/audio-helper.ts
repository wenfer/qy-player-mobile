import { JellyfinItem } from '../api/jellyfin-client';
import { UnifiedMediaItem } from '../media-source/types';

export interface AudioTrackOption {
  index: number;
  title: string;
  language?: string;
  codec?: string;
  channels?: number;
  channelLayout?: string;
  bitrate?: number;
  isDefault?: boolean;
}

/**
 * 格式化声道展示描述
 */
export function formatAudioChannels(channels?: number, channelLayout?: string): string {
  if (channelLayout) {
    if (channelLayout.includes('5.1')) return '5.1';
    if (channelLayout.includes('7.1')) return '7.1';
    if (channelLayout.includes('stereo')) return '2.0';
    if (channelLayout.includes('mono')) return '1.0';
  }
  if (!channels) return '';
  if (channels === 1) return '单声道';
  if (channels === 2) return '立体声 2.0';
  if (channels === 6) return '5.1 环绕声';
  if (channels === 8) return '7.1 全景声';
  return `${channels} 声道`;
}

/**
 * 格式化音频编码名称
 */
export function formatAudioCodec(codec?: string): string {
  if (!codec) return '';
  const c = codec.toLowerCase();
  if (c.includes('truehd')) return 'TrueHD';
  if (c.includes('atmos')) return 'Dolby Atmos';
  if (c.includes('eac3') || c.includes('ec-3')) return 'E-AC-3';
  if (c.includes('ac3') || c.includes('ac-3')) return 'AC-3';
  if (c.includes('dts-hd') || c.includes('dtshd')) return 'DTS-HD';
  if (c.includes('dts')) return 'DTS';
  if (c.includes('flac')) return 'FLAC';
  if (c.includes('alac')) return 'ALAC';
  if (c.includes('aac')) return 'AAC';
  if (c.includes('opus')) return 'Opus';
  if (c.includes('mp3')) return 'MP3';
  if (c.includes('vorbis')) return 'Vorbis';
  return codec.toUpperCase();
}

/**
 * 从媒体项目元数据中提取音频轨信息
 */
export function extractAudioTracksFromMediaItem(
  item: JellyfinItem | UnifiedMediaItem | undefined | null
): AudioTrackOption[] {
  if (!item) return [];

  const rawStreams = 'MediaStreams' in item && Array.isArray(item.MediaStreams)
    ? item.MediaStreams
    : ('mediaStreams' in item && Array.isArray(item.mediaStreams)
      ? item.mediaStreams
      : []);

  if (!rawStreams || rawStreams.length === 0) return [];

  const audioStreams = rawStreams.filter(
    (s: any) => (s.Type || s.type) === 'Audio'
  );

  return audioStreams.map((s: any, idx: number) => {
    const streamIndex = typeof s.Index === 'number' ? s.Index : (typeof s.index === 'number' ? s.index : idx);
    const language = s.Language || s.language;
    const codec = s.Codec || s.codec;
    const channels = s.Channels || s.channels;
    const channelLayout = s.ChannelLayout || s.channelLayout;
    const isDefault = Boolean(s.IsDefault || s.isDefault);
    const displayTitle = s.DisplayTitle || s.displayTitle || s.Title || s.title;

    let title = displayTitle;
    if (!title) {
      const parts = [
        language ? language.toUpperCase() : '',
        formatAudioCodec(codec),
        formatAudioChannels(channels, channelLayout),
      ].filter(Boolean);
      title = parts.length > 0 ? parts.join(' · ') : `音频轨 #${idx + 1}`;
    }

    return {
      index: streamIndex,
      title,
      language,
      codec,
      channels,
      channelLayout,
      bitrate: s.BitRate || s.bitrate,
      isDefault,
    };
  });
}
