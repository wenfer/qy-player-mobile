/**
 * OpenList / AList Media Source Provider
 * Adapts OpenListClient to the unified IMediaSourceProvider interface.
 */

import { OpenListClient, OpenListConfig, OpenListFileItem } from '../../openlist/openlist-client';
import {
  IMediaSourceProvider,
  MediaSourceType,
  UnifiedDirectoryResult,
  UnifiedMediaItem,
  UnifiedStreamInfo,
} from '../types';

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
    const items: UnifiedMediaItem[] = response.items.map((item) =>
      this.toUnifiedItem(item)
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

  public toUnifiedItem(file: OpenListFileItem): UnifiedMediaItem {
    let mediaType: UnifiedMediaItem['type'] = 'folder';
    if (!file.isDir) {
      if (file.type === 2) mediaType = 'video';
      else if (file.type === 3) mediaType = 'audio';
      else mediaType = 'video'; // default playable
    }

    return {
      id: file.path,
      sourceType: this.type,
      sourceId: this.id,
      title: file.name,
      type: mediaType,
      path: file.path,
      sizeBytes: file.size,
      posterUrl: file.thumb,
      isFolder: file.isDir,
    };
  }
}
