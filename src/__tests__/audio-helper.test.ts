import {
  formatAudioChannels,
  formatAudioCodec,
  extractAudioTracksFromMediaItem,
} from '../services/playback/audio-helper';

describe('Audio Helper Engine', () => {
  describe('formatAudioChannels', () => {
    it('formats stereo and surround channels properly', () => {
      expect(formatAudioChannels(2)).toBe('立体声 2.0');
      expect(formatAudioChannels(6)).toBe('5.1 环绕声');
      expect(formatAudioChannels(8)).toBe('7.1 全景声');
      expect(formatAudioChannels(1)).toBe('单声道');
      expect(formatAudioChannels(undefined)).toBe('');
    });

    it('prefers channelLayout hint when available', () => {
      expect(formatAudioChannels(6, '5.1(side)')).toBe('5.1');
      expect(formatAudioChannels(8, '7.1')).toBe('7.1');
      expect(formatAudioChannels(2, 'stereo')).toBe('2.0');
    });
  });

  describe('formatAudioCodec', () => {
    it('normalizes common video audio codecs', () => {
      expect(formatAudioCodec('truehd')).toBe('TrueHD');
      expect(formatAudioCodec('eac3')).toBe('E-AC-3');
      expect(formatAudioCodec('ac3')).toBe('AC-3');
      expect(formatAudioCodec('dts-hd ma')).toBe('DTS-HD');
      expect(formatAudioCodec('flac')).toBe('FLAC');
      expect(formatAudioCodec('aac')).toBe('AAC');
      expect(formatAudioCodec(undefined)).toBe('');
    });
  });

  describe('extractAudioTracksFromMediaItem', () => {
    it('returns empty array when item has no streams', () => {
      expect(extractAudioTracksFromMediaItem(null)).toEqual([]);
      expect(extractAudioTracksFromMediaItem({ id: '1', title: 'test' } as any)).toEqual([]);
    });

    it('extracts and formats audio tracks from Jellyfin item', () => {
      const mockItem = {
        Id: 'movie_1',
        Name: 'Test Movie',
        MediaStreams: [
          {
            Type: 'Video',
            Index: 0,
            Codec: 'hevc',
          },
          {
            Type: 'Audio',
            Index: 1,
            Codec: 'truehd',
            Language: 'eng',
            DisplayTitle: 'English TrueHD Atmos 7.1',
            Channels: 8,
            IsDefault: true,
          },
          {
            Type: 'Audio',
            Index: 2,
            Codec: 'aac',
            Language: 'chi',
            DisplayTitle: '中文普通话 AAC 2.0',
            Channels: 2,
            IsDefault: false,
          },
        ],
      } as any;

      const tracks = extractAudioTracksFromMediaItem(mockItem);
      expect(tracks).toHaveLength(2);
      expect(tracks[0].index).toBe(1);
      expect(tracks[0].title).toBe('English TrueHD Atmos 7.1');
      expect(tracks[0].codec).toBe('truehd');
      expect(tracks[0].isDefault).toBe(true);

      expect(tracks[1].index).toBe(2);
      expect(tracks[1].title).toBe('中文普通话 AAC 2.0');
      expect(tracks[1].isDefault).toBe(false);
    });

    it('generates fallback title when DisplayTitle is absent', () => {
      const mockItem = {
        Id: 'movie_2',
        MediaStreams: [
          {
            Type: 'Audio',
            Index: 1,
            Codec: 'eac3',
            Language: 'eng',
            Channels: 6,
            ChannelLayout: '5.1',
          },
        ],
      } as any;

      const tracks = extractAudioTracksFromMediaItem(mockItem);
      expect(tracks).toHaveLength(1);
      expect(tracks[0].title).toBe('ENG · E-AC-3 · 5.1');
    });
  });
});
