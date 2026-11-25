import {
  DEFAULT_AUDIO_SETTINGS,
  AudioSettingsStorageService,
  useAudioSettingsStore,
} from '../services/storage/audio-settings';

describe('Audio Settings Store & Storage Service', () => {
  beforeEach(() => {
    // Reset to defaults
    useAudioSettingsStore.getState().setAudioBoost(DEFAULT_AUDIO_SETTINGS.audioBoost);
    useAudioSettingsStore.getState().setNightMode(DEFAULT_AUDIO_SETTINGS.nightMode);
    useAudioSettingsStore.getState().setDialogueBoost(DEFAULT_AUDIO_SETTINGS.dialogueBoost);
    useAudioSettingsStore.getState().setAudioDelay(DEFAULT_AUDIO_SETTINGS.audioDelay);
  });

  it('should initialize with default audio settings', () => {
    const state = useAudioSettingsStore.getState();
    expect(state.audioBoost).toBe(1.0);
    expect(state.nightMode).toBe(false);
    expect(state.dialogueBoost).toBe(false);
    expect(state.audioDelay).toBe(0.0);
  });

  it('should update audioBoost factor and persist', () => {
    useAudioSettingsStore.getState().setAudioBoost(1.5);
    expect(useAudioSettingsStore.getState().audioBoost).toBe(1.5);
    expect(AudioSettingsStorageService.getSettings().audioBoost).toBe(1.5);
  });

  it('should update nightMode DRC and persist', () => {
    useAudioSettingsStore.getState().setNightMode(true);
    expect(useAudioSettingsStore.getState().nightMode).toBe(true);
    expect(AudioSettingsStorageService.getSettings().nightMode).toBe(true);
  });

  it('should update dialogueBoost and persist', () => {
    useAudioSettingsStore.getState().setDialogueBoost(true);
    expect(useAudioSettingsStore.getState().dialogueBoost).toBe(true);
    expect(AudioSettingsStorageService.getSettings().dialogueBoost).toBe(true);
  });

  it('should update audioDelay offset and persist', () => {
    useAudioSettingsStore.getState().setAudioDelay(0.3);
    expect(useAudioSettingsStore.getState().audioDelay).toBe(0.3);
    expect(AudioSettingsStorageService.getSettings().audioDelay).toBe(0.3);

    useAudioSettingsStore.getState().setAudioDelay(-0.2);
    expect(useAudioSettingsStore.getState().audioDelay).toBe(-0.2);
    expect(AudioSettingsStorageService.getSettings().audioDelay).toBe(-0.2);
  });

  it('should clamp audioDelay between -5.0 and 5.0 seconds', () => {
    useAudioSettingsStore.getState().setAudioDelay(7.5);
    expect(useAudioSettingsStore.getState().audioDelay).toBe(5.0);

    useAudioSettingsStore.getState().setAudioDelay(-6.2);
    expect(useAudioSettingsStore.getState().audioDelay).toBe(-5.0);
  });
});
