import { JellyfinItem, JellyfinTrickplayInfo } from '../api/jellyfin-client';
import { ChapterOption, findCurrentChapter, formatChapterTime } from './chapter-helper';

export interface TrickplaySpriteCrop {
  sheetUrl: string;
  previewWidth: number;
  previewHeight: number;
  spriteSheetWidth: number;
  spriteSheetHeight: number;
  offsetX: number;
  offsetY: number;
  tileIndex: number;
  sheetIndex: number;
  col: number;
  row: number;
}

export type ScrubPreviewMode = 'trickplay' | 'chapter' | 'backdrop' | 'time-only';

export interface ScrubPreviewResult {
  mode: ScrubPreviewMode;
  formattedTime: string;
  chapterName?: string;
  imageUrl?: string;
  trickplayCrop?: TrickplaySpriteCrop;
}

/**
 * Pick the most suitable Trickplay resolution metadata (preferring ~320px width for crisp fast previews).
 */
export function resolveBestTrickplayEntry(
  item?: JellyfinItem | null,
  mediaSourceId?: string
): { widthKey: number; info: JellyfinTrickplayInfo; mediaSourceId: string } | null {
  if (!item?.Trickplay) return null;

  const sourceKeys = Object.keys(item.Trickplay);
  if (sourceKeys.length === 0) return null;

  const targetSourceId =
    mediaSourceId && item.Trickplay[mediaSourceId] ? mediaSourceId : sourceKeys[0];
  const resMap = item.Trickplay[targetSourceId];
  if (!resMap) return null;

  const widthEntries = Object.entries(resMap)
    .map(([wStr, info]) => ({ width: parseInt(wStr, 10) || info.Width, info }))
    .filter((e) => e.info && e.info.Width > 0 && e.info.Height > 0 && e.info.Interval > 0);

  if (widthEntries.length === 0) return null;

  // Prefer width closest to 320px
  widthEntries.sort((a, b) => Math.abs(a.width - 320) - Math.abs(b.width - 320));
  const best = widthEntries[0];

  return {
    widthKey: best.width,
    info: best.info,
    mediaSourceId: targetSourceId,
  };
}

/**
 * Compute sprite sheet URL and crop offsets for a given timestamp using Jellyfin Trickplay spec.
 */
export function calculateTrickplayFrame(params: {
  info: JellyfinTrickplayInfo;
  widthKey: number;
  timeSeconds: number;
  baseUrl: string;
  itemId: string;
  mediaSourceId: string;
  accessToken?: string;
  previewWidth?: number;
}): TrickplaySpriteCrop {
  const {
    info,
    widthKey,
    timeSeconds,
    baseUrl,
    itemId,
    mediaSourceId,
    accessToken,
    previewWidth = 148,
  } = params;

  const tileW = Math.max(1, info.TileWidth || 10);
  const tileH = Math.max(1, info.TileHeight || 10);
  const tilesPerSheet = tileW * tileH;
  const maxTileIdx = Math.max(0, (info.ThumbnailCount || 1) - 1);

  const safeTimeMs = Math.max(0, timeSeconds * 1000);
  const rawTileIdx = Math.floor(safeTimeMs / Math.max(1, info.Interval));
  const tileIndex = Math.max(0, Math.min(maxTileIdx, rawTileIdx));

  const sheetIndex = Math.floor(tileIndex / tilesPerSheet);
  const indexInSheet = tileIndex % tilesPerSheet;
  const col = indexInSheet % tileW;
  const row = Math.floor(indexInSheet / tileW);

  const aspect = info.Height > 0 && info.Width > 0 ? info.Height / info.Width : 9 / 16;
  const previewHeight = Math.round(previewWidth * aspect);

  const spriteSheetWidth = previewWidth * tileW;
  const spriteSheetHeight = previewHeight * tileH;
  const offsetX = -(col * previewWidth);
  const offsetY = -(row * previewHeight);

  const cleanBase = baseUrl.replace(/\/+$/, '');
  const qs = new URLSearchParams();
  if (mediaSourceId) qs.set('mediaSourceId', mediaSourceId);
  if (accessToken) qs.set('api_key', accessToken);
  const qsStr = qs.toString();

  const sheetUrl = `${cleanBase}/Videos/${itemId}/Trickplay/${widthKey}/${sheetIndex}.jpg${qsStr ? `?${qsStr}` : ''}`;

  return {
    sheetUrl,
    previewWidth,
    previewHeight,
    spriteSheetWidth,
    spriteSheetHeight,
    offsetX,
    offsetY,
    tileIndex,
    sheetIndex,
    col,
    row,
  };
}

/**
 * Resolve scrub preview metadata using multi-tier fallback:
 * 1. Jellyfin Trickplay sprite sheet crop
 * 2. Active Chapter frame thumbnail
 * 3. Item Backdrop / Thumb artwork
 * 4. Time-only & active chapter badge
 */
export function resolveScrubPreview(params: {
  item?: JellyfinItem | null;
  mediaSourceId?: string;
  chapters?: ChapterOption[];
  timeSeconds: number;
  baseUrl?: string;
  accessToken?: string;
}): ScrubPreviewResult {
  const { item, mediaSourceId, chapters = [], timeSeconds, baseUrl, accessToken } = params;
  const formattedTime = formatChapterTime(Math.max(0, timeSeconds));
  const activeChapter = findCurrentChapter(chapters, Math.max(0, timeSeconds));
  const chapterName = activeChapter?.name;

  if (item && baseUrl) {
    // 1. Trickplay sprite sheet
    const trickplayEntry = resolveBestTrickplayEntry(item, mediaSourceId);
    if (trickplayEntry) {
      const crop = calculateTrickplayFrame({
        info: trickplayEntry.info,
        widthKey: trickplayEntry.widthKey,
        timeSeconds,
        baseUrl,
        itemId: item.Id,
        mediaSourceId: trickplayEntry.mediaSourceId,
        accessToken,
      });
      return {
        mode: 'trickplay',
        formattedTime,
        chapterName,
        trickplayCrop: crop,
      };
    }

    // 2. Chapter image fallback
    if (activeChapter && activeChapter.imageTag) {
      const cleanBase = baseUrl.replace(/\/+$/, '');
      const qs = new URLSearchParams({
        maxHeight: '220',
        quality: '85',
        tag: activeChapter.imageTag,
      });
      if (accessToken) qs.set('api_key', accessToken);
      return {
        mode: 'chapter',
        formattedTime,
        chapterName,
        imageUrl: `${cleanBase}/Items/${item.Id}/Images/Chapter/${activeChapter.index}?${qs.toString()}`,
      };
    }

    // 3. Backdrop / Thumb fallback
    if (item.BackdropImageTags?.length || item.ImageTags?.Thumb || item.ImageTags?.Primary) {
      const cleanBase = baseUrl.replace(/\/+$/, '');
      const imgType = item.BackdropImageTags?.length
        ? 'Backdrop'
        : item.ImageTags?.Thumb
        ? 'Thumb'
        : 'Primary';
      const qs = new URLSearchParams({ maxHeight: '220', quality: '85' });
      if (accessToken) qs.set('api_key', accessToken);
      return {
        mode: 'backdrop',
        formattedTime,
        chapterName,
        imageUrl: `${cleanBase}/Items/${item.Id}/Images/${imgType}?${qs.toString()}`,
      };
    }
  }

  return {
    mode: 'time-only',
    formattedTime,
    chapterName,
  };
}
