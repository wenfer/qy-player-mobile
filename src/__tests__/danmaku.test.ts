import {
  parseDanmakuXml,
  parseDanmakuJson,
  filterVisibleDanmaku,
  generateSampleDanmaku,
  DanmakuStorageService,
  useDanmakuSettingsStore,
  DEFAULT_DANMAKU_SETTINGS,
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

  describe('generateSampleDanmaku', () => {
    it('should generate ordered sample comments', () => {
      const samples = generateSampleDanmaku('进击的巨人', 120);
      expect(samples.length).toBeGreaterThan(5);
      expect(samples[0].time).toBeLessThan(samples[samples.length - 1].time);
      expect(samples.some((s) => s.text.includes('进击的巨人'))).toBe(true);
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
