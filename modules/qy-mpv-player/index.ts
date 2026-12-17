import React, { forwardRef, useImperativeHandle, useRef } from 'react';
import { Platform, View, type ViewProps } from 'react-native';
import type {
  OnAudioFocusChangedData,
  OnBandwidthUpdateData,
  OnBufferData,
  OnLoadData,
  OnPictureInPictureStatusChangedData,
  OnProgressData,
  OnSeekData,
  OnTextTracksData,
  OnVideoErrorData,
  SelectedTrack,
  SubtitleStyle,
} from 'react-native-video';

export type QyMpvBufferData = OnBufferData & {
  bufferingPercent?: number;
};

export interface QyMpvSourcePayload {
  uri: string;
  headers?: Record<string, string>;
  startPosition?: number;
  cacheConfig?: {
    cacheSecs: number;
    demuxerMaxBytes: number;
    demuxerMaxBackBytes: number;
    demuxerReadaheadSecs: number;
  };
}

export interface QyMpvPlayerViewRef {
  seek: (timeSeconds: number) => void;
  enterPictureInPicture: () => void;
}

export interface QyMpvPlayerViewProps extends ViewProps {
  source?: QyMpvSourcePayload;
  paused?: boolean;
  rate?: number;
  volume?: number;
  repeat?: boolean;
  resizeMode?: 'contain' | 'cover' | 'stretch' | string;
  mirrored?: boolean;
  selectedAudioTrack?: SelectedTrack;
  selectedTextTrack?: SelectedTrack;
  subtitleDelay?: number;
  subtitleStyle?: SubtitleStyle;
  progressUpdateInterval?: number;
  useTextureView?: boolean;
  enterPictureInPictureOnLeave?: boolean;
  onLoad?: (data: OnLoadData) => void;
  onProgress?: (data: OnProgressData) => void;
  onSeek?: (data: OnSeekData) => void;
  onBuffer?: (data: QyMpvBufferData) => void;
  onBandwidthUpdate?: (data: OnBandwidthUpdateData) => void;
  onTextTracks?: (data: OnTextTracksData) => void;
  onEnd?: () => void;
  onError?: (data: OnVideoErrorData) => void;
  onPictureInPictureStatusChanged?: (data: OnPictureInPictureStatusChangedData) => void;
  onAudioBecomingNoisy?: () => void;
  onAudioFocusChanged?: (data: OnAudioFocusChangedData) => void;
}

interface NativeEventWrapper<T> {
  nativeEvent: T;
}

interface NativeQyMpvViewMethods {
  seek?: (timeSeconds: number) => Promise<void> | void;
  enterPictureInPicture?: () => Promise<void> | void;
}

type NativeQyMpvViewComponent = React.ComponentType<
  Omit<
    QyMpvPlayerViewProps,
    | 'onLoad'
    | 'onProgress'
    | 'onSeek'
    | 'onBuffer'
    | 'onBandwidthUpdate'
    | 'onTextTracks'
    | 'onEnd'
    | 'onError'
    | 'onPictureInPictureStatusChanged'
    | 'onAudioBecomingNoisy'
    | 'onAudioFocusChanged'
  > & {
    ref?: React.Ref<NativeQyMpvViewMethods>;
    onLoad?: (e: NativeEventWrapper<OnLoadData>) => void;
    onProgress?: (e: NativeEventWrapper<OnProgressData>) => void;
    onSeek?: (e: NativeEventWrapper<OnSeekData>) => void;
    onBuffer?: (e: NativeEventWrapper<QyMpvBufferData>) => void;
    onBandwidthUpdate?: (e: NativeEventWrapper<OnBandwidthUpdateData>) => void;
    onTextTracks?: (e: NativeEventWrapper<OnTextTracksData>) => void;
    onEnd?: () => void;
    onError?: (e: NativeEventWrapper<OnVideoErrorData>) => void;
    onPictureInPictureStatusChanged?: (
      e: NativeEventWrapper<OnPictureInPictureStatusChangedData>
    ) => void;
    onAudioBecomingNoisy?: () => void;
    onAudioFocusChanged?: (e: NativeEventWrapper<OnAudioFocusChangedData>) => void;
  }
