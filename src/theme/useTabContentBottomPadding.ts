import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useMusicStore } from '../stores/music-player-store';

/**
 * Computes bottom scroll padding for main tab screens so content clears both
 * the floating tab bar and MiniPlayer when a music track is active.
 */
export function useTabContentBottomPadding(basePadding = 110): number {
  const insets = useSafeAreaInsets();
  const hasMiniPlayer = useMusicStore((s) => Boolean(s.currentTrack));
  const bottomInset = insets?.bottom ?? 0;
  return Math.max(basePadding, bottomInset + 84 + (hasMiniPlayer ? 76 : 0));
}
