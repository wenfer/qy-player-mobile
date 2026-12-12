import React from 'react';
import { JellyfinClient } from '../services/api/jellyfin-client';
import { formatByteSize, formatMediaTime, pad2 } from '../core/utils/formatters';
import { MediaCard, MediaCardItem } from '../components/media/MediaCard';

jest.mock('expo-image', () => ({ Image: 'Image' }));
jest.mock('@expo/vector-icons', () => ({
  MaterialCommunityIcons: 'MaterialCommunityIcons',
}));
jest.mock('../services/storage/library-layout-store', () => ({
  useLibraryLayoutStore: jest.fn(() => ({
    posterColumns: 3,
    showResolutionBadge: true,
    showRatingBadge: true,
    showYear: true,
  })),
  DEFAULT_LIBRARY_LAYOUT_SETTINGS: {
    posterColumns: 3,
    showResolutionBadge: true,
    showRatingBadge: true,
    showYear: true,
  },
}));

describe('Phase 6: resilience, formatters, and typed MediaCard', () => {
  describe('formatters', () => {
    it('pads single digits with leading zero via pad2', () => {
      expect(pad2(0)).toBe('00');
      expect(pad2(7)).toBe('07');
      expect(pad2(12)).toBe('12');
    });

    it('formats media time in mm:ss and hh:mm:ss and handles invalid inputs', () => {
      expect(formatMediaTime(-5)).toBe('00:00');
      expect(formatMediaTime(Number.NaN)).toBe('00:00');
      expect(formatMediaTime(65)).toBe('01:05');
      expect(formatMediaTime(3661)).toBe('01:01:01');
    });

    it('formats byte sizes cleanly across B, KB, MB, GB', () => {
      expect(formatByteSize(0)).toBe('0 B');
      expect(formatByteSize(1024)).toBe('1 KB');
      expect(formatByteSize(1048576)).toBe('1 MB');
      expect(formatByteSize(1073741824)).toBe('1 GB');
    });
  });

  describe('JellyfinClient idempotent GET retry', () => {
    it('retries once on transient 503 response and succeeds', async () => {
      const client = new JellyfinClient('https://jellyfin.example.com', 'token-1', 'user-1');
      const mockGet = jest
        .fn()
        .mockRejectedValueOnce({ response: { status: 503 } })
        .mockResolvedValueOnce({
          data: { Items: [{ Id: 'view-1', Name: 'Movies' }] },
        });
      Reflect.set(client, 'client', { get: mockGet });

      const views = await client.getViews();
      expect(mockGet).toHaveBeenCalledTimes(2);
      expect(views).toHaveLength(1);
      expect(views[0].Id).toBe('view-1');
    });

    it('retries once on transient ERR_NETWORK error and succeeds', async () => {
      const client = new JellyfinClient('https://jellyfin.example.com', 'token-1', 'user-1');
      const mockGet = jest
        .fn()
        .mockRejectedValueOnce({ code: 'ERR_NETWORK', message: 'Network Error' })
        .mockResolvedValueOnce({
          data: { Items: [{ Id: 'item-1', Name: 'Film', Type: 'Movie' }], TotalRecordCount: 1 },
        });
      Reflect.set(client, 'client', { get: mockGet });

      const items = await client.getItems('view-1');
      expect(mockGet).toHaveBeenCalledTimes(2);
      expect(items).toHaveLength(1);
      expect(items[0].Id).toBe('item-1');
    });

    it('does not retry on 401 or 404 client errors', async () => {
      const client = new JellyfinClient('https://jellyfin.example.com', 'token-1', 'user-1');
      const mockGet401 = jest.fn().mockRejectedValue({ response: { status: 401 } });
      Reflect.set(client, 'client', { get: mockGet401 });

      await expect(client.getViews()).rejects.toMatchObject({ response: { status: 401 } });
      expect(mockGet401).toHaveBeenCalledTimes(1);

      const mockGet404 = jest.fn().mockRejectedValue({ response: { status: 404 } });
      Reflect.set(client, 'client', { get: mockGet404 });

      await expect(client.getItems('missing')).rejects.toMatchObject({ response: { status: 404 } });
      expect(mockGet404).toHaveBeenCalledTimes(1);
    });
  });

  describe('MediaCard typed MediaCardItem', () => {
    it('accepts typed MediaCardItem with _posterUrl and _sourceType without any cast', () => {
      const typedItem: MediaCardItem = {
        Id: 'wd_1',
        Name: 'Movie.mkv',
        Type: 'Movie',
        _posterUrl: 'https://nas/p.jpg',
        _sourceType: 'webdav',
      };

      const element = MediaCard({
        item: typedItem,
        onPress: jest.fn(),
      });

      expect(React.isValidElement(element)).toBe(true);
    });
  });
});
