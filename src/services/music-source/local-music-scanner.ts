import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as MediaLibrary from 'expo-media-library/legacy';
import { Platform } from 'react-native';
import { MusicTrackItem } from './types';

export const SUPPORTED_AUDIO_EXTENSIONS = [
  '.mp3',
  '.flac',
  '.m4a',
  '.aac',
  '.wav',
  '.ogg',
  '.opus',
  '.wma',
  '.ape',
  '.alac',
  '.aiff',
] as const;

export interface ScannedLocalAudio {
  id: string;
  localUri: string;
  filename: string;
  title: string;
  artist?: string;
  extension: string;
  fileSize?: number;
  track: MusicTrackItem;
}

export type LocalAudioExclusionReason =
  | 'unsupported_format'
  | 'call_recording_path'
  | 'voice_recorder_path'
  | 'system_audio_path'
  | 'chat_voice_path'
  | 'call_recording_filename'
  | 'voice_recorder_filename'
  | 'file_too_small';

export type NonMusicFeatureReason = Exclude<
  LocalAudioExclusionReason,
  'unsupported_format' | 'file_too_small'
>;

export interface LocalAudioFilterOptions {
  excludeCallRecordings?: boolean;
  minFileSizeBytes?: number;
}

export interface LocalAudioFilterResult {
  included: boolean;
  reason?: LocalAudioExclusionReason;
}

export interface LocalAudioScanStats {
  totalInspected: number;
  included: number;
  filteredByFeature: number;
  filteredBySize: number;
  filteredByFormat: number;
}

const CALL_RECORDING_DIR_SEGMENTS = new Set([
  'call_rec',
  'callrec',
  'callrecord',
  'callrecords',
  'call_record',
  'call_records',
  'call-record',
  'call-records',
  'callrecording',
  'callrecordings',
  'call_recording',
  'call_recordings',
  'call-recording',
  'call-recordings',
  'call recordings',
  'call record',
  'call records',
  'call recording',
  'callrecorder',
  'call_recorder',
  'call-recorder',
  'call recorder',
  'acrrecordings',
  'cubeacr',
  'boldbeast',
  'phonecall',
  'phone_call',
  'telephony',
  '通话录音',
  '电话录音',
  '手机通话录音',
  '来电录音',
]);

const VOICE_RECORDER_DIR_SEGMENTS = new Set([
  'sound_recorder',
  'soundrecorder',
  'sound_record',
  'soundrecord',
  'sound recorder',
  'voice_recorder',
  'voicerecorder',
  'voice_record',
  'voicerecord',
  'voice recorder',
  'voice_memos',
  'voicememos',
  'voice memos',
  'voicememo',
  'recordings',
  'recorder',
  'standard recordings',
  'voice recordings',
  'screen_recorder',
  '录音',
  '录音机',
  '语音录音',
  '语音备忘录',
  '手机录音',
  '音频录制',
]);

const CHAT_VOICE_DIR_SEGMENTS = new Set([
  'voice2',
  'ptt',
  'whatsapp voice notes',
  'voice_notes',
  'voicenotes',
  'voice notes',
  'wechat_voice',
  'weixin_voice',
  '微信语音',
  'qq语音',
]);

const SYSTEM_AUDIO_DIR_SEGMENTS = new Set([
  'ringtones',
  'notifications',
  'alarms',
  'system_sounds',
  'ui_sounds',
  'bootaudio',
]);

function normalizeUriPathSegments(uri: string): {
  dirSegments: string[];
  dirPath: string;
} {
  let decoded = uri || '';
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    // keep raw uri
  }
  const clean = decoded
    .split('#')[0]
    .split('?')[0]
    .replace(/\\/g, '/')
    .replace(/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//, '');

  const rawParts = clean.split('/').filter(Boolean);
  if (rawParts.length <= 1) {
    return { dirSegments: [], dirPath: '/' };
  }

  // Exclude final filename segment, and split Android SAF volume prefixes (e.g. "primary:Recordings")
  const dirParts = rawParts
    .slice(0, -1)
    .flatMap((part) => part.split(':'))
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean);

  return {
    dirSegments: dirParts,
    dirPath: `/${dirParts.join('/')}/`,
  };
}

