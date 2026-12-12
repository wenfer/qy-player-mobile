import axios from 'axios';
import TrackPlayer from 'react-native-track-player';
import { EmbyClient } from '../services/api/emby-client';
import { detectServer } from '../services/api/server-detector';
import { mergeTextTracks, SubtitleTrackOption } from '../services/playback/subtitle-helper';
import { validateLxHttpUrl } from '../services/music-source/lx-webview-bridge';
import {
  obfuscateCredential,
  deobfuscateCredential,
} from '../services/storage/credential-security';
import { AudioPlayerService } from '../services/playback/audio-player-service';

jest.mock('react-native-track-player', () => ({
  __esModule: true,
  default: {
    setupPlayer: jest.fn().mockResolvedValue(undefined),
    updateOptions: jest.fn().mockResolvedValue(undefined),
    reset: jest.fn().mockResolvedValue(undefined),
    add: jest.fn().mockResolvedValue(undefined),
    skip: jest.fn().mockResolvedValue(undefined),
    play: jest.fn().mockResolvedValue(undefined),
    pause: jest.fn().mockResolvedValue(undefined),
    stop: jest.fn().mockResolvedValue(undefined),
    skipToNext: jest.fn().mockResolvedValue(undefined),
    skipToPrevious: jest.fn().mockResolvedValue(undefined),
    seekTo: jest.fn().mockResolvedValue(undefined),
    setRepeatMode: jest.fn().mockResolvedValue(undefined),
    getPlaybackState: jest.fn().mockResolvedValue({ state: 'playing' }),
    getProgress: jest.fn().mockResolvedValue({ position: 0, duration: 0 }),
    addEventListener: jest.fn().mockReturnValue({ remove: jest.fn() }),
    registerPlaybackService: jest.fn(),
  },
  Capability: {
    Play: 0,
    Pause: 3,
    Stop: 4,
    SeekTo: 5,
    SkipToNext: 7,
    SkipToPrevious: 8,
  },
  AppKilledPlaybackBehavior: {
    ContinuePlayback: 'continue-playback',
  },
  RepeatMode: { Off: 0, Track: 1, Queue: 2 },
  State: { Playing: 'playing', Paused: 'paused', Stopped: 'stopped', Buffering: 'buffering' },
  Event: {},
}));

