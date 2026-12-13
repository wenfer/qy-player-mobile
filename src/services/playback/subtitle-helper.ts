import { JellyfinItem } from '../api/jellyfin-client';
import { UnifiedMediaItem } from '../media-source/types';
import {
  DEFAULT_SUBTITLE_SETTINGS,
  SubtitleSettings,
} from '../storage/subtitle-settings';

export interface SubtitleTrackOption {
  index: number;
  title: string;
  language?: string;
  isDefault?: boolean;
  isForced?: boolean;
  streamIndex?: number;
  codec?: string;
  externalUri?: string;
  mimeType?: string;
  nativeIndex?: number;
  isExternal?: boolean;
  externalUrl?: string;
}

const CHINESE_LANG_PREFIXES = [
  'chi',
  'zho',
  'zh',
  'chinese',
  'chs',
  'cht',
  'cmn',
];

const CHINESE_TITLE_KEYWORDS = [
  '中',
  '简',
  '繁',
  '双语',
  '国配',
  '国语',
  '内嵌',
  'chs',
  'cht',
  'chinese',
  'mandarin',
];

const BILINGUAL_KEYWORDS = [
  '双语',
  '中英',
  '简英',
  '繁英',
  'bilingual',
  'dual',
];

const SIMPLIFIED_KEYWORDS = [
  '简',
  '简体',
  'chs',
  'zh-cn',
  'zh-hans',
  'sc',
];

const TRADITIONAL_KEYWORDS = [
  '繁',
  '繁体',
  'cht',
  'zh-tw',
  'zh-hk',
  'zh-hant',
  'tc',
];

/**
 * 判断是否为中文字幕轨 (通过语言代码或轨道标题)
 */
export function isChineseSubtitle(track: { language?: string; title?: string }): boolean {
  const lang = (track.language || '').toLowerCase().trim();
  const title = (track.title || '').toLowerCase().trim();

  // 1. 检查语言代码
  if (lang) {
    if (CHINESE_LANG_PREFIXES.some((prefix) => lang === prefix || lang.startsWith(`${prefix}-`))) {
      return true;
    }
  }

  // 2. 检查标题关键字
  if (title) {
    if (CHINESE_TITLE_KEYWORDS.some((kw) => title.includes(kw))) {
      return true;
    }
  }

  return false;
}

/**
 * 判断是否包含双语字幕特征
 */
export function isBilingualSubtitle(track: { language?: string; title?: string }): boolean {
  const title = (track.title || '').toLowerCase().trim();
  return BILINGUAL_KEYWORDS.some((kw) => title.includes(kw));
}

/**
 * 判断是否为简体中文字幕
 */
export function isSimplifiedChineseSubtitle(track: { language?: string; title?: string }): boolean {
  const lang = (track.language || '').toLowerCase().trim();
  const title = (track.title || '').toLowerCase().trim();

  if (SIMPLIFIED_KEYWORDS.some((kw) => lang.includes(kw) || title.includes(kw))) {
    return true;
  }
  return false;
}

/**
 * 判断是否为繁体中文字幕
 */
export function isTraditionalChineseSubtitle(track: { language?: string; title?: string }): boolean {
  const lang = (track.language || '').toLowerCase().trim();
  const title = (track.title || '').toLowerCase().trim();

  if (TRADITIONAL_KEYWORDS.some((kw) => lang.includes(kw) || title.includes(kw))) {
    return true;
  }
  return false;
}

/**
 * 计算字幕轨道匹配权重分值 (用于自动优选推荐)
 */
export function calculateSubtitleScore(
  track: SubtitleTrackOption,
  index: number,
  settings: SubtitleSettings = DEFAULT_SUBTITLE_SETTINGS
): number {
  if (!settings.autoLoadSubtitles) {
    return 0;
  }

  // 基础分：保证任何可用字幕轨道均有分值，同时优先保留靠前轨道 (index 权重)
  let score = 100 + Math.max(0, 50 - index);

  const isChinese = isChineseSubtitle(track);

  // 中文字幕加权
  if (isChinese && settings.preferChinese) {
    score += 10000;

    // 双语字幕加权
    if (isBilingualSubtitle(track) && settings.preferBilingual) {
      score += 3000;
    }

    // 简体中文字幕加权
    if (isSimplifiedChineseSubtitle(track)) {
      score += 2000;
    } else if (isTraditionalChineseSubtitle(track)) {
      score += 1000;
    }
  }

  // 服务端或容器标记为 Default 字幕
  if (track.isDefault) {
    score += 5000;
  }

  // 强制字幕轨 (Forced)
  if (track.isForced) {
    score += 500;
  }

  return score;
}

/**
 * 解析并推荐默认字幕轨
 */
