import { JellyfinClient, JellyfinClientOptions } from './jellyfin-client';
import { ApiError } from './errors';

export class EmbyClient extends JellyfinClient {
  constructor(
    baseUrl: string,
    accessToken?: string,
    userId?: string,
    options?: JellyfinClientOptions
  ) {
    super(baseUrl, accessToken, userId, options);
    this.client.defaults.baseURL = this.apiRootUrl;
  }

  protected override get apiPrefix(): string {
    return '/emby';
  }

  protected override get apiRootUrl(): string {
    return this.baseUrl.replace(/\/emby$/i, '');
  }

  override async deleteItem(itemId: string): Promise<void> {
    const extractStatus = (err: unknown): number | undefined =>
      (err as { response?: { status?: number }; status?: number })?.response?.status ??
      (err as { status?: number })?.status;

    try {
      await this.runWithHardTimeout((signal) =>
        this.client.delete(this.apiPath(`/Items/${itemId}`), { signal })
      );
    } catch (err: unknown) {
      const status = extractStatus(err);
      if (status === 404 || status === 405) {
        try {
          await this.runWithHardTimeout((signal) =>
            this.client.post(this.apiPath('/Items/Delete'), null, {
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
