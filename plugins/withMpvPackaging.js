const {
  AndroidConfig,
  withAndroidManifest,
  withAppBuildGradle,
} = require('expo/config-plugins');

const MARKER = '// @qyplayer/withMpvPackaging';

const GRADLE_SNIPPET = `
${MARKER}
android {
    packagingOptions {
        jniLibs {
            pickFirsts += ['**/libc++_shared.so']
        }
    }
}
`;

module.exports = function withMpvPackaging(config) {
  config = withAppBuildGradle(config, (modConfig) => {
    if (modConfig.modResults.language !== 'groovy') {
      throw new Error(
        `withMpvPackaging expects groovy app/build.gradle, got ${modConfig.modResults.language}`
      );
    }

    if (!modConfig.modResults.contents.includes(MARKER)) {
      modConfig.modResults.contents = `${modConfig.modResults.contents.trimEnd()}\n${GRADLE_SNIPPET}`;
    }

    return modConfig;
  });

  config = withAndroidManifest(config, (modConfig) => {
    const mainActivity = AndroidConfig.Manifest.getMainActivity(modConfig.modResults);
    if (mainActivity) {
      mainActivity.$['android:supportsPictureInPicture'] = 'true';
    }
    return modConfig;
  });

  return config;
};
