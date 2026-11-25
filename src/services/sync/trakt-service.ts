import { create, AxiosInstance } from 'axios';
import { JellyfinItem } from '../api/jellyfin-client';
import { useSyncSettingsStore } from '../storage/sync-settings';

const TRAKT_API_BASE = 'https://api.trakt.tv';

export interface TraktUser {
  username: string;
  name: string;
  vip: boolean;
}

export class TraktService {
  private static instance: TraktService;
  private client: AxiosInstance;

  private constructor() {
    this.client = create({
      baseURL: TRAKT_API_BASE,
      timeout: 10000,
      headers: {
        'Content-Type': 'application/json',
        'trakt-api-version': '2',
      },
    });
  }

  public static getInstance(): TraktService {
    if (!TraktService.instance) {
      TraktService.instance = new TraktService();
    }
    return TraktService.instance;
  }

  private getAuthHeaders(clientId?: string, accessToken?: string): Record<string, string> {
    const traktConfig = useSyncSettingsStore.getState().trakt;
    const cid = clientId || traktConfig.clientId;
    const token = accessToken || traktConfig.accessToken;

    const headers: Record<string, string> = {
      'trakt-api-version': '2',
      'Content-Type': 'application/json',
    };

    if (cid) {
      headers['trakt-api-key'] = cid;
    }
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    return headers;
  }

  public isConfigured(): boolean {
    const { trakt } = useSyncSettingsStore.getState();
    return Boolean(trakt.enabled && trakt.clientId && trakt.accessToken);
  }

  /**
   * Builds scrobble item payload for movies or episodes
   */
  public buildScrobblePayload(item: JellyfinItem, progressPercent: number) {
    const isEpisode = item.Type === 'Episode' || Boolean(item.SeriesName);
    const clampedProgress = Math.min(100, Math.max(0, Math.round(progressPercent)));

    const imdbId = item.ProviderIds?.Imdb;
    const tmdbId = item.ProviderIds?.Tmdb ? parseInt(item.ProviderIds.Tmdb, 10) : undefined;

    if (isEpisode) {
      return {
        show: {
          title: item.SeriesName || item.Name,
        },
        episode: {
          season: item.ParentIndexNumber ?? 1,
          number: item.IndexNumber ?? 1,
        },
        progress: clampedProgress,
      };
    }

    return {
      movie: {
        title: item.Name,
        year: item.ProductionYear,
        ids: {
          ...(imdbId ? { imdb: imdbId } : {}),
          ...(tmdbId && !isNaN(tmdbId) ? { tmdb: tmdbId } : {}),
        },
      },
      progress: clampedProgress,
    };
  }

  /**
   * Verify Trakt credentials and return user profile
   */
  public async verifyAccount(clientId: string, accessToken: string): Promise<TraktUser | null> {
    if (!clientId || !accessToken) return null;

    try {
      const response = await this.client.get('/users/settings', {
        headers: this.getAuthHeaders(clientId, accessToken),
      });

      const user = response.data?.user;
      if (!user?.username) return null;

      return {
        username: user.username,
        name: user.name || user.username,
        vip: Boolean(user.vip),
      };
    } catch {
      return null;
    }
  }

  /**
   * Report playback start to Trakt
   */
  public async scrobbleStart(item: JellyfinItem, progressPercent = 0): Promise<boolean> {
    if (!this.isConfigured()) return false;
    try {
      const payload = this.buildScrobblePayload(item, progressPercent);
      await this.client.post('/scrobble/start', payload, {
        headers: this.getAuthHeaders(),
      });
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Report playback pause to Trakt
   */
  public async scrobblePause(item: JellyfinItem, progressPercent: number): Promise<boolean> {
    if (!this.isConfigured()) return false;
    try {
      const payload = this.buildScrobblePayload(item, progressPercent);
      await this.client.post('/scrobble/pause', payload, {
        headers: this.getAuthHeaders(),
      });
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Report playback stop to Trakt (if progress >= threshold, Trakt scrobbles to history)
   */
  public async scrobbleStop(item: JellyfinItem, progressPercent: number): Promise<boolean> {
    if (!this.isConfigured()) return false;
    try {
      const payload = this.buildScrobblePayload(item, progressPercent);
      await this.client.post('/scrobble/stop', payload, {
        headers: this.getAuthHeaders(),
      });
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Manually sync an item as watched to Trakt history
   */
  public async syncWatchedToTrakt(item: JellyfinItem): Promise<boolean> {
    if (!this.isConfigured()) return false;
    try {
      const isEpisode = item.Type === 'Episode' || Boolean(item.SeriesName);
      const imdbId = item.ProviderIds?.Imdb;
      const tmdbId = item.ProviderIds?.Tmdb ? parseInt(item.ProviderIds.Tmdb, 10) : undefined;

      let body: Record<string, unknown> = {};

      if (isEpisode) {
        body = {
          shows: [
            {
              title: item.SeriesName || item.Name,
              seasons: [
                {
                  number: item.ParentIndexNumber ?? 1,
                  episodes: [
                    {
                      number: item.IndexNumber ?? 1,
                    },
                  ],
                },
              ],
            },
          ],
        };
      } else {
        body = {
          movies: [
            {
              title: item.Name,
              year: item.ProductionYear,
              ids: {
                ...(imdbId ? { imdb: imdbId } : {}),
                ...(tmdbId && !isNaN(tmdbId) ? { tmdb: tmdbId } : {}),
              },
            },
          ],
        };
      }

      await this.client.post('/sync/history', body, {
        headers: this.getAuthHeaders(),
      });

      useSyncSettingsStore.getState().updateTraktConfig({
        lastSyncAt: Date.now(),
      });

      return true;
    } catch {
      return false;
    }
  }
}

export const traktService = TraktService.getInstance();
