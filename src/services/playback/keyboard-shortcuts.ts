export interface ShortcutItem {
  key: string;
  displayKey: string;
  description: string;
  category: 'playback' | 'tracks' | 'geek' | 'remote';
}

export const KEYBOARD_SHORTCUTS: ShortcutItem[] = [
  // 1. 基础播控
  { key: ' ', displayKey: 'Space', description: '播放 / 暂停切换', category: 'playback' },
  { key: 'ArrowLeft', displayKey: '←', description: '快退 10 秒', category: 'playback' },
  { key: 'ArrowRight', displayKey: '→', description: '快进 10 秒', category: 'playback' },
  { key: 'ArrowUp', displayKey: '↑', description: '音量 +5%', category: 'playback' },
  { key: 'ArrowDown', displayKey: '↓', description: '音量 -5%', category: 'playback' },
  { key: 'm', displayKey: 'M', description: '静音 / 恢复音量', category: 'playback' },
  { key: 'f', displayKey: 'F', description: '全屏 / 画中画切换', category: 'playback' },

  // 2. 音画与倍速
  { key: '[', displayKey: '[', description: '播放倍速 -0.25x', category: 'tracks' },
  { key: ']', displayKey: ']', description: '播放倍速 +0.25x', category: 'tracks' },
  { key: 'r', displayKey: 'R', description: '重置为 1.0x 标准倍速', category: 'tracks' },
  { key: 'c', displayKey: 'C', description: '唤起外挂与内嵌字幕选择抽屉', category: 'tracks' },
  { key: 'a', displayKey: 'A', description: '唤起多音轨选择抽屉', category: 'tracks' },
  { key: 'l', displayKey: 'L', description: '屏幕防误触锁定开关', category: 'tracks' },

  // 3. 极客与互动
  { key: 's', displayKey: 'S', description: '开/关 极客数据看板 (Stats for Nerds)', category: 'geek' },
  { key: 'd', displayKey: 'D', description: '开/关 实时弹幕浮层', category: 'geek' },
  { key: 'b', displayKey: 'B', description: '快速打点添加高光书签', category: 'geek' },

  // 4. 电视遥控器与 D-Pad
  { key: 'Enter', displayKey: 'OK / 确认', description: '选择当前项 / 呼出控制面板', category: 'remote' },
  { key: 'Escape', displayKey: 'Back / 返回', description: '关闭弹窗 / 返回上一级页面', category: 'remote' },
];

export interface PlaybackActionHandlers {
  togglePlay?: () => void;
  seekRelative?: (seconds: number) => void;
  adjustVolume?: (delta: number) => void;
  toggleMute?: () => void;
  toggleFullscreen?: () => void;
  adjustSpeed?: (delta: number) => void;
  resetSpeed?: () => void;
  toggleSubtitles?: () => void;
  toggleAudioTracks?: () => void;
  toggleLock?: () => void;
  toggleStats?: () => void;
  toggleDanmaku?: () => void;
  addBookmark?: () => void;
  onBack?: () => void;
}

/**
 * Handles incoming keyboard event string and dispatches corresponding playback handler.
 * Returns true if the key was handled.
 */
export function handlePlaybackKeyEvent(
  key: string,
  handlers: PlaybackActionHandlers
): { handled: boolean; actionName?: string } {
  const k = key.toLowerCase();

  switch (k) {
    case ' ':
    case 'space':
      handlers.togglePlay?.();
      return { handled: true, actionName: '播放/暂停' };

    case 'arrowleft':
    case 'left':
      handlers.seekRelative?.(-10);
      return { handled: true, actionName: '后退 10s' };

    case 'arrowright':
    case 'right':
      handlers.seekRelative?.(10);
      return { handled: true, actionName: '快进 10s' };

    case 'arrowup':
    case 'up':
      handlers.adjustVolume?.(0.05);
      return { handled: true, actionName: '音量 +' };

    case 'arrowdown':
    case 'down':
      handlers.adjustVolume?.(-0.05);
      return { handled: true, actionName: '音量 -' };

    case 'm':
      handlers.toggleMute?.();
      return { handled: true, actionName: '静音开关' };

    case 'f':
      handlers.toggleFullscreen?.();
      return { handled: true, actionName: '全屏/画中画' };

    case '[':
      handlers.adjustSpeed?.(-0.25);
      return { handled: true, actionName: '倍速 -0.25x' };

    case ']':
      handlers.adjustSpeed?.(0.25);
      return { handled: true, actionName: '倍速 +0.25x' };

    case 'r':
      handlers.resetSpeed?.();
      return { handled: true, actionName: '复位 1.0x' };

    case 'c':
      handlers.toggleSubtitles?.();
      return { handled: true, actionName: '字幕设置' };

    case 'a':
      handlers.toggleAudioTracks?.();
      return { handled: true, actionName: '音轨设置' };

    case 'l':
      handlers.toggleLock?.();
      return { handled: true, actionName: '屏幕锁开关' };

    case 's':
      handlers.toggleStats?.();
      return { handled: true, actionName: '极客数据看板' };

    case 'd':
      handlers.toggleDanmaku?.();
      return { handled: true, actionName: '弹幕开关' };

    case 'b':
      handlers.addBookmark?.();
      return { handled: true, actionName: '打点书签' };

    case 'escape':
    case 'back':
      handlers.onBack?.();
      return { handled: true, actionName: '返回' };

    default:
      return { handled: false };
  }
}
