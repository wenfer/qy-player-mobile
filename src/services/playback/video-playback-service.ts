import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import * as ScreenOrientation from 'expo-screen-orientation';
import * as Brightness from 'expo-brightness';
import { JellyfinClient, JellyfinItem } from '../api/jellyfin-client';
import { PlaybackStrategyEngine, PlaybackStrategyResult } from './playback-strategy';
import { VideoHdrType, AudioCodecType } from '../media-source/types';

export type PlaybackStreamMode = 'direct' | 'transcode';

export interface PlaybackSessionConfig {
  client: JellyfinClient;
  item: JellyfinItem;
  mediaSourceId: string;
  initialPositionSeconds?: number;
  mode?: PlaybackStreamMode;
  playSessionId?: string;
  maxStreamingBitrate?: number;
  onProgressReported?: (positionSeconds: number) => void;
}

export class VideoPlaybackService {
  private client: JellyfinClient;
  private item: JellyfinItem;
  private mediaSourceId: string;
  private playSessionId: string;
  private mode: PlaybackStreamMode;
  private maxStreamingBitrate?: number;

  private currentPositionSeconds = 0;
  private durationSeconds = 0;
  private isPaused = false;
  private isFinished = false;
  private hasReportedStop = false;

  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private hasReportedStart = false;

