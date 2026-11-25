import {
  formatABTime,
  setPointA,
  setPointB,
  clearABRepeat,
  adjustPointA,
  adjustPointB,
  shouldLoopBack,
  calculateABPercent,
  INITIAL_AB_REPEAT_STATE,
} from '../services/playback/ab-repeat-helper';
import {
  VIDEO_FILTER_OPTIONS,
  getVideoFilterOverlayStyle,
} from '../services/playback/video-filter-helper';
import { useVideoFilterStore } from '../services/storage/video-filter-store';
import { pickLocalSubtitleFile } from '../services/playback/local-subtitle-helper';
import * as DocumentPicker from 'expo-document-picker';

describe('A-B Repeat Looper, Video Filter, and Local Subtitles', () => {
  describe('A-B Repeat Helper', () => {
    it('formats time correctly', () => {
      expect(formatABTime(null)).toBe('--:--');
      expect(formatABTime(-5)).toBe('--:--');
      expect(formatABTime(0)).toBe('00:00');
      expect(formatABTime(65)).toBe('01:05');
      expect(formatABTime(3665)).toBe('1:01:05');
    });

    it('sets Point A and Point B with loop activation', () => {
      let state = INITIAL_AB_REPEAT_STATE;
      expect(state.isActive).toBe(false);

      // Set Point A at 10.5s
      state = setPointA(state, 10.5);
      expect(state.pointA).toBe(10.5);
      expect(state.pointB).toBeNull();
      expect(state.isActive).toBe(false);

      // Set Point B at 25.0s
      state = setPointB(state, 25.0);
      expect(state.pointA).toBe(10.5);
      expect(state.pointB).toBe(25.0);
      expect(state.isActive).toBe(true);
    });

    it('automatically adjusts Point B if set before or equal to Point A', () => {
      let state = setPointA(INITIAL_AB_REPEAT_STATE, 30);
      state = setPointB(state, 20); // before A
      expect(state.pointB).toBeGreaterThan(state.pointA!);
      expect(state.isActive).toBe(true);
    });

    it('clears A-B repeat', () => {
      let state = setPointA(INITIAL_AB_REPEAT_STATE, 10);
      state = setPointB(state, 20);
      expect(state.isActive).toBe(true);

      state = clearABRepeat();
      expect(state.pointA).toBeNull();
      expect(state.pointB).toBeNull();
      expect(state.isActive).toBe(false);
    });

    it('adjusts Point A and Point B fine-tuning', () => {
      let state = setPointA(INITIAL_AB_REPEAT_STATE, 10);
      state = setPointB(state, 20);

      state = adjustPointA(state, 1);
      expect(state.pointA).toBe(11);

      state = adjustPointA(state, -2);
      expect(state.pointA).toBe(9);

      state = adjustPointB(state, 1);
      expect(state.pointB).toBe(21);

      state = adjustPointB(state, -2);
      expect(state.pointB).toBe(19);
    });

    it('determines when playback should loop back', () => {
      let state = setPointA(INITIAL_AB_REPEAT_STATE, 10);
      state = setPointB(state, 20);

      expect(shouldLoopBack(state, 15)).toBe(false);
      expect(shouldLoopBack(state, 19.9)).toBe(false);
      expect(shouldLoopBack(state, 20)).toBe(true);
      expect(shouldLoopBack(state, 21)).toBe(true);

      // Inactive should never loop
      state = clearABRepeat();
      expect(shouldLoopBack(state, 30)).toBe(false);
    });

    it('calculates seekbar highlight range percent', () => {
      expect(calculateABPercent(null, null, 100)).toBeNull();
      expect(calculateABPercent(10, null, 100)).toBeNull();

      const highlight = calculateABPercent(20, 60, 100);
      expect(highlight).toEqual({
        leftPercent: 20,
        widthPercent: 40,
      });
    });
  });

  describe('Video Filter & Equalizer', () => {
    it('provides all 5 core filter presets', () => {
      expect(VIDEO_FILTER_OPTIONS.length).toBe(5);
      const ids = VIDEO_FILTER_OPTIONS.map((o) => o.id);
      expect(ids).toContain('normal');
      expect(ids).toContain('eye_comfort');
      expect(ids).toContain('night_boost');
      expect(ids).toContain('vivid');
      expect(ids).toContain('bw');
    });

    it('returns null overlay style for normal mode, and tinted styles for others', () => {
      expect(getVideoFilterOverlayStyle('normal')).toBeNull();

      const eye = getVideoFilterOverlayStyle('eye_comfort');
      expect(eye?.backgroundColor).toContain('rgba');

      const night = getVideoFilterOverlayStyle('night_boost');
      expect(night?.backgroundColor).toContain('rgba');

      const vivid = getVideoFilterOverlayStyle('vivid');
      expect(vivid?.backgroundColor).toContain('rgba');

      const bw = getVideoFilterOverlayStyle('bw');
      expect(bw?.backgroundColor).toContain('rgba');
    });

    it('updates and persists active video filter mode', () => {
      useVideoFilterStore.getState().setFilterMode('eye_comfort');
      expect(useVideoFilterStore.getState().activeFilter).toBe('eye_comfort');

      useVideoFilterStore.getState().setFilterMode('normal');
      expect(useVideoFilterStore.getState().activeFilter).toBe('normal');
    });
  });

  describe('Local Subtitle Import', () => {
    it('picks and validates a valid local .srt subtitle file', async () => {
      (DocumentPicker.getDocumentAsync as jest.Mock).mockResolvedValueOnce({
        canceled: false,
        assets: [
          {
            uri: 'file:///path/to/movie.chs.srt',
            name: 'movie.chs.srt',
            size: 45000,
          },
        ],
      });

      const result = await pickLocalSubtitleFile();
      expect(result).not.toBeNull();
      expect(result?.name).toBe('movie.chs.srt');
      expect(result?.type).toBe('application/x-subrip');
    });

    it('picks and validates a local .vtt subtitle file', async () => {
      (DocumentPicker.getDocumentAsync as jest.Mock).mockResolvedValueOnce({
        canceled: false,
        assets: [
          {
            uri: 'file:///path/to/sub.vtt',
            name: 'sub.vtt',
            size: 20000,
          },
        ],
      });

      const result = await pickLocalSubtitleFile();
      expect(result).not.toBeNull();
      expect(result?.name).toBe('sub.vtt');
      expect(result?.type).toBe('text/vtt');
    });

    it('rejects unsupported file formats', async () => {
      (DocumentPicker.getDocumentAsync as jest.Mock).mockResolvedValueOnce({
        canceled: false,
        assets: [
          {
            uri: 'file:///path/to/video.mp4',
            name: 'video.mp4',
            size: 5000000,
          },
        ],
      });

      await expect(pickLocalSubtitleFile()).rejects.toThrow('仅支持');
    });

    it('returns null if picker was canceled', async () => {
      (DocumentPicker.getDocumentAsync as jest.Mock).mockResolvedValueOnce({
        canceled: true,
        assets: [],
      });

      const result = await pickLocalSubtitleFile();
      expect(result).toBeNull();
    });
  });
});
