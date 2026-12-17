const {
  AndroidConfig,
  withAndroidManifest,
  withAppBuildGradle,
  withGradleProperties,
} = require('expo/config-plugins');

const MARKER = '// @qyplayer/withMpvPackaging';
const MPV_MIN_SDK = 26;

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
  config = withGradleProperties(config, (modConfig) => {
    const props = modConfig.modResults;
    const existing = props.find(
      (item) => item.type === 'property' && item.key === 'android.minSdkVersion'
    );
    if (existing) {
      const currentVal = Number(existing.value);
      if (Number.isNaN(currentVal) || currentVal < MPV_MIN_SDK) {
        existing.value = String(MPV_MIN_SDK);
      }
    } else {
      props.push({
        type: 'property',
        key: 'android.minSdkVersion',
        value: String(MPV_MIN_SDK),
      });
    }
    return modConfig;
  });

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
