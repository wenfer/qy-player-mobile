/**
 * 115 Cloud Drive Media Source Provider
 * Adapts pan115Client to the unified IMediaSourceProvider interface.
 */

import { pan115Client, Pan115File } from '../../pan115/pan115-client';
import {
  IMediaSourceProvider,
  MediaSourceType,
  UnifiedDirectoryResult,
  UnifiedMediaItem,
  UnifiedStreamInfo,
} from '../types';

export class Pan115SourceProvider implements IMediaSourceProvider {
  public readonly type: MediaSourceType = 'pan115';
  public readonly id: string;
  public readonly name: string;

  constructor(id = 'pan115_default', name = '115 网盘') {
    this.id = id;
    this.name = name;
  }

  public async authenticate(): Promise<boolean> {
    return pan115Client.checkLoginStatus();
  }

  public async getDirectory(folderCid = '0'): Promise<UnifiedDirectoryResult> {
    const files = await pan115Client.getFiles(folderCid);
    const items: UnifiedMediaItem[] = files.map((file) =>
      this.toUnifiedItem(file)
    );

    return {
      currentPath: folderCid,
      items,
      totalCount: items.length,
    };
  }

  public async getStreamInfo(pickCode: string): Promise<UnifiedStreamInfo> {
    const { downloadUrl, headers } = await pan115Client.getFileDownloadUrl(pickCode);
    return {
      url: downloadUrl,
      headers,
      isDirect: true,
      mimeType: 'video/mp4',
    };
  }

  public toUnifiedItem(file: Pan115File): UnifiedMediaItem {
    let mediaType: UnifiedMediaItem['type'] = 'folder';
    if (!file.isFolder) {
      mediaType = file.isVideo ? 'video' : 'folder';
    }

    return {
      id: file.pickcode || file.id,
      sourceType: this.type,
      sourceId: this.id,
      title: file.name,
      type: mediaType,
      sizeBytes: file.size,
      updatedAt: file.updateTime,
      posterUrl: file.thumbUrl,
      isFolder: file.isFolder,
    };
  }
}
