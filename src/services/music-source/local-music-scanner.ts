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
}): Promise<ScannedLocalAudio[]> {
  const maxFiles = options?.maxFiles ?? 2000;
  const permission = await MediaLibrary.requestPermissionsAsync(false, ['audio']);
  if (!permission.granted) {
    throw new Error('未获得访问本地音频权限，请在系统设置中开启“音乐和音频”权限后重试');
  }

  const results: ScannedLocalAudio[] = [];
  const seenUris = new Set<string>();
  let after: string | undefined;
  let hasNextPage = true;

  while (hasNextPage && results.length < maxFiles) {
    const page = await MediaLibrary.getAssetsAsync({
      mediaType: MediaLibrary.MediaType.audio,
      first: Math.min(200, maxFiles - results.length),
      after,
      sortBy: [[MediaLibrary.SortBy.modificationTime, false]],
    });

    for (const asset of page.assets) {
      if (results.length >= maxFiles) break;
      if (!asset.uri || seenUris.has(asset.uri)) continue;
      const filename = asset.filename || extractFileNameFromUri(asset.uri);
      if (!isSupportedAudioFile(filename)) continue;

      seenUris.add(asset.uri);
      results.push(
        buildScannedLocalAudio(
          asset.uri,
          filename,
          undefined,
          typeof asset.duration === 'number' && asset.duration > 0 ? asset.duration : undefined
        )
      );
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
}): Promise<{
  canceled: boolean;
  files: ScannedLocalAudio[];
  directoryUri?: string;
}> {
  const maxDepth = options?.maxDepth ?? 3;
  const maxFiles = options?.maxFiles ?? 500;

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
