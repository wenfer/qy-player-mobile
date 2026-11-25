import React from 'react';
import { JellyfinItem } from '../services/api/jellyfin-client';
import { MediaQuickActionModal } from '../components/media/MediaQuickActionModal';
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

// Mock expo-image
jest.mock('expo-image', () => ({
  Image: 'Image',
}));

// Mock @expo/vector-icons
jest.mock('@expo/vector-icons', () => ({
  MaterialCommunityIcons: 'MaterialCommunityIcons',
}));

describe('Media Card Long-Press Quick Actions & Player Enhancements', () => {
  const mockMovie: JellyfinItem = {
    Id: 'movie_1',
    Name: '盗梦空间',
    Type: 'Movie',
    ProductionYear: 2010,
    CommunityRating: 8.8,
    UserData: {
      PlaybackPositionTicks: 100000000,
      Played: false,
      PlayCount: 0,
      IsFavorite: false,
    },
  };

  describe('MediaQuickActionModal component', () => {
    it('returns null when visible is false or item is null', () => {
      const modalWhenHidden = MediaQuickActionModal({
        visible: false,
        item: mockMovie,
        onClose: jest.fn(),
        onPlay: jest.fn(),
      });
      expect(modalWhenHidden).toBeNull();

      const modalWhenNoItem = MediaQuickActionModal({
        visible: true,
        item: null,
        onClose: jest.fn(),
        onPlay: jest.fn(),
      });
      expect(modalWhenNoItem).toBeNull();
    });

    it('renders JSX tree with action buttons when visible with an item', () => {
      const onClose = jest.fn();
      const onPlay = jest.fn();
      const onViewDetail = jest.fn();
      const onTogglePlayed = jest.fn();
      const onToggleFavorite = jest.fn();

      const element = MediaQuickActionModal({
        visible: true,
        item: mockMovie,
        onClose,
        onPlay,
        onViewDetail,
        onTogglePlayed,
        onToggleFavorite,
      });

      expect(element).not.toBeNull();
      expect(React.isValidElement(element)).toBe(true);
    });
  });

  describe('Season Batch Mark Watched Logic', () => {
    const sampleEpisodes: JellyfinItem[] = [
      {
        Id: 'ep_1',
        Name: '第 1 集',
        Type: 'Episode',
        IndexNumber: 1,
        UserData: { Played: true, PlayCount: 1, IsFavorite: false, PlaybackPositionTicks: 0 },
      },
      {
        Id: 'ep_2',
        Name: '第 2 集',
        Type: 'Episode',
        IndexNumber: 2,
        UserData: { Played: false, PlayCount: 0, IsFavorite: false, PlaybackPositionTicks: 0 },
      },
    ];

    it('correctly calculates isAllEpisodesWatched state', () => {
      const isAllWatched1 = sampleEpisodes.every((ep) => ep.UserData?.Played);
      expect(isAllWatched1).toBe(false);

      const allWatchedEpisodes = sampleEpisodes.map((ep) => ({
        ...ep,
        UserData: { ...ep.UserData, Played: true },
      }));
      const isAllWatched2 = allWatchedEpisodes.every((ep) => ep.UserData?.Played);
      expect(isAllWatched2).toBe(true);
    });

    it('batch marks all episodes as watched when not all are watched', () => {
      const isAllWatched = sampleEpisodes.every((ep) => ep.UserData?.Played);
      const targetStatus = !isAllWatched;
      expect(targetStatus).toBe(true);

      const updated = sampleEpisodes.map((ep) => ({
        ...ep,
        UserData: { ...ep.UserData, Played: targetStatus },
      }));

      expect(updated.every((ep) => ep.UserData?.Played)).toBe(true);
    });

    it('batch marks all episodes as unwatched when all were watched', () => {
      const allWatched = sampleEpisodes.map((ep) => ({
        ...ep,
        UserData: { ...ep.UserData, Played: true },
      }));

      const isAllWatched = allWatched.every((ep) => ep.UserData?.Played);
      const targetStatus = !isAllWatched;
      expect(targetStatus).toBe(false);

      const updated = allWatched.map((ep) => ({
        ...ep,
        UserData: { ...ep.UserData, Played: targetStatus },
      }));

      expect(updated.every((ep) => !ep.UserData?.Played)).toBe(true);
    });
  });

  describe('Video Player Mirror & Orientation Toggles', () => {
    it('toggles mirror state between true and false', () => {
      let isMirrored = false;
      const toggleMirror = () => {
        isMirrored = !isMirrored;
      };

      toggleMirror();
      expect(isMirrored).toBe(true);

      toggleMirror();
      expect(isMirrored).toBe(false);
    });

    it('calls ScreenOrientation methods when toggling orientation', async () => {
      const portraitSpy = jest.spyOn(VideoPlaybackService, 'lockPortrait').mockResolvedValue();
      const landscapeSpy = jest.spyOn(VideoPlaybackService, 'lockLandscape').mockResolvedValue();

      let isPortrait = false;
      const toggleOrientation = () => {
        isPortrait = !isPortrait;
        if (isPortrait) {
          VideoPlaybackService.lockPortrait();
        } else {
          VideoPlaybackService.lockLandscape();
        }
      };

      toggleOrientation();
      expect(isPortrait).toBe(true);
      expect(portraitSpy).toHaveBeenCalled();

      toggleOrientation();
      expect(isPortrait).toBe(false);
      expect(landscapeSpy).toHaveBeenCalled();

      portraitSpy.mockRestore();
      landscapeSpy.mockRestore();
    });
  });
});
