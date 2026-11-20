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
 * 2. 垂直滑动 (|translationY| > 8 且 |translationY| >= |translationX|)：左半屏调整亮度，右半屏调整音量
 */
export function resolveDragType(params: {
  startX: number;
  screenWidth: number;
  translationX: number;
  translationY: number;
}): DragType | null {
  const { startX, screenWidth, translationX, translationY } = params;
  const absX = Math.abs(translationX);
  const absY = Math.abs(translationY);

  if (absX > 10 && absX > absY) {
    return 'seek';
  } else if (absY > 8 && absY >= absX) {
    const isLeft = startX < screenWidth * 0.5;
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
 */
export function calculateSeekTarget(params: {
  currentTime: number;
  duration: number;
  translationX: number;
  screenWidth: number;
}): { targetTime: number; deltaSec: number } {
  const { currentTime, duration, translationX, screenWidth } = params;
  const seekSpan = calculateSeekSpan(duration);
  const swipeWidth = Math.max(200, screenWidth * 0.65);
  const deltaSec = (translationX / swipeWidth) * seekSpan;
  const targetTime = Math.max(0, Math.min(duration, currentTime + deltaSec));
  return { targetTime, deltaSec };
}

/**
 * 双击手势区域判定：左1/3快退10秒，右1/3快进10秒，中1/3播放/暂停
 */
export function resolveDoubleTapAction(
  tapX: number,
  screenWidth: number
): DoubleTapAction {
  const leftThird = screenWidth / 3;
  const rightThird = (screenWidth * 2) / 3;
  if (tapX < leftThird) return 'rewind';
  if (tapX > rightThird) return 'forward';
  return 'togglePlay';
}
