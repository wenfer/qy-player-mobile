import * as DocumentPicker from 'expo-document-picker';

export interface LocalVideoFile {
  id: string; // Unique ID (e.g. `local_vid_${timestamp}_${hash}`)
  uri: string; // Local file URI (file://...)
  name: string; // Original filename, e.g. "Oppenheimer.2023.2160p.mkv"
  title: string; // Cleaned human-friendly title, e.g. "Oppenheimer"
  year?: number; // Parsed release year
  size?: number; // File size in bytes
  mimeType: string;
  extension: string; // "mkv", "mp4", etc.
  importedAt: number; // Timestamp of import
  companionSubtitleUri?: string; // Optional companion subtitle path
}

export const SUPPORTED_VIDEO_EXTENSIONS = [
  '.mp4',
  '.mkv',
  '.mov',
  '.avi',
  '.ts',
  '.m4v',
  '.webm',
  '.flv',
  '.wmv',
  '.iso',
  '.rmvb',
] as const;

/**
 * Parses raw video filename into clean title and release year.
 * Removes common resolution, audio, and rip tags.
 */
export function parseVideoFileName(filename: string): { title: string; year?: number } {
  // Strip extension
  const dotIndex = filename.lastIndexOf('.');
  const baseName = dotIndex > 0 ? filename.substring(0, dotIndex) : filename;

  // Search for 4-digit year (1900-2099)
  let year: number | undefined;
  const yearMatch = baseName.match(/(?:[.\-_(\[\s])(19\d{2}|20\d{2})(?:[.\-_)\]\s]|$)/);
  if (yearMatch && yearMatch[1]) {
    year = parseInt(yearMatch[1], 10);
  }

  // Common rip & technical tokens to truncate after or remove
  const tokensToRemove = [
    /\b(2160p|1080p|720p|480p|4k|8k|uhd|fhd|hd)\b/gi,
    /\b(remux|bluray|blu-ray|web-dl|webrip|hdtv|bdrip|dvdrip)\b/gi,
    /\b(hdr10\+|hdr10|hdr|dolby[\s._-]?vision|dovi|dv)\b/gi,
    /\b(x264|x265|h264|h265|hevc|avc|10bit|8bit)\b/gi,
    /\b(dts-hd|dts|truehd|atmos|ddp5\.1|dd5\.1|ac3|aac|flac|eac3)\b/gi,
    /\b(imax|proper|repack|internal|extended|unrated|director'?s[\s._-]?cut)\b/gi,
  ];

  let cleaned = baseName;

  // If year found, truncate everything after the year
  if (year) {
    const yearIndex = cleaned.indexOf(year.toString());
    if (yearIndex > 0) {
      cleaned = cleaned.substring(0, yearIndex);
    }
  } else {
    // Truncate at the earliest matching technical token
    for (const regex of tokensToRemove) {
      const match = cleaned.search(regex);
      if (match > 0) {
        cleaned = cleaned.substring(0, match);
        break;
      }
    }
  }

  // Clean separators (dots, underscores, dashes, brackets) to spaces
  cleaned = cleaned
    .replace(/[._\-]/g, ' ')
    .replace(/[\[\]()]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  const finalTitle = cleaned || baseName;
  return {
    title: finalTitle,
    year,
  };
}

export function formatFileSize(bytes?: number): string {
  if (!bytes || isNaN(bytes) || bytes <= 0) return '未知大小';
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb.toFixed(2)} GB`;
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

/**
 * Open system document picker to select a local video file.
 */
export async function pickLocalVideoFile(): Promise<LocalVideoFile | null> {
  try {
    const result = await DocumentPicker.getDocumentAsync({
      type: ['video/*', '*/*'],
      copyToCacheDirectory: false,
      multiple: false,
    });

    if (result.canceled || !result.assets || result.assets.length === 0) {
      return null;
    }

    const asset = result.assets[0];
    const name = asset.name || 'local_video.mp4';
    const lowerName = name.toLowerCase();

    // Check if filename has supported video extension
    const hasValidExt = SUPPORTED_VIDEO_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
    if (!hasValidExt) {
      throw new Error(`仅支持常见的视频格式文件 (${SUPPORTED_VIDEO_EXTENSIONS.join(', ')})`);
    }

    const extMatch = lowerName.match(/\.([a-z0-9]+)$/);
    const extension = extMatch ? extMatch[1] : 'mp4';

    const { title, year } = parseVideoFileName(name);

    const id = `local_vid_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const mimeType = asset.mimeType || (extension === 'mkv' ? 'video/x-matroska' : 'video/mp4');

    return {
      id,
      uri: asset.uri,
      name,
      title,
      year,
      size: asset.size,
      mimeType,
      extension,
      importedAt: Date.now(),
    };
  } catch (err: unknown) {
    if (err instanceof Error && err.message.includes('仅支持常见的视频格式')) {
      throw err;
    }
    return null;
  }
}
