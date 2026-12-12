/**
 * Jellyfin Media Source Provider
 * Adapts JellyfinClient to the unified IMediaSourceProvider interface.
 */

import { JellyfinClient, JellyfinItem } from '../../api/jellyfin-client';
import {
  DirectoryQueryOptions,
  IMediaSourceProvider,
  MediaSourceType,
  UnifiedDirectoryResult,
  UnifiedMediaItem,
  UnifiedStreamInfo,
} from '../types';

export class JellyfinSourceProvider implements IMediaSourceProvider {
  public readonly type: MediaSourceType = 'jellyfin';
  public readonly id: string;
  public readonly name: string;
  private client: JellyfinClient;

  constructor(id: string, name: string, client: JellyfinClient) {
    this.id = id;
    this.name = name;
    this.client = client;
  }

  public async authenticate(): Promise<boolean> {
    try {
      const views = await this.client.getViews();
      return Array.isArray(views);
    } catch {
      return false;
    }
  }

  public async getDirectory(
    parentId?: string,
    options?: DirectoryQueryOptions
  ): Promise<UnifiedDirectoryResult> {
    const page = Math.max(1, options?.page ?? 1);
    const limit = options?.limit && options.limit > 0 ? options.limit : 100;
    const startIndex = (page - 1) * limit;
    const rawItems = await this.client.getItems(parentId, {
      sortBy: 'SortName',
      sortOrder: 'Ascending',
      limit,
      startIndex,
    });

    const items: UnifiedMediaItem[] = rawItems.map((jItem) =>
      this.toUnifiedItem(jItem)
    );

    return {
      currentPath: parentId || 'root',
      items,
      totalCount: items.length,
      hasMore: rawItems.length >= limit,
      page,
    };
  }

  public async getStreamInfo(itemId: string): Promise<UnifiedStreamInfo> {
    const streamUrl = this.client.getStreamingUrl(itemId, itemId, 'direct');
    return {
      url: streamUrl,
      isDirect: true,
      mimeType: 'video/mp4',
    };
  }

  public async reportProgress(
    itemId: string,
    positionSeconds: number,
    _durationSeconds: number
  ): Promise<void> {
    await this.client.reportProgress(
      itemId,
      itemId,
      Math.floor(positionSeconds * 10000000),
      false,
      false,
      'DirectPlay',
      `session_${this.id}_${itemId}`
    );
  }

  public async search(query: string): Promise<UnifiedMediaItem[]> {
    const rawItems = await this.client.getItems(undefined, {
      searchTerm: query,
      recursive: true,
      includeItemTypes: 'Movie,Series,Episode,Video',
      limit: 40,
    });
    return rawItems.map((jItem) => this.toUnifiedItem(jItem));
  }

  public toUnifiedItem(jItem: JellyfinItem): UnifiedMediaItem {
    let mediaType: UnifiedMediaItem['type'] = 'video';
    if (jItem.Type === 'Folder' || jItem.Type === 'CollectionType') {
      mediaType = 'folder';
    } else if (jItem.Type === 'Movie') {
      mediaType = 'movie';
    } else if (jItem.Type === 'Series') {
      mediaType = 'series';
    } else if (jItem.Type === 'Episode') {
      mediaType = 'episode';
    } else if (jItem.Type === 'Audio') {
      mediaType = 'audio';
    }

    const durationSec = jItem.RunTimeTicks ? jItem.RunTimeTicks / 10000000 : undefined;
    const posSec = jItem.UserData?.PlaybackPositionTicks
      ? jItem.UserData.PlaybackPositionTicks / 10000000
      : undefined;

    return {
      id: jItem.Id,
      sourceType: this.type,
      sourceId: this.id,
      title: jItem.Name,
      type: mediaType,
      overview: jItem.Overview,
      year: jItem.ProductionYear,
      rating: jItem.CommunityRating,
      durationSeconds: durationSec,
      playbackPositionSeconds: posSec,
      posterUrl: this.client.getImageUrl(jItem.Id, 'Primary'),
      backdropUrl: this.client.getImageUrl(jItem.Id, 'Backdrop'),
      isFolder: mediaType === 'folder' || mediaType === 'series',
      childCount: jItem.ChildCount,
    };
  }
}
