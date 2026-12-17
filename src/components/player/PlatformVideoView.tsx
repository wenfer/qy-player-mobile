import React, { forwardRef, useImperativeHandle, useMemo, useRef } from 'react';
import { Platform, View } from 'react-native';
import type { OnBufferData, ReactVideoProps, VideoRef } from 'react-native-video';
import {
  isQyMpvPlayerAvailable,
  QyMpvPlayerView,
  QyMpvPlayerViewRef,
} from '../../../modules/qy-mpv-player';
import {
  buildMpvSourcePayload,
  resolveVideoEngine,
} from '../../services/playback/mpv-config-helper';

type RNVSelectedTrackType = NonNullable<ReactVideoProps['selectedAudioTrack']>['type'];

export const SelectedTrackType = {
  SYSTEM: 'system' as RNVSelectedTrackType,
  DISABLED: 'disabled' as RNVSelectedTrackType,
  TITLE: 'title' as RNVSelectedTrackType,
  LANGUAGE: 'language' as RNVSelectedTrackType,
  INDEX: 'index' as RNVSelectedTrackType,
};

export interface PlatformVideoRef {
  seek: (time: number, tolerance?: number) => void;
  enterPictureInPicture: () => void;
}

export type PlatformBufferData = OnBufferData & {
  bufferingPercent?: number;
};

export interface PlatformVideoViewProps extends Omit<ReactVideoProps, 'onBuffer'> {
  subtitleDelay?: number;
  mirrored?: boolean;
  onBuffer?: (e: PlatformBufferData) => void;
}

type RNVideoComponent = React.ForwardRefExoticComponent<
  ReactVideoProps & React.RefAttributes<VideoRef>
>;

let cachedRNVideo: RNVideoComponent | null | undefined;

function getRNVideoComponent(): RNVideoComponent | null {
  if (cachedRNVideo !== undefined) {
    return cachedRNVideo;
  }
  try {
    // Lazy-load react-native-video only on iOS so Android never evaluates requireNativeComponent('RCTVideo').
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('react-native-video') as { default?: RNVideoComponent };
    cachedRNVideo = mod.default ?? null;
  } catch {
    cachedRNVideo = null;
  }
  return cachedRNVideo;
}

export const PlatformVideoView = forwardRef<PlatformVideoRef, PlatformVideoViewProps>(
  (props, ref) => {
    const engine = resolveVideoEngine(Platform.OS, isQyMpvPlayerAvailable());
    const mpvRef = useRef<QyMpvPlayerViewRef | null>(null);
    const rnVideoRef = useRef<VideoRef | null>(null);

    const {
      source,
      subtitleDelay,
      mirrored,
      useTextureView,
      style,
      ...rest
    } = props;

    useImperativeHandle(
      ref,
      () => ({
        seek: (time: number, tolerance?: number) => {
          if (engine === 'mpv') {
            mpvRef.current?.seek(time);
          } else {
            rnVideoRef.current?.seek(time, tolerance);
          }
        },
        enterPictureInPicture: () => {
          if (engine === 'mpv') {
            mpvRef.current?.enterPictureInPicture();
          } else {
            rnVideoRef.current?.enterPictureInPicture();
          }
        },
      }),
      [engine]
    );

    const mpvSource = useMemo(() => buildMpvSourcePayload(source), [source]);

    if (engine === 'mpv') {
      return (
        <QyMpvPlayerView
          ref={mpvRef}
          source={mpvSource}
          style={style}
          paused={rest.paused}
          rate={rest.rate}
          volume={rest.volume}
          repeat={rest.repeat}
          resizeMode={rest.resizeMode}
          mirrored={mirrored}
          selectedAudioTrack={rest.selectedAudioTrack}
          selectedTextTrack={rest.selectedTextTrack}
          subtitleDelay={subtitleDelay}
          subtitleStyle={rest.subtitleStyle}
          progressUpdateInterval={rest.progressUpdateInterval}
          useTextureView={useTextureView}
          enterPictureInPictureOnLeave={rest.enterPictureInPictureOnLeave}
          onLoad={rest.onLoad}
          onProgress={rest.onProgress}
          onSeek={rest.onSeek}
          onBuffer={rest.onBuffer}
          onBandwidthUpdate={rest.onBandwidthUpdate}
          onTextTracks={rest.onTextTracks}
          onEnd={rest.onEnd}
          onError={rest.onError}
          onPictureInPictureStatusChanged={rest.onPictureInPictureStatusChanged}
          onAudioBecomingNoisy={rest.onAudioBecomingNoisy}
          onAudioFocusChanged={rest.onAudioFocusChanged}
        />
      );
    }

    if (engine === 'avplayer') {
      const RNVideo = getRNVideoComponent();
      if (RNVideo) {
        const fallbackStyle = mirrored ? [style, { transform: [{ scaleX: -1 }] }] : style;
        return (
          <RNVideo
            ref={rnVideoRef}
            source={source}
            style={fallbackStyle}
            {...rest}
          />
        );
      }
    }

    return <View style={style} />;
  }
);

PlatformVideoView.displayName = 'PlatformVideoView';
