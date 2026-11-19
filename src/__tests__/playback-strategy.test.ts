import {
  PlaybackStrategyEngine,
  DeviceCapabilities,
} from '../services/playback/playback-strategy';

describe('PlaybackStrategyEngine', () => {
  beforeEach(() => {
    PlaybackStrategyEngine.clearDecodeFailures();
    PlaybackStrategyEngine.setMockCapabilities(null);
  });

  const fullHdCaps: DeviceCapabilities = {
    supportsHevc: true,
    supportsHevc10Bit: true,
    supportsAv1: false,
    supportsHdr10: true,
    supportsHlg: true,
    supportsDolbyVision: false, // Android baseline
    supportsDolbyAtmos: true,
    supportsSpatialAudio: false,
    maxResolutionWidth: 3840,
    maxResolutionHeight: 2160,
  };

  const sdrOnlyCaps: DeviceCapabilities = {
    supportsHevc: true,
    supportsHevc10Bit: false,
    supportsAv1: false,
    supportsHdr10: false,
    supportsHlg: false,
    supportsDolbyVision: false,
    supportsDolbyAtmos: false,
    supportsSpatialAudio: false,
    maxResolutionWidth: 1920,
    maxResolutionHeight: 1080,
  };

  it('preserves standard SDR stream without degradation', () => {
    const result = PlaybackStrategyEngine.resolveStrategy(
      {
        url: 'http://test/video.mp4',
        isDirect: true,
        hdrType: 'none',
        audioCodec: 'aac',
      },
      fullHdCaps
    );

    expect(result.useHardwareDecode).toBe(true);
    expect(result.effectiveHdr).toBe('none');
    expect(result.needsToneMappingToSdr).toBe(false);
    expect(result.isDegraded).toBe(false);
    expect(result.audioHandling).toBe('passthrough');
  });

  it('smoothly degrades Dolby Vision to HDR10 when HDR10 is supported but DV is not', () => {
    const result = PlaybackStrategyEngine.resolveStrategy(
      {
        url: 'http://test/dovi.mkv',
        isDirect: true,
        hdrType: 'dolby_vision',
        audioCodec: 'aac',
      },
      fullHdCaps
    );

    expect(result.effectiveHdr).toBe('hdr10');
    expect(result.needsToneMappingToSdr).toBe(false);
    expect(result.isDegraded).toBe(true);
    expect(result.degradedReason).toContain('降级至 HDR10');
    expect(result.uiBadgeText).toBe('HDR10');
  });

  it('smoothly degrades HDR10 / Dolby Vision to SDR with tone mapping on SDR-only devices', () => {
    const result = PlaybackStrategyEngine.resolveStrategy(
      {
        url: 'http://test/hdr10.mkv',
        isDirect: true,
        hdrType: 'hdr10',
        audioCodec: 'aac',
      },
      sdrOnlyCaps
    );

    expect(result.effectiveHdr).toBe('none');
    expect(result.needsToneMappingToSdr).toBe(true);
    expect(result.isDegraded).toBe(true);
    expect(result.degradedReason).toContain('平滑降级至 SDR');
    expect(result.uiBadgeText).toBe('SDR 兼容');
  });

  it('downmixes Dolby Atmos to stereo AAC on devices without Atmos support', () => {
    const result = PlaybackStrategyEngine.resolveStrategy(
      {
        url: 'http://test/atmos.mkv',
        isDirect: true,
        hdrType: 'none',
        audioCodec: 'atmos',
      },
      sdrOnlyCaps
    );

    expect(result.audioHandling).toBe('downmix_stereo');
    expect(result.effectiveAudioCodec).toBe('aac');
    expect(result.isDegraded).toBe(true);
    expect(result.degradedReason).toContain('下混至立体声');
  });

  it('switches to software decoding when a previous decode failure was recorded', () => {
    PlaybackStrategyEngine.recordDecodeFailure('video/av01');

    const result = PlaybackStrategyEngine.resolveStrategy(
      {
        url: 'http://test/av1.mp4',
        isDirect: true,
        mimeType: 'video/av01',
      },
      fullHdCaps
    );

    expect(result.useHardwareDecode).toBe(false);
    expect(result.isDegraded).toBe(true);
    expect(result.degradedReason).toContain('切换至兼容软解');
  });
});
