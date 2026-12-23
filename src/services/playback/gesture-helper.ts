/**
 * Player Gesture Control & Calculation Helpers
 * Pure logic decoupled from native gesture runtime for high testability and reliability.
 */

export type DragType = 'brightness' | 'volume' | 'seek';

export type GestureZone = 'left' | 'right' | 'center';

export type DoubleTapAction = 'rewind' | 'forward' | 'togglePlay';

/**
 * 判断触摸点所在屏幕分区 (左侧 45%、右侧 45%、中央 10%)
 */
export function classifyGestureZone(
  x: number,
  screenWidth: number
): GestureZone {
  if (x < screenWidth * 0.45) return 'left';
  if (x > screenWidth * 0.55) return 'right';
  return 'center';
}

/**
 * 根据视频总时长自适应计算水平滑动手势的时间跨度 (Seek Span in seconds)
 */
export function calculateSeekSpan(duration: number): number {
  if (duration <= 0) return 90;
  if (duration <= 120) return Math.max(20, Math.round(duration * 0.5));
  if (duration <= 600) return 120; // 10分钟以内短视频：整屏滑动跨度约 2 分钟
  if (duration <= 2400) return 240; // 40分钟普通剧集：整屏滑动跨度约 4 分钟
  if (duration <= 5400) return 480; // 90分钟电影：整屏滑动跨度约 8 分钟
  return 720; // 长电影：整屏滑动跨度约 12 分钟
}

/**
 * 滑动手势方向与操作识别：
 * 1. 水平滑动 (|translationX| > 10 且 |translationX| > |translationY|)：屏幕任意位置均触发播放进度调整 (Seek)
 * 2. 垂直滑动 (|translationY| > 8 且 |translationY| >= |translationX|)：默认左半屏调整亮度、右半屏调整音量；invertEdgeGestures 为 true 时反转（左半屏音量、右半屏亮度）
 */
export function resolveDragType(params: {
  startX: number;
  screenWidth: number;
  translationX: number;
  translationY: number;
  invertEdgeGestures?: boolean;
  enableSwipeSeek?: boolean;
}): DragType | null {
  const {
    startX,
    screenWidth,
    translationX,
    translationY,
    invertEdgeGestures = false,
    enableSwipeSeek = true,
  } = params;
  const absX = Math.abs(translationX);
  const absY = Math.abs(translationY);

  if (absX > 10 && absX > absY) {
    return enableSwipeSeek ? 'seek' : null;
  } else if (absY > 8 && absY >= absX) {
    const isLeft = startX < screenWidth * 0.5;
    if (invertEdgeGestures) {
      return isLeft ? 'volume' : 'brightness';
    }
    return isLeft ? 'brightness' : 'volume';
  }

  return null;
}

/**
 * 计算亮度/音量滑动手势后的目标数值 [0.0, 1.0]
 */
export function calculateGestureValue(
  initialValue: number,
  translationY: number,
  screenHeight: number
): number {
  const verticalSpan = Math.max(160, screenHeight * 0.72);
  const delta = -translationY / verticalSpan;
  return Math.max(0, Math.min(1, initialValue + delta));
}

/**
 * 计算水平滑动进度调整的目标时间与时间偏移量
 * 支持灵敏度参数 sensitivity: 0.5 (精细), 1.0 (标准), 1.5 (敏捷), 2.0 (极速)
 */
export function calculateSeekTarget(params: {
  currentTime: number;
  duration: number;
  translationX: number;
  screenWidth: number;
  sensitivity?: number;
}): { targetTime: number; deltaSec: number } {
  const { currentTime, duration, translationX, screenWidth, sensitivity = 1.0 } = params;
  const seekSpan = calculateSeekSpan(duration) * Math.max(0.1, sensitivity);
  const swipeWidth = Math.max(200, screenWidth * 0.65);
  const deltaSec = (translationX / swipeWidth) * seekSpan;
  const targetTime = Math.max(0, Math.min(duration, currentTime + deltaSec));
  return { targetTime, deltaSec };
}

/**
 * 双击手势区域判定：左侧 35% 快退 10 秒，右侧 35% 快进 10 秒，中央 30% 播放/暂停
 */
export function resolveDoubleTapAction(
  tapX: number,
  screenWidth: number
): DoubleTapAction {
  const leftZone = screenWidth * 0.35;
  const rightZone = screenWidth * 0.65;
  if (tapX < leftZone) return 'rewind';
  if (tapX > rightZone) return 'forward';
  return 'togglePlay';
}

/**
 * 根据触摸点相对于进度条容器的 X 坐标计算起始进度比例 [0, 1]
 */
export function resolveSeekBarRatio(params: {
  locationX: number;
  barWidth: number;
}): number | null {
  const { locationX, barWidth } = params;
  if (!Number.isFinite(locationX) || !Number.isFinite(barWidth) || barWidth <= 0) {
    return null;
  }
  return Math.max(0, Math.min(1, locationX / barWidth));
}

/**
 * 根据起始比例与横向拖动位移计算目标播放时间（秒）
 */
export function calculateScrubBarTime(params: {
  startRatio: number;
  dx: number;
  barWidth: number;
  duration: number;
}): number | null {
  const { startRatio, dx, barWidth, duration } = params;
  if (
    !Number.isFinite(startRatio) ||
    !Number.isFinite(dx) ||
    !Number.isFinite(barWidth) ||
    barWidth <= 0 ||
    !Number.isFinite(duration) ||
    duration <= 0
  ) {
    return null;
  }
  const nextRatio = Math.max(0, Math.min(1, startRatio + dx / barWidth));
  return nextRatio * duration;
}