export function detectNonMusicAudioFeature(
  uri: string,
  filename: string
): NonMusicFeatureReason | null {
  const { dirSegments, dirPath } = normalizeUriPathSegments(uri);

  if (
    dirSegments.some((seg) => CALL_RECORDING_DIR_SEGMENTS.has(seg)) ||
    /(?:recordings|record|records|sounds|sound_recorder|voice)\/calls?\//i.test(dirPath) ||
    /\/[^/]*call[\s_-]*rec(?:ord(?:ing|er)?)?s?\//i.test(dirPath)
  ) {
    return 'call_recording_path';
  }

  if (
    dirSegments.some((seg) => CHAT_VOICE_DIR_SEGMENTS.has(seg)) ||
    /(?:micromsg|com\.tencent\.mm)\/.*\/voice2?\//i.test(dirPath) ||
    /(?:mobileqq|com\.tencent\.mobileqq)\/.*\/ptt\//i.test(dirPath)
  ) {
    return 'chat_voice_path';
  }

  if (
    dirSegments.some((seg) => SYSTEM_AUDIO_DIR_SEGMENTS.has(seg)) ||
    /\/media\/audio\/(?:ringtones|notifications|alarms|ui)\//i.test(dirPath)
  ) {
    return 'system_audio_path';
  }

  if (
    dirSegments.some((seg) => VOICE_RECORDER_DIR_SEGMENTS.has(seg)) ||
    /(?:miui|coloros|originos|emui|huawei|honor|oppo|vivo|samsung|sounds)\/(?:sound_?recorder|recorder|record)\//i.test(
      dirPath
    )
  ) {
    return 'voice_recorder_path';
  }

  const rawName = (filename || extractFileNameFromUri(uri || '')).trim();
  const dotIdx = rawName.lastIndexOf('.');
  const baseName = (dotIdx > 0 ? rawName.slice(0, dotIdx) : rawName).trim().toLowerCase();
  if (!baseName) {
    return null;
  }

  // Call recording filename heuristics
  const hasExplicitCallKeyword =
    /(?:通话录音|电话录音|来电录音|去电录音|手机通话)/i.test(baseName) ||
    /^(?:call[\s_-]*rec(?:ord(?:ing|er)?)?|phone[\s_-]*call|in[\s_-]?call|out[\s_-]?call)(?:[\s_-]|$)/i.test(
      baseName
    ) ||
    /(?:^|[\s_-])call[\s_-]*recording(?:[\s_-]|$)/i.test(baseName);

  const hasParenNumberWithTimestamp =
    /\(\+?\d[\d\s-]{3,16}\)[_\s-]*(?:20\d{2}|\d{6})/.test(baseName);

  const hasPhoneNumber =
    /(?:^|[^\d])(?:\+?86[\s-]?)?1[3-9]\d{9}(?:[^\d]|$)/.test(baseName) ||
    /(?:^|[^\d])0\d{2,3}-\d{7,8}(?:[^\d]|$)/.test(baseName) ||
    /(?:^|[^\d])\+\d{7,15}(?:[^\d]|$)/.test(baseName);

  const hasDateOrTimestamp =
    /(?:^|[^\d])20\d{2}[-_.]?(?:0[1-9]|1[0-2])[-_.]?(?:0[1-9]|[12]\d|3[01])(?:[^\d]|$)/.test(
      baseName
    ) || /(?:^|[^\d])\d{6}[_-]\d{6}(?:[^\d]|$)/.test(baseName);

  const isBarePhoneNumber =
    /^(?:(?:\+?86[\s-]?)?1[3-9]\d{9}|0\d{2,3}-\d{7,8}|\+\d{7,15})(?:[\s_-]*\(?\d{1,3}\)?)?$/.test(
      baseName
    );

  const hasRecorderTimestampSuffix =
    /[_\s-](?:20\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])[_\s-]?(?:[01]\d|2[0-3])[0-5]\d[0-5]\d|\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])[_\s-](?:[01]\d|2[0-3])[0-5]\d[0-5]\d)$/.test(
      baseName
    );

  if (
    hasExplicitCallKeyword ||
    hasParenNumberWithTimestamp ||
    isBarePhoneNumber ||
    (hasPhoneNumber && hasDateOrTimestamp) ||
    hasRecorderTimestampSuffix
  ) {
    return 'call_recording_filename';
  }

  // Voice memo / chat voice / pure timestamp filename heuristics
  const hasVoiceMemoKeyword =
    /(?:语音备忘录|语音录音|会议录音|微信语音|新录音|录音文件)/i.test(baseName) ||
    /^录音(?:[\s_\-0-9年月日]|$)/.test(baseName) ||
    /^(?:voice[\s_-]?(?:memo|note|rec(?:ord(?:ing)?)?)|sound[\s_-]?rec(?:ord(?:ing)?)?|rec(?:ord(?:ing)?)?[\s_-]?\d{3,}|voice[\s_-]?\d{3,}|memo[\s_-]?\d{3,}|aud-\d{8}-wa\d+|ptt-\d{8}-wa\d+|msg_\d{6,}|wechat[\s_-]?voice)/i.test(
      baseName
    );

  const isPureTimestampName =
    /^(?:20\d{2}|\d{2})[-_.\s]?(?:0[1-9]|1[0-2])[-_.\s]?(?:0[1-9]|[12]\d|3[01])[-_.\sT]+(?:[01]\d|2[0-3])[-_.:]?[0-5]\d(?:[-_.:]?[0-5]\d)?(?:[-_\s(]?\d{1,3}\)?)?$/.test(
      baseName
    ) ||
    /^(?:20\d{2}|\d{2})(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])(?:[01]\d|2[0-3])[0-5]\d[0-5]\d(?:[-_\s(]?\d{1,3}\)?)?$/.test(
      baseName
    );

  if (hasVoiceMemoKeyword || isPureTimestampName) {
    return 'voice_recorder_filename';
  }

  return null;
}

