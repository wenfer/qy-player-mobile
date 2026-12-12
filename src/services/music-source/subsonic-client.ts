import { MusicTrackItem, SubsonicSourceConfig } from './types';
import { fetchWithTimeout } from '../network/timeout-helper';
import { md5Hex } from './lx-crypto-utils';

interface SubsonicResponseWrapper<T> {
  'subsonic-response': {
    status: 'ok' | 'failed';
    version?: string;
    error?: { code: number; message: string };
  } & T;
}

interface SubsonicSong {
  id: string;
  title: string;
  album?: string;
  albumId?: string;
  artist?: string;
  artistId?: string;
  duration?: number;
  coverArt?: string;
  track?: number;
  year?: number;
}

interface SubsonicAlbum {
  id: string;
  name: string;
  artist?: string;
  artistId?: string;
  coverArt?: string;
  songCount?: number;
  duration?: number;
  year?: number;
}

interface SubsonicArtist {
  id: string;
  name: string;
  albumCount?: number;
  coverArt?: string;
}

const SUBSONIC_API_VERSION = '1.16.1';
const SUBSONIC_CLIENT_NAME = 'qyplayer';

function normalizeBaseUrl(rawUrl: string): string {
  return rawUrl.trim().replace(/\/+$/, '');
}

export class SubsonicClient {
  private readonly baseUrl: string;
  private readonly username: string;
  private readonly password: string;
  private readonly sourceId: string;

  constructor(config: Pick<SubsonicSourceConfig, 'id' | 'url' | 'username' | 'password'>) {
    this.sourceId = config.id;
    this.baseUrl = normalizeBaseUrl(config.url);
    this.username = config.username.trim();
    this.password = config.password;
  }

  private buildQueryParams(extra?: Record<string, string | number | undefined>): string {
    const salt = Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
    const token = md5Hex(`${this.password}${salt}`);
    const params = new URLSearchParams();
    params.set('u', this.username);
    params.set('t', token);
    params.set('s', salt);
    params.set('v', SUBSONIC_API_VERSION);
    params.set('c', SUBSONIC_CLIENT_NAME);
    params.set('f', 'json');
    if (extra) {
      Object.entries(extra).forEach(([k, v]) => {
        if (v !== undefined && v !== '') {
          params.set(k, String(v));
        }
      });
    }
    return params.toString();
  }

  private buildEndpoint(
    view: string,
    extra?: Record<string, string | number | undefined>
  ): string {
    return `${this.baseUrl}/rest/${view}.view?${this.buildQueryParams(extra)}`;
  }

  private async request<T>(
    view: string,
    extra?: Record<string, string | number | undefined>,
    timeoutMs = 15000
  ): Promise<T> {
    const response = await fetchWithTimeout(
      this.buildEndpoint(view, extra),
      {
        method: 'GET',
        headers: { Accept: 'application/json' },
      },
      timeoutMs,
      '连接 Subsonic 服务器超时，请检查地址、端口或网络状态'
    );
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const data = (await response.json()) as SubsonicResponseWrapper<T>;
    const inner = data?.['subsonic-response'];
    if (!inner) {
      throw new Error('无效的 Subsonic 响应格式');
    }
    if (inner.status !== 'ok') {
      throw new Error(inner.error?.message || 'Subsonic 服务返回错误');
    }
    return inner;
  }

  public getStreamUrl(songId: string): string {
    return this.buildEndpoint('stream', { id: songId });
  }

  public getCoverArtUrl(coverArtId?: string, size = 400): string | undefined {
    if (!coverArtId) return undefined;
    return this.buildEndpoint('getCoverArt', { id: coverArtId, size });
  }

  private mapSongToTrack(song: SubsonicSong): MusicTrackItem {
    const coverUrl = this.getCoverArtUrl(song.coverArt || song.albumId || song.id, 400);
    return {
      Id: `subsonic:${this.sourceId}:${song.id}`,
      Name: song.title || '未知曲目',
      Type: 'Audio',
      Artists: song.artist ? [song.artist] : undefined,
      AlbumArtist: song.artist,
      Album: song.album,
      AlbumId: song.albumId,
      ProductionYear: song.year,
      RunTimeTicks: song.duration ? song.duration * 10000000 : undefined,
      ExternalAudioStreamUrl: this.getStreamUrl(song.id),
      ExternalArtworkUrl: coverUrl,
      ExternalSourceType: 'subsonic',
      ExternalSourceId: this.sourceId,
    };
  }

