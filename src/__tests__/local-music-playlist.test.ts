import * as FileSystem from 'expo-file-system/legacy';
import * as DocumentPicker from 'expo-document-picker';
import * as MediaLibrary from 'expo-media-library/legacy';
import { Platform } from 'react-native';
import TrackPlayer from 'react-native-track-player';
import {
  detectNonMusicAudioFeature,
  evaluateLocalAudioFilter,
  isSupportedAudioFile,
  LocalAudioScanStats,
  parseAudioFileName,
  pickLocalAudioFiles,
  scanAllDeviceAudio,
  scanAppMusicDirectory,
  scanDeviceMusicDirectory,
} from '../services/music-source/local-music-scanner';
import {
  LOCAL_MUSIC_CACHE_DIR,
  LocalMusicStorageService,
  useLocalMusicStore,
} from '../services/music-source/local-music-store';
import {
  DEFAULT_LOCAL_MUSIC_SCAN_SETTINGS,
  formatMinFileSizeLabel,
  LocalMusicScanSettingsStorageService,
  useLocalMusicScanSettingsStore,
} from '../services/storage/local-music-scan-settings';
import { useMusicStore } from '../stores/music-player-store';
import { MusicTrackItem } from '../services/music-source/types';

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
    getProgress: jest.fn().mockResolvedValue({ position: 0, duration: 180 }),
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
}));

