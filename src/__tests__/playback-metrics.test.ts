import { playbackMetrics } from '../services/metrics/playback-metrics';

describe('PlaybackMetricsCollector', () => {
  beforeEach(() => {
    playbackMetrics.clear();
  });

  it('tracks session lifecycle and calculates time to first frame (TTFF)', () => {
    const session = playbackMetrics.startSession('session_1', 'movie_1', true);
    expect(session.sessionId).toBe('session_1');
    expect(session.isDirect).toBe(true);

    const ttff = playbackMetrics.recordFirstFrame('session_1');
    expect(typeof ttff).toBe('number');
    expect(ttff).toBeGreaterThanOrEqual(0);

    playbackMetrics.recordStrategy('session_1', {
      useHardwareDecode: true,
      effectiveHdr: 'hdr10',
      needsToneMappingToSdr: false,
      audioHandling: 'passthrough',
      effectiveAudioCodec: 'eac3',
      isDegraded: false,
    });

    playbackMetrics.recordBufferStart('session_1');
    playbackMetrics.recordBufferEnd('session_1');

    const completed = playbackMetrics.endSession('session_1', 120, true);
    expect(completed?.playedSeconds).toBe(120);
    expect(completed?.completedNaturally).toBe(true);
    expect(completed?.bufferCount).toBe(1);
  });

  it('computes metrics summary including P95 TTFF and hardware decode rate', () => {
    // Session 1: HW decode, 500ms TTFF
    const s1 = playbackMetrics.startSession('s1', 'item_1', true);
    s1.timeToFirstFrameMs = 500;
    s1.firstFrameTime = s1.startTime + 500;
    playbackMetrics.endSession('s1', 300, true);

    // Session 2: HW decode, 700ms TTFF
    const s2 = playbackMetrics.startSession('s2', 'item_2', true);
    s2.timeToFirstFrameMs = 700;
    s2.firstFrameTime = s2.startTime + 700;
    playbackMetrics.endSession('s2', 600, true);

    // Session 3: SW decode (failed), 1200ms TTFF, error
    const s3 = playbackMetrics.startSession('s3', 'item_3', false);
    s3.timeToFirstFrameMs = 1200;
    s3.firstFrameTime = s3.startTime + 1200;
    s3.useHardwareDecode = false;
    playbackMetrics.recordError('s3', 'Decode failure', true);
    playbackMetrics.endSession('s3', 10, false);

    const summary = playbackMetrics.getSummary();
    expect(summary.totalSessions).toBe(3);
    expect(summary.averageTtffMs).toBe(800); // (500 + 700 + 1200) / 3
    expect(summary.p95TtffMs).toBe(1200);
    expect(summary.hardwareDecodeHitRatePercent).toBe(67); // 2 of 3
    expect(summary.failureRatePercent).toBe(33); // 1 of 3

    const diagnostics = playbackMetrics.getSanitizedDiagnostics();
    expect(diagnostics.activeSessionsCount).toBe(0);
    expect(diagnostics.recentCompletedCount).toBe(3);
  });
});
