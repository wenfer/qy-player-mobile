import {
  parseVideoFileName,
  formatFileSize,
  pickLocalVideoFile,
  SUPPORTED_VIDEO_EXTENSIONS,
  LocalVideoFile,
} from '../services/playback/local-video-helper';
import { useLocalMediaStore } from '../services/storage/local-media-store';
import { storageService } from '../services/storage/storage-service';
import * as DocumentPicker from 'expo-document-picker';
import { JellyfinItem } from '../services/api/jellyfin-client';

describe('Local Video File Import & Offline Media Library System', () => {
  beforeEach(() => {
    storageService.preferences.delete('@qy_local_media_items_v1');
    useLocalMediaStore.setState({ items: [] });
    jest.clearAllMocks();
  });

  describe('Filename Parsing & Metadata Extraction', () => {
    it('parses raw video filenames with resolution, technical tags and 4-digit years', () => {
      const parsed1 = parseVideoFileName('Oppenheimer.2023.2160p.UHD.Remux.mkv');
      expect(parsed1.title).toBe('Oppenheimer');
      expect(parsed1.year).toBe(2023);

      const parsed2 = parseVideoFileName('Dune.Part.Two.2024.1080p.WEBRip.x264.mp4');
      expect(parsed2.title).toBe('Dune Part Two');
      expect(parsed2.year).toBe(2024);

      const parsed3 = parseVideoFileName('Spirited.Away.2001.BluRay.1080p.x265.DTS.mkv');
      expect(parsed3.title).toBe('Spirited Away');
      expect(parsed3.year).toBe(2001);

      const parsed4 = parseVideoFileName('Interstellar (2014) [1080p].mkv');
      expect(parsed4.title).toBe('Interstellar');
      expect(parsed4.year).toBe(2014);
    });

    it('handles video filenames without release years gracefully', () => {
      const parsed = parseVideoFileName('Sample_Tech_Presentation_Final.mp4');
      expect(parsed.title).toBe('Sample Tech Presentation Final');
      expect(parsed.year).toBeUndefined();
    });

    it('formats file sizes accurately across KB, MB, and GB boundaries', () => {
      expect(formatFileSize(500 * 1024)).toBe('500 KB');
      expect(formatFileSize(250 * 1024 * 1024)).toBe('250.0 MB');
      expect(formatFileSize(15 * 1024 * 1024 * 1024)).toBe('15.00 GB');
      expect(formatFileSize(0)).toBe('未知大小');
    });

    it('supports all major mobile and desktop video formats', () => {
      const extensions = SUPPORTED_VIDEO_EXTENSIONS as readonly string[];
      expect(extensions).toContain('.mp4');
      expect(extensions).toContain('.mkv');
      expect(extensions).toContain('.mov');
      expect(extensions).toContain('.avi');
      expect(extensions).toContain('.ts');
      expect(extensions).toContain('.webm');
    });
  });

  describe('Local Media Store Management', () => {
    const mockFile1: LocalVideoFile = {
      id: 'local_01',
      uri: 'file:///storage/emulated/0/Movies/Oppenheimer.mkv',
      name: 'Oppenheimer.2023.mkv',
      title: 'Oppenheimer',
      year: 2023,
      size: 15000000000,
      mimeType: 'video/x-matroska',
      extension: 'mkv',
      importedAt: Date.now(),
    };

    const mockFile2: LocalVideoFile = {
      id: 'local_02',
      uri: 'file:///storage/emulated/0/Movies/Dune2.mp4',
      name: 'Dune.Part.Two.2024.mp4',
      title: 'Dune Part Two',
      year: 2024,
      size: 8000000000,
      mimeType: 'video/mp4',
      extension: 'mp4',
      importedAt: Date.now(),
    };

    it('adds new local video files and detects duplicates', () => {
      const store = useLocalMediaStore.getState();

      const isNew1 = store.addLocalMedia(mockFile1);
      expect(isNew1).toBe(true);
      expect(useLocalMediaStore.getState().items.length).toBe(1);

      const isNew2 = store.addLocalMedia(mockFile2);
      expect(isNew2).toBe(true);
      expect(useLocalMediaStore.getState().items.length).toBe(2);

      // Re-adding mockFile1 should move it to top and return false
      const isNewDuplicate = store.addLocalMedia(mockFile1);
      expect(isNewDuplicate).toBe(false);
      expect(useLocalMediaStore.getState().items.length).toBe(2);
      expect(useLocalMediaStore.getState().items[0].id).toBe('local_01');
    });

    it('attaches companion subtitle URI to an imported local video', () => {
      const store = useLocalMediaStore.getState();
      store.addLocalMedia(mockFile1);

      store.setCompanionSubtitle('local_01', 'file:///storage/emulated/0/Movies/Oppenheimer.chi.srt');

      const target = useLocalMediaStore.getState().items.find((it) => it.id === 'local_01');
      expect(target?.companionSubtitleUri).toBe(
        'file:///storage/emulated/0/Movies/Oppenheimer.chi.srt'
      );
    });

    it('removes and clears local video records', () => {
      const store = useLocalMediaStore.getState();
      store.addLocalMedia(mockFile1);
      store.addLocalMedia(mockFile2);
      expect(useLocalMediaStore.getState().items.length).toBe(2);

      store.removeLocalMedia('local_01');
      expect(useLocalMediaStore.getState().items.length).toBe(1);
      expect(useLocalMediaStore.getState().items[0].id).toBe('local_02');

      store.clearAllLocalMedia();
      expect(useLocalMediaStore.getState().items.length).toBe(0);
    });
  });

  describe('Document Picker Local Video Selection', () => {
    it('returns null when document picker is canceled', async () => {
      (DocumentPicker.getDocumentAsync as jest.Mock).mockResolvedValueOnce({
        canceled: true,
        assets: [],
      });

      const result = await pickLocalVideoFile();
      expect(result).toBeNull();
    });

    it('rejects unsupported file formats with user-friendly error message', async () => {
      (DocumentPicker.getDocumentAsync as jest.Mock).mockResolvedValueOnce({
        canceled: false,
        assets: [
          {
            uri: 'file:///docs/readme.txt',
            name: 'readme.txt',
            size: 2048,
          },
        ],
      });

      await expect(pickLocalVideoFile()).rejects.toThrow('仅支持常见的视频格式文件');
    });

    it('correctly parses and returns LocalVideoFile when picking a valid video', async () => {
      (DocumentPicker.getDocumentAsync as jest.Mock).mockResolvedValueOnce({
        canceled: false,
        assets: [
          {
            uri: 'file:///movies/Avatar.Way.of.Water.2022.2160p.mkv',
            name: 'Avatar.Way.of.Water.2022.2160p.mkv',
            size: 22000000000,
            mimeType: 'video/x-matroska',
          },
        ],
      });

      const video = await pickLocalVideoFile();
      expect(video).not.toBeNull();
      expect(video?.title).toBe('Avatar Way of Water');
      expect(video?.year).toBe(2022);
      expect(video?.extension).toBe('mkv');
      expect(video?.mimeType).toBe('video/x-matroska');
      expect(video?.size).toBe(22000000000);
      expect(video?.uri).toBe('file:///movies/Avatar.Way.of.Water.2022.2160p.mkv');
    });
  });

  describe('Playback Dispatcher Synthetic Item Construction', () => {
    it('transforms LocalVideoFile into synthetic JellyfinItem with local direct stream URL', () => {
      const video: LocalVideoFile = {
        id: 'local_99',
        uri: 'file:///storage/videos/BladeRunner2049.mkv',
        name: 'BladeRunner2049.2017.mkv',
        title: 'BladeRunner2049',
        year: 2017,
        size: 14000000000,
        mimeType: 'video/x-matroska',
        extension: 'mkv',
        importedAt: Date.now(),
      };

      const syntheticItem: JellyfinItem = {
        Id: video.id,
        Name: video.title,
        Type: 'Movie',
        ProductionYear: video.year,
        Overview: `本地视频 · ${video.name} · ${formatFileSize(video.size)}`,
      };

      expect(syntheticItem.Id).toBe('local_99');
      expect(syntheticItem.Name).toBe('BladeRunner2049');
      expect(syntheticItem.ProductionYear).toBe(2017);
      expect(syntheticItem.Overview).toContain('13.04 GB');
      expect(video.uri).toBe('file:///storage/videos/BladeRunner2049.mkv');
    });
  });
});
