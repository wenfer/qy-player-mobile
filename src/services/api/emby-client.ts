import {
  JellyfinClient,
  JellyfinServerInfo,
  JellyfinLibrary,
  JellyfinItem,
  JellyfinUser,
  DeleteMediaInfo,
  extractParentFolderPath,
} from './jellyfin-client';
import { ApiError } from './errors';

export class EmbyClient extends JellyfinClient {
  async discover(): Promise<JellyfinServerInfo> {
    const response = await this.runWithHardTimeout((signal) =>
      this.client.get('/emby/system/info/public', { signal })
    );
    return response.data;
  }

  async authenticate(
    username: string,
    password: string
  ): Promise<{ accessToken: string; userId: string; user: JellyfinUser }> {
    const response = await this.runWithHardTimeout((signal) =>
      this.client.post(
        '/emby/Users/AuthenticateByName',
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
    const response = await this.client.get(`/emby/Users/${this.userId}/Views`);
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
    const response = await this.client.get(`/emby/Users/${this.userId}/Items`, { params });
    return response.data.Items || [];
  }

  async getItemDetails(itemId: string): Promise<JellyfinItem> {
    if (!this.userId) {
      throw new ApiError('未登录或 UserId 不存在', 'AUTH_FAILED');
    }
    const response = await this.client.get(`/emby/Users/${this.userId}/Items/${itemId}`, {
      params: {
        Fields:
          'PrimaryImageAspectRatio,BasicSyncInfo,Path,MediaSources,MediaStreams,Overview,Genres,People,Studios,CriticRating,Chapters,ProviderIds',
      },
    });
    return response.data;
  }

  async getContinueWatching(): Promise<JellyfinItem[]> {
    if (!this.userId) {
      throw new ApiError('未登录或 UserId 不存在', 'AUTH_FAILED');
    }
    const response = await this.client.get(`/emby/Users/${this.userId}/Items/Resume`, {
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
      ? `/emby/Users/${this.userId}/Items/Latest`
      : `/emby/Users/${this.userId}/Items`;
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
    const response = await this.client.get(`/emby/Shows/${seriesId}/Seasons`, {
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
    const response = await this.client.get(`/emby/Shows/${seriesId}/Episodes`, {
      params: {
        SeasonId: seasonId,
        UserId: this.userId,
        Fields:
          'PrimaryImageAspectRatio,BasicSyncInfo,Path,MediaSources,MediaStreams,Overview,RunTimeTicks,UserData',
      },
    });
    return response.data.Items || [];
  }

  getImageUrl(itemId: string, imageType = 'Primary', maxHeight = 500): string {
    return `${this.baseUrl}/emby/Items/${itemId}/Images/${imageType}?maxHeight=${maxHeight}&quality=90`;
  }

  override getBackdropImageUrl(itemId: string, index = 0, tag?: string, maxHeight = 540): string {
    const tagParam = tag ? `&tag=${encodeURIComponent(tag)}` : '';
    return `${this.baseUrl}/emby/Items/${itemId}/Images/Backdrop/${index}?maxHeight=${maxHeight}&quality=90${tagParam}`;
  }

  override getScreenshotImageUrl(itemId: string, index = 0, tag?: string, maxHeight = 540): string {
    const tagParam = tag ? `&tag=${encodeURIComponent(tag)}` : '';
    return `${this.baseUrl}/emby/Items/${itemId}/Images/Screenshot/${index}?maxHeight=${maxHeight}&quality=90${tagParam}`;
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
      return `${this.baseUrl}/emby/Videos/${itemId}/master.m3u8?${params.toString()}`;
    }
    const params = new URLSearchParams({
      MediaSourceId: mediaSourceId,
      api_key: this.accessToken || '',
      Static: 'true',
    });
    return `${this.baseUrl}/emby/Videos/${itemId}/stream?${params.toString()}`;
  }

  override getAudioStreamUrl(itemId: string, container = 'mp3'): string {
    const params = new URLSearchParams({
      Static: 'true',
      api_key: this.accessToken || '',
      Container: container,
    });
    return `${this.baseUrl}/emby/Audio/${itemId}/stream?${params.toString()}`;
  }

  override async getLyrics(itemId: string) {
    try {
      const response = await this.client.get(`/emby/Audio/${itemId}/Lyrics`);
      const lines = response.data?.Lyrics;
      if (!Array.isArray(lines) || lines.length === 0) return null;
      return response.data;
    } catch {
      return null;
    }
  }

  async reportPlayingStart(
    itemId: string,
    mediaSourceId: string,
    playSessionId: string,
    playMethod: 'DirectPlay' | 'Transcode' | 'DirectStream' = 'DirectPlay'
  ): Promise<void> {
    await this.client.post('/emby/Sessions/Playing', {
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
    const endpoint = isFinished ? '/emby/Sessions/Playing/Stopped' : '/emby/Sessions/Playing/Progress';
    await this.client.post(endpoint, {
      ItemId: itemId,
      MediaSourceId: mediaSourceId,
      PositionTicks: positionTicks,
      IsPaused: isPaused,
      PlayMethod: playMethod,
      ...(playSessionId ? { PlaySessionId: playSessionId } : {}),
    });
  }

  override async getDeleteInfo(itemId: string): Promise<DeleteMediaInfo> {
    try {
      const response = await this.runWithHardTimeout((signal) =>
        this.client.get(`/emby/Items/${itemId}/DeleteInfo`, { signal })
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

  override async deleteItem(itemId: string): Promise<void> {
    const extractStatus = (err: unknown): number | undefined =>
      (err as { response?: { status?: number }; status?: number })?.response?.status ??
      (err as { status?: number })?.status;

    try {
      await this.runWithHardTimeout((signal) =>
        this.client.delete(`/emby/Items/${itemId}`, { signal })
      );
    } catch (err: unknown) {
      const status = extractStatus(err);
      if (status === 404 || status === 405) {
        try {
          await this.runWithHardTimeout((signal) =>
            this.client.post('/emby/Items/Delete', null, {
              params: { Ids: itemId },
              signal,
            })
          );
          return;
        } catch (fallbackErr: unknown) {
          const fbStatus = extractStatus(fallbackErr);
          if (fbStatus === 401 || fbStatus === 403) {
            throw new ApiError(
              '当前账号没有服务端删除权限，请在 Emby 服务端为用户开启“允许删除媒体”权限',
              'AUTH_FAILED',
              fbStatus
            );
          }
          if (fbStatus === 404) {
            throw new ApiError('服务端未找到该媒体项，可能已被删除', 'NOT_FOUND', 404);
          }
          throw fallbackErr;
        }
      }
      if (status === 401 || status === 403) {
        throw new ApiError(
          '当前账号没有服务端删除权限，请在 Emby 服务端为用户开启“允许删除媒体”权限',
          'AUTH_FAILED',
          status
        );
      }
      throw err;
    }
  }
}
