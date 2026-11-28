import axios, { isAxiosError } from 'axios';
import {
  LICENSE_MAX_DEVICES,
  errResult,
  okResult,
  type LicenseActionResult,
} from './types';
import { isTimeoutError, withTimeout } from '../network/timeout-helper';

export interface ActivateRequestBody {
  productId: string;
  licenseKey: string;
  machineId: string;
  deviceName: string;
  platform: string;
  appVersion: string;
}

export interface ActivateResponseData {
  token: string;
  maxDevices?: number;
}

export interface DeactivateRequestBody {
  productId: string;
  licenseId: string;
  machineId: string;
}

export interface CheckStatusParams {
  productId: string;
  licenseId: string;
  machineId: string;
}

export interface CheckStatusResponseData {
  status: 'active' | 'revoked' | 'expired';
  token?: string;
}

export interface LicenseServerClient {
  activate(serverUrl: string, body: ActivateRequestBody): Promise<LicenseActionResult<ActivateResponseData>>;
  deactivate(
    serverUrl: string,
    body: DeactivateRequestBody
  ): Promise<LicenseActionResult<{ deactivated: boolean }>>;
  checkStatus(
    serverUrl: string,
    params: CheckStatusParams
  ): Promise<LicenseActionResult<CheckStatusResponseData>>;
}

interface ServerErrorBody {
  code?: string;
  error?: string;
  message?: string;
  maxDevices?: number;
}

function joinUrl(base: string, path: string): string {
  return `${base.replace(/\/+$/, '')}${path}`;
}

function mapServerFailure<T>(error: unknown): LicenseActionResult<T> {
  if (isTimeoutError(error)) {
    return errResult('TIMEOUT', '连接激活服务器超时，请检查网络或稍后重试', { retryable: true });
  }

  if (!isAxiosError(error)) {
    return errResult('NETWORK_ERROR', error instanceof Error ? error.message : '请求激活服务器失败', {
      retryable: true,
    });
  }

  if (error.code === 'ECONNABORTED' || error.message.toLowerCase().includes('timeout')) {
    return errResult('TIMEOUT', '连接激活服务器超时，请检查网络或稍后重试', { retryable: true });
  }

  const status = error.response?.status;
  const body = (error.response?.data ?? {}) as ServerErrorBody;
  const code = body.code ?? body.error ?? '';

  // Prioritize server `body.code` per CLIENT-INTEGRATION-GUIDE §5.4
  if (code === 'MAX_DEVICES_REACHED' || status === 409) {
    const limit = typeof body.maxDevices === 'number' ? body.maxDevices : LICENSE_MAX_DEVICES;
    return errResult(
      'MAX_DEVICES_REACHED',
      body.message || `已达到设备激活上限（最多 ${limit} 台），请先在旧设备解绑或前往网页门户移除旧设备`,
      { maxDevices: limit }
    );
  }
  if (code === 'PRODUCT_MISMATCH') {
    return errResult('PRODUCT_MISMATCH', body.message || '该激活码不属于当前软件产品');
  }
  if (code === 'LICENSE_REVOKED') {
    return errResult('LICENSE_REVOKED', body.message || '该激活码已被停用或退款吊销');
  }
  if (code === 'LICENSE_EXPIRED') {
    return errResult('LICENSE_EXPIRED', body.message || '该激活码已过期');
  }
  if (code === 'INVALID_KEY' || status === 400 || status === 404) {
    return errResult('INVALID_KEY', body.message || '激活码无效，请检查是否输入有误');
  }
  if (code === 'RATE_LIMITED' || status === 429) {
    return errResult('RATE_LIMITED', body.message || '请求过于频繁，请稍后再试', { retryable: true });
  }
  if (status === 403) {
    return errResult('LICENSE_REVOKED', body.message || '该激活码已被停用或无权使用');
  }

  if (!error.response) {
    return errResult('NETWORK_ERROR', '无法连接到激活服务器，可改用离线激活码解锁', {
      retryable: true,
    });
  }

  return errResult('INVALID_RESPONSE', body.message || `激活服务器返回异常 (HTTP ${status})`, {
    retryable: status !== undefined && status >= 500,
  });
}

export function createLicenseServerClient(timeoutMs = 10_000): LicenseServerClient {
  return {
    async activate(serverUrl, body) {
      const controller = new AbortController();
      try {
        const res = await withTimeout(
          axios.post<{ token?: string; maxDevices?: number }>(
            joinUrl(serverUrl, '/v1/license/activate'),
            body,
            { timeout: timeoutMs, signal: controller.signal }
          ),
          timeoutMs,
          { onTimeout: () => controller.abort() }
        );
        if (!res.data || typeof res.data.token !== 'string' || !res.data.token.trim()) {
          return errResult('INVALID_RESPONSE', '激活服务器未返回有效授权凭证');
        }
        return okResult({
          token: res.data.token.trim(),
          ...(typeof res.data.maxDevices === 'number' ? { maxDevices: res.data.maxDevices } : {}),
        });
      } catch (e) {
        return mapServerFailure(e);
      }
    },

    async deactivate(serverUrl, body) {
      const controller = new AbortController();
      try {
        const res = await withTimeout(
          axios.post<{ deactivated?: boolean }>(
            joinUrl(serverUrl, '/v1/license/deactivate'),
            body,
            { timeout: timeoutMs, signal: controller.signal }
          ),
          timeoutMs,
          { onTimeout: () => controller.abort() }
        );
        return okResult({ deactivated: res.data?.deactivated !== false });
      } catch (e) {
        return mapServerFailure(e);
      }
    },

    async checkStatus(serverUrl, params) {
      const controller = new AbortController();
      try {
        const res = await withTimeout(
          axios.get<{ status?: string; token?: string }>(
            joinUrl(serverUrl, '/v1/license/status'),
            {
              params,
              timeout: timeoutMs,
              signal: controller.signal,
            }
          ),
          timeoutMs,
          { onTimeout: () => controller.abort() }
        );
        const st = res.data?.status;
        if (st !== 'active' && st !== 'revoked' && st !== 'expired') {
          return errResult('INVALID_RESPONSE', '授权状态响应格式无效');
        }
        return okResult({
          status: st,
          ...(typeof res.data?.token === 'string' && res.data.token.trim()
            ? { token: res.data.token.trim() }
            : {}),
        });
      } catch (e) {
        return mapServerFailure(e);
      }
    },
  };
}
