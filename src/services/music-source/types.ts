import { JellyfinItem } from '../api/jellyfin-client';

export type MusicSourceKind = 'emby' | 'subsonic' | 'lx' | 'local';

export interface SubsonicSourceConfig {
  id: string;
  name: string;
  type: 'subsonic';
  url: string;
  username: string;
  password: string;
  createdAt: number;
}

export interface LxMusicSourceConfig {
  id: string;
  name: string;
  type: 'lx';
  scriptUrl?: string;
  rawScript?: string;
  version?: string;
  author?: string;
  description?: string;
  supportedPlatforms: string[];
  apiEndpoint?: string;
  createdAt: number;
}

export type ImportedMusicSource = SubsonicSourceConfig | LxMusicSourceConfig;

export interface MusicTrackItem extends JellyfinItem {
  ExternalAudioStreamUrl?: string;
  LocalAudioUri?: string;
  LocalFileSize?: number;
  ExternalArtworkUrl?: string;
  ExternalLrcContent?: string;
  ExternalHeaders?: Record<string, string>;
  ExternalSourceType?: MusicSourceKind;
  ExternalSourceId?: string;
  ExternalPlatform?: string;
  ExternalSongMid?: string;
  ExternalLazyResolve?: boolean;
}
