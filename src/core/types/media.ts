/**
 * Media domain contracts for QY Player Mobile
 */

export type MediaRef =
  | { provider: 'music'; sourceId: number; itemId: string }
  | { provider: 'jellyfin' | 'emby'; serverId: number; itemId: string }
  | { provider: 'webdav'; sourceId: number; itemId: string };

export type MediaType = 'Movie' | 'Series' | 'Season' | 'Episode' | 'Audio' | 'Video';

export interface ServerConfig {
  id: number;
  name: string;
  type: 'jellyfin' | 'emby';
  url: string;
  userId: string;
  accessToken: string;
  username: string;
  lastConnectedAt?: number;
}

export interface MediaItemSummary {
  id: string;
  name: string;
  type: MediaType;
  seriesName?: string;
  seasonName?: string;
  indexNumber?: number;
  parentIndexNumber?: number;
  overview?: string;
  year?: number;
  communityRating?: number;
  posterUrl?: string;
  backdropUrl?: string;
  durationMs?: number;
  playbackPositionMs?: number;
  isPlayed?: boolean;
}

export interface MusicTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  duration: number; // in seconds
  streamUrl: string;
  coverUrl?: string;
  serverId?: number;
  sourceId?: number;
  hasLyrics?: boolean;
}
