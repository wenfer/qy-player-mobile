import { create } from 'zustand';
import { storageService } from './storage-service';
import { VideoFilterMode } from '../playback/video-filter-helper';

const VIDEO_FILTER_KEY = 'video_filter_preference';

export interface VideoFilterStore {
  activeFilter: VideoFilterMode;
  setFilterMode: (mode: VideoFilterMode) => void;
}

export const useVideoFilterStore = create<VideoFilterStore>((set) => {
  const initialFilter =
    (storageService.preferences.getString(VIDEO_FILTER_KEY) as VideoFilterMode) ||
    'normal';

  return {
    activeFilter: initialFilter,
    setFilterMode: (mode: VideoFilterMode) => {
      set({ activeFilter: mode });
      storageService.preferences.setString(VIDEO_FILTER_KEY, mode);
    },
  };
});
