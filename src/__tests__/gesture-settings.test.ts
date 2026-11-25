import {
  GestureSettingsStorageService,
  DEFAULT_GESTURE_SETTINGS,
  useGestureSettingsStore,
} from '../services/storage/gesture-settings';

describe('Gesture Settings Store & Persistence', () => {
  beforeEach(() => {
    const store = useGestureSettingsStore.getState();
    store.setDoubleTapSeekSeconds(DEFAULT_GESTURE_SETTINGS.doubleTapSeekSeconds);
    store.setLongPressRate(DEFAULT_GESTURE_SETTINGS.longPressRate);
    store.setEnableEdgeGestures(DEFAULT_GESTURE_SETTINGS.enableEdgeGestures);
    store.setInvertEdgeGestures(DEFAULT_GESTURE_SETTINGS.invertEdgeGestures);
    store.setEnableSwipeSeek(DEFAULT_GESTURE_SETTINGS.enableSwipeSeek);
    store.setSeekSensitivity(DEFAULT_GESTURE_SETTINGS.seekSensitivity);
    store.setEnableDoubleTapSeek(DEFAULT_GESTURE_SETTINGS.enableDoubleTapSeek);
    store.setEnableLongPressSpeed(DEFAULT_GESTURE_SETTINGS.enableLongPressSpeed);
  });

  it('provides sensible default gesture settings', () => {
    const settings = GestureSettingsStorageService.getSettings();
    expect(settings.doubleTapSeekSeconds).toBe(10);
    expect(settings.longPressRate).toBe(2.0);
    expect(settings.enableEdgeGestures).toBe(true);
    expect(settings.invertEdgeGestures).toBe(false);
    expect(settings.enableSwipeSeek).toBe(true);
    expect(settings.seekSensitivity).toBe(1.0);
    expect(settings.enableDoubleTapSeek).toBe(true);
    expect(settings.enableLongPressSpeed).toBe(true);
  });

  it('persists updated seek span and long press rate', () => {
    GestureSettingsStorageService.saveSettings({
      ...DEFAULT_GESTURE_SETTINGS,
      doubleTapSeekSeconds: 15,
      longPressRate: 3.0,
      enableEdgeGestures: false,
      invertEdgeGestures: true,
      enableSwipeSeek: false,
      seekSensitivity: 1.5,
    });

    const loaded = GestureSettingsStorageService.getSettings();
    expect(loaded.doubleTapSeekSeconds).toBe(15);
    expect(loaded.longPressRate).toBe(3.0);
    expect(loaded.enableEdgeGestures).toBe(false);
    expect(loaded.invertEdgeGestures).toBe(true);
    expect(loaded.enableSwipeSeek).toBe(false);
    expect(loaded.seekSensitivity).toBe(1.5);
  });

  it('updates zustand store state and storage synchronously', () => {
    const store = useGestureSettingsStore.getState();

    store.setDoubleTapSeekSeconds(30);
    expect(useGestureSettingsStore.getState().doubleTapSeekSeconds).toBe(30);

    store.setLongPressRate(2.5);
    expect(useGestureSettingsStore.getState().longPressRate).toBe(2.5);

    store.setEnableDoubleTapSeek(false);
    expect(useGestureSettingsStore.getState().enableDoubleTapSeek).toBe(false);

    store.setEnableLongPressSpeed(false);
    expect(useGestureSettingsStore.getState().enableLongPressSpeed).toBe(false);

    store.setEnableEdgeGestures(false);
    expect(useGestureSettingsStore.getState().enableEdgeGestures).toBe(false);

    store.setInvertEdgeGestures(true);
    expect(useGestureSettingsStore.getState().invertEdgeGestures).toBe(true);

    store.setEnableSwipeSeek(false);
    expect(useGestureSettingsStore.getState().enableSwipeSeek).toBe(false);

    store.setSeekSensitivity(2.0);
    expect(useGestureSettingsStore.getState().seekSensitivity).toBe(2.0);

    // Verify stored in preferences
    const fromStorage = GestureSettingsStorageService.getSettings();
    expect(fromStorage.doubleTapSeekSeconds).toBe(30);
    expect(fromStorage.longPressRate).toBe(2.5);
    expect(fromStorage.enableDoubleTapSeek).toBe(false);
    expect(fromStorage.invertEdgeGestures).toBe(true);
    expect(fromStorage.enableSwipeSeek).toBe(false);
    expect(fromStorage.seekSensitivity).toBe(2.0);
  });
});
