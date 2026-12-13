import { create, AxiosInstance } from 'axios';
import { ApiError } from './errors';
import { maskSensitiveData } from './url-helper';
import { APP_CLIENT_ID, APP_VERSION } from '../../core/constants/version';
import { isTimeoutError, withTimeout } from '../network/timeout-helper';

export interface JellyfinServerInfo {
  Id: string;
  ServerName: string;
  Version: string;
  ProductName?: string;
  OperatingSystem?: string;
}

export interface JellyfinUser {
  Id: string;
  Name: string;
}

export interface JellyfinLibrary {
  Id: string;
  Name: string;
  CollectionType: string;
}

export interface JellyfinMediaStream {
  Type?: string;
  Codec?: string;
  VideoRangeType?: string;
  Profile?: string;
  AudioSpatialFormat?: string;
  Index?: number;
  DisplayTitle?: string;
  Language?: string;
  IsDefault?: boolean;
  IsForced?: boolean;
  IsExternal?: boolean;
  DeliveryUrl?: string;
}

export interface JellyfinMediaSource {
  Id: string;
  Name?: string;
  Protocol?: string;
  Path?: string;
  Type?: string;
  Container?: string;
  Size?: number;
  Bitrate?: number;
  SupportsTranscoding?: boolean;
  MediaStreams?: JellyfinMediaStream[];
}

export interface JellyfinPerson {
  Id?: string;
  Name: string;
  Role?: string;
  Type?: string;
  PrimaryImageTag?: string;
}

export interface RemoteSubtitleInfo {
  Id: string;
  Name: string;
  Format?: string;
  Language?: string;
  Author?: string;
  Comment?: string;
  ProviderName?: string;
  DownloadCount?: number;
}

export interface JellyfinChapter {
  StartPositionTicks: number;
  Name?: string;
  ImagePath?: string;
  ImageTag?: string;
  ChapterIndex?: number;
}

export interface JellyfinTrickplayInfo {
  Width: number;
  Height: number;
  TileWidth: number;
  TileHeight: number;
  ThumbnailCount: number;
  Interval: number;
  Bandwidth?: number;
}

export interface JellyfinItem {
  Id: string;
  Name: string;
  Type: string;
  Path?: string;
  ParentId?: string;
  CanDelete?: boolean;
  IsFolder?: boolean;
  SeriesName?: string;
  SeriesId?: string;
  SeasonName?: string;
  SeasonId?: string;
  IndexNumber?: number;
  ParentIndexNumber?: number;
  Overview?: string;
  ProductionYear?: number;
  OfficialRating?: string;
  CommunityRating?: number;
  CriticRating?: number;
  PrimaryImageAspectRatio?: number;
  ImageTags?: { Primary?: string; Backdrop?: string; Thumb?: string };
  BackdropImageTags?: string[];
  ScreenshotImageTags?: string[];
  ParentBackdropImageTags?: string[];
  ParentBackdropItemId?: string;
  MediaSources?: JellyfinMediaSource[];
  MediaStreams?: JellyfinMediaStream[];
  ChildCount?: number;
  RunTimeTicks?: number;
  UserData?: {
    PlaybackPositionTicks?: number;
    Played?: boolean;
    LastPlayedDate?: string;
    IsFavorite?: boolean;
    PlayCount?: number;
  };
  DateCreated?: string;
  Genres?: string[];
  People?: JellyfinPerson[];
  Studios?: { Id?: string; Name: string }[];
  Chapters?: JellyfinChapter[];
  ProviderIds?: Record<string, string>;
  Artists?: string[];
  ArtistItems?: { Id: string; Name: string }[];
  Album?: string;
  AlbumArtist?: string;
  AlbumId?: string;
  AlbumPrimaryImageTag?: string;
  Trickplay?: Record<string, Record<string, JellyfinTrickplayInfo>>;
}

export interface JellyfinLyricsLine {
  Text: string;
  Start?: number;
}

export interface JellyfinLyrics {
  Lyrics: JellyfinLyricsLine[];
  Metadata?: unknown;
}

export interface JellyfinClientOptions {
  timeout?: number;
  onUnauthorized?: () => void;
}

