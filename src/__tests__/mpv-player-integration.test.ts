import appJson from '../../app.json';
import expoModuleConfig from '../../modules/qy-mpv-player/expo-module.config.json';
import { BUFFER_PRESET_OPTIONS } from '../services/storage/buffer-settings';
import {
  buildMpvSourcePayload,
  resolveVideoEngine,
} from '../services/playback/mpv-config-helper';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const withMpvPackaging = require('../../plugins/withMpvPackaging');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const reactNativeConfig = require('../../react-native.config');

describe('Android libmpv engine integration', () => {
  describe('resolveVideoEngine', () => {
    it('uses mpv on Android when native module is available', () => {
      expect(resolveVideoEngine('android', true)).toBe('mpv');
    });

    it('returns unavailable on Android when native module is missing', () => {
      expect(resolveVideoEngine('android', false)).toBe('unavailable');
    });

    it('always uses avplayer on iOS regardless of mpv flag', () => {
      expect(resolveVideoEngine('ios', false)).toBe('avplayer');
      expect(resolveVideoEngine('ios', true)).toBe('avplayer');
    });

    it('returns unavailable on unsupported platforms', () => {
      expect(resolveVideoEngine('web', false)).toBe('unavailable');
    });
  });

  describe('buildMpvSourcePayload', () => {
    it('maps uri, headers, startPosition, and all buffer presets', () => {
      for (const preset of BUFFER_PRESET_OPTIONS) {
        const payload = buildMpvSourcePayload({
          uri: 'https://media.example.com/movie.mkv',
          headers: { 'X-Emby-Token': 'tok' },
          startPosition: 12500,
          bufferConfig: preset.config,
        });

        expect(payload).toBeDefined();
        expect(payload?.uri).toBe('https://media.example.com/movie.mkv');
        expect(payload?.headers).toEqual({ 'X-Emby-Token': 'tok' });
        expect(payload?.startPosition).toBe(12500);
        expect(payload?.cacheConfig).toBeDefined();
        expect(payload?.cacheConfig?.cacheSecs).toBeGreaterThanOrEqual(10);
        expect(payload?.cacheConfig?.demuxerMaxBytes).toBeGreaterThanOrEqual(32 * 1024 * 1024);
        expect(payload?.cacheConfig?.demuxerMaxBackBytes).toBeGreaterThanOrEqual(16 * 1024 * 1024);
        expect(payload?.cacheConfig?.demuxerReadaheadSecs).toBeGreaterThanOrEqual(5);
      }
    });

    it('returns undefined for missing or numeric asset sources', () => {
      expect(buildMpvSourcePayload(undefined)).toBeUndefined();
      expect(buildMpvSourcePayload(123)).toBeUndefined();
      expect(buildMpvSourcePayload({ uri: '' })).toBeUndefined();
    });
  });

  describe('Expo module, Android RNV exclusion & packaging plugin', () => {
    it('restricts qy-mpv-player local module strictly to Android', () => {
      expect(expoModuleConfig.platforms).toEqual(['android']);
      expect(expoModuleConfig.android.modules).toEqual([
        'com.qyplayer.mpv.QyMpvPlayerModule',
      ]);
    });

    it('excludes react-native-video native linking on Android while keeping iOS', () => {
      expect(reactNativeConfig.dependencies['react-native-video'].platforms.android).toBeNull();
    });

    it('registers only withMpvPackaging (without Media3 UI or RNV plugin) in app.json', () => {
      expect(appJson.expo.plugins).toContain('./plugins/withMpvPackaging');
      expect(appJson.expo.plugins).not.toContain('./plugins/withMedia3UiPriority');
      const hasRnvPlugin = appJson.expo.plugins.some(
        (p) => p === 'react-native-video' || (Array.isArray(p) && p[0] === 'react-native-video')
      );
      expect(hasRnvPlugin).toBe(false);
    });

    it('injects pickFirsts idempotently and enables Android PiP in manifest', async () => {
      const initialGradle = 'android {\n  namespace "com.qyplayer.mobile"\n}\n';
      const config = { name: 'test', slug: 'test' };
      const modded = withMpvPackaging(config);
      const gradleModFn = modded.mods.android.appBuildGradle;
      const gradlePropsModFn = modded.mods.android.gradleProperties;
      const manifestModFn = modded.mods.android.manifest;

      const propsOut1 = await gradlePropsModFn({
        ...modded,
        modRequest: {} as never,
        modResults: [{ type: 'property', key: 'android.minSdkVersion', value: '24' }],
      });
      const propsOut2 = await gradlePropsModFn({
        ...modded,
        modRequest: {} as never,
        modResults: propsOut1.modResults,
      });
      expect(
        propsOut2.modResults.filter(
          (item: { type: string; key: string }) =>
            item.type === 'property' && item.key === 'android.minSdkVersion'
        )
      ).toEqual([{ type: 'property', key: 'android.minSdkVersion', value: '26' }]);

      const propsAdded = await gradlePropsModFn({
        ...modded,
        modRequest: {} as never,
        modResults: [],
      });
      expect(propsAdded.modResults).toEqual([
        { type: 'property', key: 'android.minSdkVersion', value: '26' },
      ]);

      const out1 = await gradleModFn({
        ...modded,
        modRequest: {} as never,
        modResults: { path: 'app/build.gradle', contents: initialGradle, language: 'groovy' },
      });
      const out2 = await gradleModFn({
        ...modded,
        modRequest: {} as never,
        modResults: {
          path: 'app/build.gradle',
          contents: out1.modResults.contents,
          language: 'groovy',
        },
      });

      const finalGradle = out2.modResults.contents;
      expect(finalGradle).toContain("pickFirsts += ['**/libc++_shared.so']");
      expect(finalGradle.match(/@qyplayer\/withMpvPackaging/g)).toHaveLength(1);

      const mainActivity = { $: { 'android:name': '.MainActivity' } };
      const manifestOut = await manifestModFn({
        ...modded,
        modRequest: {} as never,
        modResults: {
          manifest: {
            application: [{ $: { 'android:name': '.MainApplication' }, activity: [mainActivity] }],
          },
        },
      });

      expect(
        manifestOut.modResults.manifest.application[0].activity[0].$['android:supportsPictureInPicture']
      ).toBe('true');
    });
  });
});
