import TrackPlayer, {
  Capability,
  AppKilledPlaybackBehavior,
  RepeatMode,
  Track,
  State,
} from 'react-native-track-player';
import { JellyfinClient, JellyfinItem } from '../api/jellyfin-client';
import { parseLrc, ParsedLrc } from '../../core/lrc/lrc-parser';

export class AudioPlayerService {
  private static instance: AudioPlayerService;
  private isInitialized = false;
  private currentItem: JellyfinItem | null = null;
  private activeClient: JellyfinClient | null = null;
  private playSessionId: string | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;

  private constructor() {}

  public static getInstance(): AudioPlayerService {
    if (!AudioPlayerService.instance) {
      AudioPlayerService.instance = new AudioPlayerService();
    }
    return AudioPlayerService.instance;
  }

  /**
   * Initializes TrackPlayer audio engine and background notification
   */
  public async setup(): Promise<void> {
    if (this.isInitialized) return;

    try {
      await TrackPlayer.setupPlayer({
        waitForBuffer: true,
        minBuffer: 15,
        maxBuffer: 50,
        playBuffer: 2.5,
      });

      await TrackPlayer.updateOptions({
        android: {
          appKilledPlaybackBehavior:
            AppKilledPlaybackBehavior.ContinuePlayback,
        },
        capabilities: [
          Capability.Play,
          Capability.Pause,
          Capability.SkipToNext,
          Capability.SkipToPrevious,
          Capability.SeekTo,
          Capability.Stop,
        ],
        compactCapabilities: [
          Capability.Play,
          Capability.Pause,
          Capability.SkipToNext,
        ],
        notificationCapabilities: [
          Capability.Play,
          Capability.Pause,
          Capability.SkipToNext,
          Capability.SkipToPrevious,
          Capability.SeekTo,
        ],
      });

      this.isInitialized = true;
    } catch {
      // Player might already be initialized in fast reload
      this.isInitialized = true;
    }
  }

  /**
   * Convert JellyfinItem to TrackPlayer Track
   */
  public buildTrack(item: JellyfinItem, client: JellyfinClient): Track {
    const artistName =
      item.Artists?.join(', ') || item.AlbumArtist || '未知歌手';
    const artworkUrl = client.getImageUrl(
      item.AlbumId || item.Id,
      'Primary',
      500
    );

    return {
      id: item.Id,
      url: client.getAudioStreamUrl(item.Id),
      title: item.Name,
      artist: artistName,
      album: item.Album || item.Name,
      artwork: artworkUrl,
      duration: item.RunTimeTicks ? item.RunTimeTicks / 10000000 : 0,
      headers: {
        'X-Emby-Token': client.accessToken || '',
      },
    };
  }

  /**
   * Play a track or playlist
   */
  public async playTrack(
    item: JellyfinItem,
    playlist: JellyfinItem[],
    client: JellyfinClient
  ): Promise<void> {
    await this.setup();

    this.activeClient = client;
    this.currentItem = item;
    this.playSessionId = `audio_session_${item.Id}_${Date.now()}`;

    // Convert full playlist to tracks
    const tracks = playlist.map((p) => this.buildTrack(p, client));
    const targetIndex = playlist.findIndex((p) => p.Id === item.Id);
    const initialIndex = targetIndex >= 0 ? targetIndex : 0;

    await TrackPlayer.reset();
    await TrackPlayer.add(tracks);
    await TrackPlayer.skip(initialIndex);
    await TrackPlayer.play();

    // Start server progress reporting
    await this.reportStart();
    this.startHeartbeat();
  }

  public async pause(): Promise<void> {
    await TrackPlayer.pause();
  }

  public async resume(): Promise<void> {
    await TrackPlayer.play();
  }

  public async togglePlay(): Promise<void> {
    const state = (await TrackPlayer.getPlaybackState()).state;
    if (state === State.Playing) {
      await TrackPlayer.pause();
    } else {
      await TrackPlayer.play();
    }
  }

  public async skipToNext(): Promise<void> {
    await TrackPlayer.skipToNext();
  }

  public async skipToPrevious(): Promise<void> {
    await TrackPlayer.skipToPrevious();
  }

  public async skipToIndex(index: number): Promise<void> {
    await TrackPlayer.skip(index);
    await TrackPlayer.play();
  }

  public async seekTo(seconds: number): Promise<void> {
    await TrackPlayer.seekTo(seconds);
  }

  public async setRepeatMode(mode: RepeatMode): Promise<void> {
    await TrackPlayer.setRepeatMode(mode);
  }

  /**
   * Fetch and parse lyrics for a music track
   */
  public async fetchLyrics(
    item: JellyfinItem,
    client: JellyfinClient
  ): Promise<ParsedLrc | null> {
    try {
      const data = await client.getLyrics(item.Id);
      if (!data || !data.Lyrics || data.Lyrics.length === 0) {
        return null;
      }

      // Convert JellyfinLyrics lines to ParsedLrc
      // Jellyfin Start is in ticks (10,000 ticks = 1ms, 10,000,000 ticks = 1s)
      const lines = data.Lyrics.map((line) => {
        const timeSec = line.Start ? line.Start / 10000000 : 0;
        return {
          time: timeSec,
          text: line.Text,
        };
      }).sort((a, b) => a.time - b.time);

      return {
        lines,
        meta: {
          title: item.Name,
          artist: item.Artists?.join(', ') || item.AlbumArtist,
          album: item.Album,
          offset: 0,
        },
        warnings: [],
      };
    } catch {
      return null;
    }
  }

  /**
   * Parse raw LRC string content
   */
  public parseLrcContent(content: string): ParsedLrc {
    return parseLrc(content);
  }

  // Server synchronization
  private async reportStart(): Promise<void> {
    if (!this.activeClient || !this.currentItem || !this.playSessionId) return;
    try {
      await this.activeClient.reportPlayingStart(
        this.currentItem.Id,
        this.currentItem.Id,
        this.playSessionId,
        'DirectPlay'
      );
    } catch {
      // Ignore
    }
  }

  private startHeartbeat(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
    }

    this.heartbeatTimer = setInterval(async () => {
      if (!this.activeClient || !this.currentItem || !this.playSessionId) return;
      try {
        const progress = await TrackPlayer.getProgress();
        const positionTicks = Math.round(progress.position * 10000000);
        const state = (await TrackPlayer.getPlaybackState()).state;
        const isPaused = state !== State.Playing;

        await this.activeClient.reportProgress(
          this.currentItem.Id,
          this.currentItem.Id,
          positionTicks,
          false,
          isPaused,
          'DirectPlay',
          this.playSessionId
        );
      } catch {
        // Silent
      }
    }, 10000);
  }

  public async stop(): Promise<void> {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }

    if (this.activeClient && this.currentItem && this.playSessionId) {
      try {
        const progress = await TrackPlayer.getProgress();
        const positionTicks = Math.round(progress.position * 10000000);
        await this.activeClient.reportProgress(
          this.currentItem.Id,
          this.currentItem.Id,
          positionTicks,
          true,
          false,
          'DirectPlay',
          this.playSessionId
        );
      } catch {
        // Silent
      }
    }

    await TrackPlayer.stop();
    this.currentItem = null;
    this.playSessionId = null;
  }
}

export const audioPlayerService = AudioPlayerService.getInstance();
