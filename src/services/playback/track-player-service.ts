import TrackPlayer, { Event, State } from 'react-native-track-player';
import { useMusicStore } from '../../stores/music-player-store';

let wasPlayingBeforeDuck = false;

export async function playbackService(): Promise<void> {
  TrackPlayer.addEventListener(Event.RemotePlay, () => {
    TrackPlayer.play();
  });

  TrackPlayer.addEventListener(Event.RemotePause, () => {
    TrackPlayer.pause();
  });

  TrackPlayer.addEventListener(Event.RemoteNext, () => {
    const store = useMusicStore.getState();
    if (store.playlist.length > 0) {
      void store.next().catch(() => {});
    } else {
      TrackPlayer.skipToNext();
    }
  });

  TrackPlayer.addEventListener(Event.RemotePrevious, () => {
    const store = useMusicStore.getState();
    if (store.playlist.length > 0) {
      void store.previous().catch(() => {});
    } else {
      TrackPlayer.skipToPrevious();
    }
  });

  TrackPlayer.addEventListener(Event.RemoteSeek, (event) => {
    TrackPlayer.seekTo(event.position);
  });

  TrackPlayer.addEventListener(Event.RemoteStop, () => {
    TrackPlayer.stop();
  });

  // AC-AUDIO-02: 耳机拔出 / 电话接入自动暂停
  TrackPlayer.addEventListener(Event.RemoteDuck, async (event) => {
    if (event.permanent) {
      wasPlayingBeforeDuck = false;
      await TrackPlayer.stop();
    } else if (event.paused) {
      try {
        const playbackState = await TrackPlayer.getPlaybackState();
        wasPlayingBeforeDuck = playbackState.state === State.Playing;
      } catch {
        wasPlayingBeforeDuck = false;
      }
      await TrackPlayer.pause();
    } else if (wasPlayingBeforeDuck) {
      wasPlayingBeforeDuck = false;
      await TrackPlayer.play();
    }
  });
}
