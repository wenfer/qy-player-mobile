const { withAndroidManifest } = require('expo/config-plugins');

/**
 * Enables cleartext HTTP traffic on Android so self-hosted LAN/DDNS media servers
 * (Jellyfin, Emby, WebDAV, OpenList, Subsonic) reachable only over plain HTTP work
 * out of the box. Sensitive server credentials are encrypted at rest in Keystore-backed
 * storage (`expo-secure-store` + XSalsa20-Poly1305 AEAD).
 */
module.exports = function withCleartextTraffic(config) {
  return withAndroidManifest(config, (modConfig) => {
    const mainApplication = modConfig.modResults.manifest.application?.[0];
    if (mainApplication) {
      if (!mainApplication.$) {
        mainApplication.$ = {};
      }
      mainApplication.$['android:usesCleartextTraffic'] = 'true';
    }
    return modConfig;
  });
};
