/**
 * Emby Media Source Provider
 * Adapts EmbyClient to the unified IMediaSourceProvider interface.
 */

import { EmbyClient } from '../../api/emby-client';
import {
  IMediaSourceProvider,
  MediaSourceType,
  UnifiedDirectoryResult,
  UnifiedStreamInfo,
  UnifiedMediaItem,
} from '../types';
import { JellyfinSourceProvider } from './jellyfin-provider';

export class EmbySourceProvider implements IMediaSourceProvider {
  public readonly type: MediaSourceType = 'emby';
  public readonly id: string;
  public readonly name: string;
  private delegate: JellyfinSourceProvider;

  constructor(id: string, name: string, client: EmbyClient) {
    this.id = id;
    this.name = name;
    this.delegate = new JellyfinSourceProvider(id, name, client);
  }

  public async authenticate(): Promise<boolean> {
    return this.delegate.authenticate();
  }

  public async getDirectory(parentId?: string): Promise<UnifiedDirectoryResult> {
    const result = await this.delegate.getDirectory(parentId);
    return {
      ...result,
      items: result.items.map((item) => ({ ...item, sourceType: 'emby' })),
    };
  }

  public async getStreamInfo(itemId: string): Promise<UnifiedStreamInfo> {
    return this.delegate.getStreamInfo(itemId);
  }

  public async reportProgress(
    itemId: string,
    positionSeconds: number,
    durationSeconds: number
  ): Promise<void> {
    return this.delegate.reportProgress(itemId, positionSeconds, durationSeconds);
  }

  public async search(query: string): Promise<UnifiedMediaItem[]> {
    const items = await this.delegate.search(query);
    return items.map((item) => ({ ...item, sourceType: 'emby' }));
  }
}
