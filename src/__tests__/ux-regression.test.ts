import axios from 'axios';
import { CustomSourceStorageService } from '../services/storage/storage-service';
import { CustomSourceConfig } from '../services/storage/types';
import { LanDiscoveryService } from '../services/discovery/lan-discovery';
import { SubsonicClient } from '../services/music-source/subsonic-client';
import { RequestTimeoutError } from '../services/network/timeout-helper';
import { createLicenseServerClient } from '../services/license/client';
import { usePan115Store } from '../stores/pan115-store';
import { pan115Client } from '../services/pan115/pan115-client';

describe('UX Regression Fixes', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('CustomSourceStorageService.subscribe notifies on add, update, and remove', () => {
    CustomSourceStorageService.saveCustomSources([]);
    const listener = jest.fn();
    const unsubscribe = CustomSourceStorageService.subscribe(listener);

    const src: CustomSourceConfig = {
      id: 'sub_test_1',
      name: 'Test DAV',
      type: 'webdav',
      url: 'http://192.168.1.50:5005',
      createdAt: 1700000000000,
    };

    CustomSourceStorageService.addCustomSource(src);
    expect(listener).toHaveBeenCalledTimes(1);

    CustomSourceStorageService.updateCustomSource({ ...src, name: 'Test DAV 2' });
    expect(listener).toHaveBeenCalledTimes(2);

    CustomSourceStorageService.removeCustomSource(src.id);
    expect(listener).toHaveBeenCalledTimes(3);

    unsubscribe();
    CustomSourceStorageService.addCustomSource(src);
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it('LanDiscoveryService.probeLocalServers honors timeoutMs and AbortSignal without hanging', async () => {
    const getSpy = jest.spyOn(axios, 'get').mockImplementation(() => new Promise(() => {}));

    const results = await LanDiscoveryService.probeLocalServers('http://10.255.255.2:8096', undefined, {
      timeoutMs: 25,
    });
    expect(results).toEqual([]);
    // Fast-fail: 9 candidate URLs * 1 timed-out endpoint each (not 2 endpoints per hanging host)
    expect(getSpy).toHaveBeenCalledTimes(9);

    getSpy.mockClear();
    const controller = new AbortController();
    controller.abort();
    const abortedResults = await LanDiscoveryService.probeLocalServers(undefined, undefined, {
      signal: controller.signal,
      timeoutMs: 25,
    });
    expect(abortedResults).toEqual([]);
    expect(getSpy).not.toHaveBeenCalled();
  });

  it('SubsonicClient.ping rejects with RequestTimeoutError when fetch hangs', async () => {
    (globalThis as any).fetch = jest.fn(() => new Promise(() => {}));
    const client = new SubsonicClient({
      id: 'sub_1',
      url: 'http://10.255.255.3:4533',
      username: 'alice',
      password: 'secret',
    });

    await expect(
      (client as unknown as { request: (v: string, e?: unknown, t?: number) => Promise<unknown> }).request(
        'ping',
        undefined,
        30
      )
    ).rejects.toThrow(RequestTimeoutError);
  });

  it('createLicenseServerClient.activate returns TIMEOUT when axios hangs', async () => {
    jest.spyOn(axios, 'post').mockImplementation(() => new Promise(() => {}));
    const client = createLicenseServerClient(30);
    const res = await client.activate('https://license.example.com', {
      productId: 'qy-player-mobile',
      licenseKey: 'TEST-KEY',
      machineId: 'm1',
      deviceName: 'Phone',
      platform: 'android',
      appVersion: '26.48.27',
    });

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe('TIMEOUT');
    }
  });

  it('usePan115Store.loginWithCookies surfaces timeout error message when checkLoginStatus times out', async () => {
    jest
      .spyOn(pan115Client, 'checkLoginStatus')
      .mockRejectedValueOnce(new Error('连接 115 网盘超时，请检查网络连接'));

    const ok = await usePan115Store.getState().loginWithCookies('UID=1; CID=2; SEID=3;');
    expect(ok).toBe(false);
    expect(usePan115Store.getState().errorMessage).toBe('连接 115 网盘超时，请检查网络连接');
  });
});
