import { create } from 'zustand';
import { storageService } from '../storage/storage-service';
import {
  DanmakuComment,
  DanmakuMode,
  DanmakuSettings,
  DanmakuDisplayArea,
} from './danmaku-types';

const DANMAKU_SETTINGS_KEY = 'danmaku_settings';

export const DEFAULT_DANMAKU_SETTINGS: DanmakuSettings = {
  enabled: true,
  opacity: 0.85,
  fontSize: 15,
  speed: 6,
  displayArea: '1/2',
  blockTopBottom: false,
  timeOffset: 0,
};

export class DanmakuStorageService {
  static getSettings(): DanmakuSettings {
    const raw = storageService.preferences.getString(DANMAKU_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_DANMAKU_SETTINGS };
    try {
      const parsed = JSON.parse(raw);
      return {
        ...DEFAULT_DANMAKU_SETTINGS,
        ...parsed,
      };
    } catch {
      return { ...DEFAULT_DANMAKU_SETTINGS };
    }
  }

  static saveSettings(settings: DanmakuSettings): void {
    storageService.preferences.setString(DANMAKU_SETTINGS_KEY, JSON.stringify(settings));
  }
}

export interface DanmakuSettingsStore extends DanmakuSettings {
  setEnabled: (enabled: boolean) => void;
  setOpacity: (opacity: number) => void;
  setFontSize: (size: number) => void;
  setSpeed: (speed: number) => void;
  setDisplayArea: (area: DanmakuDisplayArea) => void;
  setBlockTopBottom: (block: boolean) => void;
  setTimeOffset: (offset: number) => void;
  adjustTimeOffset: (delta: number) => void;
}

export const useDanmakuSettingsStore = create<DanmakuSettingsStore>((set, get) => {
  const initial = DanmakuStorageService.getSettings();

  return {
    ...initial,

    setEnabled: (enabled: boolean) => {
      const updated = { ...get(), enabled };
      set({ enabled });
      DanmakuStorageService.saveSettings(updated);
    },

    setOpacity: (opacity: number) => {
      const updated = { ...get(), opacity };
      set({ opacity });
      DanmakuStorageService.saveSettings(updated);
    },

    setFontSize: (fontSize: number) => {
      const updated = { ...get(), fontSize };
      set({ fontSize });
      DanmakuStorageService.saveSettings(updated);
    },

    setSpeed: (speed: number) => {
      const updated = { ...get(), speed };
      set({ speed });
      DanmakuStorageService.saveSettings(updated);
    },

    setDisplayArea: (displayArea: DanmakuDisplayArea) => {
      const updated = { ...get(), displayArea };
      set({ displayArea });
      DanmakuStorageService.saveSettings(updated);
    },

    setBlockTopBottom: (blockTopBottom: boolean) => {
      const updated = { ...get(), blockTopBottom };
      set({ blockTopBottom });
      DanmakuStorageService.saveSettings(updated);
    },

    setTimeOffset: (timeOffset: number) => {
      const clamped = Math.max(-30, Math.min(30, Math.round(timeOffset * 10) / 10));
      const updated = { ...get(), timeOffset: clamped };
      set({ timeOffset: clamped });
      DanmakuStorageService.saveSettings(updated);
    },

    adjustTimeOffset: (delta: number) => {
      const current = get().timeOffset || 0;
      const next = Math.max(-30, Math.min(30, Math.round((current + delta) * 10) / 10));
      const updated = { ...get(), timeOffset: next };
      set({ timeOffset: next });
      DanmakuStorageService.saveSettings(updated);
    },
  };
});

/**
 * Parses XML formatted bullet comments (Bilibili / Dandanplay format)
 * Example element: <d p="12.345,1,25,16777215,1600000000,0,user,0">弹幕文本</d>
 */
export function parseDanmakuXml(xml: string): DanmakuComment[] {
  if (!xml || typeof xml !== 'string') return [];
  const result: DanmakuComment[] = [];
  const regex = /<d\s+p="([^"]+)">([^<]*)<\/d>/gi;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = regex.exec(xml)) !== null) {
    const pStr = match[1];
    const text = match[2]?.trim();
    if (!text) continue;

    const parts = pStr.split(',');
    const time = parseFloat(parts[0]) || 0;
    const modeNum = parseInt(parts[1], 10) || 1;
    let mode: DanmakuMode = 'scroll';
    if (modeNum === 4) mode = 'bottom';
    else if (modeNum === 5) mode = 'top';

    const colorNum = parseInt(parts[3], 10);
    const color =
      !isNaN(colorNum) && colorNum >= 0
        ? `#${colorNum.toString(16).padStart(6, '0').toUpperCase()}`
        : '#FFFFFF';

    result.push({
      id: `danmaku_${idx++}_${Math.round(time * 100)}`,
      time,
      text,
      mode,
      color,
    });
  }

  return result.sort((a, b) => a.time - b.time);
}

