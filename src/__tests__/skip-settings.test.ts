import {
  DEFAULT_SKIP_SETTINGS,
  SkipSettingsStorageService,
  useSkipSettingsStore,
} from '../services/storage/skip-settings';

describe('Skip Settings Store & Storage Service', () => {
  beforeEach(() => {
    // Reset to defaults
    useSkipSettingsStore.getState().setSkipIntroSeconds(DEFAULT_SKIP_SETTINGS.skipIntroSeconds);
    useSkipSettingsStore.getState().setSkipOutroSeconds(DEFAULT_SKIP_SETTINGS.skipOutroSeconds);
    useSkipSettingsStore.getState().setAutoSkipIntro(DEFAULT_SKIP_SETTINGS.autoSkipIntro);
    useSkipSettingsStore.getState().setAutoSkipOutro(DEFAULT_SKIP_SETTINGS.autoSkipOutro);
    useSkipSettingsStore.getState().setAutoPlayNextEpisode(DEFAULT_SKIP_SETTINGS.autoPlayNextEpisode);
    useSkipSettingsStore.getState().setAutoPlayCountdownSeconds(DEFAULT_SKIP_SETTINGS.autoPlayCountdownSeconds);
  });

  it('should initialize with default skip settings', () => {
    const state = useSkipSettingsStore.getState();
    expect(state.skipIntroSeconds).toBe(90);
    expect(state.skipOutroSeconds).toBe(120);
    expect(state.autoSkipIntro).toBe(false);
    expect(state.autoSkipOutro).toBe(false);
    expect(state.autoPlayNextEpisode).toBe(true);
    expect(state.autoPlayCountdownSeconds).toBe(5);
  });

  it('should update skipIntroSeconds and persist to storage', () => {
    useSkipSettingsStore.getState().setSkipIntroSeconds(85);
    expect(useSkipSettingsStore.getState().skipIntroSeconds).toBe(85);
    expect(SkipSettingsStorageService.getSettings().skipIntroSeconds).toBe(85);
  });

  it('should update skipOutroSeconds and persist to storage', () => {
    useSkipSettingsStore.getState().setSkipOutroSeconds(150);
    expect(useSkipSettingsStore.getState().skipOutroSeconds).toBe(150);
    expect(SkipSettingsStorageService.getSettings().skipOutroSeconds).toBe(150);
  });

  it('should update autoSkipIntro and persist to storage', () => {
    useSkipSettingsStore.getState().setAutoSkipIntro(true);
    expect(useSkipSettingsStore.getState().autoSkipIntro).toBe(true);
    expect(SkipSettingsStorageService.getSettings().autoSkipIntro).toBe(true);
  });

  it('should update autoSkipOutro and persist to storage', () => {
    useSkipSettingsStore.getState().setAutoSkipOutro(true);
    expect(useSkipSettingsStore.getState().autoSkipOutro).toBe(true);
    expect(SkipSettingsStorageService.getSettings().autoSkipOutro).toBe(true);
  });

  it('should update autoPlayNextEpisode and persist to storage', () => {
    useSkipSettingsStore.getState().setAutoPlayNextEpisode(false);
    expect(useSkipSettingsStore.getState().autoPlayNextEpisode).toBe(false);
    expect(SkipSettingsStorageService.getSettings().autoPlayNextEpisode).toBe(false);
  });

  it('should update autoPlayCountdownSeconds and persist to storage', () => {
    useSkipSettingsStore.getState().setAutoPlayCountdownSeconds(10);
    expect(useSkipSettingsStore.getState().autoPlayCountdownSeconds).toBe(10);
    expect(SkipSettingsStorageService.getSettings().autoPlayCountdownSeconds).toBe(10);
  });
});
