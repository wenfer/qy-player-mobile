import {
  isLanguageMatch,
  resolveSmartAudioTrack,
  resolveSmartSubtitleTrack,
} from '../services/playback/track-matcher';
import { AudioTrackOption } from '../services/playback/audio-helper';
import { SubtitleTrackOption } from '../services/playback/subtitle-helper';
import {
  useTrackMemoryStore,
  TrackMemoryStorageService,
} from '../services/storage/track-memory-store';
import {
  useAudioSettingsStore,
  AudioSettingsStorageService,
  DEFAULT_AUDIO_SETTINGS,
} from '../services/storage/audio-settings';
import { DEFAULT_SUBTITLE_SETTINGS } from '../services/storage/subtitle-settings';
import { storageService } from '../services/storage/storage-service';

describe('Smart Track Matching & Series Memory Engine', () => {
  beforeEach(() => {
    storageService.preferences.delete('@qy_series_track_memory_v1');
    useTrackMemoryStore.setState({ preferences: {} });
    useAudioSettingsStore.setState({ ...DEFAULT_AUDIO_SETTINGS });
  });

  describe('isLanguageMatch Keyword and Code Matching', () => {
    it('matches Chinese languages and aliases', () => {
      expect(isLanguageMatch('chi', 'Audio', 'chi')).toBe(true);
      expect(isLanguageMatch('zho', 'Audio', 'chi')).toBe(true);
      expect(isLanguageMatch('yue', 'Audio', 'chi')).toBe(true);
      expect(isLanguageMatch(undefined, '国语 5.1 声道', 'chi')).toBe(true);
      expect(isLanguageMatch(undefined, '普通话 AAC', 'chi')).toBe(true);
      expect(isLanguageMatch(undefined, '粤语原声', 'chi')).toBe(true);
      expect(isLanguageMatch(undefined, '台配国语', 'chi')).toBe(true);
    });

    it('matches English languages and aliases', () => {
      expect(isLanguageMatch('eng', 'Audio', 'eng')).toBe(true);
      expect(isLanguageMatch('en', 'Audio', 'eng')).toBe(true);
      expect(isLanguageMatch(undefined, 'English Dolby Atmos', 'eng')).toBe(true);
      expect(isLanguageMatch(undefined, '英语 DTS-HD', 'eng')).toBe(true);
    });

    it('matches Japanese languages and aliases', () => {
      expect(isLanguageMatch('jpn', 'Audio', 'jpn')).toBe(true);
      expect(isLanguageMatch('ja', 'Audio', 'jpn')).toBe(true);
      expect(isLanguageMatch(undefined, '日语原声', 'jpn')).toBe(true);
      expect(isLanguageMatch(undefined, 'Japanese 2.0', 'jpn')).toBe(true);
    });

    it('matches Korean languages and aliases', () => {
      expect(isLanguageMatch('kor', 'Audio', 'kor')).toBe(true);
      expect(isLanguageMatch(undefined, '韩语原声', 'kor')).toBe(true);
    });

    it('returns false for mismatched languages or auto target', () => {
      expect(isLanguageMatch('eng', 'English', 'chi')).toBe(false);
      expect(isLanguageMatch('jpn', 'Japanese', 'auto')).toBe(false);
    });
  });

  describe('resolveSmartAudioTrack Decision Hierarchy', () => {
    const mockTracks: AudioTrackOption[] = [
      { index: 0, title: 'English 5.1', language: 'eng', isDefault: true },
      { index: 1, title: 'Japanese FLAC', language: 'jpn', isDefault: false },
      { index: 2, title: '国语配音 AAC', language: 'chi', isDefault: false },
    ];

    it('prioritizes series-level memory match over default track', () => {
      const result = resolveSmartAudioTrack(mockTracks, {
        seriesPref: {
          audioLanguage: 'jpn',
          audioTitle: 'Japanese FLAC',
          updatedAt: Date.now(),
        },
        globalPref: 'eng',
      });
      // Even though track 0 is native default and globalPref is eng, seriesPref for jpn wins
      expect(result).toBe(1);
    });

    it('matches series memory by language code when title differs across episodes', () => {
      const ep2Tracks: AudioTrackOption[] = [
        { index: 0, title: 'English AAC', language: 'eng', isDefault: true },
        { index: 1, title: 'Japanese AAC 2.0', language: 'jpn', isDefault: false },
      ];

      const result = resolveSmartAudioTrack(ep2Tracks, {
        seriesPref: {
          audioLanguage: 'jpn',
          audioTitle: 'Japanese FLAC', // from previous episode
          updatedAt: Date.now(),
        },
      });
      expect(result).toBe(1);
    });

    it('uses global audio language preference when series memory is absent', () => {
      const result = resolveSmartAudioTrack(mockTracks, {
        globalPref: 'chi',
      });
      expect(result).toBe(2); // 国语配音
    });

    it('falls back to native isDefault track when no memory or global preference matches', () => {
      const result = resolveSmartAudioTrack(mockTracks, {
        globalPref: 'auto',
      });
      expect(result).toBe(0); // English 5.1 isDefault: true
    });

    it('falls back to track 0 when no track is marked default', () => {
      const noDefaultTracks: AudioTrackOption[] = [
        { index: 5, title: 'Audio 5', isDefault: false },
        { index: 6, title: 'Audio 6', isDefault: false },
      ];
      const result = resolveSmartAudioTrack(noDefaultTracks, {});
      expect(result).toBe(5);
    });

    it('returns -1 for empty tracks', () => {
      expect(resolveSmartAudioTrack([], {})).toBe(-1);
    });
  });

  describe('resolveSmartSubtitleTrack Decision Hierarchy', () => {
    const mockSubtitles: SubtitleTrackOption[] = [
      { index: 0, title: 'English [CC]', language: 'eng', isDefault: true, isForced: false },
      { index: 1, title: '简体中文 (SRT)', language: 'chi', isDefault: false, isForced: false },
      { index: 2, title: '中英双语特效 (ASS)', language: 'chi', isDefault: false, isForced: false },
    ];

    it('respects series-level disabled subtitles preference', () => {
      const result = resolveSmartSubtitleTrack(mockSubtitles, {
        seriesPref: {
          subtitleIsDisabled: true,
          updatedAt: Date.now(),
        },
        subtitleSettings: DEFAULT_SUBTITLE_SETTINGS,
      });
      expect(result).toBe(-1);
    });

    it('prioritizes series-level memory match (e.g. Bilingual)', () => {
      const result = resolveSmartSubtitleTrack(mockSubtitles, {
        seriesPref: {
          subtitleLanguage: 'chi',
          subtitleTitle: '中英双语特效 (ASS)',
          updatedAt: Date.now(),
        },
        subtitleSettings: DEFAULT_SUBTITLE_SETTINGS,
      });
      expect(result).toBe(2);
    });

    it('falls back to standard subtitle settings resolver when series memory is absent', () => {
      const result = resolveSmartSubtitleTrack(mockSubtitles, {
        subtitleSettings: {
          ...DEFAULT_SUBTITLE_SETTINGS,
          autoLoadSubtitles: true,
          preferChinese: true,
          preferBilingual: false,
        },
      });
      expect(result).toBe(1); // 简体中文
    });
  });

  describe('Track Memory Store Persistence', () => {
    it('saves series audio and subtitle preferences and recovers from storage', () => {
      const store = useTrackMemoryStore.getState();

      store.saveSeriesAudioPreference('series_naruto', {
        language: 'jpn',
        title: '日语原声',
      });
      store.saveSeriesSubtitlePreference('series_naruto', {
        language: 'chi',
        title: '简日双语',
        isDisabled: false,
      });

      const pref = useTrackMemoryStore.getState().getSeriesPreference('series_naruto');
      expect(pref).toBeDefined();
      expect(pref?.audioLanguage).toBe('jpn');
      expect(pref?.audioTitle).toBe('日语原声');
      expect(pref?.subtitleLanguage).toBe('chi');
      expect(pref?.subtitleTitle).toBe('简日双语');
      expect(pref?.subtitleIsDisabled).toBe(false);

      // Verify persistence via storage service
      const restored = TrackMemoryStorageService.getPreferences();
      expect(restored['series_naruto']?.audioLanguage).toBe('jpn');
    });

    it('handles audio settings preferAudioLanguage store updates', () => {
      const store = useAudioSettingsStore.getState();
      expect(store.preferAudioLanguage).toBe('auto');

      store.setPreferAudioLanguage('jpn');
      expect(useAudioSettingsStore.getState().preferAudioLanguage).toBe('jpn');

      const loaded = AudioSettingsStorageService.getSettings();
      expect(loaded.preferAudioLanguage).toBe('jpn');
    });
  });
});
