import {
  QUALITY_PRESETS,
  getQualityPresetById,
} from '../services/playback/quality-preset-helper';
import {
  DEFAULT_PLAYBACK_SETTINGS,
  usePlaybackSettingsStore,
} from '../services/storage/playback-settings';
import { JellyfinClient } from '../services/api/jellyfin-client';
import { EmbyClient } from '../services/api/emby-client';
import { VideoPlaybackService } from '../services/playback/video-playback-service';

// Mock expo-keep-awake, expo-screen-orientation, expo-brightness
jest.mock('expo-keep-awake', () => ({
  activateKeepAwakeAsync: jest.fn().mockResolvedValue(undefined),
  deactivateKeepAwake: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('expo-screen-orientation', () => ({
  lockAsync: jest.fn().mockResolvedValue(undefined),
  unlockAsync: jest.fn().mockResolvedValue(undefined),
  OrientationLock: {
    LANDSCAPE: 'LANDSCAPE',
    PORTRAIT_UP: 'PORTRAIT_UP',
  },
}));

jest.mock('expo-brightness', () => ({
  getBrightnessAsync: jest.fn().mockResolvedValue(0.7),
  setBrightnessAsync: jest.fn().mockResolvedValue(undefined),
}));

describe('Playback Quality Presets & Transcode Bitrate Selection', () => {
  describe('QUALITY_PRESETS definition & helper', () => {
    it('defines expected direct and transcode presets', () => {
      expect(QUALITY_PRESETS.length).toBeGreaterThanOrEqual(5);

      const direct = getQualityPresetById('direct');
      expect(direct.mode).toBe('direct');
      expect(direct.maxBitrate).toBeUndefined();
      expect(direct.shortLabel).toBe('原画');

      const p1080p = getQualityPresetById('1080p_6m');
      expect(p1080p.mode).toBe('transcode');
      expect(p1080p.maxBitrate).toBe(6000000);
      expect(p1080p.label).toContain('1080P');

      const p720p = getQualityPresetById('720p_4m');
      expect(p720p.mode).toBe('transcode');
      expect(p720p.maxBitrate).toBe(4000000);
      expect(p720p.shortLabel).toBe('720P 4M');
    });

    it('falls back to direct preset for unknown or missing preset IDs', () => {
      const fallbackUnknown = getQualityPresetById('invalid_preset_id');
      expect(fallbackUnknown.id).toBe('direct');

      const fallbackUndefined = getQualityPresetById(undefined);
      expect(fallbackUndefined.id).toBe('direct');
    });
  });

  describe('PlaybackSettingsStore default quality preference', () => {
    beforeEach(() => {
      usePlaybackSettingsStore
        .getState()
        .setDefaultQualityPreset(DEFAULT_PLAYBACK_SETTINGS.defaultQualityPreset);
    });

    it('initializes with default quality preset "direct"', () => {
      const state = usePlaybackSettingsStore.getState();
      expect(state.defaultQualityPreset).toBe('direct');
    });

    it('updates and persists defaultQualityPreset', () => {
      usePlaybackSettingsStore.getState().setDefaultQualityPreset('720p_4m');
      expect(usePlaybackSettingsStore.getState().defaultQualityPreset).toBe('720p_4m');

      usePlaybackSettingsStore.getState().setDefaultQualityPreset('1080p_10m');
      expect(usePlaybackSettingsStore.getState().defaultQualityPreset).toBe('1080p_10m');
    });
  });

  describe('Client getStreamingUrl with MaxStreamingBitrate', () => {
    it('generates transcode stream URL with custom MaxStreamingBitrate on JellyfinClient', () => {
      const client = new JellyfinClient('http://jf.local:8096', 'tok-123', 'user-1');
      const url = client.getStreamingUrl('item-101', 'src-1', 'transcode', 'session-abc', 4000000);

      expect(url).toContain('/Videos/item-101/master.m3u8');
      expect(url).toContain('MaxStreamingBitrate=4000000');
      expect(url).toContain('PlaySessionId=session-abc');
      expect(url).toContain('api_key=tok-123');
    });

    it('defaults MaxStreamingBitrate to 6000000 when unspecified on JellyfinClient', () => {
      const client = new JellyfinClient('http://jf.local:8096', 'tok-123', 'user-1');
      const url = client.getStreamingUrl('item-101', 'src-1', 'transcode', 'session-abc');

      expect(url).toContain('MaxStreamingBitrate=6000000');
    });

    it('generates transcode stream URL with custom MaxStreamingBitrate on EmbyClient', () => {
      const client = new EmbyClient('http://emby.local:8096', 'tok-456', 'user-2');
      const url = client.getStreamingUrl('item-202', 'src-2', 'transcode', 'session-xyz', 10000000);

      expect(url).toContain('/emby/Videos/item-202/master.m3u8');
      expect(url).toContain('MaxStreamingBitrate=10000000');
      expect(url).toContain('PlaySessionId=session-xyz');
      expect(url).toContain('api_key=tok-456');
    });

    it('generates direct play stream URL without transcode params', () => {
      const client = new JellyfinClient('http://jf.local:8096', 'tok-123', 'user-1');
      const url = client.getStreamingUrl('item-101', 'src-1', 'direct');

      expect(url).toContain('/Videos/item-101/stream');
      expect(url).toContain('Static=true');
      expect(url).not.toContain('MaxStreamingBitrate');
    });
  });

  describe('VideoPlaybackService quality control', () => {
    it('updates mode and max bitrate via setQuality', () => {
      const fakeClient = new JellyfinClient('http://jf.local:8096', 'tok', 'usr');
      const service = new VideoPlaybackService({
        client: fakeClient,
        item: { Id: 'item-1', Name: 'Test Item', Type: 'Movie' } as any,
        mediaSourceId: 'src-1',
        mode: 'direct',
      });

      expect(service.getMode()).toBe('direct');
      const directUrl = service.getStreamUrl();
      expect(directUrl).toContain('/Videos/item-1/stream');

      service.setQuality('transcode', 2000000);
      expect(service.getMode()).toBe('transcode');

      const transcodeUrl = service.getStreamUrl();
      expect(transcodeUrl).toContain('/Videos/item-1/master.m3u8');
      expect(transcodeUrl).toContain('MaxStreamingBitrate=2000000');
    });
  });
});
