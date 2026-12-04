import TrackPlayer, { RepeatMode } from 'react-native-track-player';
import { AudioPlayerService } from '../services/playback/audio-player-service';
import { JellyfinClient, JellyfinItem } from '../services/api/jellyfin-client';
import { parseLrc, findCurrentLine } from '../core/lrc/lrc-parser';
import { useMusicStore } from '../stores/music-player-store';
import { clientManager } from '../services/api/client-manager';
import { LocalMusicStorageService, useLocalMusicStore } from '../services/music-source/local-music-store';

// Mock TrackPlayer
jest.mock('react-native-track-player', () => {
  return {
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
      getProgress: jest.fn().mockResolvedValue({ position: 30, duration: 180 }),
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
    RepeatMode: {
      Off: 0,
      Track: 1,
      Queue: 2,
    },
    State: {
      None: 'none',
      Ready: 'ready',
      Playing: 'playing',
      Paused: 'paused',
      Stopped: 'stopped',
      Buffering: 'buffering',
    },
    Event: {
      PlaybackActiveTrackChanged: 'playback-active-track-changed',
      PlaybackState: 'playback-state',
      PlaybackProgressUpdated: 'playback-progress-updated',
      RemotePlay: 'remote-play',
      RemotePause: 'remote-pause',
      RemoteNext: 'remote-next',
      RemotePrevious: 'remote-previous',
      RemoteSeek: 'remote-seek',
      RemoteStop: 'remote-stop',
      RemoteDuck: 'remote-duck',
    },
  };
});

