export type VideoFilterMode =
  | 'normal'
  | 'eye_comfort'
  | 'night_boost'
  | 'vivid'
  | 'bw';

export interface VideoFilterOption {
  id: VideoFilterMode;
  label: string;
  icon: string;
  desc: string;
}

export const VIDEO_FILTER_OPTIONS: VideoFilterOption[] = [
  {
    id: 'normal',
    label: '标准原画',
    icon: 'image-filter-vintage',
    desc: '原汁原味的导演调色与原生解码输出',
  },
  {
    id: 'eye_comfort',
    label: '暖色护眼',
    icon: 'weather-sunny-alert',
    desc: '滤除刺眼蓝光，柔和暖色温，降低夜间观影疲劳',
  },
  {
    id: 'night_boost',
    label: '暗场增强',
    icon: 'brightness-6',
    desc: '补偿高对比度或暗调 HDR 影片的阴影微小细节',
  },
  {
    id: 'vivid',
    label: '鲜艳通透',
    icon: 'contrast-box',
    desc: '增强画面明暗层次，呈现更加通透纯净的视觉观感',
  },
  {
    id: 'bw',
    label: '经典黑白',
    icon: 'image-filter-b-and-w',
    desc: '复古黑白银盐胶片质感，沉浸品味经典光影',
  },
];

/**
 * Returns overlay styling for the selected filter mode
 */
export function getVideoFilterOverlayStyle(mode: VideoFilterMode) {
  switch (mode) {
    case 'eye_comfort':
      return {
        backgroundColor: 'rgba(255, 175, 75, 0.09)',
      };
    case 'night_boost':
      return {
        backgroundColor: 'rgba(255, 255, 255, 0.07)',
      };
    case 'vivid':
      return {
        backgroundColor: 'rgba(0, 0, 0, 0.07)',
      };
    case 'bw':
      return {
        backgroundColor: 'rgba(128, 128, 128, 0.22)',
      };
    case 'normal':
    default:
      return null;
  }
}
