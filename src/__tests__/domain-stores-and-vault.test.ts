import * as SecureStore from 'expo-secure-store';
import {
  appDomain,
  libraryDomain,
  playbackDomain,
  sourceDomain,
} from '../stores';
import {
  VAULT_MASTER_KEY_ALIAS,
  clearSecureVaultForTests,
} from '../services/storage/secure-vault';
import {
  deobfuscateCredential,
  obfuscateCredential,
} from '../services/storage/credential-security';

describe('Domain Stores Consolidation & Keychain SecureVault', () => {
  beforeEach(() => {
    clearSecureVaultForTests();
    const resetMock = (SecureStore as unknown as { __resetSecureStoreForTests?: () => void })
      .__resetSecureStoreForTests;
    resetMock?.();
  });

  it('hydrates SecureVault master key and storage partitions via appDomain.ensureAppReady()', async () => {
    await appDomain.ensureAppReady();
    const key = await SecureStore.getItemAsync(VAULT_MASTER_KEY_ALIAS);
    expect(typeof key).toBe('string');
    expect((key || '').length).toBeGreaterThanOrEqual(32);

    const token = 'emby_secret_token_2026_中文';
    const cipher = obfuscateCredential(token);
    expect(cipher.startsWith('enc3:')).toBe(true);
    expect(deobfuscateCredential(cipher)).toBe(token);
  });

  it('exposes cohesive domain facades for source, playback, library, and app', async () => {
    await sourceDomain.ensureAllSourcesReady();

    expect(typeof sourceDomain.useAuthStore).toBe('function');
    expect(typeof sourceDomain.usePan115Store).toBe('function');
    expect(typeof sourceDomain.useMusicSourceStore).toBe('function');
    expect(typeof sourceDomain.useCustomSources).toBe('function');

    expect(typeof playbackDomain.usePlaybackSettingsStore).toBe('function');
    expect(typeof playbackDomain.useSubtitleSettingsStore).toBe('function');
    expect(typeof playbackDomain.useAudioSettingsStore).toBe('function');
    expect(typeof playbackDomain.useWatchHistoryStore).toBe('function');

    expect(typeof libraryDomain.useLibraryLayoutStore).toBe('function');
    expect(typeof libraryDomain.useDownloadStore).toBe('function');
    expect(typeof libraryDomain.usePlaylistStore).toBe('function');
    expect(typeof libraryDomain.useSyncSettingsStore).toBe('function');

    expect(typeof appDomain.useThemeStore).toBe('function');
    expect(typeof appDomain.useLicenseStore).toBe('function');
    expect(typeof appDomain.useLocalMusicScanSettingsStore).toBe('function');
  });

  it('returns consolidated playback preferences snapshot from playbackDomain', () => {
    const snapshot = playbackDomain.getPlaybackPreferencesSnapshot();
    expect(snapshot).toMatchObject({
      smartVersionPreference: expect.any(String),
      defaultQualityPreset: expect.any(String),
      defaultSpeed: expect.any(Number),
      autoLoadSubtitles: expect.any(Boolean),
      preferChinese: expect.any(Boolean),
      preferBilingual: expect.any(Boolean),
      preferAudioLanguage: expect.any(String),
      audioBoost: expect.any(Number),
      skipIntroSeconds: expect.any(Number),
      skipOutroSeconds: expect.any(Number),
      autoPlayNextEpisode: expect.any(Boolean),
      bufferMode: expect.any(String),
      doubleTapSeekSeconds: expect.any(Number),
    });
  });
});