describe('Phase 3 Music Playback & LRC Lyrics Engine (AC-AUDIO-01 ~ AC-AUDIO-03)', () => {
  const baseUrl = 'http://192.168.1.100:8096';
  const token = 'test_token';
  const userId = 'user_123';

  let mockClient: JellyfinClient;
  let sampleSong1: JellyfinItem;
  let sampleSong2: JellyfinItem;

  beforeEach(() => {
    jest.useFakeTimers();
    LocalMusicStorageService.saveEntries([]);
    useLocalMusicStore.setState({ entries: [] });
    clientManager.setActiveServer({
      id: 'server_1',
      name: 'Test Server',
      url: baseUrl,
      serverType: 'jellyfin',
      username: 'admin',
      userId: userId,
      accessToken: token,
      lastConnectedAt: Date.now(),
    });
    mockClient = clientManager.getActiveClient()!;
    mockClient.reportPlayingStart = jest.fn().mockResolvedValue(undefined);
    mockClient.reportProgress = jest.fn().mockResolvedValue(undefined);

    sampleSong1 = {
      Id: 'song_1',
      Name: '晴天',
      Type: 'Audio',
      Artists: ['周杰伦'],
      Album: '叶惠美',
      AlbumId: 'album_1',
      RunTimeTicks: 2690000000, // 269s
    };

    sampleSong2 = {
      Id: 'song_2',
      Name: '七里香',
      Type: 'Audio',
      Artists: ['周杰伦'],
      Album: '七里香',
      AlbumId: 'album_2',
      RunTimeTicks: 2990000000, // 299s
    };
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
    jest.clearAllMocks();
  });

  describe('AC-AUDIO-01: Audio Player Service & Track Conversion', () => {
    it('converts JellyfinItem to standard TrackPlayer Track object', () => {
      const service = AudioPlayerService.getInstance();
      const track = service.buildTrack(sampleSong1, mockClient);

      expect(track.id).toBe('song_1');
      expect(track.title).toBe('晴天');
      expect(track.artist).toBe('周杰伦');
      expect(track.album).toBe('叶惠美');
      expect(track.url).toContain('/Audio/song_1/stream?');
      expect(track.url).toContain('Static=true');
      expect(track.duration).toBe(269);
      expect(track.artwork).toContain('/Items/album_1/Images/Primary');
    });

    it('plays track and sets up background service and options', async () => {
      const service = AudioPlayerService.getInstance();
      await service.playTrack(sampleSong1, [sampleSong1, sampleSong2], mockClient);

      expect(TrackPlayer.setupPlayer).toHaveBeenCalled();
      expect(TrackPlayer.updateOptions).toHaveBeenCalledWith(
        expect.objectContaining({
          android: {
            appKilledPlaybackBehavior: 'continue-playback',
          },
        })
      );
      expect(TrackPlayer.reset).toHaveBeenCalled();
      expect(TrackPlayer.add).toHaveBeenCalled();
      expect(TrackPlayer.skip).toHaveBeenCalledWith(0);
      expect(TrackPlayer.play).toHaveBeenCalled();

      // Start progress report to server
      expect(mockClient.reportPlayingStart).toHaveBeenCalledWith(
        'song_1',
        'song_1',
        expect.stringContaining('audio_session_song_1_'),
        'DirectPlay'
      );

      await service.stop();
    });

    it('reports server progress every 10s and stopped on destroy', async () => {
      const service = AudioPlayerService.getInstance();
      await service.playTrack(sampleSong1, [sampleSong1], mockClient);

      // Fast forward 10s and drain async microtasks
      await jest.advanceTimersByTimeAsync(10000);

      expect(mockClient.reportProgress).toHaveBeenCalledWith(
        'song_1',
        'song_1',
        300000000, // 30s * 10,000,000
        false,
        false,
        'DirectPlay',
        expect.any(String)
      );

      await service.stop();

      // Final stop report sent
      expect(mockClient.reportProgress).toHaveBeenCalledWith(
        'song_1',
        'song_1',
        300000000,
        true, // isFinished = true
        false,
        'DirectPlay',
        expect.any(String)
      );
    });
  });

  describe('AC-AUDIO-03: LRC Lyrics Parser & Real-time Synchronization', () => {
    const rawLrc = `
[ti:晴天]
[ar:周杰伦]
[al:叶惠美]
[00:00.00]晴天 - 周杰伦
[00:29.00]故事的小黄花
[00:32.50]从出生那年就飘着
[00:36.00]童年的荡秋千
[00:40.00]随记忆一直晃到现在
[01:00.00]Re So So Si Do Si La
    `.trim();

    it('parses metadata and lines accurately with timestamps', () => {
      const parsed = parseLrc(rawLrc);

      expect(parsed.meta.title).toBe('晴天');
      expect(parsed.meta.artist).toBe('周杰伦');
      expect(parsed.meta.album).toBe('叶惠美');
      expect(parsed.lines.length).toBe(6);

      expect(parsed.lines[0].text).toBe('晴天 - 周杰伦');
      expect(parsed.lines[0].time).toBe(0);

      expect(parsed.lines[1].text).toBe('故事的小黄花');
      expect(parsed.lines[1].time).toBe(29);

      expect(parsed.lines[2].text).toBe('从出生那年就飘着');
      expect(parsed.lines[2].time).toBe(32.5);
    });

    it('accurately locates active lyric line using binary search (O(log N))', () => {
      const parsed = parseLrc(rawLrc);

      // Before first line
      expect(findCurrentLine(parsed.lines, -1)).toBe(-1);

      // At 10s: still line 0 (0s ~ 29s)
      expect(findCurrentLine(parsed.lines, 10)).toBe(0);

      // At 29.5s: line 1
      expect(findCurrentLine(parsed.lines, 29.5)).toBe(1);

      // At 35s: line 2 (32.5s ~ 36.0s)
      expect(findCurrentLine(parsed.lines, 35)).toBe(2);

      // At 70s: line 5 (after last timestamp)
      expect(findCurrentLine(parsed.lines, 70)).toBe(5);
    });

    it('converts Jellyfin API lyrics format to ParsedLrc', async () => {
      mockClient.getLyrics = jest.fn().mockResolvedValue({
        Lyrics: [
          { Start: 0, Text: '前奏' },
          { Start: 150000000, Text: '第一句歌词' }, // 15s
          { Start: 300000000, Text: '第二句歌词' }, // 30s
        ],
      });

      const service = AudioPlayerService.getInstance();
      const lrc = await service.fetchLyrics(sampleSong1, mockClient);

      expect(lrc).not.toBeNull();
      expect(lrc?.lines.length).toBe(3);
      expect(lrc?.lines[1].time).toBe(15);
      expect(lrc?.lines[1].text).toBe('第一句歌词');
    });
  });

  describe('Zustand MusicStore Controls (AC-AUDIO-02)', () => {
    it('sets currentTrack, playlist, and triggers playback', async () => {
      const store = useMusicStore.getState();
      await store.playSong(sampleSong1, [sampleSong1, sampleSong2]);

      const updated = useMusicStore.getState();
      expect(updated.currentTrack?.Id).toBe('song_1');
      expect(updated.playlist.length).toBe(2);
      expect(updated.currentIndex).toBe(0);
      expect(updated.isPlaying).toBe(true);
    });

    it('cycles repeat modes: Off -> Queue -> Track -> Off', async () => {
      const store = useMusicStore.getState();

      expect(useMusicStore.getState().repeatMode).toBe(RepeatMode.Off);

      await store.toggleRepeatMode();
      expect(useMusicStore.getState().repeatMode).toBe(RepeatMode.Queue);

      await store.toggleRepeatMode();
      expect(useMusicStore.getState().repeatMode).toBe(RepeatMode.Track);

      await store.toggleRepeatMode();
      expect(useMusicStore.getState().repeatMode).toBe(RepeatMode.Off);
    });

    it('toggles shuffle mode state', () => {
      const store = useMusicStore.getState();
      expect(useMusicStore.getState().isShuffle).toBe(false);

      store.toggleShuffle();
      expect(useMusicStore.getState().isShuffle).toBe(true);

      store.toggleShuffle();
      expect(useMusicStore.getState().isShuffle).toBe(false);
    });

    it('seeks to lyric timestamp when user taps lyric line', async () => {
      const parsed = parseLrc(`
[00:00.00]第一行
[00:15.00]第二行
[00:30.00]第三行
      `.trim());

      useMusicStore.setState({ lyrics: parsed, currentTime: 0 });

      await useMusicStore.getState().seekToLyric(1);

      expect(TrackPlayer.seekTo).toHaveBeenCalledWith(15);
      expect(useMusicStore.getState().currentTime).toBe(15);
      expect(useMusicStore.getState().currentLyricIndex).toBe(1);
    });
  });

  describe('New Architecture Patch & External Source Error Handling', () => {
    it('patches MusicService.kt to avoid ReactNativeHost in New Architecture', () => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const fs = require('fs') as { readFileSync: (filePath: string, encoding: string) => string };
      const patchContent = fs.readFileSync(
        'patches/react-native-track-player.patch',
        'utf8'
      );
      const serviceContent = fs.readFileSync(
        'node_modules/react-native-track-player/android/src/main/java/com/doublesymmetry/trackplayer/service/MusicService.kt',
        'utf8'
      );

      expect(patchContent).toContain('MusicService.kt');
      expect(patchContent).toContain('getCurrentReactContextSafe');
      expect(serviceContent).toContain('getCurrentReactContextSafe');
      expect(serviceContent).not.toContain('reactNativeHost.reactInstanceManager');
    });

    it('does not fall back to Emby URLs for external tracks missing stream or artwork URL', () => {
      const service = AudioPlayerService.getInstance();
      const lxSong = {
        Id: 'lx:src_1:kw:12345',
        Name: '外部歌曲',
        Type: 'Audio' as const,
        Artists: ['测试歌手'],
        ExternalSourceType: 'lx' as const,
        ExternalSourceId: 'src_1',
      };

      const track = service.buildTrack(lxSong, mockClient);

      expect(track.url).toBe('');
      expect(track.artwork).toBeUndefined();
      expect(track.headers).toBeUndefined();
    });

    it('rejects with a clear error when external track fails URL resolution even with active Emby client', async () => {
      const lxSong = {
        Id: 'lx:src_1:kw:12345',
        Name: '外部歌曲',
        Type: 'Audio' as const,
        Artists: ['测试歌手'],
        ExternalSourceType: 'lx' as const,
        ExternalSourceId: 'src_1',
      };

      await expect(
        useMusicStore.getState().playSong(lxSong, [lxSong])
      ).rejects.toThrow('无法解析该曲目的播放地址，请检查音乐源配置或网络状态');

      expect(TrackPlayer.play).not.toHaveBeenCalled();
    });

    it('resets isPlaying to false when TrackPlayer.play rejects during playSong', async () => {
      (TrackPlayer.play as jest.Mock).mockRejectedValueOnce(new Error('native play error'));

      await expect(
        useMusicStore.getState().playSong(sampleSong1, [sampleSong1])
      ).rejects.toThrow('native play error');

      expect(useMusicStore.getState().isPlaying).toBe(false);
      expect(useMusicStore.getState().isBuffering).toBe(false);
    });
  });
});
