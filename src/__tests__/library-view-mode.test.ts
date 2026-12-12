import React from 'react';
import { JellyfinItem } from '../services/api/jellyfin-client';
import { MediaCard } from '../components/media/MediaCard';
import { LIBRARY_VIEW_MODE_KEY, LibraryViewMode } from '../screens/library/LibrariesScreen';
import { resolveIncludeItemTypes } from '../screens/library/useLibrariesData';
import { storageService } from '../services/storage/storage-service';

// Mock react-native-safe-area-context
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }: any) => children,
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

// Mock expo-image
jest.mock('expo-image', () => ({
  Image: 'Image',
}));

// Mock @expo/vector-icons
jest.mock('@expo/vector-icons', () => ({
  MaterialCommunityIcons: 'MaterialCommunityIcons',
}));

// Mock expo-blur
jest.mock('expo-blur', () => ({
  BlurView: 'BlurView',
}));

// Mock library layout store
jest.mock('../services/storage/library-layout-store', () => ({
  useLibraryLayoutStore: jest.fn(() => ({
    posterColumns: 3,
    showResolutionBadge: true,
    showRatingBadge: true,
    showYear: true,
  })),
  DEFAULT_LIBRARY_LAYOUT_SETTINGS: {
    posterColumns: 3,
    showResolutionBadge: true,
    showRatingBadge: true,
    showYear: true,
  },
}));

describe('Library View Modes & MediaCard Variants', () => {
  const mockMovie: JellyfinItem = {
    Id: 'movie_interstellar',
    Name: '星际穿越',
    Type: 'Movie',
    ProductionYear: 2014,
    CommunityRating: 9.3,
    RunTimeTicks: 101400000000, // 169 minutes
    Overview: '近未来的地球黄沙遍野，小麦、秋葵等基础农作物相继因枯萎病灭绝...',
    MediaStreams: [
      {
        Type: 'Video',
        Width: 3840,
        Height: 2160,
        VideoRange: 'HDR',
        Codec: 'hevc',
      } as any,
    ],
    UserData: {
      PlaybackPositionTicks: 50000000000,
      Played: false,
      PlayCount: 0,
      IsFavorite: true,
    },
  };

  const mockSeries: JellyfinItem = {
    Id: 'series_breaking_bad',
    Name: '绝命毒师',
    Type: 'Series',
    ProductionYear: 2008,
    CommunityRating: 9.5,
    ChildCount: 62,
    UserData: {
      Played: true,
      PlayCount: 1,
      IsFavorite: true,
    },
  };

  describe('View Mode Storage Persistence', () => {
    it('uses standard preference key', () => {
      expect(LIBRARY_VIEW_MODE_KEY).toBe('library_view_mode');
    });

    it('persists and retrieves view mode preferences (poster, backdrop, list)', () => {
      const modes: LibraryViewMode[] = ['poster', 'backdrop', 'list'];

      modes.forEach((mode) => {
        storageService.preferences.setString(LIBRARY_VIEW_MODE_KEY, mode);
        const stored = storageService.preferences.getString(LIBRARY_VIEW_MODE_KEY);
        expect(stored).toBe(mode);
      });
    });
  });

  describe('MediaCard Rendering by Variant', () => {
    it('renders poster variant cleanly', () => {
      const element = MediaCard({
        item: mockMovie,
        variant: 'poster',
        onPress: jest.fn(),
      });

      expect(React.isValidElement(element)).toBe(true);
      if (React.isValidElement(element)) {
        expect(element.type).toBeDefined();
      }
    });

    it('renders backdrop variant cleanly', () => {
      const element = MediaCard({
        item: mockMovie,
        variant: 'backdrop',
        onPress: jest.fn(),
      });

      expect(React.isValidElement(element)).toBe(true);
    });

    it('renders list variant with high-density metadata and specs', () => {
      const element = MediaCard({
        item: mockMovie,
        variant: 'list',
        onPress: jest.fn(),
        onLongPress: jest.fn(),
      });

      expect(React.isValidElement(element)).toBe(true);
      if (React.isValidElement(element)) {
        const props = (element as React.ReactElement<{ children: React.ReactNode[] }>).props;
        expect(Array.isArray(props.children)).toBe(true);
        expect(props.children).toHaveLength(2); // imageContainer + listContentCol
      }
    });

    it('renders series items in list mode with episode count and played badge', () => {
      const element = MediaCard({
        item: mockSeries,
        variant: 'list',
        onPress: jest.fn(),
      });

      expect(React.isValidElement(element)).toBe(true);
    });
  });

  describe('resolveIncludeItemTypes', () => {
    it('maps Jellyfin collection types to expected item types', () => {
      expect(resolveIncludeItemTypes('movies')).toBe('Movie,Series');
      expect(resolveIncludeItemTypes('tvshows')).toBe('Movie,Series');
      expect(resolveIncludeItemTypes('music')).toBe('MusicAlbum,Audio');
      expect(resolveIncludeItemTypes('audio')).toBe('MusicAlbum,Audio');
      expect(resolveIncludeItemTypes('photos')).toBe('Photo,Video');
      expect(resolveIncludeItemTypes('books')).toBe('Book');
      expect(resolveIncludeItemTypes('boxsets')).toBe('BoxSet');
      expect(resolveIncludeItemTypes('homevideos')).toBe('Video');
      expect(resolveIncludeItemTypes('mixed')).toBeUndefined();
      expect(resolveIncludeItemTypes('folders')).toBeUndefined();
      expect(resolveIncludeItemTypes(undefined)).toBeUndefined();
    });
  });
});
