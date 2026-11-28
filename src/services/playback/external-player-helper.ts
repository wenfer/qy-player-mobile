import { Linking, Platform, Share } from 'react-native';

export type ExternalPlayerId =
  | 'infuse'
  | 'vidhub'
  | 'senplayer'
  | 'outplayer'
  | 'vlc'
  | 'nplayer'
  | 'mxplayer';

export interface ExternalPlayerApp {
  id: ExternalPlayerId;
  name: string;
  subtitle: string;
  platforms: ('ios' | 'android')[];
  iconName: string;
  accentColor: string;
  buildLaunchUrl: (params: {
    streamUrl: string;
    title?: string;
    subtitleUrl?: string;
    platformOS?: string;
  }) => string;
}

export const EXTERNAL_PLAYER_APPS: ExternalPlayerApp[] = [
  {
    id: 'infuse',
    name: 'Infuse',
    subtitle: '杜比视界 / 全景声顶级原盘解码',
    platforms: ['ios'],
    iconName: 'play-box-multiple',
    accentColor: '#F59E0B',
    buildLaunchUrl: ({ streamUrl }) =>
      `infuse://x-callback-url/play?url=${encodeURIComponent(streamUrl)}`,
  },
  {
    id: 'vidhub',
    name: 'VidHub',
    subtitle: '跨平台云盘与媒体库万能播放器',
    platforms: ['ios', 'android'],
    iconName: 'filmstrip-box-multiple',
    accentColor: '#3B82F6',
    buildLaunchUrl: ({ streamUrl }) =>
      `open-vidhub://x-callback-url/open?url=${encodeURIComponent(streamUrl)}`,
  },
  {
    id: 'senplayer',
    name: 'SenPlayer',
    subtitle: '轻量硬解与 HDR 色彩渲染',
    platforms: ['ios'],
    iconName: 'lightning-bolt-circle',
    accentColor: '#10B981',
    buildLaunchUrl: ({ streamUrl }) =>
      `senplayer://x-callback-url/play?url=${encodeURIComponent(streamUrl)}`,
  },
  {
    id: 'outplayer',
    name: 'Outplayer',
    subtitle: '原生级极简流畅硬件解码器',
    platforms: ['ios'],
    iconName: 'play-circle',
    accentColor: '#8B5CF6',
    buildLaunchUrl: ({ streamUrl }) =>
      `outplayer://x-callback-url/play?url=${encodeURIComponent(streamUrl)}`,
  },
  {
    id: 'vlc',
    name: 'VLC Media Player',
    subtitle: '全格式开源万能多媒体内核',
    platforms: ['ios', 'android'],
    iconName: 'traffic-cone',
    accentColor: '#F97316',
    buildLaunchUrl: ({ streamUrl, platformOS = Platform.OS }) => {
      if (platformOS === 'ios') {
        return `vlc-x-callback://x-callback-url/stream?url=${encodeURIComponent(streamUrl)}`;
      }
      return `vlc://${streamUrl}`;
    },
  },
  {
    id: 'nplayer',
    name: 'nPlayer',
    subtitle: '经典手势与 DTS/AC3 多声道兼容',
    platforms: ['ios', 'android'],
    iconName: 'alpha-n-circle',
    accentColor: '#EC4899',
    buildLaunchUrl: ({ streamUrl }) => `nplayer-${streamUrl}`,
  },
  {
    id: 'mxplayer',
    name: 'MX Player',
    subtitle: 'Android 硬件加速与多核字幕渲染',
    platforms: ['android'],
    iconName: 'alpha-m-circle',
    accentColor: '#06B6D4',
    buildLaunchUrl: ({ streamUrl, title }) => {
      const encodedTitle = encodeURIComponent(title || 'QY-PLAYER Video');
      return `intent:${streamUrl}#Intent;package=com.mxtech.videoplayer.ad;S.title=${encodedTitle};end`;
    },
  },
];

/**
 * Filter external players supported on the target OS.
 */
export function getAvailableExternalPlayers(
  platformOS: string = Platform.OS
): ExternalPlayerApp[] {
  const normalized = platformOS === 'ios' ? 'ios' : 'android';
  return EXTERNAL_PLAYER_APPS.filter((app) => app.platforms.includes(normalized));
}

export interface LaunchExternalResult {
  launched: boolean;
  launchUrl: string;
  reason?: 'not_installed' | 'invalid_url' | 'failed';
}

/**
 * Attempt to launch the selected external player via URL Scheme.
 */
export async function launchExternalPlayer(
  playerId: ExternalPlayerId,
  params: {
    streamUrl: string;
    title?: string;
    subtitleUrl?: string;
    platformOS?: string;
  }
): Promise<LaunchExternalResult> {
  if (!params.streamUrl) {
    return { launched: false, launchUrl: '', reason: 'invalid_url' };
  }

  const app = EXTERNAL_PLAYER_APPS.find((p) => p.id === playerId);
  if (!app) {
    return { launched: false, launchUrl: '', reason: 'invalid_url' };
  }

  const launchUrl = app.buildLaunchUrl({
    ...params,
    platformOS: params.platformOS ?? Platform.OS,
  });

  try {
    const supported = await Linking.canOpenURL(launchUrl);
    if (!supported) {
      return { launched: false, launchUrl, reason: 'not_installed' };
    }
    await Linking.openURL(launchUrl);
    return { launched: true, launchUrl };
  } catch {
    return { launched: false, launchUrl, reason: 'failed' };
  }
}

/**
 * Export or copy authenticated stream URL via system Share sheet.
 */
export async function shareExternalStreamUrl(params: {
  streamUrl: string;
  title?: string;
}): Promise<boolean> {
  if (!params.streamUrl) return false;
  try {
    const label = params.title ? `《${params.title}》直链播放地址` : '视频直链播放地址';
    await Share.share({
      title: label,
      message: `${label}\n${params.streamUrl}`,
      url: params.streamUrl,
    });
    return true;
  } catch {
    return false;
  }
}
