import {
  selectSeasonEpisodesForDownload,
  buildCustomMountDownloadItem,
} from '../services/playback/season-download-helper';
import { JellyfinItem } from '../services/api/jellyfin-client';
import { DownloadItem } from '../services/storage/download-store';
import { UnifiedMediaItem } from '../services/media-source/types';

describe('Season Batch Download & Custom Mount Download Helper', () => {
  const episodes: JellyfinItem[] = [
    { Id: 'ep3', Name: 'E03', Type: 'Episode', IndexNumber: 3, UserData: { Played: false, IsFavorite: false, PlaybackPositionTicks: 0, PlayCount: 0 } },
    { Id: 'ep1', Name: 'E01', Type: 'Episode', IndexNumber: 1, UserData: { Played: true, IsFavorite: false, PlaybackPositionTicks: 0, PlayCount: 1 } },
    { Id: 'ep2', Name: 'E02', Type: 'Episode', IndexNumber: 2, UserData: { Played: false, IsFavorite: false, PlaybackPositionTicks: 0, PlayCount: 0 } },
  ];

  const existingDownloads: DownloadItem[] = [
    {
      id: 'ep2',
      title: 'E02',
      videoUrl: 'https://emby.test/ep2',
      totalBytes: 1000,
      downloadedBytes: 1000,
      progress: 1,
      status: 'completed',
      createdAt: 100,
    },
  ];

  it('selects all episodes chronologically while skipping completed/downloading ones', () => {
    const plan = selectSeasonEpisodesForDownload(episodes, 'all', existingDownloads);
    expect(plan.totalMatched).toBe(3);
    expect(plan.skippedCount).toBe(1);
    expect(plan.toQueue.map((e) => e.Id)).toEqual(['ep1', 'ep3']);
  });

  it('selects only unwatched episodes and skips already cached ones', () => {
    const plan = selectSeasonEpisodesForDownload(episodes, 'unwatched', existingDownloads);
    expect(plan.totalMatched).toBe(2); // ep2 & ep3 are unwatched
    expect(plan.skippedCount).toBe(1); // ep2 already completed
    expect(plan.toQueue.map((e) => e.Id)).toEqual(['ep3']);
  });

  it('converts WebDAV / OpenList UnifiedMediaItem cleanly for DownloadStore', () => {
    const customItem: UnifiedMediaItem = {
      id: 'webdav_1_dune',
      sourceId: 'src_wd_1',
      sourceType: 'webdav',
      title: 'Dune.Part.Two.2024.4K.mkv',
      type: 'movie',
      isFolder: false,
      path: '/Movies/Dune.Part.Two.2024.4K.mkv',
      sizeBytes: 18000000000,
      year: 2024,
    };

    const converted = buildCustomMountDownloadItem(
      customItem,
      'https://nas.local/dav/Movies/Dune.Part.Two.2024.4K.mkv'
    );
    expect(converted.Id).toBe('webdav_1_dune');
    expect(converted.Name).toBe('Dune.Part.Two.2024.4K.mkv');
    expect(converted.Type).toBe('Movie');
    expect(converted.MediaSources?.[0]?.Size).toBe(18000000000);
  });
});
