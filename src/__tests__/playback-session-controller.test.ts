import { JellyfinClient, JellyfinItem } from '../services/api/jellyfin-client';
import { mediaSourceManager } from '../services/media-source/media-source-manager';
import { UnifiedMediaItem } from '../services/media-source/types';
import { pan115Client } from '../services/pan115/pan115-client';
import {
  PlayMediaRequest,
  resolveEpisodeNeighbors,
  resolvePlayMediaRequest,
} from '../services/playback/playable-media';
import {
  buildWatchHistoryEntry,
  resolveFallbackDecision,
  resolveMediaDisplayMeta,
  resolvePlaybackStreamConfig,
} from '../services/playback/playback-session-controller';
import { getQualityPresetById } from '../services/playback/quality-preset-helper';
import { DownloadItem } from '../services/storage/download-store';

describe('Phase 2 Unification: PlayMediaRequest, PlaybackSessionController & Pan115 Provider Sync', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    mediaSourceManager.clear();
  });

  describe('resolvePlayMediaRequest', () => {
    const sampleServerItem: JellyfinItem = {
      Id: 'movie_100',
      Name: '沙丘 2',
      Type: 'Movie',
    };

    it('resolves online server playback with cellular warning check enabled', () => {
      const result = resolvePlayMediaRequest({
        kind: 'server',
        item: sampleServerItem,
      });

      expect(result).not.toBeNull();
      expect(result?.skipCellularWarning).toBe(false);
      expect(result?.playData.item).toEqual(sampleServerItem);
      expect(result?.playData.customStreamUrl).toBeUndefined();
    });

    it('skips cellular warning when server item has completed offline download', () => {
      const completedDownload: DownloadItem = {
        id: 'movie_100',
        title: '沙丘 2',
        videoUrl: 'https://emby.local/movie_100.mp4',
        status: 'completed',
        progress: 1,
        downloadedBytes: 1024,
        totalBytes: 1024,
        localUri: 'file:///offline/movie_100.mp4',
        createdAt: 1000,
      };
      const result = resolvePlayMediaRequest({
        kind: 'server',
        item: sampleServerItem,
        offlineDownload: completedDownload,
      });

      expect(result).not.toBeNull();
      expect(result?.skipCellularWarning).toBe(true);
      expect(result?.playData.customStreamUrl).toBe('file:///offline/movie_100.mp4');
    });

    it('resolves pan115, unified, offline, and local requests consistently', () => {
      const pan115Res = resolvePlayMediaRequest({
        kind: 'pan115',
        payload: {
          name: '115_test.mkv',
          streamUrl: 'https://cdn.115.example/video.mkv',
          headers: { Cookie: 'UID=1' },
          pickcode: 'pc123',
        },
      });
      expect(pan115Res?.skipCellularWarning).toBe(false);
      expect(pan115Res?.playData.customStreamUrl).toBe('https://cdn.115.example/video.mkv');

      const unifiedItem: UnifiedMediaItem = {
        id: 'wd_1',
        sourceType: 'webdav',
        sourceId: 'src_wd',
        title: 'NAS_Clip.mp4',
        type: 'video',
      };
      const unifiedRes = resolvePlayMediaRequest({
        kind: 'unified',
        item: unifiedItem,
        customStreamUrl: 'http://nas.local/NAS_Clip.mp4',
      });
      expect(unifiedRes?.skipCellularWarning).toBe(false);
      expect(unifiedRes?.playData.item).toEqual(unifiedItem);

      const offlineRes = resolvePlayMediaRequest({
        kind: 'offline',
        download: {
          id: 'dl_1',
          title: 'Offline Film',
          videoUrl: 'https://emby.local/dl_1.mp4',
          status: 'completed',
          progress: 1,
          downloadedBytes: 100,
          totalBytes: 100,
          localUri: 'file:///dl/film.mp4',
          createdAt: 1000,
        },
      });
      expect(offlineRes?.skipCellularWarning).toBe(true);

      const localRes = resolvePlayMediaRequest({
        kind: 'local',
        video: {
          id: 'loc_1',
          name: 'cam.mp4',
          title: 'Camera Clip',
          uri: 'file:///local/cam.mp4',
          size: 512,
          mimeType: 'video/mp4',
          extension: 'mp4',
          importedAt: 1000,
        },
      });
      expect(localRes?.skipCellularWarning).toBe(true);

      const invalidOffline: PlayMediaRequest = {
        kind: 'offline',
        download: {
          id: 'dl_missing',
          title: 'Missing',
          videoUrl: 'https://emby.local/missing.mp4',
          status: 'idle',
          progress: 0,
          downloadedBytes: 0,
          totalBytes: 100,
          createdAt: 1000,
        },
      };
      expect(resolvePlayMediaRequest(invalidOffline)).toBeNull();
    });
  });

  describe('resolveEpisodeNeighbors', () => {
    it('computes previous and next neighbors for both JellyfinItem and UnifiedMediaItem lists', () => {
      const jfEpisodes: JellyfinItem[] = [
        { Id: 'ep1', Name: 'E1', Type: 'Episode' },
        { Id: 'ep2', Name: 'E2', Type: 'Episode' },
        { Id: 'ep3', Name: 'E3', Type: 'Episode' },
      ];
      const jfMid = resolveEpisodeNeighbors(jfEpisodes, 'ep2');
      expect((jfMid.previousEpisode as JellyfinItem)?.Id).toBe('ep1');
      expect((jfMid.nextEpisode as JellyfinItem)?.Id).toBe('ep3');

      const unifiedEpisodes: UnifiedMediaItem[] = [
        { id: 'u1', sourceType: 'webdav', sourceId: 'wd', title: 'S01E01', type: 'episode' },
        { id: 'u2', sourceType: 'webdav', sourceId: 'wd', title: 'S01E02', type: 'episode' },
      ];
      const uFirst = resolveEpisodeNeighbors(unifiedEpisodes, 'u1');
      expect(uFirst.previousEpisode).toBeUndefined();
      expect((uFirst.nextEpisode as UnifiedMediaItem)?.id).toBe('u2');
    });
  });

  describe('playback-session-controller', () => {
    it('resolves stream config for Jellyfin server and UnifiedMediaItem custom streams', () => {
      const client = new JellyfinClient('http://emby.local:8096', 'tok_abc', 'u1');
      const serverItem: JellyfinItem = {
        Id: 'm1',
        Name: 'Blade Runner',
        Type: 'Movie',
        MediaSources: [{ Id: 'ms1' }],
      };

      const directCfg = resolvePlaybackStreamConfig({
        item: serverItem,
        client,
        mediaSourceId: 'ms1',
        qualityPreset: getQualityPresetById('direct'),
        playSessionId: 'sess_1',
      });
      expect(directCfg.isDirect).toBe(true);
      expect(directCfg.canFallbackToTranscode).toBe(true);
      expect(directCfg.streamUrl).toContain('/Videos/m1/stream?');
      expect(directCfg.headers).toEqual({ 'X-Emby-Token': 'tok_abc' });

      const unifiedItem: UnifiedMediaItem = {
        id: 'ol_1',
        sourceType: 'openlist',
        sourceId: 'src_ol',
        title: 'OpenList Video',
        type: 'video',
        streamInfo: {
          url: 'https://alist.local/d/movie.mkv',
          headers: { Authorization: 'Bearer xyz' },
          isDirect: true,
        },
      };
      const unifiedCfg = resolvePlaybackStreamConfig({
        item: unifiedItem,
        client,
        mediaSourceId: 'ol_1',
        qualityPreset: getQualityPresetById('direct'),
        playSessionId: 'sess_2',
      });
      expect(unifiedCfg.streamUrl).toBe('https://alist.local/d/movie.mkv');
      expect(unifiedCfg.headers).toEqual({ Authorization: 'Bearer xyz' });
      expect(unifiedCfg.canFallbackToTranscode).toBe(false);

      const serverItemWithoutMediaSources: JellyfinItem = {
        Id: 'm2',
        Name: 'No Preloaded Sources',
        Type: 'Movie',
      };
      const noSourcesCfg = resolvePlaybackStreamConfig({
        item: serverItemWithoutMediaSources,
        client,
        mediaSourceId: 'm2',
        qualityPreset: getQualityPresetById('direct'),
        playSessionId: 'sess_3',
      });
      expect(noSourcesCfg.canFallbackToTranscode).toBe(true);
    });

    it('allows direct-to-transcode fallback once for server streams, then terminates on repeat error', () => {
      const firstFail = resolveFallbackDecision({
        streamMode: 'direct',
        hasClient: true,
        hasMediaSources: true,
        hasCustomStreamUrl: false,
        hasAttemptedFallback: false,
        currentTimeSeconds: 142.8,
      });
      expect(firstFail.action).toBe('fallback_transcode');
      if (firstFail.action === 'fallback_transcode') {
        expect(firstFail.preset.id).toBe('1080p_6m');
        expect(firstFail.preset.mode).toBe('transcode');
        expect(firstFail.resumeAtSeconds).toBe(142.8);
      }

      const secondFail = resolveFallbackDecision({
        streamMode: 'transcode',
        hasClient: true,
        hasMediaSources: true,
        hasCustomStreamUrl: false,
        hasAttemptedFallback: true,
        currentTimeSeconds: 142.8,
      });
      expect(secondFail.action).toBe('terminal_error');

      const customStreamFail = resolveFallbackDecision({
        streamMode: 'direct',
        hasClient: true,
        hasMediaSources: true,
        hasCustomStreamUrl: true,
        hasAttemptedFallback: false,
        currentTimeSeconds: 10,
      });
      expect(customStreamFail.action).toBe('terminal_error');
    });

    it('builds unified display metadata and watch history records', () => {
      const episode: JellyfinItem = {
        Id: 'ep_9',
        Name: 'The Red Wedding',
        SeriesName: 'Game of Thrones',
        ParentIndexNumber: 3,
        IndexNumber: 9,
        Type: 'Episode',
      };
      const meta = resolveMediaDisplayMeta(episode, null);
      expect(meta).toEqual({
        itemId: 'ep_9',
        title: 'Game of Thrones',
        subtitle: 'S3 E9 · The Red Wedding',
        posterUrl: undefined,
        type: 'Episode',
      });

      const record = buildWatchHistoryEntry({
        item: episode,
        meta,
        positionSeconds: 125.9,
        durationSeconds: 3000.2,
        isFinished: false,
      });
      expect(record.positionSeconds).toBe(125);
      expect(record.durationSeconds).toBe(3000);
      expect(record.isFinished).toBe(false);
    });
  });

  describe('mediaSourceManager.syncPan115Provider', () => {
    it('registers Pan115SourceProvider when logged in and unregisters on logout', () => {
      jest.spyOn(pan115Client, 'isLoggedIn').mockReturnValue(false);
      mediaSourceManager.syncPan115Provider(false);
      expect(mediaSourceManager.getProvider('pan115_default')).toBeNull();

      mediaSourceManager.syncPan115Provider(true);
      const registered = mediaSourceManager.getProvider('pan115_default');
      expect(registered).not.toBeNull();
      expect(registered?.type).toBe('pan115');

      mediaSourceManager.syncPan115Provider(false);
      expect(mediaSourceManager.getProvider('pan115_default')).toBeNull();
    });
  });
});
