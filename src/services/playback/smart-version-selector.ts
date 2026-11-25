import { JellyfinMediaSource } from '../api/jellyfin-client';
import { extractSourceSpecs, MediaSpecs } from './media-spec-helper';

export type VersionRecommendationBadge =
  | 'highest_quality'
  | 'fastest_playback'
  | 'balanced'
  | 'none';

export type SmartPreference = 'quality' | 'speed' | 'balanced';

export interface VersionScoreResult {
  sourceId: string;
  sourceName: string;
  qualityScore: number; // 0 - 100
  speedScore: number; // 0 - 100
  compositeScore: number; // 0 - 100 based on preference
  badge: VersionRecommendationBadge;
  badgeLabel: string; // e.g. "最高画质", "秒播首选", "智能推荐"
  badgeColor: string; // hex color for UI badge
  summary: string; // e.g. "4K UHD · 杜比视界 · TrueHD"
  specs: MediaSpecs;
}

/**
 * Calculates quality score for a media source (0 to 100).
 * Prioritizes high resolution (4K), dynamic range (Dolby Vision/HDR10+), lossless audio, and modern codecs.
 */
export function calculateQualityScore(specs: MediaSpecs, source?: JellyfinMediaSource): number {
  let score = 0;

  // 1. Resolution (max 40 pts)
  const res = specs.resolution?.toUpperCase() || '';
  if (res.includes('4K') || res.includes('2160')) {
    score += 40;
  } else if (res.includes('1080')) {
    score += 26;
  } else if (res.includes('720')) {
    score += 16;
  } else if (res.includes('SD')) {
    score += 6;
  } else {
    score += 15; // default fallback
  }

  // 2. Dynamic Range / HDR (max 25 pts)
  const hdr = specs.hdr?.toLowerCase() || '';
  if (hdr.includes('dolby vision') || hdr.includes('dovi')) {
    score += 25;
  } else if (hdr.includes('hdr10+')) {
    score += 22;
  } else if (hdr.includes('hdr10') || hdr.includes('hdr') || hdr.includes('hlg')) {
    score += 19;
  } else {
    score += 5; // SDR
  }

  // 3. Audio Codec & Spatial Surround (max 20 pts)
  const audio = specs.audioCodec?.toLowerCase() || '';
  const channels = specs.audioChannels || '';
  if (audio.includes('atmos') || audio.includes('dts:x') || audio.includes('truehd')) {
    score += 20;
  } else if (audio.includes('dts-hd') || audio.includes('flac') || channels.includes('7.1')) {
    score += 16;
  } else if (audio.includes('e-ac-3') || audio.includes('ac-3') || channels.includes('5.1')) {
    score += 12;
  } else {
    score += 6; // stereo/AAC
  }

  // 4. Video Codec (max 10 pts)
  const codec = specs.videoCodec?.toUpperCase() || '';
  if (codec === 'HEVC' || codec === 'AV1') {
    score += 10;
  } else if (codec === 'AVC' || codec === 'VP9') {
    score += 7;
  } else {
    score += 4;
  }

  // 5. Bitrate / Size Bonus (max 5 pts)
  if (source?.Bitrate && source.Bitrate > 20000000) {
    score += 5;
  } else if (source?.Size && source.Size > 12 * 1024 * 1024 * 1024) {
    score += 5;
  } else if (source?.Bitrate && source.Bitrate > 8000000) {
    score += 3;
  } else if (source?.Size && source.Size > 4 * 1024 * 1024 * 1024) {
    score += 3;
  }

  return Math.min(100, Math.max(0, Math.round(score)));
}

/**
 * Calculates playback startup speed & stability score for a media source (0 to 100).
 * Prioritizes direct-play friendly codecs, manageable bitrates, and low ping times.
 */
export function calculateSpeedScore(
  specs: MediaSpecs,
  source?: JellyfinMediaSource,
  pingMs?: number
): number {
  let score = 50; // base

  // Local files have 100% startup instant speed
  if (source?.Path?.startsWith('file://') || source?.Path?.startsWith('/')) {
    return 100;
  }

  // 1. Resolution network burden
  const res = specs.resolution?.toUpperCase() || '';
  if (res.includes('1080') || res.includes('720')) {
    score += 20;
  } else if (res.includes('4K')) {
    score += 5; // heavier bandwidth
  } else {
    score += 15;
  }

  // 2. Universal hardware decoding compatibility (H.264 / AVC starts fastest without transcoding risk)
  const codec = specs.videoCodec?.toUpperCase() || '';
  if (codec === 'AVC' || codec === 'H264') {
    score += 15;
  } else if (codec === 'HEVC') {
    score += 10;
  }

  // 3. Bitrate friendliness
  if (source?.Bitrate) {
    if (source.Bitrate < 10000000) {
      score += 10;
    } else if (source.Bitrate > 35000000) {
      score -= 10; // high bitrate may buffer on cellular
    }
  }

  // 4. Ping latency factor
  if (pingMs !== undefined && pingMs > 0) {
    if (pingMs < 60) {
      score += 10;
    } else if (pingMs < 150) {
      score += 5;
    } else if (pingMs > 350) {
      score -= 15;
    }
  }

  return Math.min(100, Math.max(0, Math.round(score)));
}

