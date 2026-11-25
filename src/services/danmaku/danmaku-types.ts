export type DanmakuMode = 'scroll' | 'top' | 'bottom';

export interface DanmakuComment {
  id: string;
  time: number; // in seconds
  text: string;
  color: string; // e.g. '#FFFFFF'
  mode: DanmakuMode;
  size?: number;
}

export type DanmakuDisplayArea = '1/4' | '1/2' | '3/4' | 'full';

export interface DanmakuSettings {
  enabled: boolean;
  opacity: number; // 0.2 to 1.0 (default 0.85)
  fontSize: number; // 12 to 20 (default 15)
  speed: number; // seconds to cross screen (default 6)
  displayArea: DanmakuDisplayArea; // default '1/2'
  blockTopBottom: boolean; // default false
  timeOffset: number; // in seconds (-30 to +30, default 0)
}
