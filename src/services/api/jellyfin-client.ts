import { create, AxiosInstance } from 'axios';
import { ApiError } from './errors';
import { maskSensitiveData } from './url-helper';
import { APP_CLIENT_ID, APP_VERSION } from '../../core/constants/version';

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
  DeliveryUrl?: string;
}

export interface JellyfinMediaSource {
  Id: string;
  Protocol?: string;
  Path?: string;
  Type?: string;
  MediaStreams?: JellyfinMediaStream[];
}

export interface JellyfinPerson {
  Id?: string;
  Name: string;
  Role?: string;
  Type?: string;
  PrimaryImageTag?: string;
}

export interface JellyfinItem {
  Id: string;
  Name: string;
  Type: string;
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
  PrimaryImageAspectRatio?: number;
  ImageTags?: { Primary?: string; Backdrop?: string; Thumb?: string };
  BackdropImageTags?: string[];
  MediaSources?: JellyfinMediaSource[];
  MediaStreams?: JellyfinMediaStream[];
  ChildCount?: number;
  RunTimeTicks?: number;
  UserData?: { PlaybackPositionTicks?: number; Played?: boolean; LastPlayedDate?: string };
  DateCreated?: string;
  Genres?: string[];
  People?: JellyfinPerson[];
  Artists?: string[];
  ArtistItems?: { Id: string; Name: string }[];
  Album?: string;
  AlbumArtist?: string;
  AlbumId?: string;
  AlbumPrimaryImageTag?: string;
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

export class JellyfinClient {
  protected client: AxiosInstance;
  public baseUrl: string;
  public accessToken?: string;
  public userId?: string;
  protected onUnauthorized?: () => void;

  constructor(
    baseUrl: string,
    accessToken?: string,
    userId?: string,
    options?: JellyfinClientOptions
  ) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.accessToken = accessToken;
    this.userId = userId;
    this.onUnauthorized = options?.onUnauthorized;

    this.client = create({
      baseURL: this.baseUrl,
      timeout: options?.timeout ?? 10000,
      headers: this.getHeaders(),
    });

    this.setupInterceptors();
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
          this.onUnauthorized?.();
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
    const response = await this.client.get('/system/info/public');
    return response.data;
  }

  async authenticate(
    username: string,
    password: string
  ): Promise<{ accessToken: string; userId: string; user: JellyfinUser }> {
    const response = await this.client.post('/Users/AuthenticateByName', {
      Username: username,
      Pw: password,
    });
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
    const response = await this.client.get(`/Users/${this.userId}/Views`);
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
    if (parentId) {
      params.ParentId = parentId;
    }
    const response = await this.client.get(`/Users/${this.userId}/Items`, { params });
    return response.data.Items || [];
  }

  async getItemDetails(itemId: string): Promise<JellyfinItem> {
    if (!this.userId) {
      throw new ApiError('未登录或 UserId 不存在', 'AUTH_FAILED');
    }
    const response = await this.client.get(`/Users/${this.userId}/Items/${itemId}`, {
      params: {
        Fields:
          'PrimaryImageAspectRatio,BasicSyncInfo,Path,MediaSources,MediaStreams,Overview,Genres,People',
      },
    });
    return response.data;
  }

  async getContinueWatching(): Promise<JellyfinItem[]> {
    if (!this.userId) {
      throw new ApiError('未登录或 UserId 不存在', 'AUTH_FAILED');
    }
    const response = await this.client.get(`/Users/${this.userId}/Items/Resume`, {
      params: {
        Fields: 'PrimaryImageAspectRatio,BasicSyncInfo,Overview,ProductionYear,CommunityRating,UserData',
        ImageTypeLimit: 1,
        EnableImageTypes: 'Primary,Backdrop,Thumb',
        MediaTypes: 'Video',
      },
    });
    return response.data.Items || [];
  }

  async getLatestMedia(parentId?: string, limit = 16): Promise<JellyfinItem[]> {
    if (!this.userId) {
      throw new ApiError('未登录或 UserId 不存在', 'AUTH_FAILED');
    }
    const endpoint = parentId
      ? `/Users/${this.userId}/Items/Latest`
      : `/Users/${this.userId}/Items`;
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
    const response = await this.client.get(endpoint, { params });
    return Array.isArray(response.data) ? response.data : response.data.Items || [];
  }

  async getSeasons(seriesId: string): Promise<JellyfinItem[]> {
    if (!this.userId) {
      throw new ApiError('未登录或 UserId 不存在', 'AUTH_FAILED');
    }
    const response = await this.client.get(`/Shows/${seriesId}/Seasons`, {
      params: {
        UserId: this.userId,
        Fields: 'PrimaryImageAspectRatio,BasicSyncInfo,Overview,UserData',
      },
    });
    return response.data.Items || [];
  }

  async getEpisodes(seriesId: string, seasonId: string): Promise<JellyfinItem[]> {
    if (!this.userId) {
      throw new ApiError('未登录或 UserId 不存在', 'AUTH_FAILED');
    }
    const response = await this.client.get(`/Shows/${seriesId}/Episodes`, {
      params: {
        SeasonId: seasonId,
        UserId: this.userId,
        Fields:
          'PrimaryImageAspectRatio,BasicSyncInfo,Path,MediaSources,MediaStreams,Overview,RunTimeTicks,UserData',
      },
    });
    return response.data.Items || [];
  }

  async getLyrics(itemId: string): Promise<JellyfinLyrics | null> {
    try {
      const response = await this.client.get(`/Audio/${itemId}/Lyrics`);
      const lines = response.data?.Lyrics;
      if (!Array.isArray(lines) || lines.length === 0) return null;
      return response.data as JellyfinLyrics;
    } catch {
      return null;
    }
  }

  getImageUrl(itemId: string, imageType = 'Primary', maxHeight = 500): string {
    return `${this.baseUrl}/Items/${itemId}/Images/${imageType}?maxHeight=${maxHeight}&quality=90`;
  }

  getStreamingUrl(
    itemId: string,
    mediaSourceId: string,
    mode: 'direct' | 'transcode' = 'direct',
    playSessionId?: string
  ): string {
    if (mode === 'transcode') {
      const params = new URLSearchParams({
        MediaSourceId: mediaSourceId,
        api_key: this.accessToken || '',
        PlaySessionId: playSessionId || '',
        MaxStreamingBitrate: '6000000',
        SegmentContainer: 'ts',
        VideoCodec: 'h264',
        AudioCodec: 'aac',
      });
      return `${this.baseUrl}/Videos/${itemId}/master.m3u8?${params.toString()}`;
    }
    const params = new URLSearchParams({
      MediaSourceId: mediaSourceId,
      api_key: this.accessToken || '',
      Static: 'true',
    });
    return `${this.baseUrl}/Videos/${itemId}/stream?${params.toString()}`;
  }

  getAudioStreamUrl(itemId: string, container = 'mp3'): string {
    const params = new URLSearchParams({
      Static: 'true',
      api_key: this.accessToken || '',
      Container: container,
    });
    return `${this.baseUrl}/Audio/${itemId}/stream?${params.toString()}`;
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
    await this.client.post('/Sessions/Playing', {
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
    const endpoint = isFinished ? '/Sessions/Playing/Stopped' : '/Sessions/Playing/Progress';
    await this.client.post(endpoint, {
      ItemId: itemId,
      MediaSourceId: mediaSourceId,
      PositionTicks: positionTicks,
      IsPaused: isPaused,
      PlayMethod: playMethod,
      ...(playSessionId ? { PlaySessionId: playSessionId } : {}),
    });
  }
}
