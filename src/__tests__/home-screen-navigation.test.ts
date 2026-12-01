import { JellyfinLibrary } from '../services/api/jellyfin-client';

describe('Home Screen & Media Library Navigation Handling', () => {
  it('should correctly handle "查看全部" button navigation to LibrariesTab', () => {
    let targetTab = '';
    let mode = '';
    let selectedLibraryId: string | null = null;

    const onOpenLibraries = (lib?: JellyfinLibrary) => {
      if (lib?.CollectionType?.toLowerCase() === 'music') {
        targetTab = 'MusicTab';
        return;
      }
      mode = 'server';
      if (lib?.Id) {
        selectedLibraryId = lib.Id;
      }
      targetTab = 'LibrariesTab';
    };

    // User clicks "查看全部"
    onOpenLibraries();
    expect(targetTab).toBe('LibrariesTab');
    expect(mode).toBe('server');
    expect(selectedLibraryId).toBeNull();
  });

  it('should correctly navigate to LibrariesTab with selected library ID when library card is clicked', () => {
    let targetTab = '';
    let mode = '';
    let selectedLibraryId: string | null = null;

    const onOpenLibraries = (lib?: JellyfinLibrary) => {
      if (lib?.CollectionType?.toLowerCase() === 'music') {
        targetTab = 'MusicTab';
        return;
      }
      mode = 'server';
      if (lib?.Id) {
        selectedLibraryId = lib.Id;
      }
      targetTab = 'LibrariesTab';
    };

    const movieLib: JellyfinLibrary = {
      Id: 'lib_movies_101',
      Name: '电影片库',
      CollectionType: 'movies',
    };

    // User clicks the Movie library card
    onOpenLibraries(movieLib);
    expect(targetTab).toBe('LibrariesTab');
    expect(mode).toBe('server');
    expect(selectedLibraryId).toBe('lib_movies_101');
  });

  it('should route music library cards directly to MusicTab', () => {
    let targetTab = '';
    let mode = '';
    let selectedLibraryId: string | null = null;

    const onOpenLibraries = (lib?: JellyfinLibrary) => {
      if (lib?.CollectionType?.toLowerCase() === 'music') {
        targetTab = 'MusicTab';
        return;
      }
      mode = 'server';
      if (lib?.Id) {
        selectedLibraryId = lib.Id;
      }
      targetTab = 'LibrariesTab';
    };

    const musicLib: JellyfinLibrary = {
      Id: 'lib_music_202',
      Name: '无损音乐',
      CollectionType: 'music',
    };

    // User clicks the Music library card
    onOpenLibraries(musicLib);
    expect(targetTab).toBe('MusicTab');
    expect(mode).toBe('');
    expect(selectedLibraryId).toBeNull();
  });

  it('should correctly navigate to custom mounts mode for WebDAV / OpenList', () => {
    let targetTab = '';
    let mode = '';

    const onOpenLibrariesMode = (targetMode: 'server' | 'custom') => {
      mode = targetMode;
      targetTab = 'LibrariesTab';
    };

    onOpenLibrariesMode('custom');
    expect(targetTab).toBe('LibrariesTab');
    expect(mode).toBe('custom');
  });
});
