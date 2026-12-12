/**
 * WebDAV Media Source Provider
 * Adapts WebDavClient to the unified IMediaSourceProvider interface
 * with companion NFO metadata scraping & customizable user preferences.
 */

import { WebDavClient, WebDavConfig, WebDavItem } from '../../webdav/webdav-client';
import {
  DirectoryQueryOptions,
  IMediaSourceProvider,
  MediaSourceType,
  UnifiedDirectoryResult,
  UnifiedMediaItem,
  UnifiedStreamInfo,
} from '../types';
import { parseNfo, NfoMetadata } from '../../../core/nfo/nfo-parser';
import { NfoSettingsStorageService, NfoSettings } from '../../storage/nfo-settings';

export class WebDavSourceProvider implements IMediaSourceProvider {
  public readonly type: MediaSourceType = 'webdav';
  public readonly id: string;
  public readonly name: string;
  private client: WebDavClient;

  constructor(id: string, name: string, config: WebDavConfig) {
    this.id = id;
    this.name = name;
    this.client = new WebDavClient(config);
  }

  public async authenticate(): Promise<boolean> {
    return this.client.probe('/');
  }

  public async getDirectory(
    path = '/',
    options?: DirectoryQueryOptions
  ): Promise<UnifiedDirectoryResult> {
    const rawItems = await this.client.listDirectory(path);
    const nfoSettings = NfoSettingsStorageService.getSettings();

    // 1. Group companion image posters and NFO files
    const imageMap = new Map<string, string>();
    const nfoMap = new Map<string, WebDavItem>();
    let globalNfoItem: WebDavItem | undefined;

    for (const item of rawItems) {
      if (item.mediaCategory === 'image') {
        const base = item.name.replace(/\.[^.]+$/, '').toLowerCase();
        imageMap.set(base, item.streamUrl);
        if (base === 'poster' || base === 'folder' || base === 'cover') {
          imageMap.set('__default_poster__', item.streamUrl);
        }
      } else if (item.mediaCategory === 'nfo') {
        const base = item.name.replace(/\.[^.]+$/, '').toLowerCase();
        nfoMap.set(base, item);
        if (base === 'movie' || base === 'tvshow') {
          globalNfoItem = item;
        }
      }
    }

    // 2. Fetch and parse NFO metadata if enabled (bounded concurrency = 4)
    const parsedNfoMap = new Map<string, NfoMetadata>();
    if (nfoSettings.enableNfoScraping) {
      const videoItems = rawItems.filter((i) => i.mediaCategory === 'video');
      const nfosToFetch = new Map<string, WebDavItem>();

      for (const v of videoItems) {
        const base = v.name.replace(/\.[^.]+$/, '').toLowerCase();
        const targetNfo = nfoMap.get(base) || globalNfoItem;
        if (targetNfo) {
          nfosToFetch.set(targetNfo.href, targetNfo);
        }
      }

      const nfoList = Array.from(nfosToFetch.values());
      const CONCURRENCY = 4;
      for (let i = 0; i < nfoList.length; i += CONCURRENCY) {
        const batch = nfoList.slice(i, i + CONCURRENCY);
        await Promise.allSettled(
          batch.map(async (nfoFile) => {
            try {
              const xml = await this.client.getFileText(nfoFile.href);
              const metadata = parseNfo(xml);
              parsedNfoMap.set(nfoFile.href, metadata);
            } catch {
              // Gracefully ignore fetch/parse failures
            }
          })
        );
      }
    }

    const allItems: UnifiedMediaItem[] = rawItems
      .filter((i) => i.isDirectory || i.mediaCategory === 'video' || i.mediaCategory === 'audio')
      .map((item) =>
        this.toUnifiedItem(item, imageMap, nfoMap, parsedNfoMap, globalNfoItem, nfoSettings)
      );

    if (options?.limit && options.limit > 0) {
      const page = Math.max(1, options.page ?? 1);
      const start = (page - 1) * options.limit;
      const pagedItems = allItems.slice(start, start + options.limit);
      return {
        currentPath: path,
        items: pagedItems,
        totalCount: allItems.length,
        hasMore: start + options.limit < allItems.length,
        page,
      };
    }

    return {
      currentPath: path,
      items: allItems,
      totalCount: allItems.length,
      hasMore: false,
      page: 1,
    };
  }

  public async getStreamInfo(path: string): Promise<UnifiedStreamInfo> {
    const streamUrl = this.client.buildStreamUrl(path);
    return {
      url: streamUrl,
      headers: this.client.getAuthHeaders(),
      isDirect: true,
      mimeType: 'video/mp4',
    };
  }

  public async search(query: string): Promise<UnifiedMediaItem[]> {
    try {
      const dir = await this.getDirectory('/');
      const q = query.toLowerCase();
      return dir.items.filter((item) =>
        item.title.toLowerCase().includes(q)
      );
    } catch {
      return [];
    }
  }

  public toUnifiedItem(
    item: WebDavItem,
    imageMap?: Map<string, string>,
    nfoMap?: Map<string, WebDavItem>,
    parsedNfoMap?: Map<string, NfoMetadata>,
    globalNfoItem?: WebDavItem,
    nfoSettings?: NfoSettings
  ): UnifiedMediaItem {
    let mediaType: UnifiedMediaItem['type'] = 'folder';
    if (!item.isDirectory) {
      mediaType = item.mediaCategory === 'audio' ? 'audio' : 'video';
    }

    const base = item.name.replace(/\.[^.]+$/, '').toLowerCase();

    // Match companion poster
    let posterUrl: string | undefined;
    if (imageMap) {
      posterUrl = imageMap.get(base) || imageMap.get('__default_poster__');
    }

    // Match companion NFO
    let title = item.name;
    let overview: string | undefined;
    let year: number | undefined;
    let rating: number | undefined;
    let backdropUrl: string | undefined;

    const targetNfoItem = nfoMap?.get(base) || globalNfoItem;
    const nfoMetadata = targetNfoItem ? parsedNfoMap?.get(targetNfoItem.href) : undefined;

    if (nfoMetadata && nfoSettings?.enableNfoScraping) {
      if (nfoSettings.preferNfoTitle && nfoMetadata.title) {
        title = nfoMetadata.title;
      }
      overview = nfoMetadata.plot;
      year = nfoMetadata.year;
      rating = nfoMetadata.rating;
      backdropUrl = nfoMetadata.fanart;
      if (nfoSettings.preferNfoPoster && nfoMetadata.poster) {
        posterUrl = nfoMetadata.poster;
      }
    }

    return {
      id: item.href,
      sourceType: this.type,
      sourceId: this.id,
      title,
      type: mediaType,
      path: item.href,
      sizeBytes: item.sizeBytes,
      posterUrl,
      backdropUrl,
      overview,
      year,
      rating,
      isFolder: item.isDirectory,
    };
  }
}
