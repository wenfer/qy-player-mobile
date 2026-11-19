import { NfoSettingsStorageService, useNfoSettingsStore } from '../services/storage/nfo-settings';
import { WebDavSourceProvider } from '../services/media-source/providers/webdav-provider';

describe('NFO Scraping Settings & Provider Integration', () => {
  beforeEach(() => {
    useNfoSettingsStore.getState().setEnableNfoScraping(true);
    useNfoSettingsStore.getState().setPreferNfoTitle(true);
    useNfoSettingsStore.getState().setPreferNfoPoster(true);
  });

  it('should store and update NFO scraping settings in store and storage', () => {
    expect(useNfoSettingsStore.getState().enableNfoScraping).toBe(true);
    expect(useNfoSettingsStore.getState().preferNfoTitle).toBe(true);
    expect(useNfoSettingsStore.getState().preferNfoPoster).toBe(true);

    useNfoSettingsStore.getState().setEnableNfoScraping(false);
    expect(useNfoSettingsStore.getState().enableNfoScraping).toBe(false);
    expect(NfoSettingsStorageService.getSettings().enableNfoScraping).toBe(false);

    useNfoSettingsStore.getState().setPreferNfoTitle(false);
    expect(useNfoSettingsStore.getState().preferNfoTitle).toBe(false);

    useNfoSettingsStore.getState().setPreferNfoPoster(false);
    expect(useNfoSettingsStore.getState().preferNfoPoster).toBe(false);
  });

  it('should read companion NFO and enrich WebDAV media item with title and plot', async () => {
    const sampleNfoXml = `<?xml version="1.0" encoding="utf-8"?>
<movie>
  <title>沙丘 2</title>
  <originaltitle>Dune: Part Two</originaltitle>
  <year>2024</year>
  <rating>8.6</rating>
  <plot>保罗·厄崔迪携手契妮和弗雷曼人，展开复仇与救赎的壮丽征程。</plot>
  <thumb>http://test.com/dune2_poster.jpg</thumb>
</movie>`;

    const provider = new WebDavSourceProvider('webdav_1', 'NAS 影视', {
      url: 'http://192.168.1.100:5005',
    });

    jest.spyOn((provider as any).client, 'listDirectory').mockResolvedValue([
      {
        href: '/movies/Dune.Part.Two.2024.mkv',
        name: 'Dune.Part.Two.2024.mkv',
        isDirectory: false,
        sizeBytes: 15000000000,
        mediaCategory: 'video',
        streamUrl: 'http://192.168.1.100:5005/movies/Dune.Part.Two.2024.mkv',
      },
      {
        href: '/movies/Dune.Part.Two.2024.nfo',
        name: 'Dune.Part.Two.2024.nfo',
        isDirectory: false,
        sizeBytes: 1024,
        mediaCategory: 'nfo',
        streamUrl: 'http://192.168.1.100:5005/movies/Dune.Part.Two.2024.nfo',
      },
    ]);

    jest.spyOn((provider as any).client, 'getFileText').mockResolvedValue(sampleNfoXml);

    const dirResult = await provider.getDirectory('/movies');
    expect(dirResult.items).toHaveLength(1);

    const videoItem = dirResult.items[0];
    // Verified that NFO title replaced raw filename
    expect(videoItem.title).toBe('沙丘 2');
    expect(videoItem.year).toBe(2024);
    expect(videoItem.rating).toBe(8.6);
    expect(videoItem.overview).toContain('保罗·厄崔迪');
    expect(videoItem.posterUrl).toBe('http://test.com/dune2_poster.jpg');
  });

  it('should respect user setting to keep raw filename when preferNfoTitle is false', async () => {
    useNfoSettingsStore.getState().setPreferNfoTitle(false);

    const sampleNfoXml = `<movie><title>沙丘 2</title><year>2024</year></movie>`;

    const provider = new WebDavSourceProvider('webdav_1', 'NAS 影视', {
      url: 'http://192.168.1.100:5005',
    });

    jest.spyOn((provider as any).client, 'listDirectory').mockResolvedValue([
      {
        href: '/movies/Dune.Part.Two.2024.mkv',
        name: 'Dune.Part.Two.2024.mkv',
        isDirectory: false,
        sizeBytes: 15000000000,
        mediaCategory: 'video',
        streamUrl: 'http://192.168.1.100:5005/movies/Dune.Part.Two.2024.mkv',
      },
      {
        href: '/movies/Dune.Part.Two.2024.nfo',
        name: 'Dune.Part.Two.2024.nfo',
        isDirectory: false,
        sizeBytes: 1024,
        mediaCategory: 'nfo',
        streamUrl: 'http://192.168.1.100:5005/movies/Dune.Part.Two.2024.nfo',
      },
    ]);

    jest.spyOn((provider as any).client, 'getFileText').mockResolvedValue(sampleNfoXml);

    const dirResult = await provider.getDirectory('/movies');
    // Kept raw filename per user setting
    expect(dirResult.items[0].title).toBe('Dune.Part.Two.2024.mkv');
    expect(dirResult.items[0].year).toBe(2024);
  });
});
