import {
  adaptUnifiedMediaToDetailItem,
  resolveStoredMediaTarget,
  resolveUnifiedPlayStream,
} from '../screens/media/media-detail-adapter';
import { resolveDetailBackground } from '../screens/media/media-detail-background';
import { mediaSourceManager } from '../services/media-source/media-source-manager';
import { pan115MediaItemToUnified } from '../services/media-source/providers/pan115-provider';
import { IMediaSourceProvider, UnifiedMediaItem } from '../services/media-source/types';
import { JellyfinItem } from '../services/api/jellyfin-client';
import {
  resolveEpisodeSwitchPayload,
  resolvePlayMediaRequest,
} from '../services/playback/playable-media';

describe('Unified MediaDetail adaptation and playback routing', () => {
  const sampleUnifiedItem: UnifiedMediaItem = {
    id: 'webdav_demo:/Movies/Arrival (2016).mkv',
    sourceType: 'webdav',
    sourceId: 'webdav_demo',
    title: 'Arrival',
    type: 'movie',
    path: '/Movies/Arrival (2016).mkv',
    overview: 'Linguist Louise Banks investigates extraterrestrial vessels.',
    year: 2016,
    rating: 8.3,
    durationSeconds: 6960,
    sizeBytes: 14_500_000_000,
    playbackPositionSeconds: 120,
    posterUrl: 'https://nas.local/posters/arrival.jpg',
    backdropUrl: 'https://nas.local/backdrops/arrival.jpg',
  };

  it('adapts UnifiedMediaItem to a JellyfinItem-compatible detail model and merges recent progress', () => {
    const adapted = adaptUnifiedMediaToDetailItem(sampleUnifiedItem, {
      positionSeconds: 1850,
      durationSeconds: 6960,
      isFinished: false,
      updatedAt: Date.now(),
    });

    expect(adapted.Id).toBe(sampleUnifiedItem.id);
    expect(adapted.Name).toBe('Arrival');
    expect(adapted.Type).toBe('Movie');
    expect(adapted.Overview).toBe(sampleUnifiedItem.overview);
    expect(adapted.ProductionYear).toBe(2016);
    expect(adapted.CommunityRating).toBe(8.3);
    expect(adapted.RunTimeTicks).toBe(6960 * 10000000);
    expect(adapted.CanDelete).toBe(false);
    expect(adapted.MediaSources?.[0]?.Size).toBe(14_500_000_000);
    expect(adapted.UserData?.PlaybackPositionTicks).toBe(1850 * 10000000);
  });

  it('resolves poster/backdrop background directly from unifiedItem without a Jellyfin client', () => {
    const portrait = resolveDetailBackground({
      unifiedItem: sampleUnifiedItem,
      itemId: sampleUnifiedItem.id,
      client: null,
      isLandscapeViewport: false,
      backdropLoadFailed: false,
      posterLoadFailed: false,
    });
    expect(portrait.primaryUrl).toBe('https://nas.local/posters/arrival.jpg');
    expect(portrait.backdropUrl).toBe('https://nas.local/backdrops/arrival.jpg');
    expect(portrait.pageBackgroundUri).toBe('https://nas.local/posters/arrival.jpg');

    const landscapeFallback = resolveDetailBackground({
      unifiedItem: sampleUnifiedItem,
      itemId: sampleUnifiedItem.id,
      client: null,
      isLandscapeViewport: true,
      backdropLoadFailed: true,
      posterLoadFailed: false,
    });
    expect(landscapeFallback.backdropUrl).toBeUndefined();
    expect(landscapeFallback.pageBackgroundUri).toBe('https://nas.local/posters/arrival.jpg');
  });

  it('passes restart initialStartTimeSeconds=0 through resolvePlayMediaRequest for unified items', () => {
    const resolved = resolvePlayMediaRequest({
      kind: 'unified',
      item: sampleUnifiedItem,
      customStreamUrl: 'https://nas.local/Movies/Arrival.mkv',
      options: { initialStartTimeSeconds: 0 },
    });

    expect(resolved).not.toBeNull();
    expect(resolved?.skipCellularWarning).toBe(false);
    expect(resolved?.playData.initialStartTimeSeconds).toBe(0);
    expect(resolved?.playData.customStreamUrl).toBe('https://nas.local/Movies/Arrival.mkv');
  });

  it('resolves unified stream URL via registered IMediaSourceProvider', async () => {
    const mockProvider: IMediaSourceProvider = {
      id: 'webdav_demo',
      name: 'Test WebDAV',
      type: 'webdav',
      authenticate: async () => true,
      getDirectory: async () => ({ currentPath: '/', items: [], totalCount: 0, hasMore: false }),
      getStreamInfo: async () => ({
        url: 'https://nas.local/dav/Movies/Arrival.mkv',
        headers: { Authorization: 'Basic dGVzdDp0ZXN0' },
        isDirect: true,
      }),
    };
    mediaSourceManager.registerProvider(mockProvider);

    try {
      const stream = await resolveUnifiedPlayStream(sampleUnifiedItem);
      expect(stream.url).toBe('https://nas.local/dav/Movies/Arrival.mkv');
      expect(stream.headers?.Authorization).toBe('Basic dGVzdDp0ZXN0');
    } finally {
      mediaSourceManager.unregisterProvider('webdav_demo');
    }
  });

  it('converts 115 Cloud Pan115MediaItem into UnifiedMediaItem with NFO metadata', () => {
    const unified = pan115MediaItemToUnified({
      videoFile: {
        id: 'f1',
        name: 'Dune.Part.Two.mkv',
        size: 24_000_000_000,
        pickcode: 'pk115abc',
        isFolder: false,
        isVideo: true,
        isNfo: false,
        isImage: false,
        updateTime: 1730000000,
      },
      posterUrl: 'https://115.local/dune.jpg',
      nfoMetadata: {
        type: 'movie',
        title: '沙丘2',
        plot: 'Paul Atreides unites with Chani and the Fremen.',
        year: 2024,
        rating: 8.7,
        genres: [],
        directors: [],
        writers: [],
        actors: [],
      },
    });

    expect(unified.id).toBe('pk115abc');
    expect(unified.sourceType).toBe('pan115');
    expect(unified.sourceId).toBe('pan115_default');
    expect(unified.title).toBe('沙丘2');
    expect(unified.year).toBe(2024);
    expect(unified.rating).toBe(8.7);
    expect(unified.posterUrl).toBe('https://115.local/dune.jpg');
    expect(unified.sizeBytes).toBe(24_000_000_000);
  });

  it('resolves fresh stream URLs without stale carryover when switching episodes', async () => {
    const u1: UnifiedMediaItem = {
      ...sampleUnifiedItem,
      id: 'ep1',
      title: 'EP 1',
      type: 'episode',
      path: '/Series/ep1.mkv',
    };
    const u2: UnifiedMediaItem = {
      ...sampleUnifiedItem,
      id: 'ep2',
      title: 'EP 2',
      type: 'episode',
      path: '/Series/ep2.mkv',
    };

    const switchedUnified = await resolveEpisodeSwitchPayload({
      currentPayload: {
        item: u1,
        seriesEpisodes: [u1, u2],
        customStreamUrl: 'https://nas.local/Series/ep1.mkv',
        customHeaders: { Cookie: 'old' },
        initialStartTimeSeconds: 45,
      },
      targetEpisode: u2,
      resolveUnifiedStream: async (ep) => ({
        url: `https://nas.local${ep.path}`,
        headers: { Cookie: `fresh-${ep.id}` },
      }),
    });

    expect(switchedUnified.episode).toBe(u2);
    expect(switchedUnified.previousEpisode).toBe(u1);
    expect(switchedUnified.nextEpisode).toBeUndefined();
    expect(switchedUnified.customStreamUrl).toBe('https://nas.local/Series/ep2.mkv');
    expect(switchedUnified.customHeaders).toEqual({ Cookie: 'fresh-ep2' });
    expect(switchedUnified.initialStartTimeSeconds).toBeUndefined();

    const jf1: JellyfinItem = { Id: 'jf1', Name: 'E1', Type: 'Episode' };
    const jf2: JellyfinItem = { Id: 'jf2', Name: 'E2', Type: 'Episode' };
    const switchedServer = await resolveEpisodeSwitchPayload({
      currentPayload: {
        item: jf1,
        seriesEpisodes: [jf1, jf2],
        customStreamUrl: 'file:///offline/jf1.mkv',
      },
      targetEpisode: jf2,
      getOfflineDownload: () => undefined,
    });

    expect(switchedServer.episode).toBe(jf2);
    expect(switchedServer.customStreamUrl).toBeUndefined();
    expect(switchedServer.customHeaders).toBeUndefined();

    const switchedCachedServer = await resolveEpisodeSwitchPayload({
      currentPayload: {
        item: jf1,
        seriesEpisodes: [jf1, jf2],
        customStreamUrl: undefined,
      },
      targetEpisode: jf2,
      getOfflineDownload: (id) =>
        id === 'jf2'
          ? {
              id: 'jf2',
              title: 'E2',
              status: 'completed',
              progress: 1,
              totalBytes: 1000,
              downloadedBytes: 1000,
              videoUrl: 'https://emby/jf2',
              localUri: 'file:///offline/jf2.mkv',
              createdAt: 1,
              updatedAt: 1,
            }
          : undefined,
    });

    expect(switchedCachedServer.customStreamUrl).toBe('file:///offline/jf2.mkv');
  });

  it('resolves local and offline UnifiedMediaItem stream URIs directly via path', async () => {
    const localStream = await resolveUnifiedPlayStream({
      id: 'local_1',
      sourceType: 'local',
      sourceId: 'local_device',
      title: 'Local Clip',
      type: 'movie',
      path: 'file:///storage/emulated/0/Movies/clip.mp4',
    });
    expect(localStream).toEqual({ url: 'file:///storage/emulated/0/Movies/clip.mp4' });

    const offlineStream = await resolveUnifiedPlayStream({
      id: 'offline_1',
      sourceType: 'offline',
      sourceId: 'offline_downloads',
      title: 'Cached Episode',
      type: 'movie',
      path: 'file:///app/downloads/ep1.mkv',
    });
    expect(offlineStream).toEqual({ url: 'file:///app/downloads/ep1.mkv' });
  });

  it('routes stored unified vs server records accurately with refreshed progress', () => {
    const unifiedTarget = resolveStoredMediaTarget({
      rawItem: sampleUnifiedItem,
      id: sampleUnifiedItem.id,
      title: sampleUnifiedItem.title,
      positionSeconds: 940,
      durationSeconds: 7000,
    });
    expect(unifiedTarget.kind).toBe('unified');
    if (unifiedTarget.kind === 'unified') {
      expect(unifiedTarget.item.sourceType).toBe('webdav');
      expect(unifiedTarget.item.playbackPositionSeconds).toBe(940);
    }

    const serverRaw: JellyfinItem = {
      Id: 'jf_movie_1',
      Name: 'Inception',
      Type: 'Movie',
    };
    const serverTarget = resolveStoredMediaTarget({
      rawItem: serverRaw,
      id: serverRaw.Id,
      title: serverRaw.Name,
      positionSeconds: 600,
      isFinished: false,
    });
    expect(serverTarget.kind).toBe('server');
    if (serverTarget.kind === 'server') {
      expect(serverTarget.item.Id).toBe('jf_movie_1');
      expect(serverTarget.item.UserData?.PlaybackPositionTicks).toBe(600 * 10000000);
      expect(serverTarget.item.UserData?.Played).toBe(false);
    }
  });
});
