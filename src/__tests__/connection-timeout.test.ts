import axios from 'axios';
import {
  withTimeout,
  fetchWithTimeout,
  RequestTimeoutError,
} from '../services/network/timeout-helper';
import { detectServer } from '../services/api/server-detector';
import { ApiError } from '../services/api/errors';
import { WebDavClient } from '../services/webdav/webdav-client';
import { OpenListClient } from '../services/openlist/openlist-client';

describe('Connection Timeout Enforcement', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('rejects with RequestTimeoutError when promise hangs past timeoutMs', async () => {
    const neverResolves = new Promise<string>(() => {});
    await expect(withTimeout(neverResolves, 30)).rejects.toThrow(RequestTimeoutError);
  });

  it('aborts and rejects with RequestTimeoutError in fetchWithTimeout when fetch hangs', async () => {
    const abortSignals: AbortSignal[] = [];
    (globalThis as any).fetch = jest.fn((_url: string, init?: RequestInit) => {
      if (init?.signal) {
        abortSignals.push(init.signal);
      }
      return new Promise(() => {});
    });

    await expect(fetchWithTimeout('http://10.255.255.1:8096', {}, 30)).rejects.toThrow(
      RequestTimeoutError
    );
    expect(abortSignals).toHaveLength(1);
    expect(abortSignals[0].aborted).toBe(true);
  });

  it('detectServer fails fast with TIMEOUT ApiError on hanging host without probing secondary paths', async () => {
    const getSpy = jest.spyOn(axios, 'get').mockImplementation(() => new Promise(() => {}));

    await expect(detectServer('http://10.255.255.1:8096', undefined, 40)).rejects.toMatchObject({
      name: 'ApiError',
      code: 'TIMEOUT',
    } satisfies Partial<ApiError>);

    expect(getSpy).toHaveBeenCalledTimes(1);
  });

  it('WebDavClient.testConnection rejects with RequestTimeoutError when server does not respond', async () => {
    (globalThis as any).fetch = jest.fn(() => new Promise(() => {}));

    const client = new WebDavClient({
      url: 'http://10.255.255.1:5005',
      timeoutMs: 30,
    });

    await expect(client.testConnection('/')).rejects.toThrow(RequestTimeoutError);
  });

  it('OpenListClient.listFiles rejects with RequestTimeoutError when server does not respond', async () => {
    (globalThis as any).fetch = jest.fn(() => new Promise(() => {}));

    const client = new OpenListClient({
      url: 'http://10.255.255.1:5244',
      timeoutMs: 30,
    });

    await expect(client.listFiles('/')).rejects.toThrow(RequestTimeoutError);
  });
});
