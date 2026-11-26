import { SubsonicClient } from '../services/music-source/subsonic-client';
import {
  parseLxMusicSource,
  resolveLxTrackStreamUrl,
} from '../services/music-source/lx-music-source';
import { useMusicSourceStore } from '../services/music-source/music-source-store';
import { storageService } from '../services/storage/storage-service';

describe('Music Sources (Subsonic & LX Music)', () => {
  beforeEach(() => {
    jest.restoreAllMocks();
    storageService.preferences.clearAll();
    useMusicSourceStore.setState({
      sources: [],
      activeSourceId: 'emby',
    });
  });

  describe('SubsonicClient', () => {
    it('builds stream and cover art URLs with Subsonic REST params', () => {
      const client = new SubsonicClient({
        id: 'sub1',
        url: 'https://music.example.com/',
        username: 'alice',
        password: 'secret',
      });

      const streamUrl = client.getStreamUrl('song-42');
      expect(streamUrl).toContain('https://music.example.com/rest/stream.view?');
      expect(streamUrl).toContain('u=alice');
      expect(streamUrl).toContain('id=song-42');
      expect(streamUrl).toContain('f=json');

      const coverUrl = client.getCoverArtUrl('al-7', 300);
      expect(coverUrl).toContain('/rest/getCoverArt.view?');
      expect(coverUrl).toContain('id=al-7');
      expect(coverUrl).toContain('size=300');
    });

    it('pings server and maps search3 songs to MusicTrackItem', async () => {
      globalThis.fetch = jest.fn().mockImplementation((url: string) => {
        if (url.includes('ping.view')) {
          return Promise.resolve({
            ok: true,
            json: async () => ({
              'subsonic-response': { status: 'ok', version: '1.16.1' },
            }),
          });
        }
        return Promise.resolve({
          ok: true,
          json: async () => ({
            'subsonic-response': {
              status: 'ok',
              searchResult3: {
                song: [
                  {
                    id: 'tr-1',
                    title: 'Morning Breeze',
                    artist: 'Studio Band',
                    album: 'Acoustic Vol.1',
                    albumId: 'al-1',
                    duration: 215,
                    coverArt: 'cov-1',
                  },
                ],
              },
            },
          }),
        });
      });

      const client = new SubsonicClient({
        id: 'sub1',
        url: 'https://music.example.com',
        username: 'alice',
        password: 'secret',
      });

      await expect(client.ping()).resolves.toBe(true);
      const tracks = await client.search('Morning');
      expect(tracks).toHaveLength(1);
      expect(tracks[0].Name).toBe('Morning Breeze');
      expect(tracks[0].Artists).toEqual(['Studio Band']);
      expect(tracks[0].ExternalSourceType).toBe('subsonic');
      expect(tracks[0].ExternalAudioStreamUrl).toContain('id=tr-1');
    });
  });

  describe('LX Music Source Parser & Resolver', () => {
    it('parses JSDoc metadata and registered platforms from LX custom JS script', () => {
      const sampleScript = `
        /**
         * @name 测试洛雪源
         * @description 自定义音源示例
         * @version 1.2.0
         * @author QYTest
         */
        globalThis.lx.on(globalThis.lx.EVENT_NAMES.request, async ({ source, action, info }) => {
          return 'https://cdn.example.com/audio/' + info.musicInfo.songmid + '.mp3';
        });
        globalThis.lx.send(globalThis.lx.EVENT_NAMES.inited, {
          sources: {
            kw: { name: 'KW', type: 'music', qualitys: ['128k', '320k'] },
            tx: { name: 'TX', type: 'music', qualitys: ['128k', '320k', 'flac'] },
          },
        });
      `;

      const parsed = parseLxMusicSource(sampleScript, 'https://example.com/test.js');
      expect(parsed.name).toBe('测试洛雪源');
      expect(parsed.version).toBe('1.2.0');
      expect(parsed.author).toBe('QYTest');
      expect(parsed.supportedPlatforms).toEqual(['kw', 'tx']);
      expect(parsed.scriptUrl).toBe('https://example.com/test.js');
    });

    it('resolves stream URL via imported LX script handler', async () => {
      const sampleScript = `
        /**
         * @name 沙箱源
         */
        globalThis.lx.on(globalThis.lx.EVENT_NAMES.request, async ({ info }) => {
          return 'https://stream.example.com/' + info.musicInfo.songmid + '.flac';
        });
        globalThis.lx.send(globalThis.lx.EVENT_NAMES.inited, {
          sources: { wy: { type: 'music' } },
        });
      `;
      const source = useMusicSourceStore.getState().addLxSource({
        name: '沙箱源',
        supportedPlatforms: ['wy'],
        rawScript: sampleScript,
      });

      const url = await resolveLxTrackStreamUrl(source, {
        Id: 'lx:src:mid-99',
        Name: 'Track 99',
        Type: 'Audio',
        ExternalSourceType: 'lx',
        ExternalPlatform: 'wy',
        ExternalSongMid: 'mid-99',
        ExternalLazyResolve: true,
      });
      expect(url).toBe('https://stream.example.com/mid-99.flac');
    });
  });

  describe('MusicSourceStore persistence', () => {
    it('adds, switches, and removes Subsonic and LX sources', () => {
      const sub = useMusicSourceStore.getState().addSubsonicSource({
        name: 'My Navidrome',
        url: 'https://nav.example.com',
        username: 'user1',
        password: 'pw',
      });
      expect(useMusicSourceStore.getState().activeSourceId).toBe(sub.id);

      const lx = useMusicSourceStore.getState().addLxSource({
        name: 'LX Source',
        supportedPlatforms: ['kw'],
      });
      expect(useMusicSourceStore.getState().sources).toHaveLength(2);
      expect(useMusicSourceStore.getState().activeSourceId).toBe(lx.id);

      useMusicSourceStore.getState().removeSource(lx.id);
      expect(useMusicSourceStore.getState().activeSourceId).toBe('emby');
      expect(useMusicSourceStore.getState().sources).toHaveLength(1);
    });
  });
});
