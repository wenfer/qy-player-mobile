import { create } from 'zustand';
import { storageService } from './storage-service';
import type { BufferConfig } from 'react-native-video';

export type BufferPresetMode = 'balanced' | 'aggressive' | 'low_latency' | 'extreme';

export interface BufferPresetOption {
  id: BufferPresetMode;
  title: string;
  subtitle: string;
  minBufferSeconds: number;
  maxBufferSeconds: number;
  config: BufferConfig;
}

export const BUFFER_PRESET_OPTIONS: BufferPresetOption[] = [
  {
    id: 'balanced',
    title: '均衡模式',
    subtitle: '缓冲 15s~50s · 推荐家庭千兆与常规 4K',
    minBufferSeconds: 15,
    maxBufferSeconds: 50,
    config: {
      minBufferMs: 15000,
      maxBufferMs: 50000,
      bufferForPlaybackMs: 2500,
      bufferForPlaybackAfterRebufferMs: 5000,
      backBufferDurationMs: 30000,
    },
  },
  {
    id: 'aggressive',
    title: '4K 原盘极速预载',
    subtitle: '缓冲 60s~180s · 适合高码率 REMUX 与 HDR',
    minBufferSeconds: 60,
    maxBufferSeconds: 180,
    config: {
      minBufferMs: 60000,
      maxBufferMs: 180000,
      bufferForPlaybackMs: 3000,
      bufferForPlaybackAfterRebufferMs: 6000,
      backBufferDurationMs: 60000,
    },
  },
  {
    id: 'low_latency',
    title: '弱网秒开模式',
    subtitle: '缓冲 5s~20s · 快速切片/省流量/低延迟',
    minBufferSeconds: 5,
    maxBufferSeconds: 20,
    config: {
      minBufferMs: 5000,
      maxBufferMs: 20000,
      bufferForPlaybackMs: 1000,
      bufferForPlaybackAfterRebufferMs: 2000,
      backBufferDurationMs: 15000,
    },
  },
  {
    id: 'extreme',
    title: '极客大容量缓存',
    subtitle: '秒开起播 · 缓冲 120s~300s · 适合公网 Emby 与跨国 VPS',
    minBufferSeconds: 120,
    maxBufferSeconds: 300,
    config: {
      minBufferMs: 120000,
      maxBufferMs: 300000,
      bufferForPlaybackMs: 1500,
      bufferForPlaybackAfterRebufferMs: 3000,
      backBufferDurationMs: 120000,
    },
  },
];

const BUFFER_MODE_STORAGE_KEY = 'player_buffer_preset_mode';

export interface BufferSettingsStore {
  bufferMode: BufferPresetMode;
  setBufferMode: (mode: BufferPresetMode) => void;
  getBufferConfig: () => BufferConfig;
}

export const useBufferSettingsStore = create<BufferSettingsStore>((set, get) => {
  const stored = storageService.preferences.getString(BUFFER_MODE_STORAGE_KEY);
  const initialMode: BufferPresetMode =
    stored && BUFFER_PRESET_OPTIONS.some((o) => o.id === stored)
      ? (stored as BufferPresetMode)
      : 'balanced';

  return {
    bufferMode: initialMode,
    setBufferMode: (mode: BufferPresetMode) => {
      set({ bufferMode: mode });
      storageService.preferences.setString(BUFFER_MODE_STORAGE_KEY, mode);
    },
    getBufferConfig: () => {
      const current = get().bufferMode;
      const found = BUFFER_PRESET_OPTIONS.find((opt) => opt.id === current);
      return found ? found.config : BUFFER_PRESET_OPTIONS[0].config;
    },
  };
});
