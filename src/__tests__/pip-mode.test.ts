import { usePiPStore, PiPSession } from '../stores/pip-store';
import { storageService } from '../services/storage/storage-service';
import { getRecentPlaybackProgress } from '../services/storage/watch-history-store';

describe('Picture-in-Picture (PiP) Store & Mode', () => {
  const sampleSession: PiPSession = {
    item: {
      Id: 'movie-pip-1',
      Name: '流浪地球',
      Type: 'Movie',
      RunTimeTicks: 7200 * 10000000,
    },
    streamUrl: 'https://example.com/stream.mp4',
    title: '流浪地球',
    positionSeconds: 125,
    durationSeconds: 7200,
    playbackRate: 1.25,
    isPlaying: true,
  };

  beforeEach(() => {
    storageService.settings.clearAll();
    usePiPStore.setState({
      session: null,
      autoEnterSystemPiP: true,
    });
  });

  it('starts an in-app PiP session and updates progress & playback state', () => {
    usePiPStore.getState().startPiP(sampleSession);
    expect(usePiPStore.getState().session?.title).toBe('流浪地球');
    expect(usePiPStore.getState().session?.positionSeconds).toBe(125);

    usePiPStore.getState().updateProgress(260, 7200);
    expect(usePiPStore.getState().session?.positionSeconds).toBe(260);

    usePiPStore.getState().setIsPlaying(false);
    expect(usePiPStore.getState().session?.isPlaying).toBe(false);
  });

  it('syncs progress to recent playback cache when closing PiP', () => {
    usePiPStore.getState().startPiP(sampleSession);
    usePiPStore.getState().updateProgress(480, 7200);
    usePiPStore.getState().closePiP({ syncProgress: true });

    expect(usePiPStore.getState().session).toBeNull();
    const recent = getRecentPlaybackProgress('movie-pip-1');
    expect(recent?.positionSeconds).toBe(480);
    expect(recent?.durationSeconds).toBe(7200);
    expect(recent?.isFinished).toBe(false);
  });

  it('skips progress sync when expanding back to full screen', () => {
    usePiPStore.getState().startPiP({
      ...sampleSession,
      item: {
        Id: 'movie-pip-expand',
        Name: '三体',
        Type: 'Movie',
      },
      positionSeconds: 310,
    });
    usePiPStore.getState().closePiP({ syncProgress: false });

    expect(usePiPStore.getState().session).toBeNull();
    expect(getRecentPlaybackProgress('movie-pip-expand')).toBeUndefined();
  });

  it('persists autoEnterSystemPiP preference in settings storage', () => {
    expect(usePiPStore.getState().autoEnterSystemPiP).toBe(true);
    usePiPStore.getState().setAutoEnterSystemPiP(false);

    expect(usePiPStore.getState().autoEnterSystemPiP).toBe(false);
    expect(storageService.settings.getBoolean('pip_auto_enter_system')).toBe(false);
  });
});
