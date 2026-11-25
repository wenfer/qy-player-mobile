import {
  resolveBestTrickplayEntry,
  calculateTrickplayFrame,
  resolveScrubPreview,
} from '../services/playback/trickplay-helper';
import { JellyfinItem } from '../services/api/jellyfin-client';
import { ChapterOption } from '../services/playback/chapter-helper';

describe('Trickplay & Scrubbing Thumbnail Preview Engine', () => {
  const mockItemWithTrickplay: JellyfinItem = {
    Id: 'movie_dune',
    Name: '沙丘 2',
    Type: 'Movie',
    BackdropImageTags: ['bd_tag_1'],
    Trickplay: {
      src_4k: {
        320: {
          Width: 320,
          Height: 180,
          TileWidth: 10,
          TileHeight: 10,
          ThumbnailCount: 250,
          Interval: 10000, // 10 seconds per tile
        },
        160: {
          Width: 160,
          Height: 90,
          TileWidth: 10,
          TileHeight: 10,
          ThumbnailCount: 250,
          Interval: 10000,
        },
      },
    },
  };

  const mockChapters: ChapterOption[] = [
    { index: 0, name: '序幕', startTimeSeconds: 0, startPositionTicks: 0, imageTag: 'ch_tag_0' },
    { index: 1, name: '抵达厄拉科斯', startTimeSeconds: 600, startPositionTicks: 6000000000, imageTag: 'ch_tag_1' },
    { index: 2, name: '沙虫觉醒', startTimeSeconds: 1800, startPositionTicks: 18000000000 },
  ];

  it('prefers ~320px resolution trickplay stream for crisp mobile preview', () => {
    const entry = resolveBestTrickplayEntry(mockItemWithTrickplay, 'src_4k');
    expect(entry).not.toBeNull();
    expect(entry?.widthKey).toBe(320);
    expect(entry?.mediaSourceId).toBe('src_4k');
  });

  it('calculates exact sprite sheet index, row, column, and crop offsets', () => {
    const entry = resolveBestTrickplayEntry(mockItemWithTrickplay, 'src_4k')!;
    // 1050 seconds = 1,050,000 ms -> interval 10,000ms -> tileIndex = 105
    // TileWidth=10, TileHeight=10 => 100 tiles per sheet
    // sheetIndex = 1, indexInSheet = 5 => row = 0, col = 5
    const crop = calculateTrickplayFrame({
      info: entry.info,
      widthKey: entry.widthKey,
      timeSeconds: 1050,
      baseUrl: 'https://jf.example.com/',
      itemId: 'movie_dune',
      mediaSourceId: 'src_4k',
      accessToken: 'tok_xyz',
      previewWidth: 148,
    });

    expect(crop.tileIndex).toBe(105);
    expect(crop.sheetIndex).toBe(1);
    expect(crop.row).toBe(0);
    expect(crop.col).toBe(5);
    expect(crop.previewWidth).toBe(148);
    expect(crop.previewHeight).toBe(83); // 148 * (180/320) rounded
    expect(crop.offsetX).toBe(-(5 * 148));
    expect(crop.offsetY).toBe(-0);
    expect(crop.sheetUrl).toBe(
      'https://jf.example.com/Videos/movie_dune/Trickplay/320/1.jpg?mediaSourceId=src_4k&api_key=tok_xyz'
    );
  });

  it('falls back to Chapter thumbnail when Trickplay is unavailable', () => {
    const itemNoTrickplay: JellyfinItem = {
      Id: 'movie_interstellar',
      Name: '星际穿越',
      Type: 'Movie',
      BackdropImageTags: ['bd_inter'],
    };

    const preview = resolveScrubPreview({
      item: itemNoTrickplay,
      chapters: mockChapters,
      timeSeconds: 750, // Inside chapter 1 ("抵达厄拉科斯", has imageTag)
      baseUrl: 'https://emby.example.com',
      accessToken: 'tok_emby',
    });

    expect(preview.mode).toBe('chapter');
    expect(preview.chapterName).toBe('抵达厄拉科斯');
    expect(preview.formattedTime).toBe('12:30');
    expect(preview.imageUrl).toContain('/Items/movie_interstellar/Images/Chapter/1');
    expect(preview.imageUrl).toContain('tag=ch_tag_1');
  });

  it('falls back to Backdrop artwork when chapter has no imageTag', () => {
    const itemNoTrickplay: JellyfinItem = {
      Id: 'movie_interstellar',
      Name: '星际穿越',
      Type: 'Movie',
      BackdropImageTags: ['bd_inter'],
    };

    const preview = resolveScrubPreview({
      item: itemNoTrickplay,
      chapters: mockChapters,
      timeSeconds: 2000, // Inside chapter 2 ("沙虫觉醒", no imageTag)
      baseUrl: 'https://emby.example.com',
      accessToken: 'tok_emby',
    });

    expect(preview.mode).toBe('backdrop');
    expect(preview.chapterName).toBe('沙虫觉醒');
    expect(preview.imageUrl).toContain('/Items/movie_interstellar/Images/Backdrop');
  });

  it('returns time-only mode cleanly for local/custom files without server artwork', () => {
    const preview = resolveScrubPreview({
      item: null,
      chapters: [],
      timeSeconds: 3665,
    });

    expect(preview.mode).toBe('time-only');
    expect(preview.formattedTime).toBe('01:01:05');
    expect(preview.imageUrl).toBeUndefined();
    expect(preview.trickplayCrop).toBeUndefined();
  });
});
