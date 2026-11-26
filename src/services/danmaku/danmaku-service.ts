import { create } from 'zustand';
import { storageService } from '../storage/storage-service';
import {
  DanmakuComment,
  DanmakuMode,
  DanmakuSettings,
  DanmakuDisplayArea,
} from './danmaku-types';

export const DANMAKU_API_BASE_URL = 'https://dm.wodenas.xin/xiatianembydmwc';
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

function colorNumberToHex(colorNum: number): string {
  if (isNaN(colorNum) || colorNum < 0) return '#FFFFFF';
  return `#${colorNum.toString(16).padStart(6, '0').toUpperCase()}`;
}

function mapDanmakuMode(modeNum: number): DanmakuMode {
  if (modeNum === 4) return 'bottom';
  if (modeNum === 5) return 'top';
  return 'scroll';
}

/**
 * Parses Dandanplay / LogVar comment array:
 * - { cid, p: "time,mode,color,uid", m: "text" }
 * - or generic { id, time, text, color, mode }
 */
export function parseDandanplayComments(comments: unknown[]): DanmakuComment[] {
  if (!Array.isArray(comments) || comments.length === 0) return [];
  const result: DanmakuComment[] = [];

  for (let idx = 0; idx < comments.length; idx++) {
    const raw = comments[idx] as Record<string, unknown> | null;
    if (!raw || typeof raw !== 'object') continue;

    if (typeof raw.p === 'string') {
      const text = String(raw.m ?? raw.text ?? raw.content ?? '').trim();
      if (!text) continue;
      const parts = raw.p.split(',');
      const time = parseFloat(parts[0]) || 0;
      const modeNum = parseInt(parts[1], 10) || 1;
      const colorNum = parseInt(parts[2], 10);
      result.push({
        id: raw.cid !== undefined ? String(raw.cid) : `ddp_${idx}_${Math.round(time * 100)}`,
        time,
        text,
        mode: mapDanmakuMode(modeNum),
        color: colorNumberToHex(colorNum),
      });
    } else {
      const text = String(raw.text ?? raw.content ?? raw.m ?? '').trim();
      if (!text) continue;
      const time =
        typeof raw.time === 'number' ? raw.time : parseFloat(String(raw.time ?? '0')) || 0;
      const mode: DanmakuMode =
        raw.mode === 'top' || raw.mode === 'bottom' ? raw.mode : 'scroll';
      result.push({
        id: raw.id !== undefined ? String(raw.id) : `json_${idx}_${Math.round(time * 100)}`,
        time,
        text,
        mode,
        color: raw.color ? String(raw.color) : '#FFFFFF',
      });
    }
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
    return parseDandanplayComments(list);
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
  timeOffset = 0,
  maxCount = 60
): DanmakuComment[] {
  if (!comments || !comments.length) return [];
  const effectiveTime = currentTime + timeOffset;
  const visible: DanmakuComment[] = [];
  for (let i = 0; i < comments.length; i++) {
    const c = comments[i];
    if (blockTopBottom && (c.mode === 'top' || c.mode === 'bottom')) continue;
    const elapsed = effectiveTime - c.time;
    if (elapsed >= 0 && elapsed <= durationWindowSeconds) {
      visible.push(c);
      if (visible.length >= maxCount) break;
    }
  }
  return visible;
}

export interface DanmakuMatchParams {
  title?: string;
  seriesName?: string;
  seasonNumber?: number;
  episodeNumber?: number;
  path?: string;
}

/**
 * Builds a fileName string for /api/v2/match from media metadata or file path
 */
export function buildDanmakuMatchFileName(params: DanmakuMatchParams): string {
  const { title, seriesName, seasonNumber, episodeNumber, path } = params;

  if (seriesName && episodeNumber !== undefined) {
    const s = String(seasonNumber ?? 1).padStart(2, '0');
    const e = String(episodeNumber).padStart(2, '0');
    return `${seriesName.trim()} S${s}E${e}`;
  }

  if (path) {
    const base = path.split(/[\\/]/).pop()?.trim();
    if (base) return base;
  }

  return (title || seriesName || '').trim();
}

async function fetchJsonWithTimeout<T>(
  url: string,
  init: RequestInit,
  timeoutMs = 25000,
  externalSignal?: AbortSignal
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onExternalAbort = () => controller.abort();
  externalSignal?.addEventListener('abort', onExternalAbort);

  try {
    const resp = await fetch(url, {
      ...init,
      signal: controller.signal,
    });
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status}`);
    }
    return (await resp.json()) as T;
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}

interface MatchApiResponse {
  isMatched?: boolean;
  matches?: {
    episodeId?: number | string;
    animeTitle?: string;
    episodeTitle?: string;
  }[];
}

interface SearchEpisodesApiResponse {
  animes?: {
    animeId?: number | string;
    animeTitle?: string;
    episodes?: {
      episodeId?: number | string;
      episodeTitle?: string;
    }[];
  }[];
}

interface CommentApiResponse {
  comments?: unknown[];
}

/**
 * Fetches real danmaku comments from the configured LogVar / Dandanplay v2 API.
 * 1. POST /api/v2/match with fileName
 * 2. Fallback GET /api/v2/search/episodes if match returns empty
 * 3. GET /api/v2/comment/{episodeId}?format=json
 */
export async function fetchOnlineDanmaku(
  params: DanmakuMatchParams,
  options?: {
    baseUrl?: string;
    signal?: AbortSignal;
    timeoutMs?: number;
  }
): Promise<DanmakuComment[]> {
  const baseUrl = (options?.baseUrl || DANMAKU_API_BASE_URL).replace(/\/+$/, '');
  const timeoutMs = options?.timeoutMs ?? 25000;
  const signal = options?.signal;
  const fileName = buildDanmakuMatchFileName(params);
  if (!fileName) return [];

  let episodeId: string | number | undefined;

  try {
    const matchRes = await fetchJsonWithTimeout<MatchApiResponse>(
      `${baseUrl}/api/v2/match`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileName }),
      },
      timeoutMs,
      signal
    );
    if (matchRes?.isMatched && Array.isArray(matchRes.matches) && matchRes.matches.length > 0) {
      episodeId = matchRes.matches[0]?.episodeId;
    }
  } catch {
    if (signal?.aborted) return [];
  }

  if (episodeId === undefined) {
    const keyword = (params.seriesName || params.title || '').trim();
    if (keyword) {
      try {
        const query = new URLSearchParams({ anime: keyword });
        if (params.episodeNumber !== undefined) {
          query.set('episode', String(params.episodeNumber));
        }
        const searchRes = await fetchJsonWithTimeout<SearchEpisodesApiResponse>(
          `${baseUrl}/api/v2/search/episodes?${query.toString()}`,
          { method: 'GET' },
          timeoutMs,
          signal
        );
        const firstAnime = searchRes?.animes?.[0];
        if (firstAnime?.episodes && firstAnime.episodes.length > 0) {
          if (params.episodeNumber !== undefined) {
            const idx = Math.max(0, params.episodeNumber - 1);
            episodeId =
              firstAnime.episodes[idx]?.episodeId ?? firstAnime.episodes[0]?.episodeId;
          } else {
            episodeId = firstAnime.episodes[0]?.episodeId;
          }
        }
      } catch {
        if (signal?.aborted) return [];
      }
    }
  }

  if (episodeId === undefined || episodeId === null) {
    return [];
  }

  try {
    const commentRes = await fetchJsonWithTimeout<CommentApiResponse>(
      `${baseUrl}/api/v2/comment/${encodeURIComponent(String(episodeId))}?format=json`,
      { method: 'GET' },
      timeoutMs,
      signal
    );
    return parseDandanplayComments(commentRes?.comments || []);
  } catch {
    return [];
  }
}

