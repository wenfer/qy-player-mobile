import { RequestTimeoutError } from '../network/timeout-helper';

export type ApiErrorCode =
  | 'INVALID_URL'
  | 'NETWORK_ERROR'
  | 'TIMEOUT'
  | 'AUTH_FAILED'
  | 'NOT_FOUND'
  | 'SERVER_ERROR'
  | 'UNKNOWN';

export class ApiError extends Error {
  public readonly code: ApiErrorCode;
  public readonly status?: number;
  public readonly rawError?: unknown;

  constructor(message: string, code: ApiErrorCode = 'UNKNOWN', status?: number, rawError?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.rawError = rawError;
  }

  static fromAxiosError(error: any): ApiError {
    if (error instanceof ApiError) {
      return error;
    }
    if (
      error instanceof RequestTimeoutError ||
      error?.code === 'TIMEOUT' ||
      error?.code === 'ECONNABORTED' ||
      (error?.message && String(error.message).includes('timeout'))
    ) {
      return new ApiError(
        error?.message || '连接服务器超时，请检查服务器网络或端口',
        'TIMEOUT',
        undefined,
        error
      );
    }
    if (!error?.response) {
      return new ApiError('无法连接到服务器，请检查地址是否正确及网络状态', 'NETWORK_ERROR', undefined, error);
    }

    const status = error.response.status;
    if (status === 401 || status === 403) {
      return new ApiError('用户名或密码错误，请重新输入', 'AUTH_FAILED', status, error);
    }
    if (status === 404) {
      return new ApiError('未找到 Jellyfin/Emby 服务接口，请检查地址及路径', 'NOT_FOUND', status, error);
    }
    if (status >= 500) {
      return new ApiError('服务端内部异常，请检查服务器日志', 'SERVER_ERROR', status, error);
    }

    const msg = error.response.data?.message || error.message || '请求失败';
    return new ApiError(msg, 'UNKNOWN', status, error);
  }
}