/**
 * Creates human-friendly specs summary string.
 */
export function buildSpecsSummary(specs: MediaSpecs): string {
  const parts: string[] = [];
  if (specs.resolution) parts.push(specs.resolution);
  if (specs.hdr && specs.hdr !== 'SDR') parts.push(specs.hdr);
  if (specs.videoCodec) parts.push(specs.videoCodec);
  if (specs.audioCodec) parts.push(specs.audioCodec);
  return parts.join(' · ') || '标准画质';
}

/**
 * Evaluates, scores, and ranks all available media sources for a video.
 */
export function evaluateAndRankVersions(
  sources: JellyfinMediaSource[],
  preference: SmartPreference = 'quality',
  pingMap?: Record<string, number>
): {
  ranked: VersionScoreResult[];
  recommendedSourceId: string;
} {
  if (!sources || sources.length === 0) {
    return { ranked: [], recommendedSourceId: '' };
  }

  // 1. Calculate raw scores
  const results: VersionScoreResult[] = sources.map((source, index) => {
    const specs = extractSourceSpecs(source);
    const pingMs = pingMap ? pingMap[source.Id || ''] : undefined;
    const qualityScore = calculateQualityScore(specs, source);
    const speedScore = calculateSpeedScore(specs, source, pingMs);

    let compositeScore = qualityScore;
    if (preference === 'quality') {
      compositeScore = Math.round(qualityScore * 0.8 + speedScore * 0.2);
    } else if (preference === 'speed') {
      compositeScore = Math.round(speedScore * 0.8 + qualityScore * 0.2);
    } else {
      compositeScore = Math.round(qualityScore * 0.5 + speedScore * 0.5);
    }

    return {
      sourceId: source.Id || `source_${index}`,
      sourceName: source.Name || `版本 ${index + 1}`,
      qualityScore,
      speedScore,
      compositeScore,
      badge: 'none',
      badgeLabel: '',
      badgeColor: '#60A5FA',
      summary: buildSpecsSummary(specs),
      specs,
    };
  });

  // 2. Identify highest quality & fastest sources
  let bestQualityIdx = 0;
  let highestQuality = -1;
  let bestSpeedIdx = 0;
  let highestSpeed = -1;
  let bestCompositeIdx = 0;
  let highestComposite = -1;

  results.forEach((r, idx) => {
    if (r.qualityScore > highestQuality) {
      highestQuality = r.qualityScore;
      bestQualityIdx = idx;
    }
    if (r.speedScore > highestSpeed) {
      highestSpeed = r.speedScore;
      bestSpeedIdx = idx;
    }
    if (r.compositeScore > highestComposite) {
      highestComposite = r.compositeScore;
      bestCompositeIdx = idx;
    }
  });

  // 3. Assign recommendation badges when multiple versions exist
  if (results.length > 1) {
    // Highest Quality badge (Gold)
    results[bestQualityIdx].badge = 'highest_quality';
    results[bestQualityIdx].badgeLabel = '最佳画质';
    results[bestQualityIdx].badgeColor = '#F59E0B';

    // Fastest Playback badge (Green)
    if (bestSpeedIdx !== bestQualityIdx) {
      results[bestSpeedIdx].badge = 'fastest_playback';
      results[bestSpeedIdx].badgeLabel = '秒播首选';
      results[bestSpeedIdx].badgeColor = '#10B981';
    }

    // If preferred item is neither, mark it as balanced/recommended (Blue)
    if (bestCompositeIdx !== bestQualityIdx && bestCompositeIdx !== bestSpeedIdx) {
      results[bestCompositeIdx].badge = 'balanced';
      results[bestCompositeIdx].badgeLabel = '智能首选';
      results[bestCompositeIdx].badgeColor = '#3B82F6';
    }
  }

  // 4. Sort ranked array by compositeScore descending
  const ranked = [...results].sort((a, b) => b.compositeScore - a.compositeScore);
  const recommendedSourceId = results[bestCompositeIdx].sourceId;

  return {
    ranked,
    recommendedSourceId,
  };
}
