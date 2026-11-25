import { JellyfinItem } from '../services/api/jellyfin-client';
import {
  extractChaptersFromMediaItem,
  findCurrentChapter,
  getNextChapter,
  getPreviousChapter,
  formatChapterTime,
} from '../services/playback/chapter-helper';

describe('Chapter Seeking Engine & Helper', () => {
  const sampleMovieWithChapters: JellyfinItem = {
    Id: 'movie_dune_2',
    Name: '沙丘2',
    Type: 'Movie',
    RunTimeTicks: 99600000000, // 166 minutes
    Chapters: [
      {
        StartPositionTicks: 0,
        Name: '第1幕：南征之始',
      },
      {
        StartPositionTicks: 6000000000, // 600 seconds = 10:00
        Name: '第2幕：沙漠试炼',
      },
      {
        StartPositionTicks: 18000000000, // 1800 seconds = 30:00
        Name: '第3幕：沙虫骑手',
      },
      {
        StartPositionTicks: 54000000000, // 5400 seconds = 1:30:00
        Name: '第4幕：决战时刻',
      },
    ],
  };

  describe('extractChaptersFromMediaItem', () => {
    it('returns empty array when item or chapters are missing', () => {
      expect(extractChaptersFromMediaItem(null)).toEqual([]);
      expect(extractChaptersFromMediaItem({ Id: '1', Name: 'Test', Type: 'Movie' })).toEqual([]);
      expect(extractChaptersFromMediaItem({ Id: '1', Name: 'Test', Type: 'Movie', Chapters: [] })).toEqual([]);
    });

    it('extracts and sorts chapters chronologically by StartPositionTicks', () => {
      const outOfOrderMovie: JellyfinItem = {
        Id: 'test_order',
        Name: 'Test',
        Type: 'Movie',
        Chapters: [
          { StartPositionTicks: 2000000000, Name: 'Chapter 2' },
          { StartPositionTicks: 0, Name: 'Chapter 1' },
        ],
      };

      const extracted = extractChaptersFromMediaItem(outOfOrderMovie);
      expect(extracted).toHaveLength(2);
      expect(extracted[0].name).toBe('Chapter 1');
      expect(extracted[0].startTimeSeconds).toBe(0);
      expect(extracted[1].name).toBe('Chapter 2');
      expect(extracted[1].startTimeSeconds).toBe(200);
    });

    it('provides fallback name if chapter name is missing or whitespace', () => {
      const itemWithUnnamedChapter: JellyfinItem = {
        Id: 'test_fallback',
        Name: 'Test',
        Type: 'Movie',
        Chapters: [
          { StartPositionTicks: 0, Name: ' ' },
        ],
      };

      const extracted = extractChaptersFromMediaItem(itemWithUnnamedChapter);
      expect(extracted[0].name).toBe('第 1 幕 / 章节');
    });
  });

  describe('findCurrentChapter', () => {
    const chapters = extractChaptersFromMediaItem(sampleMovieWithChapters);

    it('identifies chapter at beginning of media', () => {
      const current = findCurrentChapter(chapters, 0);
      expect(current?.name).toBe('第1幕：南征之始');
    });

    it('identifies chapter during middle of playback', () => {
      const current = findCurrentChapter(chapters, 650); // 10:50
      expect(current?.name).toBe('第2幕：沙漠试炼');
      expect(current?.index).toBe(1);
    });

    it('identifies last chapter until the end', () => {
      const current = findCurrentChapter(chapters, 7000);
      expect(current?.name).toBe('第4幕：决战时刻');
      expect(current?.index).toBe(3);
    });
  });

  describe('getNextChapter', () => {
    const chapters = extractChaptersFromMediaItem(sampleMovieWithChapters);

    it('returns next chapter when available', () => {
      const next = getNextChapter(chapters, 300); // in chapter 1
      expect(next?.name).toBe('第2幕：沙漠试炼');
      expect(next?.startTimeSeconds).toBe(600);
    });

    it('returns null when on or past the last chapter', () => {
      const next = getNextChapter(chapters, 5500); // in chapter 4
      expect(next).toBeNull();
    });
  });

  describe('getPreviousChapter', () => {
    const chapters = extractChaptersFromMediaItem(sampleMovieWithChapters);

    it('restarts current chapter if progressed > 3 seconds past chapter start', () => {
      // Chapter 2 starts at 600. At 615 (> 3s), previous chapter action should restart Chapter 2
      const prev = getPreviousChapter(chapters, 615);
      expect(prev?.name).toBe('第2幕：沙漠试炼');
      expect(prev?.startTimeSeconds).toBe(600);
    });

    it('seeks to previous chapter if within 3 seconds of current chapter start', () => {
      // Chapter 2 starts at 600. At 602 (<= 3s), previous chapter action jumps to Chapter 1
      const prev = getPreviousChapter(chapters, 602);
      expect(prev?.name).toBe('第1幕：南征之始');
      expect(prev?.startTimeSeconds).toBe(0);
    });

    it('stays on chapter 0 if already at the first chapter', () => {
      const prev = getPreviousChapter(chapters, 2);
      expect(prev?.name).toBe('第1幕：南征之始');
      expect(prev?.startTimeSeconds).toBe(0);
    });
  });

  describe('formatChapterTime', () => {
    it('formats seconds into MM:SS for durations under an hour', () => {
      expect(formatChapterTime(0)).toBe('00:00');
      expect(formatChapterTime(45)).toBe('00:45');
      expect(formatChapterTime(600)).toBe('10:00');
      expect(formatChapterTime(2145)).toBe('35:45');
    });

    it('formats seconds into HH:MM:SS for durations >= 1 hour', () => {
      expect(formatChapterTime(3600)).toBe('01:00:00');
      expect(formatChapterTime(5432)).toBe('01:30:32');
    });

    it('handles negative or invalid inputs gracefully', () => {
      expect(formatChapterTime(-10)).toBe('00:00');
      expect(formatChapterTime(NaN)).toBe('00:00');
    });
  });
});
