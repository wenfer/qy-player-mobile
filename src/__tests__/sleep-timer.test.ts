import {
  SleepTimerService,
  SLEEP_TIMER_PRESETS,
} from '../services/storage/sleep-timer-store';

describe('SleepTimerService', () => {
  beforeEach(() => {
    SleepTimerService.cancelTimer();
    jest.useRealTimers();
  });

  it('provides correct default presets', () => {
    expect(SLEEP_TIMER_PRESETS.length).toBe(7);
    expect(SLEEP_TIMER_PRESETS[0]).toEqual({ label: '关闭', value: null });
    expect(SLEEP_TIMER_PRESETS[1]).toEqual({ label: '15 分钟', value: 15 });
    expect(SLEEP_TIMER_PRESETS[6]).toEqual({ label: '播完当前集', value: -1 });
  });

  it('starts inactive with null option', () => {
    const state = SleepTimerService.getState();
    expect(state.option).toBeNull();
    expect(state.targetTimestamp).toBeNull();
    expect(SleepTimerService.getRemainingSeconds()).toBeNull();
    expect(SleepTimerService.isExpired()).toBe(false);
    expect(SleepTimerService.shouldStopAtEnd()).toBe(false);
  });

  it('sets a countdown timer for N minutes', () => {
    jest.useFakeTimers();
    const now = 1700000000000;
    jest.setSystemTime(now);

    SleepTimerService.setTimer(30);

    const state = SleepTimerService.getState();
    expect(state.option).toBe(30);
    expect(state.targetTimestamp).toBe(now + 30 * 60 * 1000);
    expect(SleepTimerService.getRemainingSeconds()).toBe(1800);
    expect(SleepTimerService.isExpired()).toBe(false);

    // Fast-forward 10 minutes
    jest.advanceTimersByTime(10 * 60 * 1000);
    expect(SleepTimerService.getRemainingSeconds()).toBe(1200);
    expect(SleepTimerService.isExpired()).toBe(false);

    // Fast-forward remaining 20 minutes
    jest.advanceTimersByTime(20 * 60 * 1000);
    expect(SleepTimerService.getRemainingSeconds()).toBe(0);
    expect(SleepTimerService.isExpired()).toBe(true);

    jest.useRealTimers();
  });

  it('sets end-of-media timer (-1)', () => {
    SleepTimerService.setTimer(-1);

    const state = SleepTimerService.getState();
    expect(state.option).toBe(-1);
    expect(state.targetTimestamp).toBeNull();
    expect(SleepTimerService.shouldStopAtEnd()).toBe(true);
    expect(SleepTimerService.isExpired()).toBe(false);
  });

  it('notifies subscribers on timer update', () => {
    const listener = jest.fn();
    const unsubscribe = SleepTimerService.subscribe(listener);

    SleepTimerService.setTimer(15);
    expect(listener).toHaveBeenCalledTimes(1);

    SleepTimerService.cancelTimer();
    expect(listener).toHaveBeenCalledTimes(2);

    unsubscribe();
    SleepTimerService.setTimer(45);
    expect(listener).toHaveBeenCalledTimes(2);
  });
});