export function evaluateLocalAudioFilter(
  candidate: {
    uri: string;
    filename: string;
    mimeType?: string;
    fileSize?: number;
  },
  options?: LocalAudioFilterOptions
): LocalAudioFilterResult {
  if (!isSupportedAudioFile(candidate.filename, candidate.mimeType)) {
    return { included: false, reason: 'unsupported_format' };
  }

  const excludeCallRecordings = options?.excludeCallRecordings ?? true;
  if (excludeCallRecordings) {
    const featureReason = detectNonMusicAudioFeature(candidate.uri, candidate.filename);
    if (featureReason) {
      return { included: false, reason: featureReason };
    }
  }

  const minFileSizeBytes = Math.max(0, options?.minFileSizeBytes ?? 0);
  if (
    minFileSizeBytes > 0 &&
    typeof candidate.fileSize === 'number' &&
    Number.isFinite(candidate.fileSize) &&
    candidate.fileSize >= 0 &&
    candidate.fileSize < minFileSizeBytes
  ) {
    return { included: false, reason: 'file_too_small' };
  }

  return { included: true };
}

export async function probeLocalAudioFileSize(uri: string): Promise<number | undefined> {
  if (!uri || (!uri.startsWith('file://') && !uri.startsWith('content://'))) {
    return undefined;
  }
  try {
    const info = await FileSystem.getInfoAsync(uri);
    if (info.exists && !info.isDirectory && typeof info.size === 'number' && info.size >= 0) {
      return info.size;
    }
  } catch {
    // Fail open when file size metadata cannot be read
  }
  return undefined;
}

function hashString(input: string): string {
  let hash = 5381;
  for (let i = 0; i < input.length; i++) {
    hash = ((hash << 5) + hash + input.charCodeAt(i)) >>> 0;
  }
  return hash.toString(36);
}

export function isSupportedAudioFile(name: string, mimeType?: string): boolean {
  const lowerName = (name || '').trim().toLowerCase();
  if (SUPPORTED_AUDIO_EXTENSIONS.some((ext) => lowerName.endsWith(ext))) {
    return true;
  }
  if (mimeType && mimeType.toLowerCase().startsWith('audio/')) {
    return true;
  }
  return false;
}

export function parseAudioFileName(filename: string): {
  title: string;
  artist?: string;
  extension: string;
} {
  const cleanName = (filename || '').trim();
  const dotIdx = cleanName.lastIndexOf('.');
  const extension = dotIdx > 0 ? cleanName.slice(dotIdx + 1).toLowerCase() : 'mp3';
  const baseRaw = dotIdx > 0 ? cleanName.slice(0, dotIdx) : cleanName;

  // Strip leading track numbers like "01. ", "02 - ", "1、"
  const base = baseRaw.replace(/^\d{1,3}\s*[-.、_]\s*/, '').trim() || baseRaw;

  const dashParts = base.split(/\s+[-–—]\s+/);
  if (dashParts.length >= 2) {
    const artist = dashParts[0].trim();
    const title = dashParts.slice(1).join(' - ').trim();
    if (artist && title) {
      return { title, artist, extension };
    }
  }

  return {
    title: base || '未知曲目',
    extension,
  };
}

