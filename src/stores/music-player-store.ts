import { create } from 'zustand';
import TrackPlayer, { RepeatMode, State, Event } from 'react-native-track-player';
import { clientManager } from '../services/api/client-manager';
import { audioPlayerService } from '../services/playback/audio-player-service';
import { findCurrentLine, ParsedLrc } from '../core/lrc/lrc-parser';
import { MusicTrackItem } from '../services/music-source/types';
import { useMusicSourceStore } from '../services/music-source/music-source-store';
import { resolveLxTrackStreamUrlDetailed } from '../services/music-source/lx-music-source';
import { useLocalMusicStore } from '../services/music-source/local-music-store';
import { guardProFeature, useLicenseStore } from '../stores/license-store';

export interface MusicPlayerState {
  currentTrack: MusicTrackItem | null;
  playlist: MusicTrackItem[];
  currentIndex: number;
  isPlaying: boolean;
  isBuffering: boolean;
  currentTime: number;
  duration: number;
  repeatMode: RepeatMode;
  isShuffle: boolean;
  lyrics: ParsedLrc | null;
  currentLyricIndex: number;
  isPlayerModalVisible: boolean;
  isListenersAttached: boolean;

  // Actions
  playSong: (song: MusicTrackItem, playlist?: MusicTrackItem[]) => Promise<void>;
  playAll: (songs: MusicTrackItem[], startIndex?: number, shuffle?: boolean) => Promise<void>;
  togglePlay: () => Promise<void>;
  next: () => Promise<void>;
  previous: () => Promise<void>;
  seekTo: (seconds: number) => Promise<void>;
  toggleRepeatMode: () => Promise<void>;
  toggleShuffle: () => void;
  openPlayerModal: () => void;
  closePlayerModal: () => void;
  seekToLyric: (index: number) => Promise<void>;
  setupListeners: () => void;
  updateProgress: (currentTime: number, duration: number) => void;
}

let isAutoAdvancing = false;

