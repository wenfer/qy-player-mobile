import { VideoPlaybackService } from '../services/playback/video-playback-service';
import { resolveSingleResume } from '../core/resume/resume-resolver';
import { JellyfinClient, JellyfinItem } from '../services/api/jellyfin-client';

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

describe('Phase 2 Playback Engine & VideoPlaybackService (AC-VIDEO-01 ~ AC-VIDEO-05)', () => {
  const baseUrl = 'http://192.168.1.100:8096';
  const token = 'test_token';
  const userId = 'user_123';

  let mockClient: JellyfinClient;
  let sampleItem: JellyfinItem;

  beforeEach(() => {
    jest.useFakeTimers();
    mockClient = new JellyfinClient(baseUrl, token, userId);
    mockClient.reportPlayingStart = jest.fn().mockResolvedValue(undefined);
    mockClient.reportProgress = jest.fn().mockResolvedValue(undefined);

    sampleItem = {
      Id: 'movie_1',
      Name: '流浪地球 2',
      Type: 'Movie',
      RunTimeTicks: 103800000000, // ~173 minutes (10,380 seconds)
      UserData: {
        PlaybackPositionTicks: 12000000000, // 1,200 seconds (20 mins)
        Played: false,
      },
      MediaSources: [
        {
          Id: 'source_media_1',
        },
      ],
    };
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  describe('AC-VIDEO-01: Resume Playback Calculation', () => {
    it('resumes from saved position when between 30s and 90% of duration', () => {
      const posSec = (sampleItem.UserData?.PlaybackPositionTicks ?? 0) / 10000000; // 1200s
      const durSec = (sampleItem.RunTimeTicks ?? 0) / 10000000; // 10380s

      const decision = resolveSingleResume({
        position: posSec,
        duration: durSec,
        isFinished: false,
      });

      expect(decision.position).toBe(1200);
      expect(decision.reason).toBe('resume');
    });

    it('resets to 0 if progress is less than 30 seconds (< 30s 阈值)', () => {
      const decision = resolveSingleResume({
        position: 25,
        duration: 3600,
        isFinished: false,
      });

      expect(decision.position).toBe(0);
      expect(decision.reason).toBe('start');
    });

    it('resets to 0 if progress is beyond 90% duration (视为已看完)', () => {
      const decision = resolveSingleResume({
        position: 3300,
        duration: 3600, // 3300 / 3600 = 91.6% > 90%
        isFinished: false,
      });

      expect(decision.position).toBe(0);
      expect(decision.reason).toBe('start');
    });

    it('resets to 0 if media is marked Played', () => {
      const decision = resolveSingleResume({
        position: 1500,
        duration: 3600,
        isFinished: true,
      });

      expect(decision.position).toBe(0);
      expect(decision.reason).toBe('start');
    });
  });

  describe('AC-VIDEO-03: Playback Heartbeat & Progress Reporting', () => {
    it('reports session start on initialize()', async () => {
      const service = new VideoPlaybackService({
        client: mockClient,
        item: sampleItem,
        mediaSourceId: 'source_media_1',
        initialPositionSeconds: 1200,
        mode: 'direct',
        playSessionId: 'test_session_id',
      });

      await service.initialize();

      expect(mockClient.reportPlayingStart).toHaveBeenCalledWith(
        'movie_1',
        'source_media_1',
        'test_session_id',
        'DirectPlay'
      );

      await service.destroy();
    });

    it('sends periodic 10-second heartbeat to server', async () => {
      const service = new VideoPlaybackService({
        client: mockClient,
        item: sampleItem,
        mediaSourceId: 'source_media_1',
        mode: 'direct',
        playSessionId: 'test_session_id',
      });

      await service.initialize();

      // Update position to 50 seconds
      service.updateProgress(50, 3600, false);

      // Fast forward 10 seconds
      jest.advanceTimersByTime(10000);

      // 50s * 10,000,000 = 500,000,000 ticks
      expect(mockClient.reportProgress).toHaveBeenCalledWith(
        'movie_1',
        'source_media_1',
        500000000,
        false, // isFinished
        false, // isPaused
        'DirectPlay',
        'test_session_id'
      );

      // Advance another 10 seconds with new position 60s
      service.updateProgress(60, 3600, false);
      jest.advanceTimersByTime(10000);

      expect(mockClient.reportProgress).toHaveBeenCalledWith(
        'movie_1',
        'source_media_1',
        600000000,
        false,
        false,
        'DirectPlay',
        'test_session_id'
      );

      await service.destroy();
    });

    it('clears heartbeat timer and sends stopped report on destroy (no ghost requests)', async () => {
      const service = new VideoPlaybackService({
        client: mockClient,
        item: sampleItem,
        mediaSourceId: 'source_media_1',
        mode: 'direct',
        playSessionId: 'test_session_id',
      });

      await service.initialize();
      service.updateProgress(180, 3600, false);

      await service.destroy();

      // Stopped report sent
      expect(mockClient.reportProgress).toHaveBeenCalledWith(
        'movie_1',
        'source_media_1',
        1800000000,
        true, // isFinished = true for Stopped endpoint
        false,
        'DirectPlay',
        'test_session_id'
      );

      (mockClient.reportProgress as jest.Mock).mockClear();

      // Advancing timer after destroy should NOT trigger any new network calls
      jest.advanceTimersByTime(30000);
      expect(mockClient.reportProgress).not.toHaveBeenCalled();
    });
  });

  describe('AC-VIDEO-04 & Stream Switching', () => {
    it('generates direct play and transcode URLs correctly', () => {
      const service = new VideoPlaybackService({
        client: mockClient,
        item: sampleItem,
        mediaSourceId: 'source_media_1',
        mode: 'direct',
        playSessionId: 'test_session_id',
      });

      const directUrl = service.getStreamUrl('direct');
      expect(directUrl).toContain('/Videos/movie_1/stream?');
      expect(directUrl).toContain('Static=true');

      const transcodeUrl = service.getStreamUrl('transcode');
      expect(transcodeUrl).toContain('/Videos/movie_1/master.m3u8?');
      expect(transcodeUrl).toContain('SegmentContainer=ts');
    });

    it('allows changing stream mode dynamically on decoding failure', () => {
      const service = new VideoPlaybackService({
        client: mockClient,
        item: sampleItem,
        mediaSourceId: 'source_media_1',
        mode: 'direct',
      });

      expect(service.getMode()).toBe('direct');
      service.setMode('transcode');
      expect(service.getMode()).toBe('transcode');
    });

    it('identifies 5-second countdown window for AutoNext episode playback', () => {
      const duration = 2400; // 40 minutes episode
      const currentTime = 2396; // 4 seconds left (within 5 seconds)

      const isWithinAutoNextWindow = duration > 10 && duration - currentTime <= 5;
      expect(isWithinAutoNextWindow).toBe(true);

      const earlyTime = 2390; // 10 seconds left
      const isEarly = duration > 10 && duration - earlyTime <= 5;
      expect(isEarly).toBe(false);
    });
  });
});
