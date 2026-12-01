export type SettingsTabKey = 'storage' | 'playback' | 'library' | 'about';

export interface SettingsTabConfig {
  key: SettingsTabKey;
  label: string;
  icon: string;
}

export const SETTINGS_TABS: SettingsTabConfig[] = [
  { key: 'storage', label: '存储缓存', icon: 'database-outline' },
  { key: 'playback', label: '播放音画', icon: 'play-circle-outline' },
  { key: 'library', label: '片库排版', icon: 'view-grid-outline' },
  { key: 'about', label: '诊断关于', icon: 'tune-vertical' },
];