export interface DeleteMediaInfo {
  paths: string[];
  folderPath?: string;
}

export function extractParentFolderPath(filePath?: string): string | undefined {
  if (!filePath) return undefined;
  const trimmed = filePath.trim().replace(/[\\/]+$/, '');
  if (!trimmed) return undefined;
  const sepIdx = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'));
  if (sepIdx <= 0) return undefined;
  return trimmed.slice(0, sepIdx);
}

export class JellyfinClient {
  protected client: AxiosInstance;
  public baseUrl: string;
  public accessToken?: string;
  public userId?: string;
  protected timeoutMs: number;
  protected onUnauthorized?: () => void;
  private lastUnauthorizedAt = 0;

  constructor(
    baseUrl: string,
    accessToken?: string,
    userId?: string,
    options?: JellyfinClientOptions
  ) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.accessToken = accessToken;
    this.userId = userId;
    this.timeoutMs = options?.timeout ?? 10000;
    this.onUnauthorized = options?.onUnauthorized;

    this.client = create({
      baseURL: this.apiRootUrl,
      timeout: this.timeoutMs,
      headers: this.getHeaders(),
    });

    this.setupInterceptors();
  }

  protected get apiPrefix(): string {
    return '';
  }

  protected get apiRootUrl(): string {
    return this.baseUrl;
  }

  protected apiPath(path: string): string {
    return `${this.apiPrefix}${path}`;
  }

  protected apiUrl(path: string): string {
    return `${this.apiRootUrl}${this.apiPrefix}${path}`;
  }

  protected async runWithHardTimeout<T>(
    executor: (signal: AbortSignal) => Promise<T>,
    timeoutMs = this.timeoutMs
  ): Promise<T> {
    const controller = new AbortController();
    try {
      return await withTimeout(executor(controller.signal), timeoutMs, {
        onTimeout: () => controller.abort(),
      });
    } catch (err) {
      if (isTimeoutError(err)) {
        throw new ApiError('连接服务器超时，请检查服务器网络或端口', 'TIMEOUT', undefined, err);
      }
      throw err;
    }
  }

  protected isTransientRetryableError(err: unknown): boolean {
    if (isTimeoutError(err)) return false;
    if (err instanceof ApiError && (err.code === 'TIMEOUT' || err.code === 'AUTH_FAILED')) {
      return false;
    }
    const candidate = err as {
      response?: { status?: number };
      statusCode?: number;
      status?: number;
      code?: string;
      message?: string;
    } | null;
    const status = candidate?.response?.status ?? candidate?.statusCode ?? candidate?.status;
    if (typeof status === 'number') {
      return status === 502 || status === 503 || status === 504;
    }
    if (err instanceof ApiError && err.code === 'NETWORK_ERROR') {
      return true;
    }
    if (!candidate?.response) {
      const code = candidate?.code;
      if (code === 'ERR_NETWORK' || code === 'ECONNRESET' || code === 'ECONNABORTED') {
        return true;
      }
      if (typeof candidate?.message === 'string' && /network error/i.test(candidate.message)) {
        return true;
      }
    }
    return false;
  }

  protected async runIdempotentGetWithRetry<T>(
    executor: (signal: AbortSignal) => Promise<T>,
    maxRetries = 1,
    baseDelayMs = 200
  ): Promise<T> {
    let attempt = 0;
    while (true) {
      try {
        return await this.runWithHardTimeout(executor);
      } catch (err) {
        if (attempt >= maxRetries || !this.isTransientRetryableError(err)) {
          throw err;
        }
        const delayMs = baseDelayMs * Math.pow(2, attempt);
        attempt++;
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }
  }

  protected getHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-Emby-Authorization':
        `MediaBrowser Client="${APP_CLIENT_ID}", Device="Mobile", DeviceId="qy-player-mobile", Version="${APP_VERSION}"`,
    };
    if (this.accessToken) {
      headers['X-Emby-Token'] = this.accessToken;
    }
    return headers;
  }

  protected updateClientHeaders(): void {
    const headers = this.getHeaders();
    for (const [key, value] of Object.entries(headers)) {
      this.client.defaults.headers.common[key] = value;
    }
  }

  private setupInterceptors(): void {
    // Request interceptor: mask sensitive data in debug mode
    this.client.interceptors.request.use(
      (config) => {
        if (__DEV__ && config.data) {
          // Sensitive data masked in dev diagnostics
          maskSensitiveData(config.data);
        }
        return config;
      },
      (error) => Promise.reject(ApiError.fromAxiosError(error))
    );

    // Response interceptor: error transformation & 401 handling
    this.client.interceptors.response.use(
      (response) => response,
      (error) => {
        if (error.response?.status === 401) {
          const reqUrl = String(error?.config?.url || '');
          if (!reqUrl.includes('AuthenticateByName')) {
            const now = Date.now();
            if (now - this.lastUnauthorizedAt >= 2000) {
              this.lastUnauthorizedAt = now;
              this.onUnauthorized?.();
            }
          }
        }
        return Promise.reject(ApiError.fromAxiosError(error));
      }
    );
  }

  public updateAuth(accessToken: string, userId: string): void {
    this.accessToken = accessToken;
    this.userId = userId;
    this.updateClientHeaders();
  }

  public setOnUnauthorized(handler?: () => void): void {
    this.onUnauthorized = handler;
  }

  async discover(): Promise<JellyfinServerInfo> {
    const response = await this.runWithHardTimeout((signal) =>
      this.client.get(this.apiPath('/system/info/public'), { signal })
    );
    return response.data;
  }

  async authenticate(
    username: string,
    password: string
  ): Promise<{ accessToken: string; userId: string; user: JellyfinUser }> {
    const response = await this.runWithHardTimeout((signal) =>
      this.client.post(
        this.apiPath('/Users/AuthenticateByName'),
        {
          Username: username,
          Pw: password,
        },
        { signal }
      )
    );
    this.accessToken = response.data.AccessToken;
    this.userId = response.data.User.Id;
    this.updateClientHeaders();
    return {
      accessToken: this.accessToken!,
      userId: this.userId!,
      user: { Id: response.data.User.Id, Name: response.data.User.Name },
    };
  }

  async getViews(): Promise<JellyfinLibrary[]> {
    if (!this.userId) {
      throw new ApiError('未登录或 UserId 不存在', 'AUTH_FAILED');
    }
    const response = await this.runIdempotentGetWithRetry((signal) =>
      this.client.get(this.apiPath(`/Users/${this.userId}/Views`), { signal })
    );
    return response.data.Items || [];
  }

  async getItems(
    parentId?: string,
    options?: {
      includeItemTypes?: string;
      recursive?: boolean;
      sortBy?: string;
      sortOrder?: string;
      limit?: number;
      startIndex?: number;
      searchTerm?: string;
      genres?: string;
      isPlayed?: boolean;
      minPremiereDate?: string;
      maxPremiereDate?: string;
      minCommunityRating?: number;
      [key: string]: unknown;
    }
  ): Promise<JellyfinItem[]> {
    if (!this.userId) {
      throw new ApiError('未登录或 UserId 不存在', 'AUTH_FAILED');
    }
    const params: Record<string, unknown> = {
      UserId: this.userId,
      Fields:
        'PrimaryImageAspectRatio,BasicSyncInfo,Path,MediaSources,DateCreated,ProductionYear,CommunityRating,Overview',
      ImageTypeLimit: 1,
      EnableImageTypes: 'Primary,Backdrop,Thumb',
      ...options,
    };
    if (options?.filters) {
      params.Filters = options.filters;
    }
    if (options?.minPremiereDate) {
      params.MinPremiereDate = options.minPremiereDate;
    }
    if (options?.maxPremiereDate) {
      params.MaxPremiereDate = options.maxPremiereDate;
    }
    if (options?.minCommunityRating !== undefined) {
      params.MinCommunityRating = options.minCommunityRating;
    }
    if (parentId) {
      params.ParentId = parentId;
    }
    const response = await this.runIdempotentGetWithRetry((signal) =>
      this.client.get(this.apiPath(`/Users/${this.userId}/Items`), { params, signal })
    );
    return response.data.Items || [];
  }

  async getItemDetails(itemId: string): Promise<JellyfinItem> {
    if (!this.userId) {
      throw new ApiError('未登录或 UserId 不存在', 'AUTH_FAILED');
    }
    const response = await this.runIdempotentGetWithRetry((signal) =>
      this.client.get(this.apiPath(`/Users/${this.userId}/Items/${itemId}`), {
        params: {
          Fields:
            'PrimaryImageAspectRatio,BasicSyncInfo,Path,MediaSources,MediaStreams,Overview,Genres,People,Studios,CriticRating,Chapters,ProviderIds',
        },
        signal,
      })
    );
    return response.data;
  }

  async getContinueWatching(): Promise<JellyfinItem[]> {
    if (!this.userId) {
      throw new ApiError('未登录或 UserId 不存在', 'AUTH_FAILED');
    }
    const response = await this.runIdempotentGetWithRetry((signal) =>
      this.client.get(this.apiPath(`/Users/${this.userId}/Items/Resume`), {
        params: {
          Fields: 'PrimaryImageAspectRatio,BasicSyncInfo,Overview,ProductionYear,CommunityRating,UserData',
          ImageTypeLimit: 1,
          EnableImageTypes: 'Primary,Backdrop,Thumb',
          MediaTypes: 'Video',
        },
        signal,
      })
    );
    return response.data.Items || [];
  }

  async getNextUpEpisodes(limit = 16): Promise<JellyfinItem[]> {
    if (!this.userId) {
      throw new ApiError('未登录或 UserId 不存在', 'AUTH_FAILED');
    }
    const response = await this.runIdempotentGetWithRetry((signal) =>
      this.client.get(this.apiPath('/Shows/NextUp'), {
        params: {
          UserId: this.userId,
          Limit: limit,
          Fields:
            'PrimaryImageAspectRatio,BasicSyncInfo,Overview,ProductionYear,CommunityRating,UserData,MediaSources',
          ImageTypeLimit: 1,
          EnableImageTypes: 'Primary,Backdrop,Thumb',
        },
        signal,
      })
    );
    return response.data.Items || [];
  }

  async getLatestMedia(parentId?: string, limit = 16): Promise<JellyfinItem[]> {
    if (!this.userId) {
      throw new ApiError('未登录或 UserId 不存在', 'AUTH_FAILED');
    }
    const endpoint = this.apiPath(
      parentId ? `/Users/${this.userId}/Items/Latest` : `/Users/${this.userId}/Items`
    );
    const params: Record<string, unknown> = parentId
      ? {
          ParentId: parentId,
          Limit: limit,
          Fields: 'PrimaryImageAspectRatio,BasicSyncInfo,Overview,ProductionYear,CommunityRating,UserData',
          ImageTypeLimit: 1,
          EnableImageTypes: 'Primary,Backdrop,Thumb',
        }
      : {
          UserId: this.userId,
          Recursive: true,
          IncludeItemTypes: 'Movie,Series',
          SortBy: 'DateCreated',
          SortOrder: 'Descending',
          Limit: limit,
          Fields: 'PrimaryImageAspectRatio,BasicSyncInfo,Overview,ProductionYear,CommunityRating,UserData',
          ImageTypeLimit: 1,
          EnableImageTypes: 'Primary,Backdrop,Thumb',
        };
    const response = await this.runIdempotentGetWithRetry((signal) =>
      this.client.get(endpoint, { params, signal })
    );
    return Array.isArray(response.data) ? response.data : response.data.Items || [];
  }

  async getSeasons(seriesId: string): Promise<JellyfinItem[]> {
    if (!this.userId) {
      throw new ApiError('未登录或 UserId 不存在', 'AUTH_FAILED');
    }
    const response = await this.runIdempotentGetWithRetry((signal) =>
      this.client.get(this.apiPath(`/Shows/${seriesId}/Seasons`), {
        params: {
          UserId: this.userId,
          Fields: 'PrimaryImageAspectRatio,BasicSyncInfo,Overview,UserData',
        },
        signal,
      })
    );
    return response.data.Items || [];
  }

  async getEpisodes(seriesId: string, seasonId: string): Promise<JellyfinItem[]> {
    if (!this.userId) {
      throw new ApiError('未登录或 UserId 不存在', 'AUTH_FAILED');
    }
    const response = await this.runIdempotentGetWithRetry((signal) =>
      this.client.get(this.apiPath(`/Shows/${seriesId}/Episodes`), {
        params: {
          SeasonId: seasonId,
          UserId: this.userId,
          Fields:
            'PrimaryImageAspectRatio,BasicSyncInfo,Path,MediaSources,MediaStreams,Overview,RunTimeTicks,UserData',
        },
        signal,
      })
    );
    return response.data.Items || [];
  }

  async getLyrics(itemId: string): Promise<JellyfinLyrics | null> {
    try {
      const response = await this.client.get(this.apiPath(`/Audio/${itemId}/Lyrics`));
      const lines = response.data?.Lyrics;
      if (!Array.isArray(lines) || lines.length === 0) return null;
      return response.data as JellyfinLyrics;
    } catch {
      return null;
    }
  }

  getImageUrl(itemId: string, imageType = 'Primary', maxHeight = 500): string {
    return this.apiUrl(`/Items/${itemId}/Images/${imageType}?maxHeight=${maxHeight}&quality=90`);
  }

  getBackdropImageUrl(itemId: string, index = 0, tag?: string, maxHeight = 540): string {
    const tagParam = tag ? `&tag=${encodeURIComponent(tag)}` : '';
    return this.apiUrl(`/Items/${itemId}/Images/Backdrop/${index}?maxHeight=${maxHeight}&quality=90${tagParam}`);
  }

  getScreenshotImageUrl(itemId: string, index = 0, tag?: string, maxHeight = 540): string {
    const tagParam = tag ? `&tag=${encodeURIComponent(tag)}` : '';
    return this.apiUrl(`/Items/${itemId}/Images/Screenshot/${index}?maxHeight=${maxHeight}&quality=90${tagParam}`);
  }

  getChapterImageUrl(
    itemId: string,
    chapterIndex: number,
    imageTag?: string,
    maxHeight = 220
  ): string {
    const params = new URLSearchParams({
      maxHeight: String(maxHeight),
      quality: '85',
    });
    if (imageTag) params.set('tag', imageTag);
    if (this.accessToken) params.set('api_key', this.accessToken);
    return this.apiUrl(`/Items/${itemId}/Images/Chapter/${chapterIndex}?${params.toString()}`);
  }

  getTrickplayTileUrl(
    itemId: string,
    width: number,
    sheetIndex: number,
    mediaSourceId?: string
  ): string {
    const params = new URLSearchParams();
    if (mediaSourceId) params.set('mediaSourceId', mediaSourceId);
    if (this.accessToken) params.set('api_key', this.accessToken);
    const qs = params.toString();
    return this.apiUrl(`/Videos/${itemId}/Trickplay/${width}/${sheetIndex}.jpg${qs ? `?${qs}` : ''}`);
  }

  getSubtitleStreamUrl(
    itemId: string,
    mediaSourceId: string,
    streamIndex: number,
    format: 'srt' | 'vtt' = 'srt'
  ): string {
    const params = new URLSearchParams({
      api_key: this.accessToken || '',
    });
    return this.apiUrl(`/Videos/${itemId}/${mediaSourceId}/Subtitles/${streamIndex}/0/Stream.${format}?${params.toString()}`);
  }

  getStreamingUrl(
    itemId: string,
    mediaSourceId: string,
    mode: 'direct' | 'transcode' = 'direct',
    playSessionId?: string,
    maxStreamingBitrate?: number
  ): string {
    if (mode === 'transcode') {
      const params = new URLSearchParams({
        MediaSourceId: mediaSourceId,
        api_key: this.accessToken || '',
        PlaySessionId: playSessionId || '',
        MaxStreamingBitrate: (maxStreamingBitrate || 6000000).toString(),
        SegmentContainer: 'ts',
        VideoCodec: 'h264',
        AudioCodec: 'aac',
      });
      return this.apiUrl(`/Videos/${itemId}/master.m3u8?${params.toString()}`);
    }
    const params = new URLSearchParams({
      MediaSourceId: mediaSourceId,
      api_key: this.accessToken || '',
      Static: 'true',
    });
    return this.apiUrl(`/Videos/${itemId}/stream?${params.toString()}`);
  }

  getAudioStreamUrl(itemId: string, container = 'mp3'): string {
    const params = new URLSearchParams({
      Static: 'true',
      api_key: this.accessToken || '',
      Container: container,
    });
    return this.apiUrl(`/Audio/${itemId}/stream?${params.toString()}`);
  }

  async getMusicSongs(parentId?: string, limit = 100): Promise<JellyfinItem[]> {
    return this.getItems(parentId, {
      includeItemTypes: 'Audio',
      recursive: true,
      sortBy: 'SortName',
      sortOrder: 'Ascending',
      limit,
    });
  }

  async getMusicAlbums(parentId?: string, limit = 50): Promise<JellyfinItem[]> {
    return this.getItems(parentId, {
      includeItemTypes: 'MusicAlbum',
      recursive: true,
      sortBy: 'SortName',
      sortOrder: 'Ascending',
      limit,
    });
  }

  async getMusicArtists(parentId?: string, limit = 50): Promise<JellyfinItem[]> {
    return this.getItems(parentId, {
      includeItemTypes: 'MusicArtist',
      recursive: true,
      sortBy: 'SortName',
      sortOrder: 'Ascending',
      limit,
    });
  }

  async reportPlayingStart(
    itemId: string,
    mediaSourceId: string,
    playSessionId: string,
    playMethod: 'DirectPlay' | 'Transcode' | 'DirectStream' = 'DirectPlay'
  ): Promise<void> {
    await this.client.post(this.apiPath('/Sessions/Playing'), {
      ItemId: itemId,
      MediaSourceId: mediaSourceId,
      PlaySessionId: playSessionId,
      CanSeek: true,
      PlayMethod: playMethod,
    });
  }

  async reportProgress(
    itemId: string,
    mediaSourceId: string,
    positionTicks: number,
    isFinished: boolean,
    isPaused: boolean,
    playMethod: 'DirectPlay' | 'Transcode' | 'DirectStream' = 'DirectPlay',
    playSessionId?: string
  ): Promise<void> {
    const endpoint = this.apiPath(
      isFinished ? '/Sessions/Playing/Stopped' : '/Sessions/Playing/Progress'
    );
    await this.client.post(endpoint, {
      ItemId: itemId,
      MediaSourceId: mediaSourceId,
      PositionTicks: positionTicks,
      IsPaused: isPaused,
      PlayMethod: playMethod,
      ...(playSessionId ? { PlaySessionId: playSessionId } : {}),
    });
  }

  async searchRemoteSubtitles(itemId: string, language = 'chi'): Promise<RemoteSubtitleInfo[]> {
    try {
      const response = await this.client.get(
        this.apiPath(`/Items/${itemId}/RemoteSearch/Subtitles/${language}`)
      );
      return Array.isArray(response.data) ? response.data : [];
    } catch {
      return [];
    }
  }

  async downloadRemoteSubtitle(itemId: string, subtitleId: string): Promise<void> {
    await this.client.post(this.apiPath(`/Items/${itemId}/RemoteSearch/Subtitles/${subtitleId}`));
  }

  async getCollections(): Promise<JellyfinItem[]> {
    return this.getItems(undefined, {
      includeItemTypes: 'BoxSet',
      recursive: true,
      sortBy: 'SortName',
      sortOrder: 'Ascending',
    });
  }

  async markFavorite(itemId: string): Promise<void> {
    if (!this.userId) throw new ApiError('未登录或 UserId 不存在', 'AUTH_FAILED');
    await this.client.post(this.apiPath(`/Users/${this.userId}/FavoriteItems/${itemId}`));
  }

  async unmarkFavorite(itemId: string): Promise<void> {
    if (!this.userId) throw new ApiError('未登录或 UserId 不存在', 'AUTH_FAILED');
    await this.client.delete(this.apiPath(`/Users/${this.userId}/FavoriteItems/${itemId}`));
  }

  async markPlayed(itemId: string): Promise<void> {
    if (!this.userId) throw new ApiError('未登录或 UserId 不存在', 'AUTH_FAILED');
    await this.client.post(this.apiPath(`/Users/${this.userId}/PlayedItems/${itemId}`));
  }

  async unmarkPlayed(itemId: string): Promise<void> {
    if (!this.userId) throw new ApiError('未登录或 UserId 不存在', 'AUTH_FAILED');
    await this.client.delete(this.apiPath(`/Users/${this.userId}/PlayedItems/${itemId}`));
  }

  async clearPlaybackProgress(itemId: string): Promise<void> {
    if (!this.userId) throw new ApiError('未登录或 UserId 不存在', 'AUTH_FAILED');
    try {
      await this.client.delete(this.apiPath(`/Users/${this.userId}/PlayingItems/${itemId}`));
    } catch {
      await this.client.post(this.apiPath(`/Users/${this.userId}/Items/${itemId}/UserData`), {
        PlaybackPositionTicks: 0,
      });
    }
  }

  async getSimilarItems(itemId: string, limit = 12): Promise<JellyfinItem[]> {
    if (!this.userId) throw new ApiError('未登录或 UserId 不存在', 'AUTH_FAILED');
    const response = await this.runIdempotentGetWithRetry((signal) =>
      this.client.get(this.apiPath(`/Items/${itemId}/Similar`), {
        params: {
          UserId: this.userId,
          Limit: limit,
          Fields:
            'PrimaryImageAspectRatio,BasicSyncInfo,Path,MediaSources,DateCreated,ProductionYear,CommunityRating,Overview',
        },
        signal,
      })
    );
    return response.data.Items || [];
  }

  async refreshItemMetadata(itemId: string, recursive = true): Promise<void> {
    await this.client.post(this.apiPath(`/Items/${itemId}/Refresh`), null, {
      params: {
        Recursive: recursive,
        MetadataRefreshMode: 'FullRefresh',
        ImageRefreshMode: 'FullRefresh',
        ReplaceAllImages: false,
        ReplaceAllMetadata: false,
      },
    });
  }

  async getDeleteInfo(itemId: string): Promise<DeleteMediaInfo> {
    try {
      const response = await this.runWithHardTimeout((signal) =>
        this.client.get(this.apiPath(`/Items/${itemId}/DeleteInfo`), { signal })
      );
      const rawPaths = Array.isArray(response.data?.Paths)
        ? (response.data.Paths as unknown[]).map((p) => String(p)).filter(Boolean)
        : [];
      const firstPath = rawPaths[0];
      const folderPath = firstPath
        ? /\.[a-z0-9]{1,5}$/i.test(firstPath)
          ? extractParentFolderPath(firstPath)
          : firstPath
        : undefined;
      return { paths: rawPaths, folderPath };
    } catch {
      return { paths: [] };
    }
  }

  async deleteItem(itemId: string): Promise<void> {
    try {
      await this.runWithHardTimeout((signal) =>
        this.client.delete(this.apiPath(`/Items/${itemId}`), { signal })
      );
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number }; status?: number })?.response?.status ??
        (err as { status?: number })?.status;
      if (status === 401 || status === 403) {
        throw new ApiError(
          '当前账号没有服务端删除权限，请在服务端为用户开启“允许删除媒体”权限',
          'AUTH_FAILED',
          status
        );
      }
      if (status === 404) {
        throw new ApiError('服务端未找到该媒体项，可能已被删除', 'NOT_FOUND', 404);
      }
      throw err;
    }
  }

  async deleteMediaFolder(
    item: JellyfinItem,
    overrideTargetId?: string
  ): Promise<{ deletedItemId: string; deletedPaths: string[] }> {
    const targetId = overrideTargetId || item.Id;
    const info = await withTimeout(this.getDeleteInfo(targetId), 3000).catch(
      (): DeleteMediaInfo => ({ paths: [] })
    );
    const fallbackPath = extractParentFolderPath(item.Path) || item.Path;
    const deletedPaths =
      info.paths.length > 0 ? info.paths : fallbackPath ? [fallbackPath] : [];
    await this.deleteItem(targetId);
    return { deletedItemId: targetId, deletedPaths };
  }

  async logoutSession(): Promise<void> {
    try {
      await this.client.post(this.apiPath('/Sessions/Logout'));
    } catch {
      // Best-effort server session revocation
    }
  }
}
