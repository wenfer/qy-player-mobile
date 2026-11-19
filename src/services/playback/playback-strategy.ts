/**
 * Playback Strategy & Device Capability Engine
 * Probes hardware decoding, HDR / Dolby Vision, and Audio Atmos capabilities.
 * Guarantees smooth fallback to SDR / Stereo without black screen or crashing.
 */

import { Platform } from 'react-native';
import { UnifiedStreamInfo, VideoHdrType, AudioCodecType } from '../media-source/types';

export interface DeviceCapabilities {
  supportsHevc: boolean;
  supportsHevc10Bit: boolean;
  supportsAv1: boolean;
  supportsHdr10: boolean;
  supportsHlg: boolean;
  supportsDolbyVision: boolean;
  supportsDolbyAtmos: boolean;
  supportsSpatialAudio: boolean;
  maxResolutionWidth: number;
  maxResolutionHeight: number;
}

export interface PlaybackStrategyResult {
  useHardwareDecode: boolean;
  effectiveHdr: VideoHdrType;
  needsToneMappingToSdr: boolean;
  audioHandling: 'passthrough' | 'downmix_stereo';
  effectiveAudioCodec: AudioCodecType;
  isDegraded: boolean;
  degradedReason?: string;
  uiBadgeText?: string;
}

export class PlaybackStrategyEngine {
  private static cachedCapabilities: DeviceCapabilities | null = null;
  private static failedCodecs: Set<string> = new Set();

  /**
   * Probes device playback capabilities based on runtime platform and OS baseline.
   */
  public static getDeviceCapabilities(): DeviceCapabilities {
    if (this.cachedCapabilities) {
      return this.cachedCapabilities;
    }

    const isIos = Platform.OS === 'ios';
    const isAndroid = Platform.OS === 'android';
    const androidVersion = isAndroid ? Number(Platform.Version) || 30 : 0;

    // Default baseline capabilities for modern mobile platforms (iOS 15+ / Android 10+)
    const capabilities: DeviceCapabilities = {
      supportsHevc: true,
      supportsHevc10Bit: isIos || (isAndroid && androidVersion >= 29),
      supportsAv1: isAndroid ? androidVersion >= 34 : false, // Android 14+ has standard AV1 hardware decoder
      supportsHdr10: isIos || (isAndroid && androidVersion >= 28),
      supportsHlg: isIos || (isAndroid && androidVersion >= 28),
      supportsDolbyVision: isIos, // iOS devices with Super Retina XDR natively support Dolby Vision profile 5 & 8.4
      supportsDolbyAtmos: isIos || (isAndroid && androidVersion >= 30),
      supportsSpatialAudio: isIos,
      maxResolutionWidth: 3840,
      maxResolutionHeight: 2160,
    };

    this.cachedCapabilities = capabilities;
    return capabilities;
  }

  /**
   * Overrides or injects test capabilities for unit testing
   */
  public static setMockCapabilities(caps: DeviceCapabilities | null): void {
    this.cachedCapabilities = caps;
  }

  /**
   * Records a hardware decoding failure for a codec so subsequent sessions immediately degrade smoothly
   */
  public static recordDecodeFailure(codecName: string): void {
    this.failedCodecs.add(codecName.toLowerCase());
  }

  public static clearDecodeFailures(): void {
    this.failedCodecs.clear();
  }

  /**
   * Resolves the optimal playback strategy for a media stream given device capabilities.
   * Never throws and guarantees a safe fallback path.
   */
  public static resolveStrategy(
    streamInfo: UnifiedStreamInfo,
    caps = this.getDeviceCapabilities()
  ): PlaybackStrategyResult {
    const requestedHdr = streamInfo.hdrType || 'none';
    const requestedAudio = streamInfo.audioCodec || 'aac';

    let useHardwareDecode = true;
    let effectiveHdr: VideoHdrType = requestedHdr;
    let needsToneMappingToSdr = false;
    let isDegraded = false;
    const reasons: string[] = [];

    // 1. Evaluate HDR / Dolby Vision capability
    if (requestedHdr === 'dolby_vision') {
      if (!caps.supportsDolbyVision) {
        // Fallback: If HDR10 is supported, fall back to HDR10 or SDR
        if (caps.supportsHdr10) {
          effectiveHdr = 'hdr10';
          isDegraded = true;
          reasons.push('设备不支持杜比视界，已平滑降级至 HDR10 标准模式');
        } else {
          effectiveHdr = 'none';
          needsToneMappingToSdr = true;
          isDegraded = true;
          reasons.push('设备不支持 HDR，已平滑降级至 SDR 兼容色彩');
        }
      }
    } else if (requestedHdr === 'hdr10') {
      if (!caps.supportsHdr10) {
        effectiveHdr = 'none';
        needsToneMappingToSdr = true;
        isDegraded = true;
        reasons.push('设备不支持 HDR10，已平滑降级至 SDR 兼容色彩');
      }
    } else if (requestedHdr === 'hlg') {
      if (!caps.supportsHlg) {
        effectiveHdr = 'none';
        needsToneMappingToSdr = true;
        isDegraded = true;
        reasons.push('设备不支持 HLG，已平滑降级至 SDR 兼容色彩');
      }
    }

    // 2. Evaluate Audio handling (Atmos / E-AC3 / DTS)
    let audioHandling: 'passthrough' | 'downmix_stereo' = 'passthrough';
    let effectiveAudioCodec: AudioCodecType = requestedAudio;

    if (requestedAudio === 'atmos') {
      if (!caps.supportsDolbyAtmos) {
        audioHandling = 'downmix_stereo';
        effectiveAudioCodec = 'aac';
        isDegraded = true;
        reasons.push('设备不支持杜比全景声直通，已平滑下混至立体声输出');
      }
    } else if (requestedAudio === 'eac3' || requestedAudio === 'ac3' || requestedAudio === 'dts') {
      if (!caps.supportsDolbyAtmos && Platform.OS === 'android') {
        // Some Android devices fail on direct AC3 bitstream pass-through
        audioHandling = 'downmix_stereo';
        effectiveAudioCodec = 'aac';
        isDegraded = true;
        reasons.push('音频通道已下混为立体声兼容模式');
      }
    }

    // 3. Evaluate Codec failure history
    if (streamInfo.mimeType && this.failedCodecs.has(streamInfo.mimeType.toLowerCase())) {
      useHardwareDecode = false;
      isDegraded = true;
      reasons.push('检测到此前硬解异常，已切换至兼容软解模式');
    }

    // Generate quiet UI badge text
    let uiBadgeText: string | undefined;
    if (effectiveHdr === 'dolby_vision') {
      uiBadgeText = 'Dolby Vision';
    } else if (effectiveHdr === 'hdr10') {
      uiBadgeText = 'HDR10';
    } else if (needsToneMappingToSdr) {
      uiBadgeText = 'SDR 兼容';
    } else if (audioHandling === 'downmix_stereo' && requestedAudio === 'atmos') {
      uiBadgeText = '立体声下混';
    }

    return {
      useHardwareDecode,
      effectiveHdr,
      needsToneMappingToSdr,
      audioHandling,
      effectiveAudioCodec,
      isDegraded,
      degradedReason: reasons.length > 0 ? reasons.join('；') : undefined,
      uiBadgeText,
    };
  }
}
