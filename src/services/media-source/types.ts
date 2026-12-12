/**
 * Unified Media Source Types & Interfaces
 * Provides a standardized contract for Jellyfin, Emby, 115, WebDAV, and OpenList.
 */

export type MediaSourceType =
  | 'jellyfin'
  | 'emby'
  | 'pan115'
  | 'webdav'
  | 'openlist'
  | 'local'
  | 'offline';

export type UnifiedMediaType = 'movie' | 'series' | 'episode' | 'video' | 'audio' | 'folder';

export type VideoHdrType = 'none' | 'hdr10' | 'hlg' | 'dolby_vision';
export type AudioCodecType = 'aac' | 'ac3' | 'eac3' | 'atmos' | 'dts' | 'flac' | 'mp3' | 'other';

export interface UnifiedStreamInfo {
  url: string;
  headers?: Record<string, string>;
  isDirect: boolean;
  mimeType?: string;
  hdrType?: VideoHdrType;
  audioCodec?: AudioCodecType;
  audioTracks?: {
    index: number;
    title?: string;
    language?: string;
    codec?: AudioCodecType;
  }[];
  subtitles?: {
    index: number;
    title?: string;
    language?: string;
    url?: string;
    format?: 'srt' | 'vtt' | 'ass';
    isDefault?: boolean;
    isForced?: boolean;
  }[];
}

export interface UnifiedMediaItem {
  id: string;
  sourceType: MediaSourceType;
  sourceId: string;
  title: string;
  type: UnifiedMediaType;
  path?: string;
  overview?: string;
  year?: number;
  rating?: number;
  durationSeconds?: number;
  playbackPositionSeconds?: number;
  posterUrl?: string;
  backdropUrl?: string;
  streamInfo?: UnifiedStreamInfo;
  sizeBytes?: number;
  updatedAt?: number;
  isFolder?: boolean;
  childCount?: number;
}

export interface DirectoryQueryOptions {
  page?: number;
  limit?: number;
  cursor?: string;
}

export interface UnifiedDirectoryResult {
  currentPath: string;
  parentPath?: string;
  items: UnifiedMediaItem[];
  totalCount: number;
  hasMore?: boolean;
  nextCursor?: string;
  page?: number;
}

export interface IMediaSourceProvider {
  readonly type: MediaSourceType;
  readonly id: string;
  readonly name: string;

  /**
   * Validates or refreshes authentication with the underlying media source.
   */
  authenticate(): Promise<boolean>;

  /**
   * Retrieves a directory listing / item catalog.
   */
  getDirectory(pathOrFolderId?: string, options?: DirectoryQueryOptions): Promise<UnifiedDirectoryResult>;

  /**
   * Obtains playable streaming information for a given media item.
   */
  getStreamInfo(itemId: string, itemPath?: string): Promise<UnifiedStreamInfo>;

  /**
   * Optional: Reports playback heartbeat & resume progress.
   */
  reportProgress?(itemId: string, positionSeconds: number, durationSeconds: number): Promise<void>;

  /**
   * Optional: Fetches detailed metadata for a file or directory.
   */
  getMetadata?(itemId: string, itemPath?: string): Promise<UnifiedMediaItem | null>;

  /**
   * Optional: Searches items across this provider by keyword.
   */
  search?(query: string): Promise<UnifiedMediaItem[]>;
}
