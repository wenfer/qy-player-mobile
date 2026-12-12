/**
 * Playback Metrics & Quality of Service (QoS) Engine
 * Measures startup latency (TTFF), buffering frequency, decode hit rate, and playback reliability.
 */

import { sanitizeLogData } from '../storage/credential-security';

export interface PlaybackStrategySnapshot {
  useHardwareDecode: boolean;
  effectiveHdr: string;
  audioHandling: string;
}

export interface PlaybackSessionMetric {
  sessionId: string;
  itemId: string;
  startTime: number;
  firstFrameTime?: number;
  timeToFirstFrameMs?: number;
  totalDurationSeconds?: number;
  playedSeconds: number;
  isDirect: boolean;
  useHardwareDecode: boolean;
  effectiveHdr: string;
  audioHandling: string;
  bufferCount: number;
  totalBufferDurationMs: number;
  activeBufferStartTime?: number;
  errorCount: number;
  lastError?: string;
  completedNaturally: boolean;
}

export interface MetricsSummary {
  totalSessions: number;
  averageTtffMs: number;
  p95TtffMs: number;
  hardwareDecodeHitRatePercent: number;
  failureRatePercent: number;
  averageBufferingCount: number;
}

class PlaybackMetricsCollector {
  private sessions = new Map<string, PlaybackSessionMetric>();
  private completedSessions: PlaybackSessionMetric[] = [];

  public startSession(
    sessionId: string,
    itemId: string,
    isDirect = true
  ): PlaybackSessionMetric {
    const metric: PlaybackSessionMetric = {
      sessionId,
      itemId,
      startTime: Date.now(),
      playedSeconds: 0,
      isDirect,
      useHardwareDecode: true,
      effectiveHdr: 'none',
      audioHandling: 'passthrough',
      bufferCount: 0,
      totalBufferDurationMs: 0,
      errorCount: 0,
      completedNaturally: false,
    };
    this.sessions.set(sessionId, metric);
    return metric;
  }

  public recordFirstFrame(sessionId: string): number | undefined {
    const session = this.sessions.get(sessionId);
    if (!session || session.firstFrameTime) return session?.timeToFirstFrameMs;

    session.firstFrameTime = Date.now();
    session.timeToFirstFrameMs = session.firstFrameTime - session.startTime;
    return session.timeToFirstFrameMs;
  }

  public recordStrategy(sessionId: string, strategy: PlaybackStrategySnapshot): void {
    const session = this.sessions.get(sessionId);
    if (!session) return;

    session.useHardwareDecode = strategy.useHardwareDecode;
    session.effectiveHdr = strategy.effectiveHdr;
    session.audioHandling = strategy.audioHandling;
  }

  public recordBufferStart(sessionId: string): void {
    const session = this.sessions.get(sessionId);
    if (!session) return;

    session.bufferCount++;
    session.activeBufferStartTime = Date.now();
  }

  public recordBufferEnd(sessionId: string): void {
    const session = this.sessions.get(sessionId);
    if (!session || !session.activeBufferStartTime) return;

    const bufferMs = Date.now() - session.activeBufferStartTime;
    session.totalBufferDurationMs += bufferMs;
    session.activeBufferStartTime = undefined;
  }

  public recordError(sessionId: string, errorString: string, _isFatal = false): void {
    const session = this.sessions.get(sessionId);
    if (!session) return;

    session.errorCount++;
    session.lastError = errorString;
  }

  public endSession(
    sessionId: string,
    playedSeconds = 0,
    completedNaturally = false
  ): PlaybackSessionMetric | undefined {
    const session = this.sessions.get(sessionId);
    if (!session) return undefined;

    session.playedSeconds = playedSeconds;
    session.completedNaturally = completedNaturally;

    this.sessions.delete(sessionId);
    this.completedSessions.push(session);

    // Keep history bounded to last 100 sessions
    if (this.completedSessions.length > 100) {
      this.completedSessions.shift();
    }

    return session;
  }

  public getSession(sessionId: string): PlaybackSessionMetric | undefined {
    return this.sessions.get(sessionId);
  }

  public getSummary(): MetricsSummary {
    const all = [...this.completedSessions];
    if (all.length === 0) {
      return {
        totalSessions: 0,
        averageTtffMs: 0,
        p95TtffMs: 0,
        hardwareDecodeHitRatePercent: 100,
        failureRatePercent: 0,
        averageBufferingCount: 0,
      };
    }

    const ttffList = all
      .map((s) => s.timeToFirstFrameMs)
      .filter((t): t is number => typeof t === 'number' && t > 0)
      .sort((a, b) => a - b);

    const avgTtff =
      ttffList.length > 0
        ? Math.round(ttffList.reduce((acc, v) => acc + v, 0) / ttffList.length)
        : 0;

    const p95Index = Math.floor(ttffList.length * 0.95);
    const p95Ttff = ttffList.length > 0 ? ttffList[p95Index] || ttffList[ttffList.length - 1] : 0;

    const hwSessions = all.filter((s) => s.useHardwareDecode).length;
    const hwRate = Math.round((hwSessions / all.length) * 100);

    const errorSessions = all.filter((s) => s.errorCount > 0 && !s.completedNaturally).length;
    const failureRate = Math.round((errorSessions / all.length) * 100);

    const totalBuffers = all.reduce((acc, s) => acc + s.bufferCount, 0);
    const avgBuffers = Number((totalBuffers / all.length).toFixed(1));

    return {
      totalSessions: all.length,
      averageTtffMs: avgTtff,
      p95TtffMs: p95Ttff,
      hardwareDecodeHitRatePercent: hwRate,
      failureRatePercent: failureRate,
      averageBufferingCount: avgBuffers,
    };
  }

  public getSanitizedDiagnostics(): Record<string, unknown> {
    return sanitizeLogData({
      summary: this.getSummary(),
      activeSessionsCount: this.sessions.size,
      recentCompletedCount: this.completedSessions.length,
    });
  }

  public clear(): void {
    this.sessions.clear();
    this.completedSessions = [];
  }
}

export const playbackMetrics = new PlaybackMetricsCollector();
