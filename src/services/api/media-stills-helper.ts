import { JellyfinClient, JellyfinItem } from './jellyfin-client';

export interface MediaStillImage {
  key: string;
  thumbnailUrl: string;
  fullUrl: string;
}

export function extractItemStills(
  item: JellyfinItem | undefined,
  client: Pick<JellyfinClient, 'getBackdropImageUrl' | 'getScreenshotImageUrl'> | null,
  failedUrls?: ReadonlySet<string>
): MediaStillImage[] {
  if (!item || !client) return [];

  const stills: MediaStillImage[] = [];
  const seen = new Set<string>();

  const backdropTags = Array.isArray(item.BackdropImageTags) ? item.BackdropImageTags : [];
  backdropTags.forEach((tag, index) => {
    const thumbnailUrl = client.getBackdropImageUrl(item.Id, index, tag, 540);
    const fullUrl = client.getBackdropImageUrl(item.Id, index, tag, 1080);
    if (failedUrls?.has(thumbnailUrl) || seen.has(thumbnailUrl)) return;
    seen.add(thumbnailUrl);
    stills.push({
      key: `backdrop_${index}_${tag || index}`,
      thumbnailUrl,
      fullUrl,
    });
  });

  const screenshotTags = Array.isArray(item.ScreenshotImageTags) ? item.ScreenshotImageTags : [];
  screenshotTags.forEach((tag, index) => {
    const thumbnailUrl = client.getScreenshotImageUrl(item.Id, index, tag, 540);
    const fullUrl = client.getScreenshotImageUrl(item.Id, index, tag, 1080);
    if (failedUrls?.has(thumbnailUrl) || seen.has(thumbnailUrl)) return;
    seen.add(thumbnailUrl);
    stills.push({
      key: `screenshot_${index}_${tag || index}`,
      thumbnailUrl,
      fullUrl,
    });
  });

  return stills;
}
