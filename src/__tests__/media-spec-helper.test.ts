import { extractMediaSpecs } from '../services/playback/media-spec-helper';
import { JellyfinItem } from '../services/api/jellyfin-client';

describe('Media Technical Specifications Helper', () => {
  it('should extract 4K Dolby Vision, Dolby Atmos 7.1, and HEVC specs', () => {
    const item: JellyfinItem = {
      Id: 'item_uhd_1',
      Name: '奥本海默 Oppenheimer',
      Type: 'Movie',
      MediaSources: [
        {
          Id: 'source_1',
          Container: 'mkv',
          MediaStreams: [
            {
              Type: 'Video',
              Codec: 'hevc',
              VideoRangeType: 'DOVI',
              DisplayTitle: '4K HEVC Dolby Vision',
              Width: 3840,
              Height: 2160,
              BitRate: 35000000,
            } as any,
            {
              Type: 'Audio',
              Codec: 'truehd',
              AudioSpatialFormat: 'DolbyAtmos',
              DisplayTitle: 'English TrueHD Atmos 7.1',
              Channels: 8,
            } as any,
          ],
        },
      ],
    };

    const specs = extractMediaSpecs(item);
    expect(specs.resolution).toBe('4K UHD');
    expect(specs.hdr).toBe('Dolby Vision');
    expect(specs.videoCodec).toBe('HEVC');
    expect(specs.audioCodec).toBe('Dolby Atmos');
    expect(specs.audioChannels).toBe('7.1');
    expect(specs.bitrate).toBe('35.0 Mbps');
    expect(specs.container).toBe('MKV');
  });

  it('should extract 1080P SDR, AAC 5.1 and AVC specs', () => {
    const item: JellyfinItem = {
      Id: 'item_fhd_1',
      Name: '流浪地球 2',
      Type: 'Movie',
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
          Channels: 6,
        } as any,
      ],
    };

    const specs = extractMediaSpecs(item);
    expect(specs.resolution).toBe('1080P');
    expect(specs.hdr).toBe('SDR');
    expect(specs.videoCodec).toBe('AVC');
    expect(specs.audioCodec).toBe('AAC');
    expect(specs.audioChannels).toBe('5.1');
  });

  it('should return empty specs for null or item without streams', () => {
    expect(extractMediaSpecs(null)).toEqual({});
    expect(extractMediaSpecs({ Id: 'empty', Name: 'Empty', Type: 'Movie' })).toEqual({});
  });
});
