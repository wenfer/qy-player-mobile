import {
  parseTimestampToSeconds,
  cleanSubtitleText,
  parseSrtSubtitles,
  parseVttSubtitles,
  parseAssSubtitles,
  parseSubtitleCues,
  findActiveSubtitleCue,
} from '../services/playback/srt-parser';
import { JellyfinClient } from '../services/api/jellyfin-client';
import { readLocalSubtitleContent } from '../services/playback/local-subtitle-helper';
import * as FileSystem from 'expo-file-system/legacy';

describe('Dual Subtitle Parser & Sync Lookup Engine', () => {
  describe('parseTimestampToSeconds', () => {
    it('parses SRT, VTT, and ASS timestamps accurately', () => {
      expect(parseTimestampToSeconds('00:01:23,450')).toBeCloseTo(83.45, 3);
      expect(parseTimestampToSeconds('01:02:03.500')).toBeCloseTo(3723.5, 3);
      expect(parseTimestampToSeconds('02:15.250')).toBeCloseTo(135.25, 3);
      expect(parseTimestampToSeconds('0:01:05.50')).toBeCloseTo(65.5, 2);
    });
  });

  describe('cleanSubtitleText', () => {
    it('strips HTML tags, ASS override blocks, and normalizes newlines', () => {
      expect(cleanSubtitleText('<i>Hello</i>\\N{\\an8}<b>World</b>')).toBe('Hello\nWorld');
      expect(cleanSubtitleText('{\\b1}中文台词{\\b0}\\nEnglish Line')).toBe('中文台词\nEnglish Line');
    });
  });

  describe('parseSrtSubtitles', () => {
    it('parses multi-line SRT blocks with BOM and tags', () => {
      const srt = `\uFEFF1
00:00:01,000 --> 00:00:04,500
<i>The truth is out there.</i>

2
00:00:06,200 --> 00:00:09,000
Line one
Line two
`;
      const cues = parseSrtSubtitles(srt);
      expect(cues).toHaveLength(2);
      expect(cues[0]).toMatchObject({
        startSeconds: 1.0,
        endSeconds: 4.5,
        text: 'The truth is out there.',
      });
      expect(cues[1]).toMatchObject({
        startSeconds: 6.2,
        endSeconds: 9.0,
        text: 'Line one\nLine two',
      });
    });
  });

  describe('parseVttSubtitles', () => {
    it('parses WebVTT header and MM:SS.mmm cues', () => {
      const vtt = `WEBVTT - English

00:02.000 --> 00:05.500 align:middle
Hello WebVTT

00:10.000 --> 00:12.250
Second cue
`;
      const cues = parseVttSubtitles(vtt);
      expect(cues).toHaveLength(2);
      expect(cues[0].startSeconds).toBeCloseTo(2.0, 2);
      expect(cues[0].text).toBe('Hello WebVTT');
      expect(cues[1].endSeconds).toBeCloseTo(12.25, 2);
    });
  });

  describe('parseAssSubtitles', () => {
    it('parses ASS/SSA Dialogue events with custom Format ordering', () => {
      const ass = `[Script Info]
Title: Test ASS

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:00:10.00,0:00:14.50,Default,,0,0,0,,{\\an8}第一行\\NSecond Line
Dialogue: 0,0:00:20.10,0:00:22.90,Default,,0,0,0,,Another cue
`;
      const cues = parseAssSubtitles(ass);
      expect(cues).toHaveLength(2);
      expect(cues[0].startSeconds).toBeCloseTo(10.0, 2);
      expect(cues[0].endSeconds).toBeCloseTo(14.5, 2);
      expect(cues[0].text).toBe('第一行\nSecond Line');
      expect(cues[1].text).toBe('Another cue');
    });
  });

  describe('parseSubtitleCues & findActiveSubtitleCue', () => {
    const sampleSrt = `1
00:00:05,000 --> 00:00:08,000
First line

2
00:00:12,000 --> 00:00:15,500
Second line

3
00:00:20,000 --> 00:00:25,000
Third line
`;
    const cues = parseSubtitleCues(sampleSrt, 'srt');

    it('finds active cues using binary search in O(log N)', () => {
      expect(findActiveSubtitleCue(cues, 2.0)).toBeNull();
      expect(findActiveSubtitleCue(cues, 5.0)?.text).toBe('First line');
      expect(findActiveSubtitleCue(cues, 6.5)?.text).toBe('First line');
      expect(findActiveSubtitleCue(cues, 10.0)).toBeNull();
      expect(findActiveSubtitleCue(cues, 13.2)?.text).toBe('Second line');
      expect(findActiveSubtitleCue(cues, 24.9)?.text).toBe('Third line');
      expect(findActiveSubtitleCue(cues, 26.0)).toBeNull();
    });

    it('builds valid Jellyfin/Emby subtitle text stream URLs', () => {
      const client = new JellyfinClient('https://emby.test.local', 'tok_abc', 'u_1');
      const url = client.getSubtitleStreamUrl('item_9', 'src_1', 3, 'srt');
      expect(url).toBe('https://emby.test.local/Videos/item_9/src_1/Subtitles/3/0/Stream.srt?api_key=tok_abc');
    });

    it('reads local subtitle file content cleanly via FileSystem', async () => {
      (FileSystem.readAsStringAsync as jest.Mock).mockResolvedValueOnce('1\n00:00:01,000 --> 00:00:02,000\nLocal');
      const text = await readLocalSubtitleContent('file:///mock/sub.srt');
      expect(text).toContain('Local');
    });
  });
});
