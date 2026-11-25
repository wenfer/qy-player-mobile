import {
  useBufferSettingsStore,
  BUFFER_PRESET_OPTIONS,
} from '../services/storage/buffer-settings';
import { JellyfinClient } from '../services/api/jellyfin-client';

describe('Playback Buffer Strategy and Metadata Refresh', () => {
  beforeEach(() => {
    useBufferSettingsStore.getState().setBufferMode('balanced');
  });

  describe('Buffer Settings Store & Presets', () => {
    it('initializes with balanced mode by default', () => {
      const { bufferMode, getBufferConfig } = useBufferSettingsStore.getState();
      expect(bufferMode).toBe('balanced');
      const cfg = getBufferConfig();
      expect(cfg.minBufferMs).toBe(15000);
      expect(cfg.maxBufferMs).toBe(50000);
      expect(cfg.bufferForPlaybackMs).toBe(2500);
      expect(cfg.bufferForPlaybackAfterRebufferMs).toBe(5000);
    });

    it('switches to aggressive 4K REMUX mode', () => {
      useBufferSettingsStore.getState().setBufferMode('aggressive');
      const { bufferMode, getBufferConfig } = useBufferSettingsStore.getState();
      expect(bufferMode).toBe('aggressive');
      const cfg = getBufferConfig();
      expect(cfg.minBufferMs).toBe(60000);
      expect(cfg.maxBufferMs).toBe(180000);
      expect(cfg.backBufferDurationMs).toBe(60000);
    });

    it('switches to low latency mode', () => {
      useBufferSettingsStore.getState().setBufferMode('low_latency');
      const { bufferMode, getBufferConfig } = useBufferSettingsStore.getState();
      expect(bufferMode).toBe('low_latency');
      const cfg = getBufferConfig();
      expect(cfg.minBufferMs).toBe(5000);
      expect(cfg.maxBufferMs).toBe(20000);
      expect(cfg.bufferForPlaybackMs).toBe(1000);
    });

    it('switches to extreme large capacity mode', () => {
      useBufferSettingsStore.getState().setBufferMode('extreme');
      const { bufferMode, getBufferConfig } = useBufferSettingsStore.getState();
      expect(bufferMode).toBe('extreme');
      const cfg = getBufferConfig();
      expect(cfg.minBufferMs).toBe(120000);
      expect(cfg.maxBufferMs).toBe(300000);
      expect(cfg.backBufferDurationMs).toBe(120000);
    });

    it('contains valid subtitle descriptions and titles for all preset options', () => {
      expect(BUFFER_PRESET_OPTIONS.length).toBe(4);
      BUFFER_PRESET_OPTIONS.forEach((opt) => {
        expect(opt.title.length).toBeGreaterThan(0);
        expect(opt.subtitle.length).toBeGreaterThan(0);
        expect(opt.minBufferSeconds).toBeGreaterThan(0);
        expect(opt.maxBufferSeconds).toBeGreaterThan(opt.minBufferSeconds);
        expect(opt.config.minBufferMs).toBe(opt.minBufferSeconds * 1000);
        expect(opt.config.maxBufferMs).toBe(opt.maxBufferSeconds * 1000);
      });
    });
  });

  describe('JellyfinClient refreshItemMetadata', () => {
    it('calls POST /Items/{itemId}/Refresh with correct query params', async () => {
      const mockPost = jest.fn().mockResolvedValue({ data: {} });
      const client = new JellyfinClient('https://emby.example.com', 'token-abc', 'user-123');
      // Replace axios instance post
      (client as any).client = { post: mockPost };

      await client.refreshItemMetadata('movie-789');

      expect(mockPost).toHaveBeenCalledWith(
        '/Items/movie-789/Refresh',
        null,
        expect.objectContaining({
          params: expect.objectContaining({
            Recursive: true,
            MetadataRefreshMode: 'FullRefresh',
            ImageRefreshMode: 'FullRefresh',
            ReplaceAllImages: false,
            ReplaceAllMetadata: false,
          }),
        })
      );
    });

    it('allows non-recursive refresh when requested', async () => {
      const mockPost = jest.fn().mockResolvedValue({ data: {} });
      const client = new JellyfinClient('https://emby.example.com', 'token-abc', 'user-123');
      (client as any).client = { post: mockPost };

      await client.refreshItemMetadata('episode-001', false);

      expect(mockPost).toHaveBeenCalledWith(
        '/Items/episode-001/Refresh',
        null,
        expect.objectContaining({
          params: expect.objectContaining({
            Recursive: false,
          }),
        })
      );
    });
  });
});
