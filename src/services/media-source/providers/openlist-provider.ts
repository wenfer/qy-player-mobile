/**
 * OpenList / AList Media Source Provider
 * Adapts OpenListClient to the unified IMediaSourceProvider interface
 * with companion NFO metadata scraping & customizable user preferences.
 */

import { OpenListClient, OpenListConfig, OpenListFileItem } from '../../openlist/openlist-client';
import { fetchWithTimeout } from '../../network/timeout-helper';
import {
  IMediaSourceProvider,
  MediaSourceType,
  UnifiedDirectoryResult,
  UnifiedMediaItem,
  UnifiedStreamInfo,
} from '../types';
import { parseNfo, NfoMetadata } from '../../../core/nfo/nfo-parser';
import { NfoSettingsStorageService, NfoSettings } from '../../storage/nfo-settings';

export class OpenListSourceProvider implements IMediaSourceProvider {
  public readonly type: MediaSourceType = 'openlist';
  public readonly id: string;
  public readonly name: string;
  private client: OpenListClient;

  constructor(id: string, name: string, config: OpenListConfig) {
    this.id = id;
    this.name = name;
    this.client = new OpenListClient(config);
  }

  public async authenticate(): Promise<boolean> {
    try {
      if (this.client.getToken()) {
        const testList = await this.client.listFiles('/', 1, 1);
        return Array.isArray(testList.items);
      }
      await this.client.login();
      return true;
    } catch {
      return false;
    }
  }

  public async getDirectory(dirPath = '/'): Promise<UnifiedDirectoryResult> {
    const response = await this.client.listFiles(dirPath);
    const nfoSettings = NfoSettingsStorageService.getSettings();

    // 1. Map companion image posters and NFO files
    const imageMap = new Map<string, string>();
    const nfoMap = new Map<string, OpenListFileItem>();
    let globalNfoItem: OpenListFileItem | undefined;

    for (const item of response.items) {
      const ext = item.name.replace(/.*\.([a-zA-Z0-9]+)$/, '$1').toLowerCase();
      const base = item.name.replace(/\.[^.]+$/, '').toLowerCase();

      if (!item.isDir && (ext === 'jpg' || ext === 'jpeg' || ext === 'png' || ext === 'webp')) {
        const streamUrl = item.rawUrl || item.thumb;
        if (streamUrl) {
          imageMap.set(base, streamUrl);
          if (base === 'poster' || base === 'folder' || base === 'cover') {
            imageMap.set('__default_poster__', streamUrl);
          }
        }
      } else if (!item.isDir && ext === 'nfo') {
        nfoMap.set(base, item);
        if (base === 'movie' || base === 'tvshow') {
          globalNfoItem = item;
        }
      }
    }

    // 2. Fetch and parse NFOs if enabled
    const parsedNfoMap = new Map<string, NfoMetadata>();
    if (nfoSettings.enableNfoScraping) {
      const videoItems = response.items.filter((i) => !i.isDir && (i.type === 2 || i.name.match(/\.(mp4|mkv|mov|avi|wmv)$/i)));
      const nfosToFetch = new Map<string, OpenListFileItem>();

      for (const v of videoItems) {
        const base = v.name.replace(/\.[^.]+$/, '').toLowerCase();
        const targetNfo = nfoMap.get(base) || globalNfoItem;
        if (targetNfo) {
          nfosToFetch.set(targetNfo.path, targetNfo);
        }
      }

      await Promise.allSettled(
        Array.from(nfosToFetch.values()).map(async (nfoFile) => {
          try {
            const url = nfoFile.rawUrl || (await this.client.getStreamUrl(nfoFile.path));
            const res = await fetchWithTimeout(url, undefined, 8000);
            if (res.ok) {
              const xml = await res.text();
              const metadata = parseNfo(xml);
              parsedNfoMap.set(nfoFile.path, metadata);
            }
          } catch {
            // Gracefully ignore fetch/parse failures
          }
        })
      );
    }

    const items: UnifiedMediaItem[] = response.items.map((item) =>
      this.toUnifiedItem(item, imageMap, nfoMap, parsedNfoMap, globalNfoItem, nfoSettings)
    );

    return {
      currentPath: dirPath,
      items,
      totalCount: response.total,
    };
  }

  public async getStreamInfo(filePath: string): Promise<UnifiedStreamInfo> {
    const url = await this.client.getStreamUrl(filePath);
    return {
      url,
      isDirect: true,
      mimeType: 'video/mp4',
    };
  }

  public async search(query: string): Promise<UnifiedMediaItem[]> {
    try {
      const items = await this.client.search(query);
      return items.map((file) => this.toUnifiedItem(file));
    } catch {
      return [];
    }
  }

  public toUnifiedItem(
    file: OpenListFileItem,
    imageMap?: Map<string, string>,
    nfoMap?: Map<string, OpenListFileItem>,
    parsedNfoMap?: Map<string, NfoMetadata>,
    globalNfoItem?: OpenListFileItem,
    nfoSettings?: NfoSettings
  ): UnifiedMediaItem {
    let mediaType: UnifiedMediaItem['type'] = 'folder';
    if (!file.isDir) {
      if (file.type === 2) mediaType = 'video';
      else if (file.type === 3) mediaType = 'audio';
      else mediaType = 'video';
    }

    const base = file.name.replace(/\.[^.]+$/, '').toLowerCase();

    // Match companion poster
    let posterUrl: string | undefined = file.thumb;
    if (imageMap) {
      posterUrl = imageMap.get(base) || imageMap.get('__default_poster__') || posterUrl;
    }

    // Match companion NFO
    let title = file.name;
    let overview: string | undefined;
    let year: number | undefined;
    let rating: number | undefined;
    let backdropUrl: string | undefined;

    const targetNfoItem = nfoMap?.get(base) || globalNfoItem;
    const nfoMetadata = targetNfoItem ? parsedNfoMap?.get(targetNfoItem.path) : undefined;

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
      id: file.path,
      sourceType: this.type,
      sourceId: this.id,
      title,
      type: mediaType,
      path: file.path,
      sizeBytes: file.size,
      posterUrl,
      backdropUrl,
      overview,
      year,
      rating,
      isFolder: file.isDir,
    };
  }
}
