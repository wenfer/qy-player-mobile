import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';

export interface LocalSubtitleFile {
  uri: string;
  name: string;
  size?: number;
  type: string;
}

/**
 * Read raw UTF-8 text content of a selected local subtitle file
 */
export async function readLocalSubtitleContent(uri: string): Promise<string> {
  if (!uri) return '';
  try {
    return await FileSystem.readAsStringAsync(uri);
  } catch {
    try {
      const resp = await fetch(uri);
      return await resp.text();
    } catch {
      return '';
    }
  }
}

/**
 * Open system document picker to select a local subtitle file (.srt, .vtt, .ass, .sub)
 */
export async function pickLocalSubtitleFile(): Promise<LocalSubtitleFile | null> {
  try {
    const result = await DocumentPicker.getDocumentAsync({
      type: ['*/*'],
      copyToCacheDirectory: true,
      multiple: false,
    });

    if (result.canceled || !result.assets || result.assets.length === 0) {
      return null;
    }

    const asset = result.assets[0];
    const name = asset.name || 'local_subtitle.srt';
    const lowerName = name.toLowerCase();

    // Verify subtitle file extensions
    if (
      !lowerName.endsWith('.srt') &&
      !lowerName.endsWith('.vtt') &&
      !lowerName.endsWith('.ass') &&
      !lowerName.endsWith('.sub')
    ) {
      throw new Error('仅支持 .srt、.vtt、.ass、.sub 格式的字幕文件');
    }

    const mimeType = lowerName.endsWith('.vtt') ? 'text/vtt' : 'application/x-subrip';

    return {
      uri: asset.uri,
      name,
      size: asset.size,
      type: mimeType,
    };
  } catch (err: unknown) {
    if (err instanceof Error && err.message.includes('仅支持')) {
      throw err;
    }
    return null;
  }
}
