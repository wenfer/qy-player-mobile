/**
 * 115 Cloud Drive Media Source Provider
 * Adapts pan115Client to the unified IMediaSourceProvider interface.
 */

import { pan115Client, Pan115File, Pan115MediaItem } from '../../pan115/pan115-client';
import {
  DirectoryQueryOptions,
  IMediaSourceProvider,
  MediaSourceType,
  UnifiedDirectoryResult,
  UnifiedMediaItem,
  UnifiedStreamInfo,
} from '../types';

const AUDIO_EXT_RE = /\.(mp3|flac|wav|aac|m4a|ogg|opus|ape)$/i;

/**
 * Converts a NFO-enriched 115 media item into a UnifiedMediaItem for MediaDetailScreen.
 */
export function pan115MediaItemToUnified(
  item: Pan115MediaItem,
  sourceId = 'pan115_default'
): UnifiedMediaItem {
  const id = item.videoFile.pickcode || item.videoFile.id;
  return {
    id,
    sourceType: 'pan115',
    sourceId,
    title: item.nfoMetadata?.title || item.videoFile.name,
    type: 'video',
    path: id,
    overview: item.nfoMetadata?.plot,
    year: item.nfoMetadata?.year,
    rating: item.nfoMetadata?.rating,
    posterUrl: item.posterUrl,
    sizeBytes: item.videoFile.size,
    updatedAt: item.videoFile.updateTime,
  };
}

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

  public async getDirectory(
    folderCid = '0',
    options?: DirectoryQueryOptions
  ): Promise<UnifiedDirectoryResult> {
    const page = Math.max(1, options?.page ?? 1);
    const limit = options?.limit && options.limit > 0 ? options.limit : 100;
    const offset = (page - 1) * limit;
    const files = await pan115Client.getFiles(folderCid, offset, limit);
    const items: UnifiedMediaItem[] = files
      .filter((file) => file.isFolder || file.isVideo || AUDIO_EXT_RE.test(file.name))
      .map((file) => this.toUnifiedItem(file));

    return {
      currentPath: folderCid,
      items,
      totalCount: items.length,
      hasMore: files.length >= limit,
      page,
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

  public async search(query: string): Promise<UnifiedMediaItem[]> {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed || !pan115Client.isLoggedIn()) return [];
    const rootDir = await this.getDirectory('0', { page: 1, limit: 100 });
    return rootDir.items.filter((item) => item.title.toLowerCase().includes(trimmed));
  }

  public toUnifiedItem(file: Pan115File): UnifiedMediaItem {
    let mediaType: UnifiedMediaItem['type'] = 'folder';
    if (!file.isFolder) {
      mediaType = AUDIO_EXT_RE.test(file.name) ? 'audio' : 'video';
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
