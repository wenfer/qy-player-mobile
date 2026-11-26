import {
  parseDanmakuXml,
  parseDanmakuJson,
  parseDandanplayComments,
  buildDanmakuMatchFileName,
  fetchOnlineDanmaku,
  filterVisibleDanmaku,
  DanmakuStorageService,
  useDanmakuSettingsStore,
  DEFAULT_DANMAKU_SETTINGS,
  DANMAKU_API_BASE_URL,
} from '../services/danmaku/danmaku-service';
import { DanmakuComment } from '../services/danmaku/danmaku-types';

describe('Danmaku Service & Parser', () => {
  describe('parseDanmakuXml', () => {
    it('should parse standard Bilibili/Dandanplay XML correctly', () => {
      const xml = `<?xml version="1.0" encoding="UTF-8"?>
<i>
  <d p="12.5,1,25,16777215,1600000000,0,user1,0">第一条滚动弹幕</d>
  <d p="25.0,5,25,16711680,1600000000,0,user2,0">顶部预警弹幕</d>
  <d p="40.2,4,25,65280,1600000000,0,user3,0">底部固定弹幕</d>
  <d p="5.1,1,25,16777215,1600000000,0,user4,0">更早的弹幕</d>
  <d p="99.9,1,25,16777215">   </d>
</i>`;

      const parsed = parseDanmakuXml(xml);
      expect(parsed).toHaveLength(4); // empty text filtered out

      // Should be sorted chronologically
      expect(parsed[0].time).toBe(5.1);
      expect(parsed[0].text).toBe('更早的弹幕');
      expect(parsed[0].mode).toBe('scroll');
      expect(parsed[0].color).toBe('#FFFFFF');

      expect(parsed[1].time).toBe(12.5);
      expect(parsed[1].text).toBe('第一条滚动弹幕');

      expect(parsed[2].time).toBe(25.0);
      expect(parsed[2].mode).toBe('top');
      expect(parsed[2].color).toBe('#FF0000'); // 16711680 = 0xFF0000

      expect(parsed[3].time).toBe(40.2);
      expect(parsed[3].mode).toBe('bottom');
      expect(parsed[3].color).toBe('#00FF00'); // 65280 = 0x00FF00
    });

    it('should return empty array for empty or invalid XML', () => {
      expect(parseDanmakuXml('')).toEqual([]);
      expect(parseDanmakuXml('not an xml')).toEqual([]);
    });
  });

  describe('parseDanmakuJson', () => {
    it('should parse JSON array of comments', () => {
      const json = JSON.stringify([
        { id: '1', time: 10.5, text: '弹幕 1', color: '#FF0000', mode: 'scroll' },
        { id: '2', time: 5.2, text: '弹幕 2', color: '#00FF00', mode: 'top' },
      ]);

      const parsed = parseDanmakuJson(json);
      expect(parsed).toHaveLength(2);
      expect(parsed[0].time).toBe(5.2);
      expect(parsed[0].mode).toBe('top');
      expect(parsed[1].time).toBe(10.5);
    });

    it('should parse object with comments key and handle malformed json', () => {
      const json = JSON.stringify({
        comments: [
          { time: 15, text: '来自 comments 字段' },
        ],
      });
      const parsed = parseDanmakuJson(json);
      expect(parsed).toHaveLength(1);
      expect(parsed[0].text).toBe('来自 comments 字段');

      expect(parseDanmakuJson('invalid json {')).toEqual([]);
    });
  });

  describe('filterVisibleDanmaku', () => {
    const sampleComments: DanmakuComment[] = [
      { id: '1', time: 10, text: 't=10 scroll', color: '#FFF', mode: 'scroll' },
      { id: '2', time: 12, text: 't=12 top', color: '#FFF', mode: 'top' },
      { id: '3', time: 14, text: 't=14 bottom', color: '#FFF', mode: 'bottom' },
      { id: '4', time: 20, text: 't=20 scroll', color: '#FFF', mode: 'scroll' },
    ];

    it('should return comments falling within the active window', () => {
      // Current time is 15s, window is 5s (meaning comments from 10s to 15s)
      const visible = filterVisibleDanmaku(sampleComments, 15, 5, false);
      expect(visible.map((c) => c.id)).toEqual(['1', '2', '3']);
    });

    it('should filter out top and bottom comments when blockTopBottom is true', () => {
      const visible = filterVisibleDanmaku(sampleComments, 15, 5, true);
      expect(visible.map((c) => c.id)).toEqual(['1']); // only scroll mode remains
    });

    it('should adjust window when timeOffset is applied', () => {
      // With currentTime = 8 and timeOffset = +4, effective time = 12s.
      // Comments from [12-5, 12] -> [7, 12] matches comments at t=10 and t=12.
      const visible = filterVisibleDanmaku(sampleComments, 8, 5, false, 4);
      expect(visible.map((c) => c.id)).toEqual(['1', '2']);
    });

    it('should return empty array if no comments in window', () => {
      const visible = filterVisibleDanmaku(sampleComments, 2, 2, false);
      expect(visible).toEqual([]);
    });
  });

  describe('parseDandanplayComments & fetchOnlineDanmaku', () => {
    it('should parse Dandanplay/LogVar comment format (p & m)', () => {
      const comments = parseDandanplayComments([
        { cid: 101, p: '18.5,5,16711680,1001', m: '顶部红字' },
        { cid: 102, p: '4.2,1,16777215,1002', m: '滚动白字' },
        { cid: 103, p: '22.0,4,65280,1003', m: '底部绿字' },
      ]);

      expect(comments).toHaveLength(3);
      expect(comments[0]).toEqual({
        id: '102',
        time: 4.2,
        text: '滚动白字',
        mode: 'scroll',
        color: '#FFFFFF',
      });
      expect(comments[1].mode).toBe('top');
      expect(comments[1].color).toBe('#FF0000');
      expect(comments[2].mode).toBe('bottom');
      expect(comments[2].color).toBe('#00FF00');
    });

    it('should build match fileName for series and movies', () => {
      expect(
        buildDanmakuMatchFileName({
          seriesName: '进击的巨人',
          seasonNumber: 1,
          episodeNumber: 3,
          title: '绝望中的微光',
        })
      ).toBe('进击的巨人 S01E03');

      expect(
        buildDanmakuMatchFileName({
          title: '流浪地球2',
          path: '/movies/流浪地球2.2023.2160p.mkv',
        })
      ).toBe('流浪地球2.2023.2160p.mkv');
    });

    it('should fetch matched episode comments from configured API', async () => {
      const originalFetch = globalThis.fetch;
      const mockFetch = jest
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            isMatched: true,
            matches: [{ episodeId: 9001, animeTitle: '测试番剧' }],
          }),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            comments: [{ cid: 1, p: '12.5,1,16777215,0', m: '真实弹幕' }],
          }),
        });
      globalThis.fetch = mockFetch as unknown as typeof fetch;

      try {
        const result = await fetchOnlineDanmaku({
          seriesName: '测试番剧',
          seasonNumber: 1,
          episodeNumber: 1,
        });

        expect(DANMAKU_API_BASE_URL).toBe('https://dm.wodenas.xin/xiatianembydmwc');
        expect(mockFetch).toHaveBeenCalledTimes(2);
        expect(mockFetch.mock.calls[0][0]).toBe(
          'https://dm.wodenas.xin/xiatianembydmwc/api/v2/match'
        );
        expect(mockFetch.mock.calls[1][0]).toBe(
          'https://dm.wodenas.xin/xiatianembydmwc/api/v2/comment/9001?format=json'
        );
        expect(result).toHaveLength(1);
        expect(result[0].text).toBe('真实弹幕');
      } finally {
        globalThis.fetch = originalFetch;
      }
    });
  });

  describe('Danmaku Settings Store', () => {
    beforeEach(() => {
      useDanmakuSettingsStore.getState().setEnabled(DEFAULT_DANMAKU_SETTINGS.enabled);
      useDanmakuSettingsStore.getState().setOpacity(DEFAULT_DANMAKU_SETTINGS.opacity);
      useDanmakuSettingsStore.getState().setFontSize(DEFAULT_DANMAKU_SETTINGS.fontSize);
      useDanmakuSettingsStore.getState().setSpeed(DEFAULT_DANMAKU_SETTINGS.speed);
      useDanmakuSettingsStore.getState().setDisplayArea(DEFAULT_DANMAKU_SETTINGS.displayArea);
      useDanmakuSettingsStore.getState().setBlockTopBottom(DEFAULT_DANMAKU_SETTINGS.blockTopBottom);
      useDanmakuSettingsStore.getState().setTimeOffset(DEFAULT_DANMAKU_SETTINGS.timeOffset);
    });

    it('should update settings and persist', () => {
      useDanmakuSettingsStore.getState().setEnabled(false);
      expect(useDanmakuSettingsStore.getState().enabled).toBe(false);
      expect(DanmakuStorageService.getSettings().enabled).toBe(false);

      useDanmakuSettingsStore.getState().setOpacity(0.5);
      expect(useDanmakuSettingsStore.getState().opacity).toBe(0.5);

      useDanmakuSettingsStore.getState().setFontSize(18);
      expect(useDanmakuSettingsStore.getState().fontSize).toBe(18);

      useDanmakuSettingsStore.getState().setDisplayArea('full');
      expect(useDanmakuSettingsStore.getState().displayArea).toBe('full');

      useDanmakuSettingsStore.getState().setBlockTopBottom(true);
      expect(useDanmakuSettingsStore.getState().blockTopBottom).toBe(true);
    });

    it('should support timeOffset and adjustTimeOffset with clamping', () => {
      useDanmakuSettingsStore.getState().setTimeOffset(2.5);
      expect(useDanmakuSettingsStore.getState().timeOffset).toBe(2.5);

      useDanmakuSettingsStore.getState().adjustTimeOffset(1.0);
      expect(useDanmakuSettingsStore.getState().timeOffset).toBe(3.5);

      useDanmakuSettingsStore.getState().adjustTimeOffset(-5.0);
      expect(useDanmakuSettingsStore.getState().timeOffset).toBe(-1.5);

      // Clamp test
      useDanmakuSettingsStore.getState().setTimeOffset(100);
      expect(useDanmakuSettingsStore.getState().timeOffset).toBe(30);

      useDanmakuSettingsStore.getState().setTimeOffset(-100);
      expect(useDanmakuSettingsStore.getState().timeOffset).toBe(-30);
    });
  });
});