export function extractFileNameFromUri(uri: string): string {
  let decoded = uri;
  try {
    decoded = decodeURIComponent(uri);
  } catch {
    // keep raw uri
  }
  const slashSegment = decoded.split('/').pop() || decoded;
  const colonSegment = slashSegment.split(':').pop() || slashSegment;
  return colonSegment.split('?')[0] || 'audio.mp3';
}

export function buildScannedLocalAudio(
  uri: string,
  filename: string,
  fileSize?: number,
  durationSec?: number
): ScannedLocalAudio {
  const parsed = parseAudioFileName(filename);
  const safeSlug = parsed.title
    .replace(/[^a-zA-Z0-9\u4e00-\u9fa5_-]/g, '')
    .slice(0, 24);
  const id = `local_audio_${safeSlug || 'track'}_${hashString(uri)}`;

  const track: MusicTrackItem = {
    Id: id,
    Name: parsed.title,
    Type: 'Audio',
    Artists: parsed.artist ? [parsed.artist] : undefined,
    AlbumArtist: parsed.artist,
    Album: '本地音乐',
    RunTimeTicks: durationSec && durationSec > 0 ? Math.round(durationSec * 10000000) : undefined,
    ExternalAudioStreamUrl: uri,
    LocalAudioUri: uri,
    LocalFileSize: fileSize,
    ExternalSourceType: 'local',
    ExternalLazyResolve: false,
  };

  return {
    id,
    localUri: uri,
    filename,
    title: parsed.title,
    artist: parsed.artist,
    extension: parsed.extension,
    fileSize,
    track,
  };
}

export async function scanAllDeviceAudio(options?: {
  cacheDir?: string;
  maxFiles?: number;
  excludeCallRecordings?: boolean;
  minFileSizeBytes?: number;
  onStats?: (stats: LocalAudioScanStats) => void;
}): Promise<ScannedLocalAudio[]> {
  const maxFiles = options?.maxFiles ?? 2000;
  const excludeCallRecordings = options?.excludeCallRecordings ?? true;
  const minFileSizeBytes = Math.max(0, options?.minFileSizeBytes ?? 0);

  const permission = await MediaLibrary.requestPermissionsAsync(false, ['audio']);
  if (!permission.granted) {
    throw new Error('未获得访问本地音频权限，请在系统设置中开启“音乐和音频”权限后重试');
  }

  const results: ScannedLocalAudio[] = [];
  const seenUris = new Set<string>();
  const stats: LocalAudioScanStats = {
    totalInspected: 0,
    included: 0,
    filteredByFeature: 0,
    filteredBySize: 0,
    filteredByFormat: 0,
  };

  let after: string | undefined;
  let hasNextPage = true;
  const PROBE_BATCH_SIZE = 16;

  while (hasNextPage && results.length < maxFiles) {
    const page = await MediaLibrary.getAssetsAsync({
      mediaType: MediaLibrary.MediaType.audio,
      first: Math.min(200, Math.max(50, maxFiles - results.length)),
      after,
      sortBy: [[MediaLibrary.SortBy.modificationTime, false]],
    });

    const candidates: {
      asset: MediaLibrary.Asset;
      filename: string;
    }[] = [];

    for (const asset of page.assets) {
      if (!asset.uri || seenUris.has(asset.uri)) continue;
      seenUris.add(asset.uri);
      stats.totalInspected += 1;

      const filename = asset.filename || extractFileNameFromUri(asset.uri);
      const featureCheck = evaluateLocalAudioFilter(
        {
          uri: asset.uri,
          filename,
        },
        {
          excludeCallRecordings,
          minFileSizeBytes: 0,
        }
      );

      if (!featureCheck.included) {
        if (featureCheck.reason === 'unsupported_format') {
          stats.filteredByFormat += 1;
        } else {
          stats.filteredByFeature += 1;
        }
        continue;
      }

      candidates.push({ asset, filename });
    }

    for (let i = 0; i < candidates.length && results.length < maxFiles; i += PROBE_BATCH_SIZE) {
      const batch = candidates.slice(i, i + PROBE_BATCH_SIZE);
      const sizes = await Promise.all(
        batch.map(({ asset }) => probeLocalAudioFileSize(asset.uri))
      );

      for (let j = 0; j < batch.length; j++) {
        if (results.length >= maxFiles) break;
        const { asset, filename } = batch[j];
        const fileSize = sizes[j];

        const sizeCheck = evaluateLocalAudioFilter(
          {
            uri: asset.uri,
            filename,
            fileSize,
          },
          {
            excludeCallRecordings: false,
            minFileSizeBytes,
          }
        );

        if (!sizeCheck.included) {
          if (sizeCheck.reason === 'file_too_small') {
            stats.filteredBySize += 1;
          }
          continue;
        }

        results.push(
          buildScannedLocalAudio(
            asset.uri,
            filename,
            fileSize,
            typeof asset.duration === 'number' && asset.duration > 0 ? asset.duration : undefined
          )
        );
      }
    }

    hasNextPage = page.hasNextPage;
    after = page.endCursor;
    if (!page.assets.length || !after) break;
  }

  if (options?.cacheDir) {
    const cachedFiles = await scanAppMusicDirectory(options.cacheDir);
    for (const item of cachedFiles) {
      if (results.length >= maxFiles) break;
      if (!seenUris.has(item.localUri)) {
        seenUris.add(item.localUri);
        results.push(item);
      }
    }
  }

  stats.included = results.length;
  options?.onStats?.(stats);

  return results;
}

