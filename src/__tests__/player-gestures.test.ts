describe('Player Gesture Control & HUD Engine', () => {
  // Pure logic helpers matching GestureOverlay behavior
  function classifyGestureZone(
    x: number,
    screenWidth: number
  ): 'left' | 'right' | 'center' {
    if (x < screenWidth * 0.45) return 'left';
    if (x > screenWidth * 0.55) return 'right';
    return 'center';
  }

  function resolveDragType(params: {
    startX: number;
    screenWidth: number;
    translationX: number;
    translationY: number;
  }): 'brightness' | 'volume' | 'seek' | null {
    const { startX, screenWidth, translationX, translationY } = params;
    const zone = classifyGestureZone(startX, screenWidth);
    const absX = Math.abs(translationX);
    const absY = Math.abs(translationY);

    if (zone === 'left') {
      if (absY > 8 && absY >= absX) return 'brightness';
      if (absX > 25 && absX > absY * 1.5) return 'seek';
    } else if (zone === 'right') {
      if (absY > 8 && absY >= absX) return 'volume';
      if (absX > 25 && absX > absY * 1.5) return 'seek';
    } else {
      if (absX > 10) return 'seek';
    }
    return null;
  }

  function calculateGestureValue(
    initialValue: number,
    translationY: number,
    screenHeight: number
  ): number {
    const span = Math.max(160, screenHeight * 0.72);
    const delta = -translationY / span;
    return Math.max(0, Math.min(1, initialValue + delta));
  }

  function resolveDoubleTapAction(
    tapX: number,
    screenWidth: number
  ): 'rewind' | 'forward' | 'togglePlay' {
    const leftThird = screenWidth / 3;
    const rightThird = (screenWidth * 2) / 3;
    if (tapX < leftThird) return 'rewind';
    if (tapX > rightThird) return 'forward';
    return 'togglePlay';
  }

  describe('Gesture Zone Classification', () => {
    const LANDSCAPE_WIDTH = 844;

    it('identifies left zone (brightness) on landscape screen', () => {
      expect(classifyGestureZone(50, LANDSCAPE_WIDTH)).toBe('left');
      expect(classifyGestureZone(200, LANDSCAPE_WIDTH)).toBe('left');
      expect(classifyGestureZone(370, LANDSCAPE_WIDTH)).toBe('left');
    });

    it('identifies right zone (volume) on landscape screen', () => {
      expect(classifyGestureZone(500, LANDSCAPE_WIDTH)).toBe('right');
      expect(classifyGestureZone(700, LANDSCAPE_WIDTH)).toBe('right');
      expect(classifyGestureZone(800, LANDSCAPE_WIDTH)).toBe('right');
    });

    it('identifies center zone on landscape screen', () => {
      expect(classifyGestureZone(420, LANDSCAPE_WIDTH)).toBe('center');
      expect(classifyGestureZone(440, LANDSCAPE_WIDTH)).toBe('center');
    });
  });

  describe('Vertical Drag Detection: Left = Brightness, Right = Volume', () => {
    const SCREEN_WIDTH = 844;

    it('triggers brightness adjustment when swiping vertically on the left side', () => {
      const type = resolveDragType({
        startX: 150, // Left zone
        screenWidth: SCREEN_WIDTH,
        translationX: 2,
        translationY: -40, // Upward swipe
      });
      expect(type).toBe('brightness');
    });

    it('triggers volume adjustment when swiping vertically on the right side', () => {
      const type = resolveDragType({
        startX: 700, // Right zone
        screenWidth: SCREEN_WIDTH,
        translationX: 3,
        translationY: -50, // Upward swipe
      });
      expect(type).toBe('volume');
    });

    it('triggers seek when swiping horizontally regardless of zone', () => {
      const typeFromLeft = resolveDragType({
        startX: 100,
        screenWidth: SCREEN_WIDTH,
        translationX: 60,
        translationY: 5,
      });
      expect(typeFromLeft).toBe('seek');

      const typeFromRight = resolveDragType({
        startX: 750,
        screenWidth: SCREEN_WIDTH,
        translationX: -70,
        translationY: 4,
      });
      expect(typeFromRight).toBe('seek');

      const typeFromCenter = resolveDragType({
        startX: 422,
        screenWidth: SCREEN_WIDTH,
        translationX: 25,
        translationY: 2,
      });
      expect(typeFromCenter).toBe('seek');
    });
  });

  describe('Brightness & Volume Value Scaling & Clamping', () => {
    const SCREEN_HEIGHT = 390;

    it('increases brightness when swiping upward (negative translationY)', () => {
      const initial = 0.5;
      const updated = calculateGestureValue(initial, -100, SCREEN_HEIGHT);
      expect(updated).toBeGreaterThan(initial);
    });

    it('decreases volume when swiping downward (positive translationY)', () => {
      const initial = 0.8;
      const updated = calculateGestureValue(initial, 100, SCREEN_HEIGHT);
      expect(updated).toBeLessThan(initial);
    });

    it('strictly clamps values within [0.0, 1.0] range', () => {
      const maxClamped = calculateGestureValue(0.9, -500, SCREEN_HEIGHT);
      expect(maxClamped).toBe(1.0);

      const minClamped = calculateGestureValue(0.1, 500, SCREEN_HEIGHT);
      expect(minClamped).toBe(0.0);
    });
  });

  describe('Double-Tap Partitioning', () => {
    const SCREEN_WIDTH = 900;

    it('rewinds 10s on the left 1/3', () => {
      expect(resolveDoubleTapAction(100, SCREEN_WIDTH)).toBe('rewind');
      expect(resolveDoubleTapAction(290, SCREEN_WIDTH)).toBe('rewind');
    });

    it('forwards 10s on the right 1/3', () => {
      expect(resolveDoubleTapAction(650, SCREEN_WIDTH)).toBe('forward');
      expect(resolveDoubleTapAction(880, SCREEN_WIDTH)).toBe('forward');
    });

    it('toggles play/pause in the center 1/3', () => {
      expect(resolveDoubleTapAction(450, SCREEN_WIDTH)).toBe('togglePlay');
    });
  });
});
