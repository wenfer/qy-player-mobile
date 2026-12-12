export const Capability = {
  Play: 0,
  Pause: 3,
  Stop: 4,
  SeekTo: 5,
  SkipToNext: 7,
  SkipToPrevious: 8,
};

export const AppKilledPlaybackBehavior = {
  ContinuePlayback: 'continue-playback',
};

export const RepeatMode = {
  Off: 0,
  Track: 1,
  Queue: 2,
};

export const State = {
  None: 'none',
  Ready: 'ready',
  Playing: 'playing',
  Paused: 'paused',
  Stopped: 'stopped',
  Buffering: 'buffering',
  Loading: 'loading',
};

export const Event = {
  PlaybackActiveTrackChanged: 'playback-active-track-changed',
  PlaybackState: 'playback-state',
  PlaybackProgressUpdated: 'playback-progress-updated',
  PlaybackQueueEnded: 'playback-queue-ended',
  RemotePlay: 'remote-play',
  RemotePause: 'remote-pause',
  RemoteNext: 'remote-next',
  RemotePrevious: 'remote-previous',
  RemoteSeek: 'remote-seek',
  RemoteStop: 'remote-stop',
  RemoteDuck: 'remote-duck',
};

const TrackPlayer = {
  setupPlayer: jest.fn(async () => undefined),
  updateOptions: jest.fn(async () => undefined),
  reset: jest.fn(async () => undefined),
  add: jest.fn(async () => undefined),
  skip: jest.fn(async () => undefined),
  play: jest.fn(async () => undefined),
  pause: jest.fn(async () => undefined),
  stop: jest.fn(async () => undefined),
  skipToNext: jest.fn(async () => undefined),
  skipToPrevious: jest.fn(async () => undefined),
  seekTo: jest.fn(async () => undefined),
  setRepeatMode: jest.fn(async () => undefined),
  getPlaybackState: jest.fn(async () => ({ state: 'playing' })),
  getProgress: jest.fn(async () => ({ position: 0, duration: 0 })),
  addEventListener: jest.fn(() => ({ remove: jest.fn() })),
  registerPlaybackService: jest.fn(),
};

export default TrackPlayer;
