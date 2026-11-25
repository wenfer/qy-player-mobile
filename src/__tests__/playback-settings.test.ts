import React from 'react';
import {
  usePlaybackSettingsStore,
  PlaybackSettingsStorageService,
  DEFAULT_PLAYBACK_SETTINGS,
} from '../services/storage/playback-settings';
import { StatsForNerdsModal, StatsForNerdsData } from '../components/player/StatsForNerdsModal';

// Mock expo-blur
jest.mock('expo-blur', () => ({
  BlurView: 'BlurView',
}));

// Mock @expo/vector-icons
jest.mock('@expo/vector-icons', () => ({
  MaterialCommunityIcons: 'MaterialCommunityIcons',
}));

describe('Playback Settings & Stats for Nerds', () => {
  beforeEach(() => {
    usePlaybackSettingsStore.getState().setRememberSpeed(DEFAULT_PLAYBACK_SETTINGS.rememberSpeed);
    usePlaybackSettingsStore.getState().setDefaultSpeed(DEFAULT_PLAYBACK_SETTINGS.defaultSpeed);
    usePlaybackSettingsStore.getState().setLastSpeed(DEFAULT_PLAYBACK_SETTINGS.lastSpeed);
    usePlaybackSettingsStore.getState().setShowStatsForNerds(DEFAULT_PLAYBACK_SETTINGS.showStatsForNerds);
  });

  describe('Playback Settings Store', () => {
    it('initializes with default values', () => {
      const state = usePlaybackSettingsStore.getState();
      expect(state.rememberSpeed).toBe(true);
      expect(state.defaultSpeed).toBe(1.0);
      expect(state.lastSpeed).toBe(1.0);
      expect(state.showStatsForNerds).toBe(false);
    });

    it('updates and persists rememberSpeed', () => {
      usePlaybackSettingsStore.getState().setRememberSpeed(false);
      expect(usePlaybackSettingsStore.getState().rememberSpeed).toBe(false);
      expect(PlaybackSettingsStorageService.getSettings().rememberSpeed).toBe(false);
    });

    it('updates and persists defaultSpeed', () => {
      usePlaybackSettingsStore.getState().setDefaultSpeed(1.5);
      expect(usePlaybackSettingsStore.getState().defaultSpeed).toBe(1.5);
      expect(PlaybackSettingsStorageService.getSettings().defaultSpeed).toBe(1.5);
    });

    it('updates and persists lastSpeed', () => {
      usePlaybackSettingsStore.getState().setLastSpeed(1.25);
      expect(usePlaybackSettingsStore.getState().lastSpeed).toBe(1.25);
      expect(PlaybackSettingsStorageService.getSettings().lastSpeed).toBe(1.25);
    });

    it('updates and persists showStatsForNerds', () => {
      usePlaybackSettingsStore.getState().setShowStatsForNerds(true);
      expect(usePlaybackSettingsStore.getState().showStatsForNerds).toBe(true);
      expect(PlaybackSettingsStorageService.getSettings().showStatsForNerds).toBe(true);
    });
  });

  describe('StatsForNerdsModal Component', () => {
    const mockData: StatsForNerdsData = {
      mediaTitle: '流浪地球 2',
      streamMode: 'direct',
      resolution: '4K UHD',
      videoCodec: 'HEVC',
      hdr: 'Dolby Vision',
      container: 'MKV',
      bitrate: '34.2 Mbps',
      audioCodec: 'E-AC-3',
      audioChannels: '5.1',
      audioBoost: 1.2,
      nightMode: true,
      playSessionId: 'sess_test_123',
      ttffMs: 320,
      bufferCount: 0,
      bufferedDurationSeconds: 45.6,
      currentTimeSeconds: 120,
      totalDurationSeconds: 7200,
      playbackRate: 1.25,
      subtitleDelaySeconds: 0.5,
      danmakuOffsetSeconds: -0.5,
      isMirrored: false,
    };

    it('returns null when visible is false', () => {
      const element = StatsForNerdsModal({
        visible: false,
        onClose: jest.fn(),
        data: mockData,
      });
      expect(element).toBeNull();
    });

    it('renders modal with technical stats when visible is true', () => {
      const element = StatsForNerdsModal({
        visible: true,
        onClose: jest.fn(),
        data: mockData,
      });
      expect(element).not.toBeNull();
      expect(React.isValidElement(element)).toBe(true);
    });
  });
});
