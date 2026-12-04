import appJson from '../../app.json';
import pkgJson from '../../package.json';
import {
  APP_VERSION,
  APP_BUILD_NUMBER,
  APP_SDK_INFO,
} from '../core/constants/version';

describe('Versioning Rules Specification (年周自增编号)', () => {
  it('should match YY.WW.NN version format with exactly 2 digits each', () => {
    const versionRegex = /^\d{2}\.\d{2}\.\d{2}$/;
    expect(APP_VERSION).toMatch(versionRegex);
    expect(appJson.expo.version).toMatch(versionRegex);
    expect(pkgJson.version).toMatch(versionRegex);
  });

  it('should have app.json and package.json synchronized with version constants', () => {
    expect(appJson.expo.version).toBe(APP_VERSION);
    expect(pkgJson.version).toBe(APP_VERSION);
  });

  it('should have android.versionCode as an integer equal to YYWWNN', () => {
    const [yy, ww, nn] = APP_VERSION.split('.');
    const expectedCode = parseInt(`${yy}${ww}${nn}`, 10);

    expect(typeof appJson.expo.android.versionCode).toBe('number');
    expect(appJson.expo.android.versionCode).toBe(expectedCode);
    expect(APP_BUILD_NUMBER).toBe(expectedCode);
  });

  it('should have ios.buildNumber equal to YYWWNN', () => {
    const [yy, ww, nn] = APP_VERSION.split('.');
    const expectedCode = `${yy}${ww}${nn}`;

    expect(appJson.expo.ios.buildNumber).toBe(expectedCode);
  });

  it('should contain valid Expo SDK 58 info', () => {
    expect(APP_SDK_INFO).toContain('Expo SDK 58');
  });
});
