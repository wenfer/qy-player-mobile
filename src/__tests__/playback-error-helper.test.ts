import {
  extractHttpStatusCode,
  formatPlaybackErrorMessage,
  isNonRetryableHttpStatus,
} from '../services/playback/playback-error-helper';
import { resolveFallbackDecision } from '../services/playback/playback-session-controller';

describe('playback-error-helper', () => {
  describe('extractHttpStatusCode', () => {
    it('extracts structured httpStatusCode / errorCode from player error payloads', () => {
      expect(
        extractHttpStatusCode({ error: { httpStatusCode: 403, errorString: 'ffmpeg: HTTP error 403 Forbidden' } })
      ).toBe(403);
      expect(
        extractHttpStatusCode({ error: { errorCode: '502', errorString: 'Bad Gateway' } })
      ).toBe(502);
      expect(
        extractHttpStatusCode({ statusCode: 404 })
      ).toBe(404);
      expect(
        extractHttpStatusCode({ error: { errorCode: '22004' } })
      ).toBeUndefined();
    });

    it('extracts HTTP 4xx/5xx status codes from mpv/FFmpeg and AVPlayer error strings', () => {
      expect(
        extractHttpStatusCode({ error: { errorString: 'ffmpeg: Server returned 404 Not Found' } })
      ).toBe(404);
      expect(
        extractHttpStatusCode({ error: { errorString: 'https: HTTP error 403 Forbidden' } })
      ).toBe(403);
      expect(
        extractHttpStatusCode({ error: { errorString: 'Response code: 503 Service Unavailable' } })
      ).toBe(503);
      expect(
        extractHttpStatusCode({ error: { localizedDescription: 'HTTP status code 502' } })
      ).toBe(502);
      expect(
        extractHttpStatusCode('HTTP/1.1 401 Unauthorized')
      ).toBe(401);
    });
  });

  describe('formatPlaybackErrorMessage', () => {
    it('returns clear localized messages for known HTTP status codes', () => {
      expect(formatPlaybackErrorMessage({ error: { httpStatusCode: 401 } })).toEqual({
        httpStatusCode: 401,
        message: '登录凭证已失效（HTTP 401），请重新登录',
      });
      expect(
        formatPlaybackErrorMessage({ error: { errorString: 'ffmpeg: HTTP error 403 Forbidden' } })
      ).toEqual({
        httpStatusCode: 403,
        message: '无权访问或链接已过期（HTTP 403），请重试或刷新媒体源',
      });
      expect(
        formatPlaybackErrorMessage({ error: { errorString: 'Server returned 404 Not Found' } })
      ).toEqual({
        httpStatusCode: 404,
        message: '视频文件不存在或已移除（HTTP 404），请刷新媒体库',
      });
      expect(
        formatPlaybackErrorMessage({ error: { errorString: 'HTTP status code 502' } })
      ).toEqual({
        httpStatusCode: 502,
        message: '媒体服务器网关异常（HTTP 502），请检查反代或后端',
      });
      expect(
        formatPlaybackErrorMessage({ error: { errorString: 'Response code: 504' } })
      ).toEqual({
        httpStatusCode: 504,
        message: '媒体服务器响应超时（HTTP 504），请检查网络或服务端',
      });
    });

    it('handles generic 4xx and 5xx HTTP status codes', () => {
      expect(formatPlaybackErrorMessage({ error: { httpStatusCode: 418 } })).toEqual({
        httpStatusCode: 418,
        message: '服务端拒绝播放请求（HTTP 418），请检查权限或链接',
      });
      expect(formatPlaybackErrorMessage({ error: { httpStatusCode: 522 } })).toEqual({
        httpStatusCode: 522,
        message: '媒体服务器返回异常（HTTP 522），请稍后重试',
      });
    });

    it('handles timeout, connection, SSL errors and hides raw internal strings', () => {
      expect(
        formatPlaybackErrorMessage({ error: { errorString: 'stream: Connection timed out' } })
      ).toEqual({
        message: '连接媒体服务器超时，请检查网络状态',
      });
      expect(
        formatPlaybackErrorMessage({ error: { errorString: 'ffmpeg: Connection refused' } })
      ).toEqual({
        message: '无法连接媒体服务器，请检查网络或服务器地址',
      });
      expect(
        formatPlaybackErrorMessage({ error: { errorString: 'TLS handshake failed: certificate verify failed' } })
      ).toEqual({
        message: '安全连接失败（SSL/TLS），请检查服务器证书',
      });
      expect(
        formatPlaybackErrorMessage({ error: { errorString: 'stream: Failed to open https://example.com' } })
      ).toEqual({
        message: '视频暂时无法播放，请稍后重试',
      });
    });
  });

  describe('non-retryable HTTP status fallback guard', () => {
    it('identifies non-retryable HTTP status codes', () => {
      expect(isNonRetryableHttpStatus(401)).toBe(true);
      expect(isNonRetryableHttpStatus(403)).toBe(true);
      expect(isNonRetryableHttpStatus(404)).toBe(true);
      expect(isNonRetryableHttpStatus(410)).toBe(true);
      expect(isNonRetryableHttpStatus(429)).toBe(true);
      expect(isNonRetryableHttpStatus(500)).toBe(false);
      expect(isNonRetryableHttpStatus(undefined)).toBe(false);
    });

    it('skips transcode fallback for non-retryable HTTP errors while allowing 5xx/codec fallback', () => {
      for (const status of [401, 403, 404, 410, 429]) {
        const decision = resolveFallbackDecision({
          streamMode: 'direct',
          hasClient: true,
          hasMediaSources: true,
          hasCustomStreamUrl: false,
          hasAttemptedFallback: false,
          currentTimeSeconds: 30,
          httpStatusCode: status,
        });
        expect(decision.action).toBe('terminal_error');
      }

      const retryableDecision = resolveFallbackDecision({
        streamMode: 'direct',
        hasClient: true,
        hasMediaSources: true,
        hasCustomStreamUrl: false,
        hasAttemptedFallback: false,
        currentTimeSeconds: 30,
        httpStatusCode: 500,
      });
      expect(retryableDecision.action).toBe('fallback_transcode');
    });
  });
});
