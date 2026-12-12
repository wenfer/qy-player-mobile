/**
 * Playback Domain Facade
 * Consolidates playback, subtitle, audio, skip, buffer, gesture, track memory,
 * sleep timer, PiP, and watch history stores.
 */

import { usePlaybackSettingsStore } from '../../services/storage/playback-settings';
import { useSubtitleSettingsStore } from '../../services/storage/subtitle-settings';
import { useAudioSettingsStore } from '../../services/storage/audio-settings';
import { useSkipSettingsStore } from '../../services/storage/skip-settings';
import { useBufferSettingsStore } from '../../services/storage/buffer-settings';
import { useGestureSettingsStore } from '../../services/storage/gesture-settings';

export {
  usePlaybackSettingsStore,
  type SmartVersionPreference,
} from '../../services/storage/playback-settings';
export { useSubtitleSettingsStore } from '../../services/storage/subtitle-settings';
export {
  useAudioSettingsStore,
  type AudioLanguagePreference,
} from '../../services/storage/audio-settings';
export { useSkipSettingsStore } from '../../services/storage/skip-settings';
export { useBufferSettingsStore } from '../../services/storage/buffer-settings';
export { useGestureSettingsStore } from '../../services/storage/gesture-settings';
export { useTrackMemoryStore } from '../../services/storage/track-memory-store';
export { useSleepTimer } from '../../services/storage/sleep-timer-store';
export { usePiPStore } from '../pip-store';
export { useWatchHistoryStore } from '../../services/storage/watch-history-store';

export function getPlaybackPreferencesSnapshot() {
  const playback = usePlaybackSettingsStore.getState();
  const subtitle = useSubtitleSettingsStore.getState();
  const audio = useAudioSettingsStore.getState();
  const skip = useSkipSettingsStore.getState();
  const buffer = useBufferSettingsStore.getState();
  const gesture = useGestureSettingsStore.getState();

  return {
    smartVersionPreference: playback.smartVersionPreference,
    defaultQualityPreset: playback.defaultQualityPreset,
    defaultSpeed: playback.defaultSpeed,
    autoLoadSubtitles: subtitle.autoLoadSubtitles,
    preferChinese: subtitle.preferChinese,
    preferBilingual: subtitle.preferBilingual,
    preferAudioLanguage: audio.preferAudioLanguage,
    audioBoost: audio.audioBoost,
    skipIntroSeconds: skip.skipIntroSeconds,
    skipOutroSeconds: skip.skipOutroSeconds,
    autoPlayNextEpisode: skip.autoPlayNextEpisode,
    bufferMode: buffer.bufferMode,
    doubleTapSeekSeconds: gesture.doubleTapSeekSeconds,
  };
}
