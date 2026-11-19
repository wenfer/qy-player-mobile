import { mediaSourceManager } from '../services/media-source/media-source-manager';
import {
  IMediaSourceProvider,
  MediaSourceType,
  UnifiedDirectoryResult,
  UnifiedStreamInfo,
} from '../services/media-source/types';
import { WebDavSourceProvider } from '../services/media-source/providers/webdav-provider';
import { OpenListSourceProvider } from '../services/media-source/providers/openlist-provider';
import { Pan115SourceProvider } from '../services/media-source/providers/pan115-provider';

class MockSourceProvider implements IMediaSourceProvider {
  public type: MediaSourceType;
  public id: string;
  public name: string;

  constructor(id: string, name: string, type: MediaSourceType = 'jellyfin') {
    this.id = id;
    this.name = name;
    this.type = type;
  }

  public async authenticate(): Promise<boolean> {
    return true;
  }

  public async getDirectory(): Promise<UnifiedDirectoryResult> {
    return {
      currentPath: 'root',
      items: [
        {
          id: 'item_1',
          sourceType: this.type,
          sourceId: this.id,
          title: 'Sample Movie',
          type: 'movie',
        },
      ],
      totalCount: 1,
    };
  }

  public async getStreamInfo(itemId: string): Promise<UnifiedStreamInfo> {
    return {
      url: `http://test/${itemId}.mp4`,
      isDirect: true,
    };
  }
}

describe('MediaSourceManager', () => {
  beforeEach(() => {
    mediaSourceManager.clear();
  });

  it('registers and unregisters providers and handles active provider state', () => {
    const provider1 = new MockSourceProvider('server_1', 'Jellyfin Server 1');
    const provider2 = new MockSourceProvider('server_2', 'Emby Server 2', 'emby');

    const listener = jest.fn();
    const unsubscribe = mediaSourceManager.subscribe(listener);

    mediaSourceManager.registerProvider(provider1);
    expect(mediaSourceManager.getActiveProvider()?.id).toBe('server_1');
    expect(listener).toHaveBeenCalledWith('server_1');

    mediaSourceManager.registerProvider(provider2, true);
    expect(mediaSourceManager.getActiveProvider()?.id).toBe('server_2');

    expect(mediaSourceManager.getAllProviders().length).toBe(2);

    mediaSourceManager.unregisterProvider('server_2');
    expect(mediaSourceManager.getActiveProvider()?.id).toBe('server_1');

    unsubscribe();
  });

  it('delegates directory and stream resolution to the active provider', async () => {
    const provider = new MockSourceProvider('webdav_1', 'NAS WebDAV', 'webdav');
    mediaSourceManager.registerProvider(provider, true);

    const dirResult = await mediaSourceManager.getDirectory();
    expect(dirResult.items.length).toBe(1);
    expect(dirResult.items[0].title).toBe('Sample Movie');

    const streamInfo = await mediaSourceManager.getStreamInfo('sample_id');
    expect(streamInfo.url).toBe('http://test/sample_id.mp4');
  });

  it('instantiates WebDavSourceProvider, OpenListSourceProvider, and Pan115SourceProvider correctly', () => {
    const webdav = new WebDavSourceProvider('wd_1', 'My WebDav', {
      url: 'http://192.168.1.200:5005',
    });
    expect(webdav.type).toBe('webdav');
    expect(webdav.name).toBe('My WebDav');

    const openlist = new OpenListSourceProvider('ol_1', 'My OpenList', {
      url: 'https://alist.test',
    });
    expect(openlist.type).toBe('openlist');

    const pan115 = new Pan115SourceProvider('pan_1', '115 Drive');
    expect(pan115.type).toBe('pan115');
  });
});