  public async ping(): Promise<boolean> {
    await this.request<Record<string, unknown>>('ping', undefined, 10000);
    return true;
  }

  public async getRandomSongs(size = 100): Promise<MusicTrackItem[]> {
    const res = await this.request<{ randomSongs?: { song?: SubsonicSong[] } }>('getRandomSongs', {
      size,
    });
    const list = res.randomSongs?.song ?? [];
    return list.map((s) => this.mapSongToTrack(s));
  }

  public async getAlbums(size = 60): Promise<MusicTrackItem[]> {
    const res = await this.request<{ albumList2?: { album?: SubsonicAlbum[] } }>('getAlbumList2', {
      type: 'newest',
      size,
    });
    const list = res.albumList2?.album ?? [];
    return list.map((a) => ({
      Id: `subsonic-album:${this.sourceId}:${a.id}`,
      Name: a.name,
      Type: 'MusicAlbum',
      AlbumArtist: a.artist,
      ProductionYear: a.year,
      ExternalArtworkUrl: this.getCoverArtUrl(a.coverArt || a.id, 400),
      ExternalSourceType: 'subsonic',
      ExternalSourceId: this.sourceId,
    }));
  }

  public async getArtists(): Promise<MusicTrackItem[]> {
    const res = await this.request<{
      artists?: { index?: { artist?: SubsonicArtist[] }[] };
    }>('getArtists');
    const indices = res.artists?.index ?? [];
    const list: MusicTrackItem[] = [];
    indices.forEach((idx) => {
      (idx.artist ?? []).forEach((ar) => {
        list.push({
          Id: `subsonic-artist:${this.sourceId}:${ar.id}`,
          Name: ar.name,
          Type: 'MusicArtist',
          ExternalArtworkUrl: this.getCoverArtUrl(ar.coverArt || ar.id, 400),
          ExternalSourceType: 'subsonic',
          ExternalSourceId: this.sourceId,
        });
      });
    });
    return list;
  }

  public async getAlbumSongs(rawAlbumItemId: string): Promise<MusicTrackItem[]> {
    const albumId = rawAlbumItemId.replace(`subsonic-album:${this.sourceId}:`, '');
    const res = await this.request<{ album?: { song?: SubsonicSong[] } }>('getAlbum', {
      id: albumId,
    });
    const list = res.album?.song ?? [];
    return list.map((s) => this.mapSongToTrack(s));
  }

  public async getArtistSongs(rawArtistItemId: string): Promise<MusicTrackItem[]> {
    const artistId = rawArtistItemId.replace(`subsonic-artist:${this.sourceId}:`, '');
    const res = await this.request<{ artist?: { album?: SubsonicAlbum[] } }>('getArtist', {
      id: artistId,
    });
    const albums = res.artist?.album ?? [];
    const results = await Promise.allSettled(
      albums.slice(0, 12).map((a) => this.getAlbumSongs(a.id))
    );
    const tracks: MusicTrackItem[] = [];
    results.forEach((r) => {
      if (r.status === 'fulfilled') {
        tracks.push(...r.value);
      }
    });
    return tracks;
  }

  public async search(query: string): Promise<MusicTrackItem[]> {
    const trimmed = query.trim();
    if (!trimmed) return this.getRandomSongs(100);
    const res = await this.request<{ searchResult3?: { song?: SubsonicSong[] } }>('search3', {
      query: trimmed,
      songCount: 80,
      albumCount: 0,
      artistCount: 0,
    });
    const list = res.searchResult3?.song ?? [];
    return list.map((s) => this.mapSongToTrack(s));
  }

  public async getLyrics(artist?: string, title?: string): Promise<string | null> {
    if (!title) return null;
    try {
      const res = await this.request<{ lyrics?: { value?: string } }>('getLyrics', {
        artist,
        title,
      });
      return res.lyrics?.value || null;
    } catch {
      return null;
    }
  }
}
