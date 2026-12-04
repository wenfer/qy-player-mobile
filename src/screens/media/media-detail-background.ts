import { JellyfinClient, JellyfinItem } from '../../services/api/jellyfin-client';

export type DetailBackgroundClient = Pick<JellyfinClient, 'getImageUrl' | 'getBackdropImageUrl'>;

export interface ResolveDetailBackgroundParams {
  item?: JellyfinItem;
  itemId: string;
  client: DetailBackgroundClient | null;
  isLandscapeViewport: boolean;
  backdropLoadFailed: boolean;
  posterLoadFailed: boolean;
}

export interface ResolveDetailBackgroundResult {
  backdropUrl?: string;
  primaryUrl?: string;
  pageBackgroundUri?: string;
}

export function resolveDetailBackground({
  item,
  itemId,
  client,
  isLandscapeViewport,
  backdropLoadFailed,
  posterLoadFailed,
}: ResolveDetailBackgroundParams): ResolveDetailBackgroundResult {
  if (!client || !item) {
    return {
      backdropUrl: undefined,
      primaryUrl: undefined,
      pageBackgroundUri: undefined,
    };
  }

  const hasOwnBackdrop =
    Array.isArray(item.BackdropImageTags) && item.BackdropImageTags.length > 0;
  const backdropTargetId = hasOwnBackdrop
    ? item.Id
    : item.SeriesId || item.ParentBackdropItemId || item.Id || itemId;
  const backdropFirstTag = hasOwnBackdrop
    ? item.BackdropImageTags?.[0]
    : item.ParentBackdropImageTags?.[0];

  const backdropUrl = !backdropLoadFailed
    ? backdropFirstTag
      ? client.getBackdropImageUrl(backdropTargetId, 0, backdropFirstTag, 1280)
      : client.getImageUrl(backdropTargetId, 'Backdrop', 1280)
    : undefined;

  const posterTargetId =
    item.Type === 'Episode' && item.SeriesId ? item.SeriesId : item.Id || itemId;
  const primaryUrl = !posterLoadFailed
    ? client.getImageUrl(posterTargetId, 'Primary', 960)
    : undefined;

  const pageBackgroundUri = isLandscapeViewport
    ? backdropUrl || primaryUrl
    : primaryUrl || backdropUrl;

  return {
    backdropUrl,
    primaryUrl,
    pageBackgroundUri,
  };
}

export interface ComputeHeroTopPaddingParams {
  topControlReserve: number;
  windowHeight: number;
  isLandscapeViewport: boolean;
  hasBackgroundImage: boolean;
}

export function computeHeroTopPadding({
  topControlReserve,
  windowHeight,
  isLandscapeViewport,
  hasBackgroundImage,
}: ComputeHeroTopPaddingParams): number {
  if (!hasBackgroundImage) {
    return topControlReserve + 16;
  }
  if (isLandscapeViewport) {
    return Math.max(topControlReserve + 28, Math.min(130, Math.round(windowHeight * 0.22)));
  }
  return Math.max(topControlReserve + 96, Math.min(260, Math.round(windowHeight * 0.28)));
}
