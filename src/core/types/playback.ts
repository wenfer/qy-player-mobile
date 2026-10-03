/**
 * Playback domain contracts for QY Player Mobile
 * Compatible with desktop qy-player business logic
 */

export const RESUME_MIN_POSITION_S = 30;
export const RESUME_FINISHED_RATIO = 0.9;

export interface ResumeProgress {
  position: number;
  duration: number;
  isFinished?: boolean;
  updatedAt?: number;
}

export type ResumeReason =
  | 'resume'
  | 'start'
  | 'next-episode'
  | 'replay';

export interface ResumeTarget {
  itemId: number | string;
  position: number;
  reason: ResumeReason;
  seasonNumber?: number | null;
  episodeNumber?: number | null;
  title?: string | null;
}

export interface ResumeEpisodeInput {
  itemId: number | string;
  seasonNumber?: number | null;
  episodeNumber?: number | null;
  progress?: ResumeProgress | null;
  title?: string | null;
}

export interface MediaContext {
  mediaType: 'movie' | 'episode' | 'video' | 'music';
  mediaId: string;
  title: string;
  seriesName?: string;
  seasonNumber?: number;
  episodeNumber?: number;
  serverId?: number;
  sourceId?: number;
}