describe('Local Music Playlist, Auto-Cache & Local Scanner', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    LocalMusicStorageService.saveEntries([]);
    useLocalMusicStore.setState({ entries: [] });
    LocalMusicScanSettingsStorageService.saveSettings(DEFAULT_LOCAL_MUSIC_SCAN_SETTINGS);
    useLocalMusicScanSettingsStore.getState().resetDefaults();
    (FileSystem.getInfoAsync as jest.Mock).mockResolvedValue({
      exists: true,
      isDirectory: false,
      size: 104857600,
    });
  });

  describe('Audio filename parser & format filter', () => {
    it('parses artist and title with optional track number prefix', () => {
      expect(parseAudioFileName('01. 郑钧 - 私奔.flac')).toEqual({
        title: '私奔',
        artist: '郑钧',
        extension: 'flac',
      });
      expect(parseAudioFileName('晴天.mp3')).toEqual({
        title: '晴天',
        extension: 'mp3',
      });
    });

    it('accepts supported audio extensions and rejects non-audio files', () => {
      expect(isSupportedAudioFile('song.flac')).toBe(true);
      expect(isSupportedAudioFile('track.M4A')).toBe(true);
      expect(isSupportedAudioFile('unknown', 'audio/mpeg')).toBe(true);
      expect(isSupportedAudioFile('notes.txt')).toBe(false);
      expect(isSupportedAudioFile('cover.jpg', 'image/jpeg')).toBe(false);
    });
  });

  describe('Auto-playlist & auto-download on playback', () => {
    it('auto-adds played remote track to local playlist and downloads it locally', async () => {
      const song: MusicTrackItem = {
        Id: 'lx:src1:kw:123',
        Name: '私奔',
        Type: 'Audio',
        Artists: ['郑钧'],
        ExternalSourceType: 'lx',
        ExternalAudioStreamUrl: 'https://cdn.example.com/siben.mp3',
        ExternalLazyResolve: false,
      };

      await useMusicStore.getState().playSong(song, [song]);
      // Wait for non-blocking background recordAndCacheTrack microtasks
      await new Promise((r) => setTimeout(r, 20));

      const entries = useLocalMusicStore.getState().entries;
      expect(entries).toHaveLength(1);
      expect(entries[0].id).toBe('lx:src1:kw:123');
      expect(entries[0].origin).toBe('cached');
      expect(entries[0].downloadStatus).toBe('completed');
      expect(entries[0].localUri).toContain(`${LOCAL_MUSIC_CACHE_DIR}`);
      expect(FileSystem.createDownloadResumable).toHaveBeenCalledWith(
        'https://cdn.example.com/siben.mp3',
        expect.stringContaining(`${LOCAL_MUSIC_CACHE_DIR}`),
        {},
        expect.any(Function)
      );
    });

    it('prefers local cached file when replaying an already-cached track', async () => {
      const cachedUri = `${LOCAL_MUSIC_CACHE_DIR}cached_track.mp3`;
      useLocalMusicStore.setState({
        entries: [
          {
            id: 'lx:src1:kw:999',
            track: {
              Id: 'lx:src1:kw:999',
              Name: '稻香',
              Type: 'Audio',
              ExternalSourceType: 'lx',
            },
            localUri: cachedUri,
            origin: 'cached',
            downloadStatus: 'completed',
            progress: 1,
            addedAt: Date.now(),
            lastPlayedAt: Date.now(),
          },
        ],
      });

      const lazySong: MusicTrackItem = {
        Id: 'lx:src1:kw:999',
        Name: '稻香',
        Type: 'Audio',
        ExternalSourceType: 'lx',
        ExternalSourceId: 'non_existent_lx',
        ExternalLazyResolve: true,
      };

      await useMusicStore.getState().playSong(lazySong, [lazySong]);

      expect(TrackPlayer.add).toHaveBeenCalledWith([
        expect.objectContaining({
          id: 'lx:src1:kw:999',
          url: cachedUri,
        }),
      ]);
    });
  });

  describe('Cascade delete on playlist removal & clear', () => {
    it('deletes managed local file when removing a cached track, but preserves external scanned file', async () => {
      const cachedUri = `${LOCAL_MUSIC_CACHE_DIR}song_cached.mp3`;
      const externalUri = 'content://com.android.externalstorage.documents/document/primary%3AMusic%2Ftest.flac';

      useLocalMusicStore.setState({
        entries: [
          {
            id: 'cached_1',
            track: { Id: 'cached_1', Name: '缓存歌曲', Type: 'Audio' },
            localUri: cachedUri,
            origin: 'cached',
            downloadStatus: 'completed',
            progress: 1,
            addedAt: 1,
            lastPlayedAt: 1,
          },
          {
            id: 'scanned_1',
            track: { Id: 'scanned_1', Name: '外部扫描歌曲', Type: 'Audio', ExternalSourceType: 'local' },
            localUri: externalUri,
            origin: 'scanned',
            downloadStatus: 'completed',
            progress: 1,
            addedAt: 2,
            lastPlayedAt: 2,
          },
        ],
      });

      const res1 = await useLocalMusicStore.getState().removeTrack('cached_1');
      expect(res1.deletedFile).toBe(true);
      expect(FileSystem.deleteAsync).toHaveBeenCalledWith(cachedUri, { idempotent: true });

      (FileSystem.deleteAsync as jest.Mock).mockClear();

      const res2 = await useLocalMusicStore.getState().removeTrack('scanned_1');
      expect(res2.deletedFile).toBe(false);
      expect(FileSystem.deleteAsync).not.toHaveBeenCalled();
      expect(useLocalMusicStore.getState().entries).toHaveLength(0);
    });

    it('clears playlist entries without deleting managed local files, and deletes selected files on batch removeTracks', async () => {
      const uri1 = `${LOCAL_MUSIC_CACHE_DIR}a.mp3`;
      const uri2 = `${LOCAL_MUSIC_CACHE_DIR}b.flac`;
      const externalUri = 'file:///storage/emulated/0/Music/external.mp3';

      useLocalMusicStore.setState({
        entries: [
          {
            id: 'a',
            track: { Id: 'a', Name: 'A', Type: 'Audio' },
            localUri: uri1,
            origin: 'cached',
            downloadStatus: 'completed',
            progress: 1,
            addedAt: 1,
            lastPlayedAt: 1,
          },
          {
            id: 'b',
            track: { Id: 'b', Name: 'B', Type: 'Audio' },
            localUri: uri2,
            origin: 'cached',
            downloadStatus: 'completed',
            progress: 1,
            addedAt: 2,
            lastPlayedAt: 2,
          },
          {
            id: 'scanned_1',
            track: { Id: 'scanned_1', Name: 'External', Type: 'Audio', ExternalSourceType: 'local' },
            localUri: externalUri,
            origin: 'scanned',
            downloadStatus: 'completed',
            progress: 1,
            addedAt: 3,
            lastPlayedAt: 3,
          },
        ],
      });

      const { deletedFiles: clearedDeleted } = await useLocalMusicStore.getState().clearPlaylist();
      expect(clearedDeleted).toBe(0);
      expect(FileSystem.deleteAsync).not.toHaveBeenCalled();
      expect(useLocalMusicStore.getState().entries).toHaveLength(0);

      // Re-seed entries and test multi-select batch deletion
      useLocalMusicStore.setState({
        entries: [
          {
            id: 'a',
            track: { Id: 'a', Name: 'A', Type: 'Audio' },
            localUri: uri1,
            origin: 'cached',
            downloadStatus: 'completed',
            progress: 1,
            addedAt: 1,
            lastPlayedAt: 1,
          },
          {
            id: 'b',
            track: { Id: 'b', Name: 'B', Type: 'Audio' },
            localUri: uri2,
            origin: 'cached',
            downloadStatus: 'completed',
            progress: 1,
            addedAt: 2,
            lastPlayedAt: 2,
          },
          {
            id: 'scanned_1',
            track: { Id: 'scanned_1', Name: 'External', Type: 'Audio', ExternalSourceType: 'local' },
            localUri: externalUri,
            origin: 'scanned',
            downloadStatus: 'completed',
            progress: 1,
            addedAt: 3,
            lastPlayedAt: 3,
          },
        ],
      });

      const batchRes = await useLocalMusicStore.getState().removeTracks(['a', 'scanned_1']);
      expect(batchRes).toEqual({ removedCount: 2, deletedFiles: 1 });
      expect(FileSystem.deleteAsync).toHaveBeenCalledTimes(1);
      expect(FileSystem.deleteAsync).toHaveBeenCalledWith(uri1, { idempotent: true });
      expect(useLocalMusicStore.getState().entries.map((e) => e.id)).toEqual(['b']);
    });
  });

  describe('Local music file & directory scanner', () => {
    it('scans Android SAF directory recursively and deduplicates imported tracks', async () => {
      Platform.OS = 'android';

      (FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync as jest.Mock).mockResolvedValueOnce({
        granted: true,
        directoryUri: 'content://tree/Music',
      });
      (FileSystem.StorageAccessFramework.readDirectoryAsync as jest.Mock)
        .mockResolvedValueOnce([
          'content://tree/Music/document/primary%3AMusic%2F%E9%83%91%E9%92%A7%20-%20%E7%A7%81%E5%A5%94.flac',
          'content://tree/Music/document/primary%3AMusic%2FRock',
          'content://tree/Music/document/primary%3AMusic%2Freadme.txt',
        ])
        .mockResolvedValueOnce([
          'content://tree/Music/document/primary%3AMusic%2FRock%2Ftrack.mp3',
        ]);

      const scanRes = await scanDeviceMusicDirectory();
      expect(scanRes.canceled).toBe(false);
      expect(scanRes.files).toHaveLength(2);
      expect(scanRes.files[0].title).toBe('私奔');
      expect(scanRes.files[0].artist).toBe('郑钧');

      const firstImport = useLocalMusicStore.getState().addScannedTracks(scanRes.files);
      expect(firstImport).toEqual({ added: 2, skipped: 0 });

      const secondImport = useLocalMusicStore.getState().addScannedTracks(scanRes.files);
      expect(secondImport).toEqual({ added: 0, skipped: 2 });
    });

    it('picks multi-selected audio files and scans app cache directory', async () => {
      (DocumentPicker.getDocumentAsync as jest.Mock).mockResolvedValueOnce({
        canceled: false,
        assets: [
          { uri: 'file:///storage/emulated/0/Music/晴天.mp3', name: '晴天.mp3', size: 4200000 },
          { uri: 'file:///storage/emulated/0/Music/cover.png', name: 'cover.png', size: 1024 },
        ],
      });

      const picked = await pickLocalAudioFiles();
      expect(picked.canceled).toBe(false);
      expect(picked.files).toHaveLength(1);
      expect(picked.files[0].title).toBe('晴天');

      (FileSystem.getInfoAsync as jest.Mock).mockResolvedValue({
        exists: true,
        isDirectory: true,
        size: 123456,
      });
      (FileSystem.readDirectoryAsync as jest.Mock).mockResolvedValueOnce([
        'cached_song.m4a',
        'ignore.json',
      ]);

      const appDirFiles = await scanAppMusicDirectory(LOCAL_MUSIC_CACHE_DIR);
      expect(appDirFiles).toHaveLength(1);
      expect(appDirFiles[0].extension).toBe('m4a');
    });

    it('scans whole device audio via MediaLibrary pagination without folder picker', async () => {
      (MediaLibrary.requestPermissionsAsync as jest.Mock).mockResolvedValueOnce({
        granted: true,
        status: 'granted',
      });
      (MediaLibrary.getAssetsAsync as jest.Mock)
        .mockResolvedValueOnce({
          assets: [
            {
              id: 'a1',
              uri: 'file:///storage/emulated/0/Download/郑钧 - 私奔.flac',
              filename: '郑钧 - 私奔.flac',
              duration: 318,
            },
          ],
          endCursor: 'cursor_1',
          hasNextPage: true,
          totalCount: 2,
        })
        .mockResolvedValueOnce({
          assets: [
            {
              id: 'a2',
              uri: 'file:///storage/emulated/0/Music/晴天.mp3',
              filename: '晴天.mp3',
              duration: 269,
            },
          ],
          endCursor: 'cursor_2',
          hasNextPage: false,
          totalCount: 2,
        });

      const scanned = await scanAllDeviceAudio();
      expect(MediaLibrary.requestPermissionsAsync).toHaveBeenCalledWith(false, ['audio']);
      expect(scanned).toHaveLength(2);
      expect(scanned[0].title).toBe('私奔');
      expect(scanned[0].artist).toBe('郑钧');
      expect(scanned[0].track.RunTimeTicks).toBe(3180000000);
      expect(scanned[1].title).toBe('晴天');
    });

    it('throws clear permission error when MediaLibrary audio permission is denied', async () => {
      (MediaLibrary.requestPermissionsAsync as jest.Mock).mockResolvedValueOnce({
        granted: false,
        status: 'denied',
      });

      await expect(scanAllDeviceAudio()).rejects.toThrow('未获得访问本地音频权限');
    });

    it('renders only one scan music button in MusicScreen without folder picker', () => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const fs = require('fs') as { readFileSync: (p: string, enc: string) => string };
      const content = fs.readFileSync('src/screens/music/MusicScreen.tsx', 'utf8');
      const hookContent = fs.readFileSync('src/screens/music/useMusicLibrary.ts', 'utf8');
      const matches = content.match(/handleScanLocalMusic/g) || [];
      // 1 destructured binding + 1 onPress call (no duplicate empty-state button)
      expect(matches.length).toBe(2);
      expect(hookContent).toContain('scanAllDeviceAudio');
      expect(content).not.toContain('scanDeviceMusicDirectory');
      expect(hookContent).not.toContain('scanDeviceMusicDirectory');

      const scannerContent = fs.readFileSync('src/services/music-source/local-music-scanner.ts', 'utf8');
      expect(scannerContent).toContain("from 'expo-media-library/legacy'");
    });
  });

  describe('Audio feature filtering & file size filtering', () => {
    it('detects call recordings, voice memos, chat voice clips, and system tones accurately', () => {
      // OEM call recording directories
      expect(
        detectNonMusicAudioFeature(
          'file:///storage/emulated/0/MIUI/sound_recorder/call_rec/张三(13800138000)_20261204143012.mp3',
          '张三(13800138000)_20261204143012.mp3'
        )
      ).toBe('call_recording_path');
      expect(
        detectNonMusicAudioFeature(
          'file:///storage/emulated/0/Sounds/CallRecord/10086_20261204.m4a',
          '10086_20261204.m4a'
        )
      ).toBe('call_recording_path');
      expect(
        detectNonMusicAudioFeature(
          'file:///storage/emulated/0/Music/Recordings/Call Recordings/Call_20261204.amr.mp3',
          'Call_20261204.amr.mp3'
        )
      ).toBe('call_recording_path');
      expect(
        detectNonMusicAudioFeature(
          'file:///storage/emulated/0/Record/Call/李四_20261204.m4a',
          '李四_20261204.m4a'
        )
      ).toBe('call_recording_path');
      expect(
        detectNonMusicAudioFeature(
          'file:///storage/emulated/0/Recordings/Call/Mom.m4a',
          'Mom.m4a'
        )
      ).toBe('call_recording_path');
      expect(
        detectNonMusicAudioFeature(
          'file:///storage/emulated/0/通话录音/业务沟通.mp3',
          '业务沟通.mp3'
        )
      ).toBe('call_recording_path');
      expect(
        detectNonMusicAudioFeature(
          'file:///storage/emulated/0/录音机/备忘.m4a',
          '备忘.m4a'
        )
      ).toBe('voice_recorder_path');

      // Chat voice & system audio directories
      expect(
        detectNonMusicAudioFeature(
          'file:///storage/emulated/0/tencent/MicroMsg/abc123/voice2/msg_123456.mp3',
          'msg_123456.mp3'
        )
      ).toBe('chat_voice_path');
      expect(
        detectNonMusicAudioFeature(
          'file:///storage/emulated/0/Android/media/com.whatsapp/WhatsApp/Media/WhatsApp Voice Notes/202649/AUD-20261204-WA0001.opus',
          'AUD-20261204-WA0001.opus'
        )
      ).toBe('chat_voice_path');
      expect(
        detectNonMusicAudioFeature(
          'file:///storage/emulated/0/Notifications/ping.mp3',
          'ping.mp3'
        )
      ).toBe('system_audio_path');
      expect(
        detectNonMusicAudioFeature(
          'file:///storage/emulated/0/Ringtones/ring.mp3',
          'ring.mp3'
        )
      ).toBe('system_audio_path');

      // Call recording & voice memo filenames inside neutral Download folder
      const callNames = [
        '张三(13800138000)_20261204143012.mp3',
        '10086(10086)_20261204143012.mp3',
        '王经理_20261204_143012.m4a',
        'Call recording 13800138000_261204_143012.m4a',
        '通话录音_20261204.m4a',
        '13800138000.m4a',
      ];
      for (const name of callNames) {
        expect(
          detectNonMusicAudioFeature(`file:///storage/emulated/0/Download/${name}`, name)
        ).toBe('call_recording_filename');
      }

      const voiceMemoNames = [
        '20261204_143012.m4a',
        '录音001.m4a',
        'AUD-20261204-WA0001.opus',
      ];
      for (const name of voiceMemoNames) {
        expect(
          detectNonMusicAudioFeature(`file:///storage/emulated/0/Download/${name}`, name)
        ).toBe('voice_recorder_filename');
      }
    });

    it('avoids false positives on genuine music folders and song titles', () => {
      const validMusic: [string, string][] = [
        ['file:///storage/emulated/0/Music/01. 郑钧 - 私奔.flac', '01. 郑钧 - 私奔.flac'],
        [
          'file:///storage/emulated/0/Music/Live Recordings/Coldplay - Fix You.flac',
          'Coldplay - Fix You.flac',
        ],
        ['file:///storage/emulated/0/Download/五月天 - 录音带.mp3', '五月天 - 录音带.mp3'],
        ['file:///storage/emulated/0/Music/Call Me Maybe.mp3', 'Call Me Maybe.mp3'],
        ['file:///storage/emulated/0/Music/Taylor Swift - 1989.flac', 'Taylor Swift - 1989.flac'],
        ['file:///storage/emulated/0/Music/2002 - Anne-Marie.mp3', '2002 - Anne-Marie.mp3'],
      ];

      for (const [uri, filename] of validMusic) {
        expect(detectNonMusicAudioFeature(uri, filename)).toBeNull();
        expect(
          evaluateLocalAudioFilter(
            { uri, filename, fileSize: 4_500_000 },
            { excludeCallRecordings: true, minFileSizeBytes: 500 * 1024 }
          )
        ).toEqual({ included: true });
      }
    });

    it('filters scanAllDeviceAudio by call recording features, minimum file size, and fails open on unknown size', async () => {
      (MediaLibrary.requestPermissionsAsync as jest.Mock).mockResolvedValueOnce({
        granted: true,
        status: 'granted',
      });
      (MediaLibrary.getAssetsAsync as jest.Mock).mockResolvedValueOnce({
        assets: [
          {
            id: 's1',
            uri: 'file:///storage/emulated/0/Music/晴天.mp3',
            filename: '晴天.mp3',
            duration: 269,
          },
          {
            id: 's2',
            uri: 'file:///storage/emulated/0/MIUI/sound_recorder/call_rec/13800138000_20261204143012.mp3',
            filename: '13800138000_20261204143012.mp3',
            duration: 95,
          },
          {
            id: 's3',
            uri: 'file:///storage/emulated/0/Download/short_sfx.mp3',
            filename: 'short_sfx.mp3',
            duration: 6,
          },
          {
            id: 's4',
            uri: 'file:///storage/emulated/0/Download/unknown_size_song.flac',
            filename: 'unknown_size_song.flac',
            duration: 210,
          },
        ],
        endCursor: 'c1',
        hasNextPage: false,
        totalCount: 4,
      });

      (FileSystem.getInfoAsync as jest.Mock).mockImplementation(async (uri: string) => {
        if (uri.includes('晴天.mp3')) {
          return { exists: true, isDirectory: false, size: 4_200_000 };
        }
        if (uri.includes('short_sfx.mp3')) {
          return { exists: true, isDirectory: false, size: 120 * 1024 };
        }
        if (uri.includes('unknown_size_song.flac')) {
          return { exists: true, isDirectory: true, size: 0 };
        }
        return { exists: true, isDirectory: false, size: 800 * 1024 };
      });

      let observedStats: LocalAudioScanStats | undefined;
      const filteredScan = await scanAllDeviceAudio({
        excludeCallRecordings: true,
        minFileSizeBytes: 500 * 1024,
        onStats: (stats) => {
          observedStats = stats;
        },
      });

      expect(filteredScan.map((f) => f.filename)).toEqual(['晴天.mp3', 'unknown_size_song.flac']);
      expect(filteredScan[0].fileSize).toBe(4_200_000);
      expect(filteredScan[1].fileSize).toBeUndefined();
      expect(observedStats).toEqual({
        totalInspected: 4,
        included: 2,
        filteredByFeature: 1,
        filteredBySize: 1,
        filteredByFormat: 0,
      });

      // Includes call recordings when excludeCallRecordings is false
      (MediaLibrary.requestPermissionsAsync as jest.Mock).mockResolvedValueOnce({
        granted: true,
        status: 'granted',
      });
      (MediaLibrary.getAssetsAsync as jest.Mock).mockResolvedValueOnce({
        assets: [
          {
            id: 's2',
            uri: 'file:///storage/emulated/0/MIUI/sound_recorder/call_rec/13800138000_20261204143012.mp3',
            filename: '13800138000_20261204143012.mp3',
            duration: 95,
          },
        ],
        endCursor: 'c1',
        hasNextPage: false,
        totalCount: 1,
      });

      const unFiltered = await scanAllDeviceAudio({
        excludeCallRecordings: false,
        minFileSizeBytes: 500 * 1024,
      });
      expect(unFiltered).toHaveLength(1);
      expect(unFiltered[0].filename).toBe('13800138000_20261204143012.mp3');
    });

    it('persists local music scan filter defaults, clamping, and labels in store', () => {
      const store = useLocalMusicScanSettingsStore.getState();
      expect(store.excludeCallRecordings).toBe(true);
      expect(store.minFileSizeKB).toBe(500);
      expect(formatMinFileSizeLabel(0)).toBe('不限制');
      expect(formatMinFileSizeLabel(500)).toBe('≥ 500 KB');
      expect(formatMinFileSizeLabel(1024)).toBe('≥ 1 MB');
      expect(formatMinFileSizeLabel(1536)).toBe('≥ 1.5 MB');

      store.setExcludeCallRecordings(false);
      store.setMinFileSizeKB(-50);
      expect(useLocalMusicScanSettingsStore.getState().minFileSizeKB).toBe(0);

      store.setMinFileSizeKB(2048.4);
      const persisted = LocalMusicScanSettingsStorageService.getSettings();
      expect(persisted).toEqual({
        excludeCallRecordings: false,
        minFileSizeKB: 2048,
      });
    });

    it('prunes previously scanned call recordings and undersized tracks while keeping cached songs', async () => {
      const cachedUri = `${LOCAL_MUSIC_CACHE_DIR}cached_call_named.mp3`;
      const callUri = 'file:///storage/emulated/0/Sounds/CallRecord/通话录音_20261204.m4a';
      const tinyUri = 'file:///storage/emulated/0/Download/tiny.mp3';
      const songUri = 'file:///storage/emulated/0/Music/夜曲.mp3';

      useLocalMusicStore.setState({
        entries: [
          {
            id: 'cached_keep',
            track: { Id: 'cached_keep', Name: '在线缓存歌曲', Type: 'Audio' },
            localUri: cachedUri,
            origin: 'cached',
            downloadStatus: 'completed',
            progress: 1,
            fileSize: 100 * 1024,
            addedAt: 1,
            lastPlayedAt: 1,
          },
          {
            id: 'scanned_call',
            track: { Id: 'scanned_call', Name: '通话录音_20261204', Type: 'Audio', ExternalSourceType: 'local' },
            localUri: callUri,
            origin: 'scanned',
            downloadStatus: 'completed',
            progress: 1,
            fileSize: 2_000_000,
            addedAt: 2,
            lastPlayedAt: 2,
          },
          {
            id: 'scanned_tiny',
            track: { Id: 'scanned_tiny', Name: 'tiny', Type: 'Audio', ExternalSourceType: 'local' },
            localUri: tinyUri,
            origin: 'scanned',
            downloadStatus: 'completed',
            progress: 1,
            addedAt: 3,
            lastPlayedAt: 3,
          },
          {
            id: 'scanned_song',
            track: { Id: 'scanned_song', Name: '夜曲', Type: 'Audio', ExternalSourceType: 'local' },
            localUri: songUri,
            origin: 'scanned',
            downloadStatus: 'completed',
            progress: 1,
            fileSize: 4_500_000,
            addedAt: 4,
            lastPlayedAt: 4,
          },
        ],
      });

      (FileSystem.getInfoAsync as jest.Mock).mockImplementation(async (uri: string) => {
        if (uri === tinyUri) {
          return { exists: true, isDirectory: false, size: 150 * 1024 };
        }
        return { exists: true, isDirectory: false, size: 4_500_000 };
      });

      const res = await useLocalMusicStore.getState().pruneFilteredScannedTracks({
        excludeCallRecordings: true,
        minFileSizeBytes: 500 * 1024,
      });

      expect(res.removed).toBe(2);
      expect(useLocalMusicStore.getState().entries.map((e) => e.id)).toEqual([
        'cached_keep',
        'scanned_song',
      ]);
      // External files are never deleted on disk when pruning playlist entries
      expect(FileSystem.deleteAsync).not.toHaveBeenCalled();
    });
  });
});
