export interface ABRepeatState {
  pointA: number | null;
  pointB: number | null;
  isActive: boolean;
}

export const INITIAL_AB_REPEAT_STATE: ABRepeatState = {
  pointA: null,
  pointB: null,
  isActive: false,
};

/**
 * Formats time in seconds to mm:ss or hh:mm:ss
 */
export function formatABTime(seconds: number | null): string {
  if (seconds === null || isNaN(seconds) || seconds < 0) return '--:--';
  const totalSecs = Math.floor(seconds);
  const hours = Math.floor(totalSecs / 3600);
  const minutes = Math.floor((totalSecs % 3600) / 60);
  const secs = totalSecs % 60;

  if (hours > 0) {
    return `${hours}:${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }
  return `${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

/**
 * Sets Point A
 */
export function setPointA(current: ABRepeatState, timeSeconds: number): ABRepeatState {
  const roundedTime = Math.max(0, Math.round(timeSeconds * 10) / 10);
  // If pointB already exists and is less than or equal to new pointA, reset pointB
  const nextPointB =
    current.pointB !== null && current.pointB > roundedTime ? current.pointB : null;

  return {
    pointA: roundedTime,
    pointB: nextPointB,
    isActive: nextPointB !== null,
  };
}

/**
 * Sets Point B (must be greater than Point A)
 */
export function setPointB(current: ABRepeatState, timeSeconds: number): ABRepeatState {
  if (current.pointA === null) {
    return current;
  }
  const roundedTime = Math.max(0, Math.round(timeSeconds * 10) / 10);
  if (roundedTime <= current.pointA) {
    // If user clicked B before A, treat B as at least pointA + 0.5s
    const adjustedB = current.pointA + 0.5;
    return {
      pointA: current.pointA,
      pointB: adjustedB,
      isActive: true,
    };
  }

  return {
    pointA: current.pointA,
    pointB: roundedTime,
    isActive: true,
  };
}

/**
 * Clears AB repeat
 */
export function clearABRepeat(): ABRepeatState {
  return { ...INITIAL_AB_REPEAT_STATE };
}

/**
 * Adjust Point A by delta (+/- 1s)
 */
export function adjustPointA(
  current: ABRepeatState,
  deltaSeconds: number,
  maxDuration?: number
): ABRepeatState {
  if (current.pointA === null) return current;
  let nextA = Math.max(0, current.pointA + deltaSeconds);
  if (maxDuration && nextA >= maxDuration) {
    nextA = Math.max(0, maxDuration - 1);
  }
  // If B exists, A cannot exceed B - 0.2s
  if (current.pointB !== null && nextA >= current.pointB) {
    nextA = Math.max(0, current.pointB - 0.2);
  }

  return {
    ...current,
    pointA: Math.round(nextA * 10) / 10,
  };
}

/**
 * Adjust Point B by delta (+/- 1s)
 */
export function adjustPointB(
  current: ABRepeatState,
  deltaSeconds: number,
  maxDuration?: number
): ABRepeatState {
  if (current.pointB === null || current.pointA === null) return current;
  let nextB = current.pointB + deltaSeconds;
  if (nextB <= current.pointA) {
    nextB = current.pointA + 0.2;
  }
  if (maxDuration && nextB > maxDuration) {
    nextB = maxDuration;
  }

  return {
    ...current,
    pointB: Math.round(nextB * 10) / 10,
  };
}

/**
 * Checks if current playback position reached or passed Point B
 */
export function shouldLoopBack(state: ABRepeatState, currentTime: number): boolean {
  if (!state.isActive || state.pointA === null || state.pointB === null) {
    return false;
  }
  return currentTime >= state.pointB;
}

/**
 * Calculates percentage for seekbar highlight
 */
export function calculateABPercent(
  pointA: number | null,
  pointB: number | null,
  duration: number
): { leftPercent: number; widthPercent: number } | null {
  if (pointA === null || pointB === null || duration <= 0) return null;
  const left = Math.min(100, Math.max(0, (pointA / duration) * 100));
  const right = Math.min(100, Math.max(0, (pointB / duration) * 100));
  const width = Math.max(0, right - left);

  return {
    leftPercent: left,
    widthPercent: width,
  };
}
