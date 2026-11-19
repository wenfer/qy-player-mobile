import 'react-native-gesture-handler';
import { registerRootComponent } from 'expo';
import TrackPlayer from 'react-native-track-player';
import App from './App';
import { playbackService } from './src/services/playback/track-player-service';

registerRootComponent(App);

try {
  TrackPlayer.registerPlaybackService(() => playbackService);
} catch (error) {
  // Graceful fallback to avoid startup crash if background service fails registration
  console.warn('TrackPlayer playback service registration failed:', error);
}
