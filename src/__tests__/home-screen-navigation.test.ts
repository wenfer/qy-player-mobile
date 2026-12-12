import { JellyfinLibrary } from '../services/api/jellyfin-client';
import { resolveLibraryOpenTarget } from '../core/utils/media-navigation-helpers';

describe('Home Screen & Media Library Navigation Handling', () => {
  it('should correctly handle "查看全部" button navigation to LibrariesTab', () => {
    const target = resolveLibraryOpenTarget();
    expect(target.targetTab).toBe('LibrariesTab');
    expect(target.librariesMode).toBe('server');
    expect(target.selectedLibraryId).toBeNull();
  });

  it('should correctly navigate to LibrariesTab with selected library ID when library card is clicked', () => {
    const movieLib: JellyfinLibrary = {
      Id: 'lib_movies_101',
      Name: '电影片库',
      CollectionType: 'movies',
    };

    const target = resolveLibraryOpenTarget(movieLib);
    expect(target.targetTab).toBe('LibrariesTab');
    expect(target.librariesMode).toBe('server');
    expect(target.selectedLibraryId).toBe('lib_movies_101');
  });

  it('should route music library cards directly to MusicTab', () => {
    const musicLib: JellyfinLibrary = {
      Id: 'lib_music_202',
      Name: '无损音乐',
      CollectionType: 'music',
    };

    const target = resolveLibraryOpenTarget(musicLib);
    expect(target.targetTab).toBe('MusicTab');
    expect(target.librariesMode).toBeUndefined();
    expect(target.selectedLibraryId).toBeNull();
  });

  it('should route audio collectionType cards directly to MusicTab', () => {
    const audioLib: JellyfinLibrary = {
      Id: 'lib_audio_303',
      Name: '有声读物',
      CollectionType: 'Audio',
    };

    const target = resolveLibraryOpenTarget(audioLib);
    expect(target.targetTab).toBe('MusicTab');
    expect(target.selectedLibraryId).toBeNull();
  });
});
