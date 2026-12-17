import type { BufferConfig, ReactVideoSource } from 'react-native-video';
import type { QyMpvSourcePayload } from '../../../modules/qy-mpv-player';

export type VideoEngineKind = 'mpv' | 'avplayer' | 'unavailable';

export function resolveVideoEngine(
  platformOS: string,
  isMpvNativeAvailable: boolean
): VideoEngineKind {
  if (platformOS === 'android') {
    return isMpvNativeAvailable ? 'mpv' : 'unavailable';
  }
  if (platformOS === 'ios') {
    return 'avplayer';
  }
  return 'unavailable';
}

function mapBufferConfigToMpvCache(bufferConfig?: BufferConfig) {
  if (!bufferConfig) {
    return undefined;
  }

  const maxBufferSec = Math.max(
    10,
    Math.min(600, Math.round((bufferConfig.maxBufferMs ?? 50000) / 1000))
  );
  const minBufferSec = Math.max(
    5,
    Math.min(maxBufferSec, Math.round((bufferConfig.minBufferMs ?? 15000) / 1000))
  );
  const backBufferSec = Math.max(
    5,
    Math.min(300, Math.round((bufferConfig.backBufferDurationMs ?? 30000) / 1000))
  );

  // Estimate ~2 MB/s peak 4K remux headroom, clamped cleanly to [32 MB, 256 MB]
  const demuxerMaxBytes = Math.max(
    32 * 1024 * 1024,
    Math.min(256 * 1024 * 1024, maxBufferSec * 2 * 1024 * 1024)
  );
  const demuxerMaxBackBytes = Math.max(
    16 * 1024 * 1024,
    Math.min(128 * 1024 * 1024, backBufferSec * 1024 * 1024)
  );

  return {
    cacheSecs: maxBufferSec,
    demuxerMaxBytes,
    demuxerMaxBackBytes,
    demuxerReadaheadSecs: minBufferSec,
  };
}

export function buildMpvSourcePayload(
  source?: ReactVideoSource
): QyMpvSourcePayload | undefined {
  if (!source || typeof source === 'number') {
    return undefined;
  }

  const uri = typeof source.uri === 'string' ? source.uri : '';
  if (!uri) {
    return undefined;
  }

  const cacheConfig = mapBufferConfigToMpvCache(source.bufferConfig);

  return {
    uri,
    ...(source.headers ? { headers: source.headers } : {}),
    ...(typeof source.startPosition === 'number' && source.startPosition > 0
      ? { startPosition: source.startPosition }
      : {}),
    ...(cacheConfig ? { cacheConfig } : {}),
  };
}
