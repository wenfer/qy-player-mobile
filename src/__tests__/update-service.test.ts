import { UpdateService, parseVersionCode } from '../services/update/update-service';
import { useUpdateStore } from '../stores/update-store';
import { APP_VERSION } from '../core/constants/version';

describe('UpdateService & useUpdateStore Specification', () => {
  beforeEach(() => {
    useUpdateStore.getState().reset();
  });

  it('correctly parses version string into comparable number', () => {
    expect(parseVersionCode('26.47.01')).toBe(264701);
    expect(parseVersionCode('v26.48.02')).toBe(264802);
    expect(parseVersionCode('26.05.10')).toBe(260510);
    expect(parseVersionCode('')).toBe(0);
  });

  it('checks for update and reports up-to-date when current matches latest', async () => {
    const result = await UpdateService.checkForUpdate(false);
    expect(result.currentVersion).toBe(APP_VERSION);
    expect(result.hasUpdate).toBe(false);
  });

  it('reports update available when forceMockUpdate is true', async () => {
    const result = await UpdateService.checkForUpdate(true);
    expect(result.hasUpdate).toBe(true);
    expect(result.releaseInfo).toBeDefined();
    expect(result.releaseInfo?.releaseNotes.length).toBeGreaterThan(0);
  });

  it('tracks download progress in update service', async () => {
    const progressList: number[] = [];
    await UpdateService.downloadUpdate((p) => {
      progressList.push(p);
    });
    expect(progressList.length).toBeGreaterThan(0);
    expect(progressList[progressList.length - 1]).toBe(100);
  });

  it('runs complete update lifecycle in useUpdateStore', async () => {
    const store = useUpdateStore.getState();
    expect(store.status).toBe('idle');

    // 1. Check for update (available)
    await useUpdateStore.getState().checkForUpdates(true);
    expect(useUpdateStore.getState().status).toBe('available');
    expect(useUpdateStore.getState().releaseInfo).toBeDefined();

    // 2. Start one-click update
    await useUpdateStore.getState().startUpdate();
    expect(useUpdateStore.getState().status).toBe('ready');
    expect(useUpdateStore.getState().progress).toBe(100);

    // 3. Install & restart
    await useUpdateStore.getState().installAndRestart();
    expect(useUpdateStore.getState().status).toBe('idle');
  });

  it('handles up-to-date state in useUpdateStore', async () => {
    await useUpdateStore.getState().checkForUpdates(false);
    expect(useUpdateStore.getState().status).toBe('up-to-date');
    expect(useUpdateStore.getState().lastCheckedTime).toBeDefined();
  });
});