export async function scanAppMusicDirectory(cacheDir: string): Promise<ScannedLocalAudio[]> {
  try {
    const dirInfo = await FileSystem.getInfoAsync(cacheDir);
    if (!dirInfo.exists || !dirInfo.isDirectory) {
      return [];
    }
    const entries = await FileSystem.readDirectoryAsync(cacheDir);
    const results: ScannedLocalAudio[] = [];
    for (const entryName of entries) {
      if (!isSupportedAudioFile(entryName)) continue;
      const fullUri = `${cacheDir}${entryName}`;
      let size: number | undefined;
      try {
        const info = await FileSystem.getInfoAsync(fullUri);
        if (info.exists && !info.isDirectory && typeof info.size === 'number') {
          size = info.size;
        }
      } catch {
        // ignore size error
      }
      results.push(buildScannedLocalAudio(fullUri, entryName, size));
    }
    return results;
  } catch {
    return [];
  }
}

export async function pickLocalAudioFiles(): Promise<{
  canceled: boolean;
  files: ScannedLocalAudio[];
}> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['audio/*', '*/*'],
    copyToCacheDirectory: false,
    multiple: true,
  });

  if (result.canceled || !result.assets || result.assets.length === 0) {
    return { canceled: true, files: [] };
  }

  const files = result.assets
    .filter((asset) => isSupportedAudioFile(asset.name || '', asset.mimeType))
    .map((asset) =>
      buildScannedLocalAudio(asset.uri, asset.name || extractFileNameFromUri(asset.uri), asset.size)
    );

  return { canceled: false, files };
}

export async function scanDeviceMusicDirectory(options?: {
  maxDepth?: number;
  maxFiles?: number;
  includeNonMusic?: boolean;
}): Promise<{
  canceled: boolean;
  files: ScannedLocalAudio[];
  directoryUri?: string;
}> {
  const maxDepth = options?.maxDepth ?? 3;
  const maxFiles = options?.maxFiles ?? 500;
  const includeNonMusic = options?.includeNonMusic ?? false;

  if (Platform.OS !== 'android' || !FileSystem.StorageAccessFramework?.requestDirectoryPermissionsAsync) {
    const picked = await pickLocalAudioFiles();
    return { canceled: picked.canceled, files: picked.files };
  }

  const permission = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
  if (!permission.granted || !permission.directoryUri) {
    return { canceled: true, files: [] };
  }

  const files: ScannedLocalAudio[] = [];
  const visitedDirs = new Set<string>();

  const walk = async (dirUri: string, depth: number) => {
    if (depth > maxDepth || files.length >= maxFiles || visitedDirs.has(dirUri)) {
      return;
    }
    visitedDirs.add(dirUri);

    let children: string[] = [];
    try {
      children = await FileSystem.StorageAccessFramework.readDirectoryAsync(dirUri);
    } catch {
      return;
    }

    for (const childUri of children) {
      if (files.length >= maxFiles) break;
      const name = extractFileNameFromUri(childUri);
      if (isSupportedAudioFile(name)) {
        if (!includeNonMusic && detectNonMusicAudioFeature(childUri, name)) {
          continue;
        }
        files.push(buildScannedLocalAudio(childUri, name));
        continue;
      }

      // Skip obvious non-audio files that carry an extension; recurse into directory-like entries
      const hasFileExtension = /\.[a-z0-9]{1,6}$/i.test(name);
      if (!hasFileExtension && depth < maxDepth) {
        await walk(childUri, depth + 1);
      }
    }
  };

  await walk(permission.directoryUri, 0);

  return {
    canceled: false,
    files,
    directoryUri: permission.directoryUri,
  };
}
