import {
  classifyGestureZone,
  calculateSeekSpan,
  resolveDragType,
  calculateGestureValue,
  calculateSeekTarget,
  resolveDoubleTapAction,
  resolveSeekBarRatio,
  calculateScrubBarTime,
} from '../services/playback/gesture-helper';

describe('Player Gesture Control & Seek HUD Engine', () => {
  describe('Gesture Zone Classification', () => {
    const LANDSCAPE_WIDTH = 844;

    it('identifies left zone on landscape screen', () => {
      expect(classifyGestureZone(50, LANDSCAPE_WIDTH)).toBe('left');
      expect(classifyGestureZone(200, LANDSCAPE_WIDTH)).toBe('left');
      expect(classifyGestureZone(370, LANDSCAPE_WIDTH)).toBe('left');
    });

    it('identifies right zone on landscape screen', () => {
      expect(classifyGestureZone(500, LANDSCAPE_WIDTH)).toBe('right');
      expect(classifyGestureZone(700, LANDSCAPE_WIDTH)).toBe('right');
      expect(classifyGestureZone(800, LANDSCAPE_WIDTH)).toBe('right');
    });

    it('identifies center zone on landscape screen', () => {
      expect(classifyGestureZone(420, LANDSCAPE_WIDTH)).toBe('center');
      expect(classifyGestureZone(440, LANDSCAPE_WIDTH)).toBe('center');
    });
  });

  describe('Adaptive Seek Span Calculation (calculateSeekSpan)', () => {
    it('returns default 90s when duration is 0 or negative', () => {
      expect(calculateSeekSpan(0)).toBe(90);
      expect(calculateSeekSpan(-10)).toBe(90);
    });

    it('returns proportional span for short clips (<= 120s)', () => {
      expect(calculateSeekSpan(30)).toBe(20);
      expect(calculateSeekSpan(100)).toBe(50);
      expect(calculateSeekSpan(120)).toBe(60);
    });

    it('returns 120s (2 mins) for medium short videos (<= 600s / 10 mins)', () => {
      expect(calculateSeekSpan(300)).toBe(120);
      expect(calculateSeekSpan(600)).toBe(120);
    });

    it('returns 240s (4 mins) for TV series episodes (<= 2400s / 40 mins)', () => {
      expect(calculateSeekSpan(1200)).toBe(240);
      expect(calculateSeekSpan(2400)).toBe(240);
    });

    it('returns 480s (8 mins) for 90-minute movies (<= 5400s)', () => {
      expect(calculateSeekSpan(3600)).toBe(480);
      expect(calculateSeekSpan(5400)).toBe(480);
    });

    it('returns 720s (12 mins) for long 2hr+ feature movies (> 5400s)', () => {
      expect(calculateSeekSpan(7200)).toBe(720);
      expect(calculateSeekSpan(10800)).toBe(720);
    });
  });

  describe('Horizontal Swipe Progress Seeking (Left/Right Anywhere)', () => {
    const SCREEN_WIDTH = 844;

    it('triggers seek when swiping right (fast-forward) from the left side of the screen', () => {
      const type = resolveDragType({
        startX: 120, // Touched on left
        screenWidth: SCREEN_WIDTH,
        translationX: 35, // Swiping right
        translationY: 4,
      });
      expect(type).toBe('seek');
    });

    it('triggers seek when swiping left (rewind) from the right side of the screen', () => {
      const type = resolveDragType({
        startX: 750, // Touched on right
        screenWidth: SCREEN_WIDTH,
        translationX: -45, // Swiping left
        translationY: 5,
      });
      expect(type).toBe('seek');
    });

    it('triggers seek when swiping horizontally from the center of the screen', () => {
      const type = resolveDragType({
        startX: 422, // Touched in center
        screenWidth: SCREEN_WIDTH,
        translationX: 20,
        translationY: 2,
      });
      expect(type).toBe('seek');
    });

    it('accurately computes target time and positive delta on forward horizontal swipe', () => {
      const result = calculateSeekTarget({
        currentTime: 300,
        duration: 2400, // 40-min episode -> seekSpan = 240s
        translationX: 274.3, // half of swipeWidth (548.6)
        screenWidth: SCREEN_WIDTH,
      });

      expect(result.deltaSec).toBeGreaterThan(0);
      expect(result.targetTime).toBeGreaterThan(300);
      expect(Math.round(result.deltaSec)).toBe(120);
      expect(Math.round(result.targetTime)).toBe(420);
    });

    it('accurately computes target time and negative delta on backward horizontal swipe', () => {
      const result = calculateSeekTarget({
        currentTime: 300,
        duration: 2400,
        translationX: -274.3,
        screenWidth: SCREEN_WIDTH,
      });

      expect(result.deltaSec).toBeLessThan(0);
      expect(result.targetTime).toBeLessThan(300);
      expect(Math.round(result.deltaSec)).toBe(-120);
      expect(Math.round(result.targetTime)).toBe(180);
    });

    it('clamps target time between 0 and duration', () => {
      const backwardClamp = calculateSeekTarget({
        currentTime: 30,
        duration: 2400,
        translationX: -800,
        screenWidth: SCREEN_WIDTH,
      });
      expect(backwardClamp.targetTime).toBe(0);

      const forwardClamp = calculateSeekTarget({
        currentTime: 2380,
        duration: 2400,
        translationX: 800,
        screenWidth: SCREEN_WIDTH,
      });
      expect(forwardClamp.targetTime).toBe(2400);
    });

    it('scales seek delta according to sensitivity parameter', () => {
      const standard = calculateSeekTarget({
        currentTime: 500,
        duration: 2400,
        translationX: 200,
        screenWidth: SCREEN_WIDTH,
        sensitivity: 1.0,
      });

      const fine = calculateSeekTarget({
        currentTime: 500,
        duration: 2400,
        translationX: 200,
        screenWidth: SCREEN_WIDTH,
        sensitivity: 0.5,
      });

      const agile = calculateSeekTarget({
        currentTime: 500,
        duration: 2400,
        translationX: 200,
        screenWidth: SCREEN_WIDTH,
        sensitivity: 2.0,
      });

      expect(fine.deltaSec).toBeCloseTo(standard.deltaSec * 0.5, 4);
      expect(agile.deltaSec).toBeCloseTo(standard.deltaSec * 2.0, 4);
    });

    it('suppresses seek drag resolution when enableSwipeSeek is false', () => {
      const type = resolveDragType({
        startX: 422,
        screenWidth: SCREEN_WIDTH,
        translationX: 50,
        translationY: 2,
        enableSwipeSeek: false,
      });
      expect(type).toBeNull();
    });
  });

  describe('Vertical Drag: Left = Brightness, Right = Volume (and Inverted Mode)', () => {
    const SCREEN_WIDTH = 844;

    it('triggers brightness when swiping vertically on the left half', () => {
      const type = resolveDragType({
        startX: 200,
        screenWidth: SCREEN_WIDTH,
        translationX: 2,
        translationY: -30,
      });
      expect(type).toBe('brightness');
    });

    it('triggers volume when swiping vertically on the right half', () => {
      const type = resolveDragType({
        startX: 650,
        screenWidth: SCREEN_WIDTH,
        translationX: 3,
        translationY: -40,
      });
      expect(type).toBe('volume');
    });

    it('inverts controls when invertEdgeGestures is true (Left = Volume, Right = Brightness)', () => {
      const leftType = resolveDragType({
        startX: 200,
        screenWidth: SCREEN_WIDTH,
        translationX: 2,
        translationY: -30,
        invertEdgeGestures: true,
      });
      expect(leftType).toBe('volume');

      const rightType = resolveDragType({
        startX: 650,
        screenWidth: SCREEN_WIDTH,
        translationX: 3,
        translationY: -40,
        invertEdgeGestures: true,
      });
      expect(rightType).toBe('brightness');
    });
  });

  describe('Brightness & Volume Value Scaling & Clamping', () => {
    const SCREEN_HEIGHT = 390;

    it('increases brightness on upward swipe', () => {
      const initial = 0.5;
      const updated = calculateGestureValue(initial, -100, SCREEN_HEIGHT);
      expect(updated).toBeGreaterThan(initial);
    });

    it('decreases volume on downward swipe', () => {
      const initial = 0.8;
      const updated = calculateGestureValue(initial, 100, SCREEN_HEIGHT);
      expect(updated).toBeLessThan(initial);
    });

    it('strictly clamps values within [0.0, 1.0]', () => {
      expect(calculateGestureValue(0.9, -500, SCREEN_HEIGHT)).toBe(1.0);
      expect(calculateGestureValue(0.1, 500, SCREEN_HEIGHT)).toBe(0.0);
    });
  });

  describe('Double-Tap Partitioning (35% left, 35% right, 30% center)', () => {
    const SCREEN_WIDTH = 1000;

    it('rewinds 10s on left 35% (x < 350)', () => {
      expect(resolveDoubleTapAction(50, SCREEN_WIDTH)).toBe('rewind');
      expect(resolveDoubleTapAction(200, SCREEN_WIDTH)).toBe('rewind');
      expect(resolveDoubleTapAction(349, SCREEN_WIDTH)).toBe('rewind');
    });

    it('forwards 10s on right 35% (x > 650)', () => {
      expect(resolveDoubleTapAction(651, SCREEN_WIDTH)).toBe('forward');
      expect(resolveDoubleTapAction(800, SCREEN_WIDTH)).toBe('forward');
      expect(resolveDoubleTapAction(999, SCREEN_WIDTH)).toBe('forward');
    });

    it('toggles play/pause in center 30% (350 <= x <= 650)', () => {
      expect(resolveDoubleTapAction(350, SCREEN_WIDTH)).toBe('togglePlay');
      expect(resolveDoubleTapAction(500, SCREEN_WIDTH)).toBe('togglePlay');
      expect(resolveDoubleTapAction(650, SCREEN_WIDTH)).toBe('togglePlay');
    });
  });

  describe('Micro-jitter / Deadzone behavior in resolveDragType', () => {
    const SCREEN_WIDTH = 1000;

    it('returns null when translation does not exceed deadzone threshold', () => {
      // Micro movements <= 10px on X and <= 8px on Y
      expect(
        resolveDragType({
          startX: 200,
          screenWidth: SCREEN_WIDTH,
          translationX: 5,
          translationY: 3,
        })
      ).toBeNull();

      expect(
        resolveDragType({
          startX: 800,
          screenWidth: SCREEN_WIDTH,
          translationX: -8,
          translationY: 6,
        })
      ).toBeNull();
    });

    it('locks horizontal seek if absX > 10 and absX > absY', () => {
      expect(
        resolveDragType({
          startX: 200,
          screenWidth: SCREEN_WIDTH,
          translationX: 16,
          translationY: 8,
        })
      ).toBe('seek');
    });

    it('locks vertical brightness if absY > 8 and absY >= absX on left half', () => {
      expect(
        resolveDragType({
          startX: 200,
          screenWidth: SCREEN_WIDTH,
          translationX: 8,
          translationY: -16,
        })
      ).toBe('brightness');
    });

    it('locks vertical volume if absY > 8 and absY >= absX on right half', () => {
      expect(
        resolveDragType({
          startX: 700,
          screenWidth: SCREEN_WIDTH,
          translationX: 8,
          translationY: -16,
        })
      ).toBe('volume');
    });
  });

  describe('Progress Bar Scrubbing Coordinate Calculation & Pointer Event Guards', () => {
    describe('resolveSeekBarRatio', () => {
      it('computes accurate ratios for valid locationX and barWidth', () => {
        expect(resolveSeekBarRatio({ locationX: 0, barWidth: 600 })).toBe(0);
        expect(resolveSeekBarRatio({ locationX: 300, barWidth: 600 })).toBe(0.5);
        expect(resolveSeekBarRatio({ locationX: 600, barWidth: 600 })).toBe(1);
      });

      it('clamps out-of-bounds locationX values to [0, 1]', () => {
        expect(resolveSeekBarRatio({ locationX: -40, barWidth: 600 })).toBe(0);
        expect(resolveSeekBarRatio({ locationX: 750, barWidth: 600 })).toBe(1);
      });

      it('returns null for zero/negative barWidth or non-finite values', () => {
        expect(resolveSeekBarRatio({ locationX: 100, barWidth: 0 })).toBeNull();
        expect(resolveSeekBarRatio({ locationX: 100, barWidth: -200 })).toBeNull();
        expect(resolveSeekBarRatio({ locationX: Number.NaN, barWidth: 600 })).toBeNull();
        expect(resolveSeekBarRatio({ locationX: 100, barWidth: Number.POSITIVE_INFINITY })).toBeNull();
      });
    });

    describe('calculateScrubBarTime', () => {
      it('computes forward and backward scrub times from mid-playback ratio', () => {
        expect(
          calculateScrubBarTime({ startRatio: 0.5, dx: 75, barWidth: 600, duration: 3600 })
        ).toBe(2250);
        expect(
          calculateScrubBarTime({ startRatio: 0.5, dx: -75, barWidth: 600, duration: 3600 })
        ).toBe(1350);
      });

      it('clamps target times to [0, duration]', () => {
        expect(
          calculateScrubBarTime({ startRatio: 0.2, dx: -500, barWidth: 600, duration: 3600 })
        ).toBe(0);
        expect(
          calculateScrubBarTime({ startRatio: 0.8, dx: 500, barWidth: 600, duration: 3600 })
        ).toBe(3600);
      });

      it('returns null when barWidth <= 0, duration <= 0, or inputs are non-finite', () => {
        expect(
          calculateScrubBarTime({ startRatio: 0.5, dx: 10, barWidth: 0, duration: 3600 })
        ).toBeNull();
        expect(
          calculateScrubBarTime({ startRatio: 0.5, dx: 10, barWidth: 600, duration: 0 })
        ).toBeNull();
        expect(
          calculateScrubBarTime({
            startRatio: Number.NaN,
            dx: 10,
            barWidth: 600,
            duration: 3600,
          })
        ).toBeNull();
        expect(
          calculateScrubBarTime({
            startRatio: 0.5,
            dx: Number.POSITIVE_INFINITY,
            barWidth: 600,
            duration: 3600,
          })
        ).toBeNull();
      });
    });

    describe('Component pointerEvents & scrub guard regressions', () => {
      it('shields PlayerControls seek bar children from intercepting locationX and guards release', () => {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const fs = require('fs') as { readFileSync: (p: string, enc: string) => string };
        const source = fs.readFileSync('src/components/player/PlayerControls.tsx', 'utf8');

        expect(source).toContain("pointerEvents={isSwipeSeekHudOnly ? 'none' : 'box-only'}");
        expect(source).toMatch(/styles\.seekBarTrack[\s\S]{0,120}pointerEvents="none"/);
        expect(source).toMatch(/styles\.seekBarFill[\s\S]{0,120}pointerEvents="none"/);
        expect(source).toMatch(/styles\.seekBarThumb[\s\S]{0,160}pointerEvents="none"/);
        expect(source).toMatch(/onPanResponderRelease:[\s\S]{0,200}if \(isScrubbingRef\.current\)/);
      });

      it('shields MusicPlayerScreen progress bar children from intercepting locationX', () => {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const fs = require('fs') as { readFileSync: (p: string, enc: string) => string };
        const source = fs.readFileSync('src/screens/music/MusicPlayerScreen.tsx', 'utf8');

        expect(source).toMatch(/styles\.progressTrackBackground[\s\S]{0,120}pointerEvents="none"/);
        expect(source).toMatch(/styles\.progressTrackFill[\s\S]{0,120}pointerEvents="none"/);
        expect(source).toMatch(/styles\.scrubberThumb[\s\S]{0,160}pointerEvents="none"/);
      });
    });
  });
});