export function resolveDefaultSubtitleTrack(
  tracks: SubtitleTrackOption[],
  settings?: Partial<SubtitleSettings>
): SubtitleTrackOption | null {
  if (!tracks || tracks.length === 0) {
    return null;
  }

  const mergedSettings: SubtitleSettings = {
    ...DEFAULT_SUBTITLE_SETTINGS,
    ...settings,
  };

  if (!mergedSettings.autoLoadSubtitles) {
    return null;
  }

  let bestTrack: SubtitleTrackOption = tracks[0];
  let highestScore = calculateSubtitleScore(tracks[0], 0, mergedSettings);

  for (let i = 1; i < tracks.length; i++) {
    const score = calculateSubtitleScore(tracks[i], i, mergedSettings);
    if (score > highestScore) {
      highestScore = score;
      bestTrack = tracks[i];
    }
  }

  return bestTrack;
}

/**
 * 解析并返回默认字幕轨 index (若无可推荐字幕则返回 -1)
 */
export function resolveDefaultSubtitleIndex(
  tracks: SubtitleTrackOption[],
  settings?: Partial<SubtitleSettings>
): number {
  const track = resolveDefaultSubtitleTrack(tracks, settings);
  return track ? track.index : -1;
}

/**
 * 从媒体项目元数据中提取规范化字幕列表
 */
export function extractSubtitlesFromMediaItem(
  item: JellyfinItem | UnifiedMediaItem
): SubtitleTrackOption[] {
  if ('MediaStreams' in item && item.MediaStreams) {
    return item.MediaStreams
      .filter((s) => s.Type === 'Subtitle')
      .map((s, idx) => {
        return {
          index: idx,
          title: s.DisplayTitle || s.Language || `字幕轨 #${idx + 1}`,
          language: s.Language,
          isDefault: Boolean(s.IsDefault),
          isForced: Boolean(s.IsForced),
          ...(s.Index !== undefined ? { streamIndex: s.Index } : {}),
          ...(s.Codec ? { codec: s.Codec } : {}),
          ...(s.IsExternal ? { isExternal: true } : {}),
          ...(s.DeliveryUrl ? { externalUrl: s.DeliveryUrl } : {}),
        };
      });
  }

  if ('streamInfo' in item && item.streamInfo?.subtitles) {
    return item.streamInfo.subtitles.map((s, idx) => ({
      index: s.index !== undefined ? s.index : idx,
      title: s.title || s.language || `字幕轨 #${(s.index !== undefined ? s.index : idx) + 1}`,
      language: s.language,
      isDefault: Boolean(s.isDefault),
      isForced: Boolean(s.isForced),
      ...(s.url ? { externalUrl: s.url, isExternal: true } : {}),
    }));
  }

  return [];
}

/**
 * 将播放器引擎动态解析的 textTracks 与服务端元数据智能合并
 */
export function mergeTextTracks(
  detected: { index?: number; title?: string; language?: string; selected?: boolean }[],
  existing: SubtitleTrackOption[]
): SubtitleTrackOption[] {
  if (!detected || detected.length === 0) {
    return existing;
  }

  const matchedExistingIndices = new Set<number>();

  const mergedDetected: SubtitleTrackOption[] = detected.map((track, idx) => {
    const trackIndex = track.index !== undefined ? track.index : idx;
    const matchedExisting = existing.find((e) => {
      if (matchedExistingIndices.has(e.index)) return false;
      if (e.isExternal || e.externalUri) return false;
      if (e.index === trackIndex) return true;
      if (track.language && e.language === track.language) return true;
      return false;
    });

    if (matchedExisting) {
      matchedExistingIndices.add(matchedExisting.index);
    }

    return {
      index: trackIndex,
      nativeIndex: trackIndex,
      title: matchedExisting?.title || track.title || track.language || `字幕轨 #${trackIndex + 1}`,
      language: matchedExisting?.language || track.language,
      isDefault: matchedExisting?.isDefault ?? Boolean(track.selected),
      isForced: matchedExisting?.isForced ?? false,
      ...(matchedExisting?.streamIndex !== undefined ? { streamIndex: matchedExisting.streamIndex } : {}),
      ...(matchedExisting?.codec ? { codec: matchedExisting.codec } : {}),
      ...(matchedExisting?.externalUrl ? { externalUrl: matchedExisting.externalUrl } : {}),
    };
  });

  // 保留未被播放器内封轨道匹配到的外挂/服务端/本地字幕轨，避免丢轨
  let nextIndex = mergedDetected.reduce((max, t) => Math.max(max, t.index), -1) + 1;
  for (const ext of existing) {
    if (matchedExistingIndices.has(ext.index)) continue;
    const conflict = mergedDetected.some((t) => t.index === ext.index);
    const assignedIndex = conflict ? nextIndex++ : ext.index;
    if (!conflict && assignedIndex >= nextIndex) {
      nextIndex = assignedIndex + 1;
    }
    mergedDetected.push({
      ...ext,
      index: assignedIndex,
    });
  }

  return mergedDetected;
}
