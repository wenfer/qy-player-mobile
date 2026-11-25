import { AudioTrackOption } from './audio-helper';
import { SubtitleTrackOption, resolveDefaultSubtitleIndex } from './subtitle-helper';
import { SeriesTrackPreference } from '../storage/track-memory-store';
import { AudioLanguagePreference } from '../storage/audio-settings';
import { SubtitleSettings } from '../storage/subtitle-settings';

/**
 * 语言与标题关键词模糊比对助手
 */
export function isLanguageMatch(
  candidateLang?: string,
  candidateTitle?: string,
  targetLang?: string
): boolean {
  if (!targetLang || targetLang === 'auto') return false;

  const lang = (candidateLang || '').toLowerCase().trim();
  const title = (candidateTitle || '').toLowerCase().trim();
  const target = targetLang.toLowerCase().trim();

  if (target === 'chi' || target === 'zho' || target === 'zh') {
    if (['chi', 'zho', 'zh', 'cmn', 'yue', 'mandarin', 'cantonese'].includes(lang)) {
      return true;
    }
    return (
      title.includes('国语') ||
      title.includes('普通话') ||
      title.includes('中文') ||
      title.includes('华语') ||
      title.includes('粤语') ||
      title.includes('中字') ||
      title.includes('台配') ||
      title.includes('mandarin') ||
      title.includes('cantonese') ||
      title.includes('chinese')
    );
  }

  if (target === 'eng' || target === 'en') {
    if (['eng', 'en', 'english'].includes(lang)) return true;
    return title.includes('英语') || title.includes('英文') || title.includes('english');
  }

  if (target === 'jpn' || target === 'ja') {
    if (['jpn', 'ja', 'japanese'].includes(lang)) return true;
    return (
      title.includes('日语') ||
      title.includes('日文') ||
      title.includes('japanese') ||
      title.includes('日配') ||
      title.includes('原声')
    );
  }

  if (target === 'kor' || target === 'ko') {
    if (['kor', 'ko', 'korean'].includes(lang)) return true;
    return title.includes('韩语') || title.includes('韩文') || title.includes('korean');
  }

  return lang === target || title.includes(target);
}

/**
 * 智能音频轨道匹配决策引擎
 * 匹配优先级：
 * 1. 剧集级记忆完全匹配 (相同语言代码 + 相似标题)
 * 2. 剧集级记忆语言匹配 (相同语言代码)
 * 3. 全局音轨语言偏好匹配 (如优先中文 / 日语原声)
 * 4. 视频源原生默认音轨 (isDefault === true)
 * 5. 首个可用音轨 (tracks[0])
 */
export function resolveSmartAudioTrack(
  tracks: AudioTrackOption[],
  params: {
    seriesPref?: SeriesTrackPreference;
    globalPref?: AudioLanguagePreference;
  }
): number {
  if (!tracks || tracks.length === 0) return -1;

  const { seriesPref, globalPref } = params;

  // 1. Check Series-level Memory
  if (seriesPref?.audioLanguage || seriesPref?.audioTitle) {
    const memoryLang = seriesPref.audioLanguage;
    const memoryTitle = seriesPref.audioTitle?.toLowerCase();

    // 1a. Language match AND title keyword match
    if (memoryLang && memoryTitle) {
      const exactMatch = tracks.find(
        (t) =>
          (t.language?.toLowerCase() === memoryLang ||
            isLanguageMatch(t.language, t.title, memoryLang)) &&
          t.title.toLowerCase().includes(memoryTitle)
      );
      if (exactMatch) return exactMatch.index;
    }

    // 1b. Language code match
    if (memoryLang) {
      const langMatch = tracks.find((t) =>
        isLanguageMatch(t.language, t.title, memoryLang)
      );
      if (langMatch) return langMatch.index;
    }

    // 1c. Title keyword match
    if (memoryTitle) {
      const titleMatch = tracks.find((t) =>
        t.title.toLowerCase().includes(memoryTitle)
      );
      if (titleMatch) return titleMatch.index;
    }
  }

  // 2. Check Global Audio Language Preference
  if (globalPref && globalPref !== 'auto') {
    const globalMatch = tracks.find((t) =>
      isLanguageMatch(t.language, t.title, globalPref)
    );
    if (globalMatch) return globalMatch.index;
  }

  // 3. Native Default Track
  const defaultTrack = tracks.find((t) => t.isDefault);
  if (defaultTrack) return defaultTrack.index;

  // 4. Fallback to first available track
  return tracks[0].index;
}

/**
 * 智能字幕轨道匹配决策引擎
 * 匹配优先级：
 * 1. 剧集记忆已禁用字幕 -> 直接返回 -1 (关闭字幕)
 * 2. 剧集记忆语言与标题匹配 (如优先双语或特定简繁)
 * 3. 回退至标准字幕选择规则 (resolveDefaultSubtitleIndex)
 */
export function resolveSmartSubtitleTrack(
  tracks: SubtitleTrackOption[],
  params: {
    seriesPref?: SeriesTrackPreference;
    subtitleSettings: Partial<SubtitleSettings>;
  }
): number {
  if (!tracks || tracks.length === 0) return -1;

  const { seriesPref, subtitleSettings } = params;

  // 1. If user previously disabled subtitles for this series, respect it
  if (seriesPref?.subtitleIsDisabled) {
    return -1;
  }

  // 2. Check Series-level Subtitle Memory
  if (seriesPref?.subtitleLanguage || seriesPref?.subtitleTitle) {
    const memoryLang = seriesPref.subtitleLanguage;
    const memoryTitle = seriesPref.subtitleTitle?.toLowerCase();

    // 2a. Match language and title keyword (e.g. 简, 繁, 双语)
    if (memoryLang && memoryTitle) {
      const matchBoth = tracks.find(
        (t) =>
          (t.language?.toLowerCase() === memoryLang ||
            isLanguageMatch(t.language, t.title, memoryLang)) &&
          t.title.toLowerCase().includes(memoryTitle)
      );
      if (matchBoth) return matchBoth.index;
    }

    // 2b. Match by language code
    if (memoryLang) {
      const matchLang = tracks.find((t) =>
        isLanguageMatch(t.language, t.title, memoryLang)
      );
      if (matchLang) return matchLang.index;
    }
  }

  // 3. Fallback to standard subtitle resolver
  return resolveDefaultSubtitleIndex(tracks, subtitleSettings);
}
