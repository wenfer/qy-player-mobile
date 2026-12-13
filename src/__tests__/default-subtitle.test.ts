import {
  isChineseSubtitle,
  isBilingualSubtitle,
  isSimplifiedChineseSubtitle,
  isTraditionalChineseSubtitle,
  calculateSubtitleScore,
  resolveDefaultSubtitleTrack,
  resolveDefaultSubtitleIndex,
  extractSubtitlesFromMediaItem,
  mergeTextTracks,
  SubtitleTrackOption,
} from '../services/playback/subtitle-helper';
import { JellyfinItem } from '../services/api/jellyfin-client';
import { UnifiedMediaItem } from '../services/media-source/types';
import {
  DEFAULT_SUBTITLE_SETTINGS,
  SubtitleSettingsStorageService,
  resolveSubtitleBackgroundColor,
  useSubtitleSettingsStore,
} from '../services/storage/subtitle-settings';

describe('Default Subtitle Auto-Selection & Priority Engine', () => {
  describe('Language and Type Detection', () => {
    it('detects Chinese language from standard ISO language codes', () => {
      expect(isChineseSubtitle({ language: 'chi' })).toBe(true);
      expect(isChineseSubtitle({ language: 'zho' })).toBe(true);
      expect(isChineseSubtitle({ language: 'zh' })).toBe(true);
      expect(isChineseSubtitle({ language: 'zh-CN' })).toBe(true);
      expect(isChineseSubtitle({ language: 'zh-Hans' })).toBe(true);
      expect(isChineseSubtitle({ language: 'zh-TW' })).toBe(true);
      expect(isChineseSubtitle({ language: 'chs' })).toBe(true);
      expect(isChineseSubtitle({ language: 'cht' })).toBe(true);
      expect(isChineseSubtitle({ language: 'chinese' })).toBe(true);

      expect(isChineseSubtitle({ language: 'eng' })).toBe(false);
      expect(isChineseSubtitle({ language: 'jpn' })).toBe(false);
      expect(isChineseSubtitle({ language: 'fre' })).toBe(false);
    });

    it('detects Chinese language from track title keywords', () => {
      expect(isChineseSubtitle({ title: 'Chinese (简中)' })).toBe(true);
      expect(isChineseSubtitle({ title: '官方中字' })).toBe(true);
      expect(isChineseSubtitle({ title: '国配双语' })).toBe(true);
      expect(isChineseSubtitle({ title: '内嵌字幕' })).toBe(true);
      expect(isChineseSubtitle({ title: '繁体中文' })).toBe(true);

      expect(isChineseSubtitle({ title: 'English [CC]' })).toBe(false);
      expect(isChineseSubtitle({ title: 'Hearing Impaired' })).toBe(false);
    });

    it('identifies bilingual subtitle tracks', () => {
      expect(isBilingualSubtitle({ title: '中英双语特效字幕' })).toBe(true);
      expect(isBilingualSubtitle({ title: '简英双语' })).toBe(true);
      expect(isBilingualSubtitle({ title: 'English & Chinese Bilingual' })).toBe(true);
      expect(isBilingualSubtitle({ title: '仅中文普通字幕' })).toBe(false);
    });

    it('distinguishes simplified vs traditional Chinese', () => {
      expect(isSimplifiedChineseSubtitle({ language: 'zh-cn', title: '简体中字' })).toBe(true);
      expect(isSimplifiedChineseSubtitle({ title: 'CHS' })).toBe(true);
      expect(isTraditionalChineseSubtitle({ language: 'zh-tw', title: '繁體中字' })).toBe(true);
      expect(isTraditionalChineseSubtitle({ title: 'CHT' })).toBe(true);
    });
  });

  describe('Default Subtitle Selection Priority Scoring', () => {
    it('returns null / -1 when no subtitles are available', () => {
      expect(resolveDefaultSubtitleTrack([])).toBeNull();
      expect(resolveDefaultSubtitleIndex([])).toBe(-1);
    });

    it('selects the single available subtitle track if only one exists', () => {
      const single: SubtitleTrackOption[] = [
        { index: 0, title: 'English', language: 'eng' },
      ];
      expect(resolveDefaultSubtitleIndex(single)).toBe(0);
    });

    it('prefers Chinese subtitle track over English default track', () => {
      const tracks: SubtitleTrackOption[] = [
        { index: 0, title: 'English [Default]', language: 'eng', isDefault: true },
        { index: 1, title: 'Chinese Simplified', language: 'chi', isDefault: false },
      ];

      const engScore = calculateSubtitleScore(tracks[0], 0);
      const chiScore = calculateSubtitleScore(tracks[1], 1);
      expect(chiScore).toBeGreaterThan(engScore);

      const best = resolveDefaultSubtitleTrack(tracks);
      expect(best).not.toBeNull();
      expect(best?.index).toBe(1);
      expect(best?.language).toBe('chi');
      expect(resolveDefaultSubtitleIndex(tracks)).toBe(1);
    });

    it('prefers Bilingual Chinese subtitle over standard Chinese subtitle', () => {
      const tracks: SubtitleTrackOption[] = [
        { index: 0, title: '中文简体', language: 'chi' },
        { index: 1, title: '中英双语特效', language: 'chi' },
        { index: 2, title: 'English', language: 'eng' },
      ];

      const best = resolveDefaultSubtitleTrack(tracks);
      expect(best?.index).toBe(1);
    });

    it('prefers Chinese track with isDefault flag when multiple Chinese tracks exist', () => {
      const tracks: SubtitleTrackOption[] = [
        { index: 0, title: '简体中文 (机翻)', language: 'chi', isDefault: false },
        { index: 1, title: '简体中文 (精校)', language: 'chi', isDefault: true },
      ];

      const best = resolveDefaultSubtitleTrack(tracks);
      expect(best?.index).toBe(1);
    });

    it('falls back to default non-Chinese track if no Chinese tracks exist', () => {
      const tracks: SubtitleTrackOption[] = [
        { index: 0, title: 'English', language: 'eng', isDefault: false },
        { index: 1, title: 'Spanish [Default]', language: 'spa', isDefault: true },
        { index: 2, title: 'French', language: 'fre', isDefault: false },
      ];

      const best = resolveDefaultSubtitleTrack(tracks);
      expect(best?.index).toBe(1);
    });

    it('falls back to first track (index 0) if no Chinese tracks and no default flag exist', () => {
      const tracks: SubtitleTrackOption[] = [
        { index: 0, title: 'English', language: 'eng' },
        { index: 1, title: 'Japanese', language: 'jpn' },
      ];

      const best = resolveDefaultSubtitleTrack(tracks);
      expect(best?.index).toBe(0);
    });

    it('respects autoLoadSubtitles=false by returning null / -1', () => {
      const tracks: SubtitleTrackOption[] = [
        { index: 0, title: 'Chinese Simplified', language: 'chi', isDefault: true },
      ];

      expect(resolveDefaultSubtitleTrack(tracks, { autoLoadSubtitles: false })).toBeNull();
      expect(resolveDefaultSubtitleIndex(tracks, { autoLoadSubtitles: false })).toBe(-1);
    });
  });

  describe('Extracting Subtitles from Media Items', () => {
    it('extracts subtitle tracks from Jellyfin item MediaStreams with sequential 0-based indices', () => {
      const mockJellyfinItem: JellyfinItem = {
        Id: 'jf_movie_1',
        Name: '测试大片',
        Type: 'Movie',
        MediaStreams: [
          { Type: 'Video', Index: 0 },
          { Type: 'Audio', Index: 1 },
          {
            Type: 'Subtitle',
            Index: 2,
            DisplayTitle: '中文 (简中)',
            Language: 'chi',
            IsDefault: true,
          },
          {
            Type: 'Subtitle',
            Index: 3,
            DisplayTitle: 'English',
            Language: 'eng',
            IsDefault: false,
          },
        ],
      };

      const extracted = extractSubtitlesFromMediaItem(mockJellyfinItem);
      expect(extracted).toHaveLength(2);
      expect(extracted[0]).toEqual({
        index: 0,
        title: '中文 (简中)',
        language: 'chi',
        isDefault: true,
        isForced: false,
        streamIndex: 2,
      });
      expect(extracted[1]).toEqual({
        index: 1,
        title: 'English',
        language: 'eng',
        isDefault: false,
        isForced: false,
        streamIndex: 3,
      });

      // Default selection should correctly pick track 0 (Chinese)
      expect(resolveDefaultSubtitleIndex(extracted)).toBe(0);
    });

    it('extracts subtitle tracks from UnifiedMediaItem streamInfo', () => {
      const mockUnifiedItem: UnifiedMediaItem = {
        id: 'webdav_ep_1',
        sourceType: 'webdav',
        sourceId: 'src_dav',
        title: '第01集.mp4',
        type: 'episode',
        streamInfo: {
          url: 'http://localhost/ep1.mp4',
          isDirect: true,
          subtitles: [
            {
              index: 0,
              title: '中英双语',
              language: 'chi',
              format: 'srt',
              isDefault: true,
            } as any,
          ],
        },
      };

      const extracted = extractSubtitlesFromMediaItem(mockUnifiedItem);
      expect(extracted).toHaveLength(1);
      expect(extracted[0].title).toBe('中英双语');
      expect(extracted[0].isDefault).toBe(true);
      expect(resolveDefaultSubtitleIndex(extracted)).toBe(0);
    });
  });

  describe('Merging Dynamic Player Engine Tracks', () => {
    it('enriches detected textTracks with metadata from existing item subtitles', () => {
      const existing: SubtitleTrackOption[] = [
        { index: 0, title: '官方简体中文', language: 'chi', isDefault: true },
        { index: 1, title: 'English SDH', language: 'eng', isDefault: false },
      ];

      const detected = [
        { index: 0, language: 'chi', selected: false },
        { index: 1, language: 'eng', selected: false },
      ];

      const merged = mergeTextTracks(detected, existing);
      expect(merged).toHaveLength(2);
      expect(merged[0].title).toBe('官方简体中文');
      expect(merged[0].isDefault).toBe(true);
      expect(merged[1].title).toBe('English SDH');
    });

    it('handles direct files without prior metadata by assigning clean titles', () => {
      const detected = [
        { index: 0, language: 'chi', selected: false },
        { index: 1, language: 'eng', selected: false },
      ];

      const merged = mergeTextTracks(detected, []);
      expect(merged).toHaveLength(2);
      expect(merged[0].index).toBe(0);
      expect(merged[0].language).toBe('chi');
      expect(resolveDefaultSubtitleIndex(merged)).toBe(0);
    });

    it('preserves external subtitle tracks and nativeIndex when merging', () => {
      const existing: SubtitleTrackOption[] = [
        { index: 0, title: 'English', language: 'eng', isDefault: false, streamIndex: 2 },
        {
          index: 1,
          title: '简体中文 (外挂)',
          language: 'chi',
          isDefault: true,
          isExternal: true,
          streamIndex: 3,
          codec: 'srt',
        },
      ];
      const detected = [{ index: 0, language: 'eng', selected: false }];

      const merged = mergeTextTracks(detected, existing);
      expect(merged).toHaveLength(2);
      expect(merged[0].nativeIndex).toBe(0);
      expect(merged[0].streamIndex).toBe(2);
      expect(merged[1].title).toBe('简体中文 (外挂)');
      expect(merged[1].nativeIndex).toBeUndefined();
      expect(merged[1].isExternal).toBe(true);
      expect(merged[1].streamIndex).toBe(3);
    });
  });

  describe('Subtitle Settings Storage and Zustand Store', () => {
    it('manages subtitle preferences with persistence', () => {
      SubtitleSettingsStorageService.saveSettings({
        autoLoadSubtitles: false,
        preferChinese: false,
        preferBilingual: false,
      });

      const restored = SubtitleSettingsStorageService.getSettings();
      expect(restored.autoLoadSubtitles).toBe(false);
      expect(restored.preferChinese).toBe(false);
      expect(restored.preferBilingual).toBe(false);

      // Restore default
      useSubtitleSettingsStore.getState().setAutoLoadSubtitles(true);
      useSubtitleSettingsStore.getState().setPreferChinese(true);
      useSubtitleSettingsStore.getState().setPreferBilingual(true);

      const after = SubtitleSettingsStorageService.getSettings();
      expect(after.autoLoadSubtitles).toBe(true);
      expect(after.preferChinese).toBe(true);
      expect(after.preferBilingual).toBe(true);
    });

    it('manages subtitle appearance customizer settings (font size, bottom padding, opacity, follow video)', () => {
      const store = useSubtitleSettingsStore.getState();

      // Test font size
      store.setFontSize(22);
      expect(useSubtitleSettingsStore.getState().fontSize).toBe(22);
      expect(SubtitleSettingsStorageService.getSettings().fontSize).toBe(22);

      // Test bottom padding
      store.setBottomPadding(44);
      expect(useSubtitleSettingsStore.getState().bottomPadding).toBe(44);
      expect(SubtitleSettingsStorageService.getSettings().bottomPadding).toBe(44);

      // Test opacity (including 0.55) and background style
      store.setOpacity(0.55);
      expect(useSubtitleSettingsStore.getState().opacity).toBe(0.55);
      expect(SubtitleSettingsStorageService.getSettings().opacity).toBe(0.55);

      expect(DEFAULT_SUBTITLE_SETTINGS.backgroundStyle).toBe('none');
      expect(resolveSubtitleBackgroundColor('none')).toBe('transparent');
      expect(resolveSubtitleBackgroundColor('subtle')).toBe('rgba(0, 0, 0, 0.22)');
      expect(resolveSubtitleBackgroundColor('translucent')).toBe('rgba(0, 0, 0, 0.45)');

      store.setBackgroundStyle('subtle');
      expect(useSubtitleSettingsStore.getState().backgroundStyle).toBe('subtle');
      expect(SubtitleSettingsStorageService.getSettings().backgroundStyle).toBe('subtle');

      // Test subtitles follow video
      store.setSubtitlesFollowVideo(false);
      expect(useSubtitleSettingsStore.getState().subtitlesFollowVideo).toBe(false);
      expect(SubtitleSettingsStorageService.getSettings().subtitlesFollowVideo).toBe(false);

      // Test reset appearance
      store.resetAppearance();
      const resetState = useSubtitleSettingsStore.getState();
      expect(resetState.fontSize).toBe(18);
      expect(resetState.bottomPadding).toBe(24);
      expect(resetState.opacity).toBe(1.0);
      expect(resetState.backgroundStyle).toBe('none');
      expect(resetState.subtitlesFollowVideo).toBe(true);
    });
  });
});
