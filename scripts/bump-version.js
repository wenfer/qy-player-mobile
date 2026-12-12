#!/usr/bin/env node

/**
 * Version bumping script following the rule:
 * Year (2 digits) + ISO Week (2 digits) + Auto-increment sequence (2 digits) -> YY.WW.NN
 *
 * Example: 2026 week 47 first release -> 26.47.01
 * Android versionCode -> 264701
 * iOS buildNumber -> "264701"
 */

const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..');
const APP_JSON_PATH = path.join(ROOT_DIR, 'app.json');
const PACKAGE_JSON_PATH = path.join(ROOT_DIR, 'package.json');
const VERSION_TS_PATH = path.join(ROOT_DIR, 'src', 'core', 'constants', 'version.ts');

function getIsoWeekAndYear(d = new Date()) {
  const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  // Set to nearest Thursday: current date + 4 - current day number (Sunday = 7)
  date.setUTCDate(date.getUTCDate() + 4 - (date.getUTCDay() || 7));
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((date - yearStart) / 86400000) + 1) / 7);
  return {
    year: date.getUTCFullYear() % 100,
    week: weekNo,
  };
}

function parseVersionString(verStr) {
  if (!verStr || typeof verStr !== 'string') return null;
  const match = verStr.match(/^(\d{2})\.(\d{2})\.(\d{2})$/);
  if (!match) return null;
  return {
    year: parseInt(match[1], 10),
    week: parseInt(match[2], 10),
    seq: parseInt(match[3], 10),
  };
}

function calculateNextVersion(currentVerStr, explicitSeq) {
  const now = new Date();
  const { year, week } = getIsoWeekAndYear(now);
  const current = parseVersionString(currentVerStr);

  let seq = 1;
  if (explicitSeq !== undefined && !isNaN(explicitSeq)) {
    seq = Number(explicitSeq);
  } else if (current && current.year === year && current.week === week) {
    seq = current.seq + 1;
  }

  if (!Number.isInteger(seq) || seq < 1 || seq > 99) {
    throw new Error(`Invalid weekly release sequence: ${seq}. Expected integer between 1 and 99.`);
  }

  const yy = String(year).padStart(2, '0');
  const ww = String(week).padStart(2, '0');
  const nn = String(seq).padStart(2, '0');

  const version = `${yy}.${ww}.${nn}`;
  const versionCode = parseInt(`${yy}${ww}${nn}`, 10);
  const buildNumber = `${yy}${ww}${nn}`;

  return { version, versionCode, buildNumber, year: yy, week: ww, seq: nn };
}

function resolveExpoSdkInfo(pkgJson) {
  const rawExpoRange = pkgJson && pkgJson.dependencies && pkgJson.dependencies.expo;
  if (typeof rawExpoRange === 'string') {
    const match = rawExpoRange.match(/(\d+)/);
    if (match) {
      return `Expo SDK ${match[1]}`;
    }
  }
  return 'Expo SDK 58';
}

function run() {
  const args = process.argv.slice(2);
  const isCheck = args.includes('--check');

  const appJson = JSON.parse(fs.readFileSync(APP_JSON_PATH, 'utf8'));
  const currentVersion = appJson.expo?.version || '1.0.0';
  const currentCode = appJson.expo?.android?.versionCode || 1;

  if (isCheck) {
    console.log(`Current version: ${currentVersion} (versionCode: ${currentCode})`);
    const next = calculateNextVersion(currentVersion);
    console.log(`Next version would be: ${next.version} (versionCode: ${next.versionCode})`);
    return;
  }

  // Check if explicit sequence or version was passed
  let explicitSeq;
  const customArg = args.find((a) => !a.startsWith('--'));
  if (customArg) {
    if (customArg.includes('.')) {
      const parsed = parseVersionString(customArg);
      if (parsed) {
        explicitSeq = parsed.seq;
      }
    } else if (!isNaN(Number(customArg))) {
      explicitSeq = Number(customArg);
    }
  }

  const { version, versionCode, buildNumber, year, week, seq } = calculateNextVersion(
    currentVersion,
    explicitSeq
  );

  console.log(`Bumping version from ${currentVersion} -> ${version} (versionCode: ${versionCode})`);

  // 1. Update app.json
  appJson.expo = appJson.expo || {};
  appJson.expo.version = version;
  appJson.expo.android = appJson.expo.android || {};
  appJson.expo.android.versionCode = versionCode;
  appJson.expo.ios = appJson.expo.ios || {};
  appJson.expo.ios.buildNumber = buildNumber;
  fs.writeFileSync(APP_JSON_PATH, JSON.stringify(appJson, null, 2) + '\n', 'utf8');
  console.log(`Updated ${path.relative(ROOT_DIR, APP_JSON_PATH)}`);

  // 2. Update package.json
  const pkgJson = JSON.parse(fs.readFileSync(PACKAGE_JSON_PATH, 'utf8'));
  pkgJson.version = version;
  fs.writeFileSync(PACKAGE_JSON_PATH, JSON.stringify(pkgJson, null, 2) + '\n', 'utf8');
  console.log(`Updated ${path.relative(ROOT_DIR, PACKAGE_JSON_PATH)}`);

  // 3. Update version.ts
  const sdkInfo = resolveExpoSdkInfo(pkgJson);
  const versionTsContent = `/**
 * Application versioning constants.
 * Follows the project rule: YY.WW.NN (Year 2-digit, ISO Week 2-digit, Increment 2-digit).
 * Maintained via scripts/bump-version.js.
 */
export const APP_VERSION = '${version}';
export const APP_BUILD_NUMBER = ${versionCode};
export const APP_NAME = 'QY Player';
export const APP_CLIENT_ID = 'QY-Player-Mobile';
export const APP_SDK_INFO = '${sdkInfo}';
`;
  fs.writeFileSync(VERSION_TS_PATH, versionTsContent, 'utf8');
  console.log(`Updated ${path.relative(ROOT_DIR, VERSION_TS_PATH)}`);

  console.log(`\nSuccessfully bumped to ${version} (Build: ${versionCode}, Year: 20${year}, Week: ${week}, Seq: ${seq})`);
}

if (require.main === module) {
  run();
}

module.exports = {
  getIsoWeekAndYear,
  parseVersionString,
  calculateNextVersion,
  resolveExpoSdkInfo,
};
