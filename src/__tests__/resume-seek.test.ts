import {
  mergeRecentProgressIntoItem,
  resolveItemResumeSeconds,
  resolveInitialPlaybackTarget,
  pickSeriesTargetEpisodeIndex,
  evaluateInitialSeekProgress,
} from '../services/playback/resume-seek-helper';
import {
  setRecentPlaybackProgress,
  getRecentPlaybackProgress,
  clearRecentPlaybackProgress,
} from '../services/storage/watch-history-store';
import { JellyfinItem } from '../services/api/jellyfin-client';

describe('Resume Playback & Initial Seek Verification', () => {
  const baseMovie: JellyfinItem = {
    Id: 'movie_resume_1',
    Name: '星际穿越',
    Type: 'Movie',
    RunTimeTicks: 10000 * 10_000_000, // 10,000s
    UserData: {
      PlaybackPositionTicks: 600 * 10_000_000, // 600s
      Played: false,
    },
  };

  afterEach(() => {
    clearRecentPlaybackProgress('movie_resume_1');
  });

  describe('resolveItemResumeSeconds & mergeRecentProgressIntoItem', () => {
    it('prefers fresh local recent progress when item snapshot has stale 0s or older position', () => {
      const staleItem: JellyfinItem = {
        ...baseMovie,
        UserData: { PlaybackPositionTicks: 0, Played: false },
      };

      setRecentPlaybackProgress('movie_resume_1', 1520, 10000, false);
      const recent = getRecentPlaybackProgress('movie_resume_1', 120000);

      expect(resolveItemResumeSeconds(staleItem, recent)).toBe(1520);

      const merged = mergeRecentProgressIntoItem(staleItem, recent);
      expect(merged.UserData?.PlaybackPositionTicks).toBe(1520 * 10_000_000);
      expect(merged.UserData?.Played).toBe(false);
    });

    it('returns 0 when recent progress marks item as finished', () => {
      setRecentPlaybackProgress('movie_resume_1', 9600, 10000, true);
      const recent = getRecentPlaybackProgress('movie_resume_1', 120000);

      expect(resolveItemResumeSeconds(baseMovie, recent)).toBe(0);
    });

    it('clearRecentPlaybackProgress removes cached progress immediately', () => {
      setRecentPlaybackProgress('movie_resume_1', 1520, 10000, false);
      expect(getRecentPlaybackProgress('movie_resume_1', 120000)).toBeDefined();

      clearRecentPlaybackProgress('movie_resume_1');
      expect(getRecentPlaybackProgress('movie_resume_1', 120000)).toBeUndefined();
    });
  });

  describe('resolveInitialPlaybackTarget', () => {
    it('respects explicit initialStartTimeSeconds === 0 for restart even if item has saved progress', () => {
      setRecentPlaybackProgress('movie_resume_1', 1800, 10000, false);
      const recent = getRecentPlaybackProgress('movie_resume_1', 120000);

      const target = resolveInitialPlaybackTarget({
        item: baseMovie,
        initialStartTimeSeconds: 0,
        recentProgress: recent,
        isSeries: false,
        autoSkipIntro: false,
        skipIntroSeconds: 0,
      });

      expect(target).toEqual({ positionSeconds: 0, reason: 'restart' });
    });

    it('respects explicit initialStartTimeSeconds > 0 (PiP expand / bookmark jump < 30s)', () => {
      const target = resolveInitialPlaybackTarget({
        item: baseMovie,
        initialStartTimeSeconds: 18,
        isSeries: false,
        autoSkipIntro: false,
        skipIntroSeconds: 0,
      });

      expect(target).toEqual({ positionSeconds: 18, reason: 'explicit' });
    });

    it('falls back to skip-intro for series episode without resume progress', () => {
      const freshEpisode: JellyfinItem = {
        Id: 'ep_fresh',
        Name: '第1集',
        Type: 'Episode',
        RunTimeTicks: 2700 * 10_000_000,
        UserData: { PlaybackPositionTicks: 0, Played: false },
      };

      const target = resolveInitialPlaybackTarget({
        item: freshEpisode,
        isSeries: true,
        autoSkipIntro: true,
        skipIntroSeconds: 90,
      });

      expect(target).toEqual({ positionSeconds: 90, reason: 'skip-intro' });
    });
  });

  describe('pickSeriesTargetEpisodeIndex', () => {
    it('selects most recently watched unfinished episode even if earlier episodes are unwatched', () => {
      const episodes: JellyfinItem[] = [
        {
          Id: 'ep1',
          Name: 'E01',
          Type: 'Episode',
          ParentIndexNumber: 1,
          IndexNumber: 1,
          RunTimeTicks: 2400 * 10_000_000,
          UserData: { PlaybackPositionTicks: 0, Played: false },
        },
        {
          Id: 'ep2',
          Name: 'E02',
          Type: 'Episode',
          ParentIndexNumber: 1,
          IndexNumber: 2,
          RunTimeTicks: 2400 * 10_000_000,
          UserData: {
            PlaybackPositionTicks: 1100 * 10_000_000,
            Played: false,
            LastPlayedDate: '2026-11-27T02:00:00Z',
          },
        },
        {
          Id: 'ep3',
          Name: 'E03',
          Type: 'Episode',
          ParentIndexNumber: 1,
          IndexNumber: 3,
          RunTimeTicks: 2400 * 10_000_000,
          UserData: { PlaybackPositionTicks: 0, Played: false },
        },
      ];

      expect(pickSeriesTargetEpisodeIndex(episodes)).toBe(1);
    });

    it('advances to next episode when last watched episode is finished', () => {
      const episodes: JellyfinItem[] = [
        {
          Id: 'ep1',
          Name: 'E01',
          Type: 'Episode',
          ParentIndexNumber: 1,
          IndexNumber: 1,
          RunTimeTicks: 2400 * 10_000_000,
          UserData: {
            PlaybackPositionTicks: 0,
            Played: true,
            LastPlayedDate: '2026-11-27T02:00:00Z',
          },
        },
        {
          Id: 'ep2',
          Name: 'E02',
          Type: 'Episode',
          ParentIndexNumber: 1,
          IndexNumber: 2,
          RunTimeTicks: 2400 * 10_000_000,
          UserData: { PlaybackPositionTicks: 0, Played: false },
        },
      ];

      expect(pickSeriesTargetEpisodeIndex(episodes)).toBe(1);
    });
  });

  describe('evaluateInitialSeekProgress', () => {
    it('settles once reportedTimeSeconds reaches target within tolerance', () => {
      expect(
        evaluateInitialSeekProgress({
          targetSeconds: 1200,
          reportedTimeSeconds: 1197,
          attempts: 0,
          lastAttemptAtMs: 0,
          nowMs: 1000,
        })
      ).toBe('settled');
    });

    it('triggers retry when native player is still near 0s past cooldown', () => {
      expect(
        evaluateInitialSeekProgress({
          targetSeconds: 1200,
          reportedTimeSeconds: 0.4,
          attempts: 1,
          lastAttemptAtMs: 1000,
          nowMs: 1600,
        })
      ).toBe('retry');
    });

    it('waits during retry cooldown to avoid seek storms', () => {
      expect(
        evaluateInitialSeekProgress({
          targetSeconds: 1200,
          reportedTimeSeconds: 0.4,
          attempts: 1,
          lastAttemptAtMs: 1000,
          nowMs: 1200,
        })
      ).toBe('wait');
    });

    it('gives up after max attempts so playback never gets stuck masked', () => {
      expect(
        evaluateInitialSeekProgress({
          targetSeconds: 1200,
          reportedTimeSeconds: 0.4,
          attempts: 5,
          lastAttemptAtMs: 1000,
          nowMs: 5000,
        })
      ).toBe('give-up');
    });
  });
});
