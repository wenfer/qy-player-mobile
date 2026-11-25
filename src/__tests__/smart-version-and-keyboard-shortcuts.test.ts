import {
  calculateQualityScore,
  calculateSpeedScore,
  evaluateAndRankVersions,
  buildSpecsSummary,
} from '../services/playback/smart-version-selector';
import {
  handlePlaybackKeyEvent,
  KEYBOARD_SHORTCUTS,
  PlaybackActionHandlers,
} from '../services/playback/keyboard-shortcuts';
import {
  usePlaybackSettingsStore,
} from '../services/storage/playback-settings';
import { JellyfinMediaSource } from '../services/api/jellyfin-client';

describe('Smart Multi-Version Selector & Keyboard Shortcuts', () => {
  describe('calculateQualityScore', () => {
    it('scores 4K Dolby Vision TrueHD REMUX significantly higher than 1080P SDR', () => {
      const topTierSpecs = {
        resolution: '4K UHD',
        hdr: 'Dolby Vision',
        videoCodec: 'HEVC',
        audioCodec: 'Dolby Atmos',
        audioChannels: '7.1',
      };
      const topTierSource: JellyfinMediaSource = {
        Id: 'src-4k',
        Name: '4K REMUX Dovi',
        Bitrate: 45000000,
        Size: 35 * 1024 * 1024 * 1024,
      };

      const sdrSpecs = {
        resolution: '1080P',
        hdr: 'SDR',
        videoCodec: 'AVC',
        audioCodec: 'AAC',
        audioChannels: '2.0',
      };
      const sdrSource: JellyfinMediaSource = {
        Id: 'src-1080p',
        Name: '1080P SDR Rip',
        Bitrate: 4000000,
        Size: 2 * 1024 * 1024 * 1024,
      };

      const topScore = calculateQualityScore(topTierSpecs, topTierSource);
      const sdrScore = calculateQualityScore(sdrSpecs, sdrSource);

      expect(topScore).toBeGreaterThanOrEqual(95);
      expect(sdrScore).toBeLessThan(65);
      expect(topScore).toBeGreaterThan(sdrScore + 30);
    });
  });

  describe('calculateSpeedScore', () => {
    it('awards 100 points to local files for instant startup', () => {
      const localSource: JellyfinMediaSource = {
        Id: 'local-1',
        Path: 'file:///var/mobile/video.mkv',
      };
      const speed = calculateSpeedScore({}, localSource);
      expect(speed).toBe(100);
    });

    it('penalizes ultra-high bitrate and high ping while favoring AVC 1080P with low latency', () => {
      const fastSpecs = { resolution: '1080P', videoCodec: 'AVC' };
      const fastSource: JellyfinMediaSource = {
        Id: 'fast-remote',
        Bitrate: 6000000,
      };
      const fastSpeed = calculateSpeedScore(fastSpecs, fastSource, 25); // 25ms ping

      const heavySpecs = { resolution: '4K UHD', videoCodec: 'HEVC' };
      const heavySource: JellyfinMediaSource = {
        Id: 'heavy-remote',
        Bitrate: 80000000,
      };
      const heavySpeed = calculateSpeedScore(heavySpecs, heavySource, 400); // 400ms high ping

      expect(fastSpeed).toBeGreaterThan(heavySpeed);
    });
  });

  describe('evaluateAndRankVersions', () => {
    const mockSources: JellyfinMediaSource[] = [
      {
        Id: 'src-4k-remux',
        Name: '4K 杜比视界 原盘',
        Bitrate: 50000000,
        Size: 40 * 1024 * 1024 * 1024,
        MediaStreams: [
          { Type: 'Video', Width: 3840, Height: 2160, Codec: 'hevc', VideoRangeType: 'DOVI' },
          { Type: 'Audio', Codec: 'truehd', AudioSpatialFormat: 'atmos', Channels: 8 },
        ] as any,
      },
      {
        Id: 'src-1080p-fast',
        Name: '1080P 极速直链',
        Bitrate: 5000000,
        Size: 3 * 1024 * 1024 * 1024,
        MediaStreams: [
          { Type: 'Video', Width: 1920, Height: 1080, Codec: 'h264', VideoRangeType: 'SDR' },
          { Type: 'Audio', Codec: 'aac', Channels: 2 },
        ] as any,
      },
      {
        Id: 'src-1080p-hdr',
        Name: '1080P HDR10 高清',
        Bitrate: 12000000,
        Size: 8 * 1024 * 1024 * 1024,
        MediaStreams: [
          { Type: 'Video', Width: 1920, Height: 1080, Codec: 'hevc', VideoRangeType: 'HDR10' },
          { Type: 'Audio', Codec: 'eac3', Channels: 6 },
        ] as any,
      },
    ];

    it('recommends 4K version when preference is quality', () => {
      const { ranked, recommendedSourceId } = evaluateAndRankVersions(mockSources, 'quality');

      expect(recommendedSourceId).toBe('src-4k-remux');
      expect(ranked[0].sourceId).toBe('src-4k-remux');
      expect(ranked[0].badge).toBe('highest_quality');
      expect(ranked[0].badgeLabel).toBe('最佳画质');

      const fastItem = ranked.find((r) => r.sourceId === 'src-1080p-fast');
      expect(fastItem?.badge).toBe('fastest_playback');
      expect(fastItem?.badgeLabel).toBe('秒播首选');
    });

    it('recommends 1080p fast version when preference is speed', () => {
      const pingMap = {
        'src-4k-remux': 180,
        'src-1080p-fast': 20,
        'src-1080p-hdr': 80,
      };
      const { ranked, recommendedSourceId } = evaluateAndRankVersions(mockSources, 'speed', pingMap);

      expect(recommendedSourceId).toBe('src-1080p-fast');
      expect(ranked[0].sourceId).toBe('src-1080p-fast');
    });

    it('builds clear specs summary string', () => {
      const summary = buildSpecsSummary({
        resolution: '4K UHD',
        hdr: 'Dolby Vision',
        videoCodec: 'HEVC',
        audioCodec: 'Dolby Atmos',
      });
      expect(summary).toBe('4K UHD · Dolby Vision · HEVC · Dolby Atmos');
    });
  });

  describe('Keyboard Shortcuts Action Dispatcher', () => {
    it('contains all required standard shortcut keys in catalog', () => {
      expect(KEYBOARD_SHORTCUTS.length).toBeGreaterThanOrEqual(12);

      const keys = KEYBOARD_SHORTCUTS.map((k) => k.key);
      expect(keys).toContain(' ');
      expect(keys).toContain('ArrowLeft');
      expect(keys).toContain('ArrowRight');
      expect(keys).toContain('m');
      expect(keys).toContain('f');
      expect(keys).toContain('[');
      expect(keys).toContain(']');
      expect(keys).toContain('c');
      expect(keys).toContain('a');
      expect(keys).toContain('s');
      expect(keys).toContain('d');
    });

    it('correctly maps and dispatches key events to playback action handlers', () => {
      const handlers: PlaybackActionHandlers = {
        togglePlay: jest.fn(),
        seekRelative: jest.fn(),
        adjustVolume: jest.fn(),
        toggleMute: jest.fn(),
        toggleFullscreen: jest.fn(),
        adjustSpeed: jest.fn(),
        resetSpeed: jest.fn(),
        toggleSubtitles: jest.fn(),
        toggleAudioTracks: jest.fn(),
        toggleLock: jest.fn(),
        toggleStats: jest.fn(),
        toggleDanmaku: jest.fn(),
        addBookmark: jest.fn(),
        onBack: jest.fn(),
      };

      // Space -> play/pause
      expect(handlePlaybackKeyEvent(' ', handlers).handled).toBe(true);
      expect(handlers.togglePlay).toHaveBeenCalledTimes(1);

      // ArrowLeft -> seekRelative(-10)
      expect(handlePlaybackKeyEvent('ArrowLeft', handlers).handled).toBe(true);
      expect(handlers.seekRelative).toHaveBeenCalledWith(-10);

      // ArrowRight -> seekRelative(10)
      expect(handlePlaybackKeyEvent('ArrowRight', handlers).handled).toBe(true);
      expect(handlers.seekRelative).toHaveBeenCalledWith(10);

      // Up / Down -> volume
      expect(handlePlaybackKeyEvent('ArrowUp', handlers).handled).toBe(true);
      expect(handlers.adjustVolume).toHaveBeenCalledWith(0.05);

      // M -> mute
      expect(handlePlaybackKeyEvent('m', handlers).handled).toBe(true);
      expect(handlers.toggleMute).toHaveBeenCalledTimes(1);

      // [ / ] -> speed
      expect(handlePlaybackKeyEvent('[', handlers).handled).toBe(true);
      expect(handlers.adjustSpeed).toHaveBeenCalledWith(-0.25);
      expect(handlePlaybackKeyEvent(']', handlers).handled).toBe(true);
      expect(handlers.adjustSpeed).toHaveBeenCalledWith(0.25);

      // R -> reset speed
      expect(handlePlaybackKeyEvent('r', handlers).handled).toBe(true);
      expect(handlers.resetSpeed).toHaveBeenCalledTimes(1);

      // S -> stats
      expect(handlePlaybackKeyEvent('s', handlers).handled).toBe(true);
      expect(handlers.toggleStats).toHaveBeenCalledTimes(1);

      // D -> danmaku
      expect(handlePlaybackKeyEvent('d', handlers).handled).toBe(true);
      expect(handlers.toggleDanmaku).toHaveBeenCalledTimes(1);

      // B -> bookmark
      expect(handlePlaybackKeyEvent('b', handlers).handled).toBe(true);
      expect(handlers.addBookmark).toHaveBeenCalledTimes(1);

      // Unknown key
      expect(handlePlaybackKeyEvent('z_unknown', handlers).handled).toBe(false);
    });
  });

  describe('Playback Settings - smartVersionPreference Store', () => {
    it('manages smartVersionPreference with persistence', () => {
      const store = usePlaybackSettingsStore.getState();
      expect(store.smartVersionPreference).toBe('quality');

      store.setSmartVersionPreference('speed');
      expect(usePlaybackSettingsStore.getState().smartVersionPreference).toBe('speed');

      store.setSmartVersionPreference('balanced');
      expect(usePlaybackSettingsStore.getState().smartVersionPreference).toBe('balanced');
    });
  });
});
