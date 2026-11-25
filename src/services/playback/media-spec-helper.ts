import {
  JellyfinItem,
  JellyfinMediaStream,
  JellyfinMediaSource,
} from '../api/jellyfin-client';

export interface ExtendedMediaStream extends JellyfinMediaStream {
  Width?: number;
  Height?: number;
  Channels?: number;
  BitRate?: number;
  VideoRange?: string;
}

export interface MediaSpecs {
  resolution?: string; // '4K UHD' | '1080P' | '720P' | 'SD'
  hdr?: string; // 'Dolby Vision' | 'HDR10+' | 'HDR10' | 'HLG' | 'SDR'
  videoCodec?: string; // 'HEVC' | 'AVC' | 'AV1' | 'VP9'
  audioCodec?: string; // 'Dolby Atmos' | 'TrueHD' | 'DTS-HD MA' | 'E-AC-3' | 'AC-3' | 'AAC' | 'FLAC'
  audioChannels?: string; // '7.1' | '5.1' | '2.0'
  bitrate?: string; // '32.5 Mbps'
  container?: string; // 'MKV' | 'MP4'
}

/**
 * Extracts and formats technical playback specifications from Jellyfin item media streams.
 */
export function extractMediaSpecs(item?: JellyfinItem | null): MediaSpecs {
  if (!item) return {};

  const source = item.MediaSources?.[0];
  const streams = (source?.MediaStreams || item.MediaStreams || []) as ExtendedMediaStream[];

  const videoStream = streams.find((s) => s.Type?.toLowerCase() === 'video');
  const audioStream = streams.find((s) => s.Type?.toLowerCase() === 'audio');

  const specs: MediaSpecs = {};

  // 1. Resolution
  if (videoStream) {
    const width = videoStream.Width || 0;
    const height = videoStream.Height || 0;
    const maxDim = Math.max(width, height);

    if (maxDim >= 3800) {
      specs.resolution = '4K UHD';
    } else if (maxDim >= 1900) {
      specs.resolution = '1080P';
    } else if (maxDim >= 1200) {
      specs.resolution = '720P';
    } else if (maxDim > 0) {
      specs.resolution = 'SD';
    }
  }

  // 2. HDR / Dynamic Range
  if (videoStream) {
    const rangeType = (videoStream.VideoRangeType || videoStream.VideoRange || '').toLowerCase();
    const title = (videoStream.DisplayTitle || '').toLowerCase();

    if (
      rangeType.includes('dovi') ||
      rangeType.includes('dolby') ||
      title.includes('dolby vision') ||
      title.includes('dovi') ||
      title.includes(' dv')
    ) {
      specs.hdr = 'Dolby Vision';
    } else if (rangeType.includes('hdr10+') || title.includes('hdr10+')) {
      specs.hdr = 'HDR10+';
    } else if (rangeType.includes('hdr') || title.includes('hdr')) {
      specs.hdr = 'HDR10';
    } else if (rangeType.includes('hlg') || title.includes('hlg')) {
      specs.hdr = 'HLG';
    } else if (rangeType.includes('sdr')) {
      specs.hdr = 'SDR';
    }
  }

  // 3. Video Codec
  if (videoStream?.Codec) {
    const c = videoStream.Codec.toLowerCase();
    if (c === 'hevc' || c === 'h265' || c === 'x265') specs.videoCodec = 'HEVC';
    else if (c === 'h264' || c === 'avc' || c === 'x264') specs.videoCodec = 'AVC';
    else if (c === 'av1') specs.videoCodec = 'AV1';
    else if (c === 'vp9') specs.videoCodec = 'VP9';
    else specs.videoCodec = videoStream.Codec.toUpperCase();
  }

  // 4. Audio Codec & Spatial Audio
  if (audioStream) {
    const c = (audioStream.Codec || '').toLowerCase();
    const spatial = (audioStream.AudioSpatialFormat || '').toLowerCase();
    const title = (audioStream.DisplayTitle || '').toLowerCase();

    if (spatial.includes('atmos') || title.includes('atmos')) {
      specs.audioCodec = 'Dolby Atmos';
    } else if (c.includes('truehd')) {
      specs.audioCodec = 'TrueHD';
    } else if (c.includes('dts-hd') || title.includes('dts-hd') || title.includes('dts:x')) {
      specs.audioCodec = title.includes('dts:x') ? 'DTS:X' : 'DTS-HD MA';
    } else if (c === 'eac3' || c === 'ec-3') {
      specs.audioCodec = 'E-AC-3';
    } else if (c === 'ac3') {
      specs.audioCodec = 'AC-3';
    } else if (c === 'flac') {
      specs.audioCodec = 'FLAC';
    } else if (c === 'aac') {
      specs.audioCodec = 'AAC';
    } else if (audioStream.Codec) {
      specs.audioCodec = audioStream.Codec.toUpperCase();
    }

    // Channels
    const channels = audioStream.Channels;
    if (channels === 8) specs.audioChannels = '7.1';
    else if (channels === 6) specs.audioChannels = '5.1';
    else if (channels === 2) specs.audioChannels = '2.0';
    else if (channels && channels > 0) specs.audioChannels = `${channels}ch`;
  }

  // 5. Bitrate
  const rawBitrate =
    (source as any)?.Bitrate ||
    (item as any).Bitrate ||
    videoStream?.BitRate;
  if (rawBitrate && typeof rawBitrate === 'number' && rawBitrate > 0) {
    const mbps = rawBitrate / 1000000;
    if (mbps >= 1) {
      specs.bitrate = `${mbps.toFixed(1)} Mbps`;
    } else {
      specs.bitrate = `${Math.round(rawBitrate / 1000)} Kbps`;
    }
  }

  // 6. Container
  const container = (source as any)?.Container;
  if (container && typeof container === 'string') {
    specs.container = container.toUpperCase();
  }

  return specs;
}

/**
 * Extracts and formats technical playback specifications directly from a JellyfinMediaSource.
 */
export function extractSourceSpecs(source?: JellyfinMediaSource | null): MediaSpecs {
  if (!source) return {};
  const fakeItem: JellyfinItem = {
    Id: source.Id,
    Name: source.Name || '',
    Type: 'Movie',
    MediaSources: [source],
    MediaStreams: source.MediaStreams,
  };
  return extractMediaSpecs(fakeItem);
}

/**
 * Generates a concise, descriptive human-readable label for a media source/version.
 * E.g.: "4K UHD · HEVC · HDR10 · MKV" or "1080P · AVC · 8.2 Mbps"
 */
export function formatSourceLabel(source: JellyfinMediaSource, index = 0): string {
  if (source.Name && source.Name.trim().length > 0) {
    return source.Name.trim();
  }

  const specs = extractSourceSpecs(source);
  const parts: string[] = [];

  if (specs.resolution) parts.push(specs.resolution);
  if (specs.hdr && specs.hdr !== 'SDR') parts.push(specs.hdr);
  if (specs.videoCodec) parts.push(specs.videoCodec);
  if (specs.container) parts.push(specs.container);
  if (specs.bitrate) parts.push(specs.bitrate);

  if (parts.length > 0) {
    return parts.join(' · ');
  }

  return `版本 ${index + 1}`;
}
