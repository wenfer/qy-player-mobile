import appJson from '../../app.json';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const withMedia3UiPriority = require('../../plugins/withMedia3UiPriority');

describe('withMedia3UiPriority Expo config plugin', () => {
  it('is registered in app.json plugins', () => {
    expect(appJson.expo.plugins).toContain('./plugins/withMedia3UiPriority');
  });

  it('appends Media3 UI resource override task idempotently to groovy app/build.gradle', async () => {
    const initialGradle = 'android {\n  namespace "com.qyplayer.mobile"\n}\n';
    expect(typeof withMedia3UiPriority).toBe('function');

    const config = { name: 'test', slug: 'test' };
    const modded = withMedia3UiPriority(config);
    expect(modded.mods?.android?.appBuildGradle).toBeDefined();
    const modFn = modded.mods.android.appBuildGradle;

    const out1 = await modFn({
      ...modded,
      modRequest: {} as never,
      modResults: { path: 'app/build.gradle', contents: initialGradle, language: 'groovy' },
    });
    const out2 = await modFn({
      ...modded,
      modRequest: {} as never,
      modResults: {
        path: 'app/build.gradle',
        contents: out1.modResults.contents,
        language: 'groovy',
      },
    });

    const finalGradle = out2.modResults.contents;
    expect(finalGradle).toContain('prepareMedia3UiResources');
    expect(finalGradle).toContain('androidx.media3:media3-ui');
    expect(finalGradle).toContain('res.srcDir(media3UiResDir.get().asFile)');
    expect(finalGradle).not.toContain('res.srcDir(media3UiResDir)');
    expect(finalGradle.match(/@qyplayer\/withMedia3UiPriority/g)).toHaveLength(1);
  });
});
