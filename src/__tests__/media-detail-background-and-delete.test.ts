import { EmbyClient } from '../services/api/emby-client';
import {
  extractParentFolderPath,
  JellyfinClient,
  JellyfinItem,
} from '../services/api/jellyfin-client';
import {
  computeHeroTopPadding,
  resolveDetailBackground,
} from '../screens/media/media-detail-background';
import { useDeletedMediaStore } from '../stores/deleted-media-store';

describe('Media Detail Background & Server Folder Deletion', () => {
  beforeEach(() => {
    useDeletedMediaStore.getState().clearDeleted();
    jest.restoreAllMocks();
  });

  describe('extractParentFolderPath helper', () => {
    it('extracts parent folder from POSIX and Windows paths', () => {
      expect(extractParentFolderPath('/media/movies/Inception (2010)/Inception.mkv')).toBe(
        '/media/movies/Inception (2010)'
      );
      expect(extractParentFolderPath('D:\\Series\\Breaking Bad\\Season 1\\S01E01.mkv')).toBe(
        'D:\\Series\\Breaking Bad\\Season 1'
      );
      expect(extractParentFolderPath('/media/movies/Inception (2010)/')).toBe('/media/movies');
      expect(extractParentFolderPath('movie.mkv')).toBeUndefined();
      expect(extractParentFolderPath('/')).toBeUndefined();
    });
  });

  describe('JellyfinClient & EmbyClient deleteMediaFolder', () => {
    it('fetches DeleteInfo and deletes item & folder on Jellyfin', async () => {
      const client = new JellyfinClient('http://192.168.1.10:8096', 'tok', 'u1');
      const getMock = jest.fn().mockResolvedValue({
        data: { Paths: ['/media/movies/Inception (2010)'] },
      });
      const deleteMock = jest.fn().mockResolvedValue({ data: {} });
      (client as unknown as { client: { get: typeof getMock; delete: typeof deleteMock } }).client =
        {
          get: getMock,
          delete: deleteMock,
        };

      const item: JellyfinItem = {
        Id: 'movie_1',
        Name: 'Inception',
        Type: 'Movie',
        Path: '/media/movies/Inception (2010)/Inception.mkv',
      };

      const res = await client.deleteMediaFolder(item);

      expect(getMock).toHaveBeenCalledWith(
        '/Items/movie_1/DeleteInfo',
        expect.objectContaining({ signal: expect.any(Object) })
      );
      expect(deleteMock).toHaveBeenCalledWith(
        '/Items/movie_1',
        expect.objectContaining({ signal: expect.any(Object) })
      );
      expect(res).toEqual({
        deletedItemId: 'movie_1',
        deletedPaths: ['/media/movies/Inception (2010)'],
      });
    });

    it('maps 403 permission error to a clear Chinese message on Jellyfin', async () => {
      const client = new JellyfinClient('http://192.168.1.10:8096', 'tok', 'u1');
      (client as unknown as { client: { get: jest.Mock; delete: jest.Mock } }).client = {
        get: jest.fn().mockRejectedValue(new Error('not found')),
        delete: jest.fn().mockRejectedValue({ response: { status: 403 } }),
      };

      await expect(
        client.deleteMediaFolder({ Id: 'm1', Name: 'Test', Type: 'Movie' })
      ).rejects.toThrow('当前账号没有服务端删除权限');
    });

    it('falls back to POST /emby/Items/Delete when DELETE returns 405 on Emby', async () => {
      const client = new EmbyClient('http://192.168.1.20:8096', 'tok', 'u1');
      const getMock = jest.fn().mockResolvedValue({
        data: { Paths: ['/media/tv/Show A'] },
      });
      const deleteMock = jest.fn().mockRejectedValue({ response: { status: 405 } });
      const postMock = jest.fn().mockResolvedValue({ data: {} });
      (
        client as unknown as {
          client: { get: jest.Mock; delete: jest.Mock; post: jest.Mock };
        }
      ).client = {
        get: getMock,
        delete: deleteMock,
        post: postMock,
      };

      const res = await client.deleteMediaFolder({
        Id: 'series_1',
        Name: 'Show A',
        Type: 'Series',
      });

      expect(getMock).toHaveBeenCalledWith(
        '/emby/Items/series_1/DeleteInfo',
        expect.objectContaining({ signal: expect.any(Object) })
      );
      expect(deleteMock).toHaveBeenCalledWith(
        '/emby/Items/series_1',
        expect.objectContaining({ signal: expect.any(Object) })
      );
      expect(postMock).toHaveBeenCalledWith(
        '/emby/Items/Delete',
        null,
        expect.objectContaining({ params: { Ids: 'series_1' } })
      );
      expect(res.deletedPaths).toEqual(['/media/tv/Show A']);
    });
  });

  describe('resolveDetailBackground & computeHeroTopPadding', () => {
    const client = new JellyfinClient('http://192.168.1.10:8096', 'tok', 'u1');

    it('prefers portrait poster on narrow viewport and backdrop on landscape viewport', () => {
      const movie: JellyfinItem = {
        Id: 'movie_1',
        Name: 'Inception',
        Type: 'Movie',
        BackdropImageTags: ['btag1'],
      };

      const portrait = resolveDetailBackground({
        item: movie,
        itemId: 'movie_1',
        client,
        isLandscapeViewport: false,
        backdropLoadFailed: false,
        posterLoadFailed: false,
      });
      expect(portrait.primaryUrl).toContain('/Items/movie_1/Images/Primary?maxHeight=960');
      expect(portrait.backdropUrl).toContain('/Items/movie_1/Images/Backdrop/0?maxHeight=1280');
      expect(portrait.pageBackgroundUri).toBe(portrait.primaryUrl);

      const landscape = resolveDetailBackground({
        item: movie,
        itemId: 'movie_1',
        client,
        isLandscapeViewport: true,
        backdropLoadFailed: false,
        posterLoadFailed: false,
      });
      expect(landscape.pageBackgroundUri).toBe(landscape.backdropUrl);
    });

    it('falls back to Series poster and backdrop for Episode items', () => {
      const episode: JellyfinItem = {
        Id: 'ep_1',
        Name: 'Pilot',
        Type: 'Episode',
        SeriesId: 'series_9',
        ParentBackdropImageTags: ['ptag1'],
      };

      const res = resolveDetailBackground({
        item: episode,
        itemId: 'ep_1',
        client,
        isLandscapeViewport: false,
        backdropLoadFailed: false,
        posterLoadFailed: false,
      });

      expect(res.primaryUrl).toContain('/Items/series_9/Images/Primary?maxHeight=960');
      expect(res.backdropUrl).toContain('/Items/series_9/Images/Backdrop/0?maxHeight=1280');
      expect(res.pageBackgroundUri).toBe(res.primaryUrl);
    });

    it('falls back between poster and backdrop when one fails to load', () => {
      const movie: JellyfinItem = {
        Id: 'movie_2',
        Name: 'Dune',
        Type: 'Movie',
        BackdropImageTags: ['btag2'],
      };

      const posterFailed = resolveDetailBackground({
        item: movie,
        itemId: 'movie_2',
        client,
        isLandscapeViewport: false,
        backdropLoadFailed: false,
        posterLoadFailed: true,
      });
      expect(posterFailed.primaryUrl).toBeUndefined();
      expect(posterFailed.pageBackgroundUri).toBe(posterFailed.backdropUrl);

      const backdropFailed = resolveDetailBackground({
        item: movie,
        itemId: 'movie_2',
        client,
        isLandscapeViewport: true,
        backdropLoadFailed: true,
        posterLoadFailed: false,
      });
      expect(backdropFailed.backdropUrl).toBeUndefined();
      expect(backdropFailed.pageBackgroundUri).toBe(backdropFailed.primaryUrl);
    });

    it('computes hero top padding with and without background images', () => {
      expect(
        computeHeroTopPadding({
          topControlReserve: 98,
          windowHeight: 844,
          isLandscapeViewport: false,
          hasBackgroundImage: false,
        })
      ).toBe(114);

      expect(
        computeHeroTopPadding({
          topControlReserve: 98,
          windowHeight: 844,
          isLandscapeViewport: false,
          hasBackgroundImage: true,
        })
      ).toBe(236);

      expect(
        computeHeroTopPadding({
          topControlReserve: 70,
          windowHeight: 400,
          isLandscapeViewport: true,
          hasBackgroundImage: true,
        })
      ).toBe(98);
    });
  });

  describe('DeletedMediaStore & MediaDetailScreen layout', () => {
    it('tracks deleted IDs in useDeletedMediaStore', () => {
      useDeletedMediaStore.getState().markDeleted('item_42');
      expect(useDeletedMediaStore.getState().deletedIds.item_42).toBeDefined();

      useDeletedMediaStore.getState().clearDeleted();
      expect(useDeletedMediaStore.getState().deletedIds).toEqual({});
    });

    it('renders crisp full-page poster background with linear gradient and more-menu delete action', () => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const fs = require('fs') as { readFileSync: (p: string, enc: string) => string };
      const content = fs.readFileSync('src/screens/media/MediaDetailScreen.tsx', 'utf8');
      const hookContent = fs.readFileSync('src/screens/media/useMediaDetail.ts', 'utf8');

      expect(content).toContain('pageBackgroundLayer');
      expect(content).toContain('pageBackgroundImage');
      expect(content).toContain('pageBackgroundScrim');
      expect(content).toContain('linear-gradient');
      expect(content).toContain('handleMoreMenuPress');
      expect(hookContent).toContain('handleDeleteMediaPress');
      expect(hookContent).toContain('deleteMediaFolder');
      expect(content).not.toContain('blurRadius={14}');
      expect(content).not.toContain('minHeight: heroMinHeight');
      expect(content).not.toContain('deleteActionTile');
    });
  });
});
