/**
 * WebDAV Media Source Provider
 * Adapts WebDavClient to the unified IMediaSourceProvider interface.
 */

import { WebDavClient, WebDavConfig, WebDavItem } from '../../webdav/webdav-client';
import {
  IMediaSourceProvider,
  MediaSourceType,
  UnifiedDirectoryResult,
  UnifiedMediaItem,
  UnifiedStreamInfo,
} from '../types';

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

  public async getDirectory(path = '/'): Promise<UnifiedDirectoryResult> {
    const rawItems = await this.client.listDirectory(path);

    // Group companion image posters with videos
    const imageMap = new Map<string, string>();
    for (const item of rawItems) {
      if (item.mediaCategory === 'image') {
        const base = item.name.replace(/\.[^.]+$/, '').toLowerCase();
        imageMap.set(base, item.streamUrl);
        if (base === 'poster' || base === 'folder' || base === 'cover') {
          imageMap.set('__default_poster__', item.streamUrl);
        }
      }
    }

    const items: UnifiedMediaItem[] = rawItems
      .filter((i) => i.isDirectory || i.mediaCategory === 'video' || i.mediaCategory === 'audio')
      .map((item) => this.toUnifiedItem(item, imageMap));

    return {
      currentPath: path,
      items,
      totalCount: items.length,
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

  public toUnifiedItem(
    item: WebDavItem,
    imageMap?: Map<string, string>
  ): UnifiedMediaItem {
    let mediaType: UnifiedMediaItem['type'] = 'folder';
    if (!item.isDirectory) {
      mediaType = item.mediaCategory === 'audio' ? 'audio' : 'video';
    }

    // Match companion poster
    let posterUrl: string | undefined;
    if (imageMap) {
      const base = item.name.replace(/\.[^.]+$/, '').toLowerCase();
      posterUrl = imageMap.get(base) || imageMap.get('__default_poster__');
    }

    return {
      id: item.href,
      sourceType: this.type,
      sourceId: this.id,
      title: item.name,
      type: mediaType,
      path: item.href,
      sizeBytes: item.sizeBytes,
      posterUrl,
      isFolder: item.isDirectory,
    };
  }
}