>;

interface QyMpvNativeModule {
  isAvailable?: boolean;
}

let cachedModule: QyMpvNativeModule | null | undefined;
let cachedNativeView: NativeQyMpvViewComponent | null | undefined;

function getMpvNativeModule(): QyMpvNativeModule | null {
  if (Platform.OS !== 'android') {
    return null;
  }
  if (cachedModule !== undefined) {
    return cachedModule;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const core = require('expo-modules-core') as {
      requireOptionalNativeModule?: <T>(name: string) => T | null;
    };
    cachedModule = core.requireOptionalNativeModule?.<QyMpvNativeModule>('QyMpvPlayer') ?? null;
  } catch {
    cachedModule = null;
  }
  return cachedModule;
}

function getNativeMpvView(): NativeQyMpvViewComponent | null {
  if (!isQyMpvPlayerAvailable()) {
    return null;
  }
  if (cachedNativeView !== undefined) {
    return cachedNativeView;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const expo = require('expo') as {
      requireNativeView?: <P>(name: string) => React.ComponentType<P>;
    };
    cachedNativeView = expo.requireNativeView?.('QyMpvPlayer') as NativeQyMpvViewComponent | null;
  } catch {
    cachedNativeView = null;
  }
  return cachedNativeView;
}

export function isQyMpvPlayerAvailable(): boolean {
  if (Platform.OS !== 'android') {
    return false;
  }
  const mod = getMpvNativeModule();
  return Boolean(mod && mod.isAvailable !== false);
}

export const QyMpvPlayerView = forwardRef<QyMpvPlayerViewRef, QyMpvPlayerViewProps>(
  (
    {
      onLoad,
      onProgress,
      onSeek,
      onBuffer,
      onBandwidthUpdate,
      onTextTracks,
      onEnd,
      onError,
      onPictureInPictureStatusChanged,
      onAudioBecomingNoisy,
      onAudioFocusChanged,
      ...rest
    },
    ref
  ) => {
    const nativeRef = useRef<NativeQyMpvViewMethods | null>(null);

    useImperativeHandle(
      ref,
      () => ({
        seek: (timeSeconds: number) => {
          void nativeRef.current?.seek?.(timeSeconds);
        },
        enterPictureInPicture: () => {
          void nativeRef.current?.enterPictureInPicture?.();
        },
      }),
      []
    );

    const NativeView = getNativeMpvView();
    if (!NativeView) {
      return React.createElement(View, { style: rest.style });
    }

    return React.createElement(NativeView, {
      ...rest,
      ref: nativeRef,
      onLoad: onLoad ? (e) => onLoad(e.nativeEvent) : undefined,
      onProgress: onProgress ? (e) => onProgress(e.nativeEvent) : undefined,
      onSeek: onSeek ? (e) => onSeek(e.nativeEvent) : undefined,
      onBuffer: onBuffer ? (e) => onBuffer(e.nativeEvent) : undefined,
      onBandwidthUpdate: onBandwidthUpdate
        ? (e) => onBandwidthUpdate(e.nativeEvent)
        : undefined,
      onTextTracks: onTextTracks ? (e) => onTextTracks(e.nativeEvent) : undefined,
      onEnd,
      onError: onError ? (e) => onError(e.nativeEvent) : undefined,
      onPictureInPictureStatusChanged: onPictureInPictureStatusChanged
        ? (e) => onPictureInPictureStatusChanged(e.nativeEvent)
        : undefined,
      onAudioBecomingNoisy,
      onAudioFocusChanged: onAudioFocusChanged
        ? (e) => onAudioFocusChanged(e.nativeEvent)
        : undefined,
    });
  }
);

QyMpvPlayerView.displayName = 'QyMpvPlayerView';