describe('Phase 1 P0 Regression Tests', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('Emby /emby prefix deduplication', () => {
    it('never produces /emby/emby/ in URLs or axios baseURL when constructed with /emby subpath', () => {
      const client = new EmbyClient('http://nas.example.com:8096/emby/', 'tok_1', 'user_1');
      const imgUrl = client.getImageUrl('item_1', 'Primary', 400);
      const streamUrl = client.getStreamingUrl('item_1', 'src_1', 'direct');
      const audioUrl = client.getAudioStreamUrl('track_1');

      expect(imgUrl).toBe('http://nas.example.com:8096/emby/Items/item_1/Images/Primary?maxHeight=400&quality=90');
      expect(streamUrl).toContain('http://nas.example.com:8096/emby/Videos/item_1/stream?');
      expect(audioUrl).toContain('http://nas.example.com:8096/emby/Audio/track_1/stream?');
      expect(imgUrl).not.toContain('/emby/emby/');
      expect(streamUrl).not.toContain('/emby/emby/');
      expect(audioUrl).not.toContain('/emby/emby/');
    });

    it('detectServer returns canonical root URL without trailing /emby for Emby servers', async () => {
      jest.spyOn(axios, 'get').mockImplementation(async (url: string) => {
        if (url.endsWith('/emby/system/info/public')) {
          return {
            data: { Id: 'emby_1', ServerName: 'My Emby', ProductName: 'Emby Server', Version: '4.8.8' },
          };
        }
        throw new Error('404');
      });

      const res = await detectServer('http://192.168.1.50:8096');
      expect(res.serverType).toBe('emby');
      expect(res.normalizedUrl).toBe('http://192.168.1.50:8096');
    });
  });

  describe('mergeTextTracks metadata and external subtitle preservation', () => {
    it('preserves streamIndex, codec, and locally imported externalUri tracks', () => {
      const existing: SubtitleTrackOption[] = [
        {
          index: 0,
          title: '官方简中',
          language: 'chi',
          isDefault: true,
          streamIndex: 3,
          codec: 'subrip',
        },
        {
          index: 1,
          title: '[本地] external.srt',
          language: 'chi',
          isDefault: false,
          externalUri: 'file:///cache/external.srt',
          mimeType: 'application/x-subrip',
        },
      ];

      const detected = [{ index: 0, language: 'chi', selected: true }];
      const merged = mergeTextTracks(detected, existing);

      expect(merged).toHaveLength(2);
      expect(merged[0].streamIndex).toBe(3);
      expect(merged[0].codec).toBe('subrip');
      expect(merged[1].externalUri).toBe('file:///cache/external.srt');
      expect(merged[1].mimeType).toBe('application/x-subrip');
      expect(merged[1].index).toBe(1);
    });
  });

  describe('validateLxHttpUrl SSRF protection', () => {
    it('allows public HTTPS and HTTP URLs', () => {
      expect(validateLxHttpUrl('https://u.y.qq.com/cgi-bin/musicu.fcg')).toEqual({
        ok: true,
        url: 'https://u.y.qq.com/cgi-bin/musicu.fcg',
      });
      expect(validateLxHttpUrl('http://music.163.com/api/song')).toEqual({
        ok: true,
        url: 'http://music.163.com/api/song',
      });
    });

    it('blocks localhost, private IPs, metadata endpoints, non-HTTP schemes, and user server hosts', () => {
      const blocked = new Set(['my-nas.example.com']);

      expect(validateLxHttpUrl('http://localhost:8096/Users', blocked).ok).toBe(false);
      expect(validateLxHttpUrl('http://127.0.0.1:8080/admin', blocked).ok).toBe(false);
      expect(validateLxHttpUrl('http://192.168.1.10:8096/', blocked).ok).toBe(false);
      expect(validateLxHttpUrl('http://10.0.0.1/status', blocked).ok).toBe(false);
      expect(validateLxHttpUrl('http://172.16.5.4/secret', blocked).ok).toBe(false);
      expect(validateLxHttpUrl('http://169.254.169.254/latest/meta-data/', blocked).ok).toBe(false);
      expect(validateLxHttpUrl('http://[::1]:8096/', blocked).ok).toBe(false);
      expect(validateLxHttpUrl('file:///etc/passwd', blocked).ok).toBe(false);
      expect(validateLxHttpUrl('https://my-nas.example.com:8920/emby', blocked).ok).toBe(false);
    });
  });

  describe('UTF-8 safe credential obfuscation', () => {
    it('round-trips Chinese and emoji passwords via enc2: while preserving enc: for ASCII', () => {
      const salt = 'test_salt_123456';
      const unicodeSecret = '中文密码_Pass!🎵';
      const encUnicode = obfuscateCredential(unicodeSecret, salt);

      expect(encUnicode.startsWith('enc2:')).toBe(true);
      expect(deobfuscateCredential(encUnicode, salt)).toBe(unicodeSecret);

      const asciiSecret = 'ascii_token_999';
      const encAscii = obfuscateCredential(asciiSecret, salt);
      expect(encAscii.startsWith('enc:')).toBe(true);
      expect(deobfuscateCredential(encAscii, salt)).toBe(asciiSecret);

      const encVault = obfuscateCredential(unicodeSecret);
      expect(encVault.startsWith('enc3:')).toBe(true);
      expect(deobfuscateCredential(encVault)).toBe(unicodeSecret);
    });
  });

  describe('AudioPlayerService progress update interval', () => {
    it('passes progressUpdateEventInterval: 1 to TrackPlayer.updateOptions during setup', async () => {
      const service = AudioPlayerService.getInstance();
      await service.setup();

      expect(TrackPlayer.updateOptions).toHaveBeenCalledWith(
        expect.objectContaining({
          progressUpdateEventInterval: 1,
        })
      );
    });
  });
});