  constructor(config: PlaybackSessionConfig) {
    this.client = config.client;
    this.item = config.item;
    this.mediaSourceId = config.mediaSourceId;
    this.mode = config.mode || 'direct';
    this.maxStreamingBitrate = config.maxStreamingBitrate;
    this.currentPositionSeconds = config.initialPositionSeconds || 0;
    this.playSessionId =
      config.playSessionId ||
      `session_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
  }

  public getPlaySessionId(): string {
    return this.playSessionId;
  }

  public getStreamUrl(mode?: PlaybackStreamMode, maxBitrate?: number): string {
    const streamMode = mode || this.mode;
    const bitrate = maxBitrate !== undefined ? maxBitrate : this.maxStreamingBitrate;
    return this.client.getStreamingUrl(
      this.item.Id,
      this.mediaSourceId,
      streamMode,
      this.playSessionId,
      bitrate
    );
  }

  public getMode(): PlaybackStreamMode {
    return this.mode;
  }

  public setMode(mode: PlaybackStreamMode): void {
    this.mode = mode;
  }

  public setQuality(mode: PlaybackStreamMode, maxBitrate?: number): void {
    this.mode = mode;
    this.maxStreamingBitrate = maxBitrate;
  }

  /**
   * Resolves device hardware decoding, HDR, and Audio Atmos fallback strategy
   */
  public getStrategy(): PlaybackStrategyResult {
    const videoStream = this.item.MediaStreams?.find((s) => s.Type === 'Video');
    const audioStream = this.item.MediaStreams?.find((s) => s.Type === 'Audio');

    let hdrType: VideoHdrType = 'none';
    const rangeType = videoStream?.VideoRangeType || '';
    const profile = videoStream?.Profile || '';
    if (rangeType.includes('DOVI') || profile.includes('Dolby Vision')) {
      hdrType = 'dolby_vision';
    } else if (rangeType.includes('HDR10')) {
      hdrType = 'hdr10';
    } else if (rangeType.includes('HLG')) {
      hdrType = 'hlg';
    }

    let audioCodec: AudioCodecType = 'aac';
    const rawAudio = (audioStream?.Codec || '').toLowerCase();
    const spatial = audioStream?.AudioSpatialFormat || '';
    if (rawAudio.includes('atmos') || spatial.includes('Atmos')) {
      audioCodec = 'atmos';
    } else if (rawAudio.includes('eac3') || rawAudio.includes('ec-3')) {
      audioCodec = 'eac3';
    } else if (rawAudio.includes('ac3')) {
      audioCodec = 'ac3';
    } else if (rawAudio.includes('dts')) {
      audioCodec = 'dts';
    } else if (rawAudio.includes('flac')) {
      audioCodec = 'flac';
    }

    return PlaybackStrategyEngine.resolveStrategy({
      url: this.getStreamUrl(),
      isDirect: this.mode === 'direct',
      hdrType,
      audioCodec,
    });
  }

  /**
   * Initializes playback environment:
   * - Keeps screen awake
   * - Reports playback start to server
   * - Starts 10s progress heartbeat
   */
  public async initialize(): Promise<void> {
    try {
      await activateKeepAwakeAsync('video-player');
    } catch {
      // Ignore keep-awake error in mock/simulator
    }

    await this.reportStart();
    this.startHeartbeat();
  }

  /**
   * Reports playback start to Jellyfin/Emby server
   */
  public async reportStart(): Promise<void> {
    if (this.hasReportedStart) return;
    try {
      const playMethod = this.mode === 'transcode' ? 'Transcode' : 'DirectPlay';
      await this.client.reportPlayingStart(
        this.item.Id,
        this.mediaSourceId,
        this.playSessionId,
        playMethod
      );
      this.hasReportedStart = true;
    } catch {
      // Non-blocking report error
    }
  }

  /**
   * Updates playback position and state from player callback
   */
  public updateProgress(positionSeconds: number, durationSeconds: number, isPaused: boolean): void {
    this.currentPositionSeconds = positionSeconds;
    this.durationSeconds = durationSeconds;
    this.isPaused = isPaused;
  }

  /**
   * Starts 10-second heartbeat interval (AC-VIDEO-03)
   */
  private startHeartbeat(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
    }

    this.heartbeatTimer = setInterval(async () => {
      if (this.isFinished) return;
      await this.sendProgressReport(false);
    }, 10000);
  }

  /**
   * Sends progress report tick to server (1s = 10,000,000 ticks)
   */
  public async sendProgressReport(isFinished = false): Promise<void> {
    try {
      const positionTicks = Math.round(this.currentPositionSeconds * 10000000);
      const playMethod = this.mode === 'transcode' ? 'Transcode' : 'DirectPlay';

      await this.client.reportProgress(
        this.item.Id,
        this.mediaSourceId,
        positionTicks,
        isFinished,
        this.isPaused,
        playMethod,
        this.playSessionId
      );
    } catch {
      // Silent error on background progress sync
    }
  }

  /**
   * Called when video finishes naturally
   */
  public async handlePlaybackFinished(): Promise<void> {
    this.isFinished = true;
    this.hasReportedStop = true;
    await this.sendProgressReport(true);
  }

  /**
   * Destroys playback session:
   * - Cleans up heartbeat timer (CODING_STANDARDS: 严禁发生后台幽灵请求)
   * - Deactivates keep awake
   * - Sends final stopped report
   */
  public async destroy(): Promise<void> {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }

    try {
      await deactivateKeepAwake('video-player');
    } catch {
      // Ignore
    }

    if (!this.hasReportedStop) {
      this.hasReportedStop = true;
      await this.sendProgressReport(true);
    }
  }

  /**
   * Screen orientation helpers (AC-VIDEO-05)
   */
  public static async lockLandscape(): Promise<void> {
    try {
      await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE);
    } catch {
      // Ignore on simulators or unsupported platforms
    }
  }

  public static async lockPortrait(): Promise<void> {
    try {
      await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);
    } catch {
      // Ignore
    }
  }

  public static async unlockOrientation(): Promise<void> {
    try {
      await ScreenOrientation.unlockAsync();
    } catch {
      // Ignore
    }
  }

  /**
   * Brightness helpers (AC-VIDEO-02)
   */
  public static async getBrightness(): Promise<number> {
    try {
      const b = await Brightness.getBrightnessAsync();
      return Math.max(0, Math.min(1, b));
    } catch {
      return 0.5;
    }
  }

  public static async setBrightness(level: number): Promise<void> {
    try {
      const clamped = Math.max(0, Math.min(1, level));
      await Brightness.setBrightnessAsync(clamped);
    } catch {
      // Ignore
    }
  }
}
