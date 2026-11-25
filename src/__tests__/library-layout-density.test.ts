import {
  DEFAULT_LIBRARY_LAYOUT_SETTINGS,
  LibraryLayoutStorageService,
  useLibraryLayoutStore,
} from '../services/storage/library-layout-store';
import { storageService } from '../services/storage/storage-service';

describe('Library Layout Density & Badges Store', () => {
  beforeEach(() => {
    useLibraryLayoutStore.getState().resetLayoutSettings();
  });

  it('should initialize with default layout density and badge settings', () => {
    const state = useLibraryLayoutStore.getState();
    expect(state.posterColumns).toBe(DEFAULT_LIBRARY_LAYOUT_SETTINGS.posterColumns);
    expect(state.showResolutionBadge).toBe(DEFAULT_LIBRARY_LAYOUT_SETTINGS.showResolutionBadge);
    expect(state.showRatingBadge).toBe(DEFAULT_LIBRARY_LAYOUT_SETTINGS.showRatingBadge);
    expect(state.showYear).toBe(DEFAULT_LIBRARY_LAYOUT_SETTINGS.showYear);
  });

  it('should update posterColumns to 2, 3, or 4 and persist', () => {
    useLibraryLayoutStore.getState().setPosterColumns(2);
    expect(useLibraryLayoutStore.getState().posterColumns).toBe(2);
    expect(LibraryLayoutStorageService.getSettings().posterColumns).toBe(2);

    useLibraryLayoutStore.getState().setPosterColumns(4);
    expect(useLibraryLayoutStore.getState().posterColumns).toBe(4);
    expect(LibraryLayoutStorageService.getSettings().posterColumns).toBe(4);

    useLibraryLayoutStore.getState().setPosterColumns(3);
    expect(useLibraryLayoutStore.getState().posterColumns).toBe(3);
    expect(LibraryLayoutStorageService.getSettings().posterColumns).toBe(3);
  });

  it('should update showResolutionBadge toggle and persist', () => {
    useLibraryLayoutStore.getState().setShowResolutionBadge(false);
    expect(useLibraryLayoutStore.getState().showResolutionBadge).toBe(false);
    expect(LibraryLayoutStorageService.getSettings().showResolutionBadge).toBe(false);

    useLibraryLayoutStore.getState().setShowResolutionBadge(true);
    expect(useLibraryLayoutStore.getState().showResolutionBadge).toBe(true);
    expect(LibraryLayoutStorageService.getSettings().showResolutionBadge).toBe(true);
  });

  it('should update showRatingBadge toggle and persist', () => {
    useLibraryLayoutStore.getState().setShowRatingBadge(false);
    expect(useLibraryLayoutStore.getState().showRatingBadge).toBe(false);
    expect(LibraryLayoutStorageService.getSettings().showRatingBadge).toBe(false);

    useLibraryLayoutStore.getState().setShowRatingBadge(true);
    expect(useLibraryLayoutStore.getState().showRatingBadge).toBe(true);
    expect(LibraryLayoutStorageService.getSettings().showRatingBadge).toBe(true);
  });

  it('should update showYear toggle and persist', () => {
    useLibraryLayoutStore.getState().setShowYear(false);
    expect(useLibraryLayoutStore.getState().showYear).toBe(false);
    expect(LibraryLayoutStorageService.getSettings().showYear).toBe(false);

    useLibraryLayoutStore.getState().setShowYear(true);
    expect(useLibraryLayoutStore.getState().showYear).toBe(true);
    expect(LibraryLayoutStorageService.getSettings().showYear).toBe(true);
  });

  it('should reset all layout settings to defaults', () => {
    useLibraryLayoutStore.getState().setPosterColumns(4);
    useLibraryLayoutStore.getState().setShowResolutionBadge(false);
    useLibraryLayoutStore.getState().setShowRatingBadge(false);
    useLibraryLayoutStore.getState().setShowYear(false);

    expect(useLibraryLayoutStore.getState().posterColumns).toBe(4);

    useLibraryLayoutStore.getState().resetLayoutSettings();

    const state = useLibraryLayoutStore.getState();
    expect(state.posterColumns).toBe(3);
    expect(state.showResolutionBadge).toBe(true);
    expect(state.showRatingBadge).toBe(true);
    expect(state.showYear).toBe(true);

    const saved = LibraryLayoutStorageService.getSettings();
    expect(saved.posterColumns).toBe(3);
    expect(saved.showResolutionBadge).toBe(true);
  });

  it('should handle corrupted JSON in storage gracefully', () => {
    storageService.preferences.setString('library_layout_density_settings_v1', '{invalid_json}');
    const settings = LibraryLayoutStorageService.getSettings();
    expect(settings).toEqual(DEFAULT_LIBRARY_LAYOUT_SETTINGS);
  });
});