export const useMusicStore = create<MusicPlayerState>((set, get) => ({
  currentTrack: null,
  playlist: [],
  currentIndex: -1,
  isPlaying: false,
  isBuffering: false,
  currentTime: 0,
  duration: 0,
  repeatMode: RepeatMode.Off,
  isShuffle: false,
  lyrics: null,
  currentLyricIndex: -1,
  isPlayerModalVisible: false,
  isListenersAttached: false,

  setupListeners: () => {
    if (get().isListenersAttached) return;

    TrackPlayer.addEventListener(Event.PlaybackActiveTrackChanged, async (event) => {
      const { playlist } = get();
      if (event.track) {
        const found = playlist.find((p) => p.Id === event.track?.id);
        if (found) {
          const client = clientManager.getActiveClient();
          const lyrics = await audioPlayerService.fetchLyrics(found, client);
          set({
            currentTrack: found,
            currentIndex: playlist.indexOf(found),
            lyrics,
            currentLyricIndex: -1,
          });
        }
      }
    });

    TrackPlayer.addEventListener(Event.PlaybackState, (event) => {
      const isPlaying = event.state === State.Playing;
      const isBuffering =
        event.state === State.Buffering || event.state === State.Loading;
      set({ isPlaying, isBuffering });
    });

    TrackPlayer.addEventListener(Event.PlaybackProgressUpdated, (event) => {
      const { lyrics, currentLyricIndex } = get();
      const pos = event.position;
      const dur = event.duration;

      let nextLyricIdx = currentLyricIndex;
      if (lyrics && lyrics.lines.length > 0) {
        nextLyricIdx = findCurrentLine(lyrics.lines, pos);
      }

      set({
        currentTime: pos,
        duration: dur,
        currentLyricIndex: nextLyricIdx,
      });
    });

    TrackPlayer.addEventListener(Event.PlaybackQueueEnded, async () => {
      const { playlist, currentIndex, repeatMode, isShuffle } = get();
      if (playlist.length === 0 || repeatMode === RepeatMode.Track || isAutoAdvancing) {
        return;
      }
      const hasMoreTracks =
        isShuffle || repeatMode === RepeatMode.Queue || currentIndex + 1 < playlist.length;
      if (!hasMoreTracks) {
        return;
      }
      isAutoAdvancing = true;
      try {
        await get().next();
      } catch {
        // Ignore auto-advance failures in background
      } finally {
        isAutoAdvancing = false;
      }
    });

    set({ isListenersAttached: true });
  },

  playSong: async (song: MusicTrackItem, playlist?: MusicTrackItem[]) => {
    const client = clientManager.getActiveClient();
    let resolvedSong: MusicTrackItem = song;

    let resolveReason: string | undefined;
    const cachedLocalUri = await useLocalMusicStore.getState().getUsableLocalUri(song.Id);
    if (cachedLocalUri) {
      resolvedSong = {
        ...song,
        ExternalAudioStreamUrl: cachedLocalUri,
        LocalAudioUri: cachedLocalUri,
        ExternalLazyResolve: false,
      };
    } else if (
      song.ExternalSourceType === 'lx' &&
      song.ExternalLazyResolve &&
      song.ExternalSourceId
    ) {
      if (!useLicenseStore.getState().hasFeature('lx-music-source')) {
        guardProFeature('lx-music-source');
        return;
      }
      const lxCfg = useMusicSourceStore
        .getState()
        .sources.find((s) => s.id === song.ExternalSourceId && s.type === 'lx');
      if (lxCfg && lxCfg.type === 'lx') {
        const resolved = await resolveLxTrackStreamUrlDetailed(lxCfg, song);
        if (resolved.url) {
          resolvedSong = {
            ...song,
            ExternalAudioStreamUrl: resolved.url,
            ExternalHeaders: resolved.headers || song.ExternalHeaders,
            ExternalLazyResolve: false,
          };
        } else {
          resolveReason = resolved.reason;
        }
      }
    }

    if (resolvedSong.ExternalSourceType && !resolvedSong.ExternalAudioStreamUrl) {
      const detail = resolveReason ? `（${resolveReason}）` : '，请检查音乐源配置或网络状态';
      throw new Error(`无法解析该曲目的播放地址${detail}`);
    }

    if (!client && !resolvedSong.ExternalAudioStreamUrl) return;

    const list = (playlist && playlist.length > 0 ? playlist : [resolvedSong]).map((item) =>
      item.Id === resolvedSong.Id ? resolvedSong : item
    );
    const index = list.findIndex((s) => s.Id === resolvedSong.Id);
    const effectiveIndex = index >= 0 ? index : 0;

    get().setupListeners();

    set({
      currentTrack: resolvedSong,
      playlist: list,
      currentIndex: effectiveIndex,
      isPlaying: true,
      currentTime: 0,
      duration: (resolvedSong.RunTimeTicks || 0) / 10000000,
      lyrics: null,
      currentLyricIndex: -1,
    });

    try {
      await audioPlayerService.playTrack(resolvedSong, list, client);
    } catch (err) {
      set({ isPlaying: false, isBuffering: false });
      throw err;
    }

    const builtTrack = audioPlayerService.buildTrack(resolvedSong, client);
    const playedStreamUrl = typeof builtTrack.url === 'string' ? builtTrack.url : '';
    if (playedStreamUrl) {
      void useLocalMusicStore
        .getState()
        .recordAndCacheTrack(
          resolvedSong,
          playedStreamUrl,
          builtTrack.headers as Record<string, string> | undefined
        )
        .catch(() => {});
    }

    // Fetch lyrics async
    const lyrics = await audioPlayerService.fetchLyrics(resolvedSong, client);
    set({ lyrics });
  },

  playAll: async (songs: MusicTrackItem[], startIndex = 0, shuffle = false) => {
    if (songs.length === 0) return;
    let list = [...songs];

    if (shuffle) {
      // Fisher-Yates shuffle
      for (let i = list.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [list[i], list[j]] = [list[j], list[i]];
      }
    }

    const firstSong = list[startIndex] || list[0];
    await get().playSong(firstSong, list);
    set({ isShuffle: shuffle });
  },

  togglePlay: async () => {
    const { isPlaying } = get();
    if (isPlaying) {
      await audioPlayerService.pause();
      set({ isPlaying: false });
    } else {
      await audioPlayerService.resume();
      set({ isPlaying: true });
    }
  },

  next: async () => {
    const { playlist, currentIndex, isShuffle } = get();
    if (playlist.length === 0) return;

    let nextIndex = currentIndex + 1;
    if (isShuffle) {
      nextIndex = Math.floor(Math.random() * playlist.length);
    } else if (nextIndex >= playlist.length) {
      nextIndex = 0;
    }

    const nextSong = playlist[nextIndex];
    if (nextSong) {
      await get().playSong(nextSong, playlist);
    }
  },

  previous: async () => {
    const { playlist, currentIndex, currentTime } = get();
    if (playlist.length === 0) return;

    // If played more than 3 seconds, replay current song from beginning
    if (currentTime > 3) {
      await audioPlayerService.seekTo(0);
      set({ currentTime: 0 });
      return;
    }

    let prevIndex = currentIndex - 1;
    if (prevIndex < 0) {
      prevIndex = playlist.length - 1;
    }

    const prevSong = playlist[prevIndex];
    if (prevSong) {
      await get().playSong(prevSong, playlist);
    }
  },

  seekTo: async (seconds: number) => {
    const { lyrics } = get();
    await audioPlayerService.seekTo(seconds);
    const nextLyricIdx =
      lyrics && lyrics.lines.length > 0
        ? findCurrentLine(lyrics.lines, seconds)
        : -1;

    set({
      currentTime: seconds,
      currentLyricIndex: nextLyricIdx,
    });
  },

  toggleRepeatMode: async () => {
    const { repeatMode } = get();
    let nextMode = RepeatMode.Off;
    if (repeatMode === RepeatMode.Off) {
      nextMode = RepeatMode.Queue;
    } else if (repeatMode === RepeatMode.Queue) {
      nextMode = RepeatMode.Track;
    } else {
      nextMode = RepeatMode.Off;
    }

    await audioPlayerService.setRepeatMode(nextMode);
    set({ repeatMode: nextMode });
  },

  toggleShuffle: () => {
    set((state) => ({ isShuffle: !state.isShuffle }));
  },

  openPlayerModal: () => {
    set({ isPlayerModalVisible: true });
  },

  closePlayerModal: () => {
    set({ isPlayerModalVisible: false });
  },

  seekToLyric: async (index: number) => {
    const { lyrics } = get();
    if (lyrics && lyrics.lines[index]) {
      const targetTime = lyrics.lines[index].time;
      await get().seekTo(targetTime);
    }
  },

  updateProgress: (currentTime: number, duration: number) => {
    const { lyrics, currentLyricIndex } = get();
    let nextLyricIdx = currentLyricIndex;
    if (lyrics && lyrics.lines.length > 0) {
      nextLyricIdx = findCurrentLine(lyrics.lines, currentTime);
    }
    set({ currentTime, duration, currentLyricIndex: nextLyricIdx });
  },
}));
