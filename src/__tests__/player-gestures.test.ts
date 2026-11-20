import {
  classifyGestureZone,
  calculateSeekSpan,
  resolveDragType,
  calculateGestureValue,
  calculateSeekTarget,
  resolveDoubleTapAction,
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
  });

  describe('Vertical Drag: Left = Brightness, Right = Volume', () => {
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

  describe('Double-Tap Partitioning', () => {
    const SCREEN_WIDTH = 900;

    it('rewinds 10s on left 1/3', () => {
      expect(resolveDoubleTapAction(100, SCREEN_WIDTH)).toBe('rewind');
      expect(resolveDoubleTapAction(290, SCREEN_WIDTH)).toBe('rewind');
    });

    it('forwards 10s on right 1/3', () => {
      expect(resolveDoubleTapAction(650, SCREEN_WIDTH)).toBe('forward');
      expect(resolveDoubleTapAction(880, SCREEN_WIDTH)).toBe('forward');
    });

    it('toggles play/pause in center 1/3', () => {
      expect(resolveDoubleTapAction(450, SCREEN_WIDTH)).toBe('togglePlay');
    });
  });
});
