import {
  extractSourceSpecs,
  formatSourceLabel,
} from '../services/playback/media-spec-helper';
import { JellyfinMediaSource, JellyfinItem } from '../services/api/jellyfin-client';

describe('Multi-Version Media Source Selection & Spec Formatter', () => {
  const sample4KSource: JellyfinMediaSource = {
    Id: 'src-4k-hdr',
    Name: '4K HDR 原盘 (2160p HEVC)',
    Container: 'mkv',
    Size: 28500000000,
    Bitrate: 45000000,
    MediaStreams: [
      {
        Type: 'Video',
        Codec: 'hevc',
        VideoRangeType: 'HDR10',
        Width: 3840,
        Height: 2160,
      } as any,
      {
        Type: 'Audio',
        Codec: 'truehd',
        DisplayTitle: 'Dolby Atmos',
        Channels: 8,
      } as any,
    ],
  };

  const sample1080pSource: JellyfinMediaSource = {
    Id: 'src-1080p-sdr',
    Name: '',
    Container: 'mp4',
    Size: 4500000000,
    Bitrate: 8000000,
    MediaStreams: [
      {
        Type: 'Video',
        Codec: 'h264',
        VideoRangeType: 'SDR',
        Width: 1920,
        Height: 1080,
      } as any,
      {
        Type: 'Audio',
        Codec: 'aac',
        Channels: 2,
      } as any,
    ],
  };

  const sampleBareSource: JellyfinMediaSource = {
    Id: 'src-bare',
  };

  describe('extractSourceSpecs', () => {
    it('returns empty specs for null or undefined source', () => {
      expect(extractSourceSpecs(null)).toEqual({});
      expect(extractSourceSpecs(undefined)).toEqual({});
    });

    it('extracts technical specs accurately from a 4K HDR source', () => {
      const specs = extractSourceSpecs(sample4KSource);
      expect(specs.resolution).toBe('4K UHD');
      expect(specs.hdr).toBe('HDR10');
      expect(specs.videoCodec).toBe('HEVC');
      expect(specs.audioCodec).toBe('Dolby Atmos');
      expect(specs.audioChannels).toBe('7.1');
      expect(specs.container).toBe('MKV');
      expect(specs.bitrate).toBe('45.0 Mbps');
    });

    it('extracts technical specs accurately from a 1080p source', () => {
      const specs = extractSourceSpecs(sample1080pSource);
      expect(specs.resolution).toBe('1080P');
      expect(specs.hdr).toBe('SDR');
      expect(specs.videoCodec).toBe('AVC');
      expect(specs.audioCodec).toBe('AAC');
      expect(specs.audioChannels).toBe('2.0');
      expect(specs.container).toBe('MP4');
      expect(specs.bitrate).toBe('8.0 Mbps');
    });
  });

  describe('formatSourceLabel', () => {
    it('returns explicit source Name when defined and trimmed', () => {
      const label = formatSourceLabel(sample4KSource, 0);
      expect(label).toBe('4K HDR 原盘 (2160p HEVC)');
    });

    it('constructs dynamic label from specs when Name is blank', () => {
      const label = formatSourceLabel(sample1080pSource, 1);
      expect(label).toContain('1080P');
      expect(label).toContain('AVC');
      expect(label).toContain('MP4');
      expect(label).toContain('8.0 Mbps');
    });

    it('falls back to index-based version name when no specs or name are available', () => {
      const label = formatSourceLabel(sampleBareSource, 2);
      expect(label).toBe('版本 3');
    });
  });

  describe('Multi-version selection item ordering logic', () => {
    const multiVersionItem: JellyfinItem = {
      Id: 'movie-100',
      Name: '流浪地球 2',
      Type: 'Movie',
      MediaSources: [sample4KSource, sample1080pSource],
    };

    const getPlayableItemWithSelectedSource = (
      baseItem: JellyfinItem,
      selectedMediaSourceId: string | null
    ): JellyfinItem => {
      if (!baseItem.MediaSources || baseItem.MediaSources.length <= 1 || !selectedMediaSourceId) {
        return baseItem;
      }
      const chosenIndex = baseItem.MediaSources.findIndex((s) => s.Id === selectedMediaSourceId);
      if (chosenIndex <= 0) return baseItem;

      const chosen = baseItem.MediaSources[chosenIndex];
      const remaining = baseItem.MediaSources.filter((_, idx) => idx !== chosenIndex);
      return {
        ...baseItem,
        MediaSources: [chosen, ...remaining],
      };
    };

    it('returns original item if selectedMediaSourceId matches first source', () => {
      const result = getPlayableItemWithSelectedSource(multiVersionItem, 'src-4k-hdr');
      expect(result.MediaSources?.[0].Id).toBe('src-4k-hdr');
      expect(result.MediaSources?.[1].Id).toBe('src-1080p-sdr');
    });

    it('reorders MediaSources to place selected 1080p source at index 0', () => {
      const result = getPlayableItemWithSelectedSource(multiVersionItem, 'src-1080p-sdr');
      expect(result.MediaSources?.[0].Id).toBe('src-1080p-sdr');
      expect(result.MediaSources?.[1].Id).toBe('src-4k-hdr');
      expect(result.MediaSources?.length).toBe(2);
    });

    it('does not reorder if item has only one source', () => {
      const singleSourceItem: JellyfinItem = {
        Id: 'movie-101',
        Name: '单版本电影',
        Type: 'Movie',
        MediaSources: [sample4KSource],
      };
      const result = getPlayableItemWithSelectedSource(singleSourceItem, 'src-1080p-sdr');
      expect(result.MediaSources?.[0].Id).toBe('src-4k-hdr');
    });
  });
});
