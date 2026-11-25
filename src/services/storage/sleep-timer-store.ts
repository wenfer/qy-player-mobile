import { useSyncExternalStore } from 'react';

/**
 * Sleep Timer Option:
 * null: Disabled / Off
 * -1: Stop playback at end of current media item
 * > 0: Stop playback after N minutes (e.g., 15, 30, 45, 60, 90)
 */
export type SleepTimerOption = number | null;

export interface SleepTimerState {
  option: SleepTimerOption;
  targetTimestamp: number | null;
}

export const SLEEP_TIMER_PRESETS: { label: string; value: SleepTimerOption }[] = [
  { label: '关闭', value: null },
  { label: '15 分钟', value: 15 },
  { label: '30 分钟', value: 30 },
  { label: '45 分钟', value: 45 },
  { label: '60 分钟', value: 60 },
  { label: '90 分钟', value: 90 },
  { label: '播完当前集', value: -1 },
];

let currentState: SleepTimerState = {
  option: null,
  targetTimestamp: null,
};

const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // Ignore listener error
    }
  });
}

export const SleepTimerService = {
  getState(): SleepTimerState {
    return currentState;
  },

  setTimer(option: SleepTimerOption) {
    if (option === null) {
      currentState = {
        option: null,
        targetTimestamp: null,
      };
    } else if (option === -1) {
      currentState = {
        option: -1,
        targetTimestamp: null,
      };
    } else {
      currentState = {
        option,
        targetTimestamp: Date.now() + option * 60 * 1000,
      };
    }
    notify();
  },

  cancelTimer() {
    this.setTimer(null);
  },

  getRemainingSeconds(): number | null {
    if (!currentState.targetTimestamp) {
      return null;
    }
    const diff = Math.ceil((currentState.targetTimestamp - Date.now()) / 1000);
    return diff > 0 ? diff : 0;
  },

  isExpired(): boolean {
    if (!currentState.targetTimestamp) {
      return false;
    }
    return Date.now() >= currentState.targetTimestamp;
  },

  shouldStopAtEnd(): boolean {
    return currentState.option === -1;
  },

  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

export function useSleepTimer(): {
  option: SleepTimerOption;
  targetTimestamp: number | null;
  remainingSeconds: number | null;
  setTimer: (option: SleepTimerOption) => void;
  cancelTimer: () => void;
  shouldStopAtEnd: boolean;
} {
  const state = useSyncExternalStore(
    SleepTimerService.subscribe,
    SleepTimerService.getState,
    SleepTimerService.getState
  );

  return {
    option: state.option,
    targetTimestamp: state.targetTimestamp,
    remainingSeconds: SleepTimerService.getRemainingSeconds(),
    setTimer: (option: SleepTimerOption) => SleepTimerService.setTimer(option),
    cancelTimer: () => SleepTimerService.cancelTimer(),
    shouldStopAtEnd: state.option === -1,
  };
}