/**
 * Parses JSON formatted comments array
 */
export function parseDanmakuJson(jsonString: string): DanmakuComment[] {
  if (!jsonString || typeof jsonString !== 'string') return [];
  try {
    const data = JSON.parse(jsonString);
    const list = Array.isArray(data) ? data : data.comments || data.danmakus || [];
    return list
      .map((item: any, idx: number): DanmakuComment => ({
        id: item.id ? String(item.id) : `json_${idx}_${item.time}`,
        time: typeof item.time === 'number' ? item.time : parseFloat(item.time) || 0,
        text: String(item.text || item.content || '').trim(),
        color: item.color ? String(item.color) : '#FFFFFF',
        mode: (item.mode === 'top' || item.mode === 'bottom') ? item.mode : 'scroll',
        size: item.size,
      }))
      .filter((c: DanmakuComment) => Boolean(c.text))
      .sort((a: DanmakuComment, b: DanmakuComment) => a.time - b.time);
  } catch {
    return [];
  }
}

/**
 * Filter active bullet comments within the current time window
 */
export function filterVisibleDanmaku(
  comments: DanmakuComment[],
  currentTime: number,
  durationWindowSeconds = 6,
  blockTopBottom = false,
  timeOffset = 0
): DanmakuComment[] {
  if (!comments || !comments.length) return [];
  const effectiveTime = currentTime + timeOffset;
  return comments.filter((c) => {
    if (blockTopBottom && (c.mode === 'top' || c.mode === 'bottom')) return false;
    const elapsed = effectiveTime - c.time;
    return elapsed >= 0 && elapsed <= durationWindowSeconds;
  });
}

/**
 * Generate preview/sample danmaku comments for media items
 */
export function generateSampleDanmaku(title: string, durationSeconds = 300): DanmakuComment[] {
  const templates: { offset: number; text: string; color: string; mode?: DanmakuMode }[] = [
    { offset: 3, text: '第一！打卡~', color: '#FFFFFF' },
    { offset: 6, text: `来看《${title || '精彩视频'}》啦！`, color: '#60A5FA' },
    { offset: 12, text: '画质好清晰，吹爆', color: '#FFFFFF' },
    { offset: 20, text: '名场面预定！！！', color: '#FBBF24' },
    { offset: 35, text: '前方高能预警！！！', color: '#EF4444', mode: 'top' },
    { offset: 42, text: '哈哈哈哈哈哈哈太真实了', color: '#FFFFFF' },
    { offset: 55, text: '这一段真的封神！', color: '#F472B6' },
    { offset: 70, text: '背景音乐好赞', color: '#34D399' },
    { offset: 88, text: '注意右下角细节', color: '#FFFFFF' },
    { offset: 105, text: '暂停截图当壁纸', color: '#A78BFA' },
    { offset: 130, text: '弹幕护体 弹幕护体 弹幕护体', color: '#F59E0B', mode: 'bottom' },
    { offset: 155, text: '绝了！太帅了！', color: '#FFFFFF' },
    { offset: 180, text: '进度条撑住啊！！', color: '#EF4444' },
    { offset: 210, text: '泪目...', color: '#60A5FA' },
    { offset: 240, text: '全程无尿点', color: '#FFFFFF' },
    { offset: 280, text: '完结撒花~~~', color: '#10B981', mode: 'top' },
  ];

  const results: DanmakuComment[] = [];
  const maxTime = Math.max(durationSeconds, 300);
  let cycle = 0;

  while (cycle * 240 < maxTime) {
    const baseOffset = cycle * 240;
    for (let i = 0; i < templates.length; i++) {
      const t = templates[i];
      const commentTime = baseOffset + t.offset;
      if (commentTime > maxTime) break;
      results.push({
        id: `sample_${cycle}_${i}_${commentTime}`,
        time: commentTime,
        text: t.text,
        color: t.color,
        mode: t.mode || 'scroll',
      });
    }
    cycle++;
    if (cycle > 10) break; // cap sample generation
  }

  return results.sort((a, b) => a.time - b.time);
}

