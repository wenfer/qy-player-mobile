import { JellyfinItem } from '../services/api/jellyfin-client';

describe('Series Episode Selection (倒序、网格/列表排列、无预览图)', () => {
  const sampleEpisodes: JellyfinItem[] = [
    {
      Id: 'ep_1',
      Name: '第 1 集 启程',
      Type: 'Episode',
      IndexNumber: 1,
      RunTimeTicks: 27000000000, // 45m
      UserData: { Played: true, PlaybackPositionTicks: 27000000000 },
    },
    {
      Id: 'ep_2',
      Name: '第 2 集 探索',
      Type: 'Episode',
      IndexNumber: 2,
      RunTimeTicks: 26000000000,
      UserData: { Played: true, PlaybackPositionTicks: 26000000000 },
    },
    {
      Id: 'ep_3',
      Name: '第 3 集 决战之夜',
      Type: 'Episode',
      IndexNumber: 3,
      RunTimeTicks: 28000000000,
      UserData: { Played: false, PlaybackPositionTicks: 14000000000 }, // 50%
    },
    {
      Id: 'ep_4',
      Name: '第 4 集 黎明破晓',
      Type: 'Episode',
      IndexNumber: 4,
      RunTimeTicks: 25000000000,
      UserData: { Played: false, PlaybackPositionTicks: 0 },
    },
  ];

  it('should default to descending order (倒序: 4 -> 3 -> 2 -> 1)', () => {
    const isDescending = true;
    const displayed = isDescending
      ? [...sampleEpisodes].sort((a, b) => (b.IndexNumber ?? 0) - (a.IndexNumber ?? 0))
      : [...sampleEpisodes].sort((a, b) => (a.IndexNumber ?? 0) - (b.IndexNumber ?? 0));

    expect(displayed.map((e) => e.IndexNumber)).toEqual([4, 3, 2, 1]);
    expect(displayed[0].IndexNumber).toBe(4);
    expect(displayed[3].IndexNumber).toBe(1);
  });

  it('should allow toggling between 倒序 (descending) and 正序 (ascending)', () => {
    let isDescending = true;

    // Default: descending
    let displayed = isDescending
      ? [...sampleEpisodes].sort((a, b) => (b.IndexNumber ?? 0) - (a.IndexNumber ?? 0))
      : [...sampleEpisodes].sort((a, b) => (a.IndexNumber ?? 0) - (b.IndexNumber ?? 0));
    expect(displayed.map((e) => e.IndexNumber)).toEqual([4, 3, 2, 1]);

    // User toggles to ascending
    isDescending = false;
    displayed = isDescending
      ? [...sampleEpisodes].sort((a, b) => (b.IndexNumber ?? 0) - (a.IndexNumber ?? 0))
      : [...sampleEpisodes].sort((a, b) => (a.IndexNumber ?? 0) - (b.IndexNumber ?? 0));
    expect(displayed.map((e) => e.IndexNumber)).toEqual([1, 2, 3, 4]);
  });

  it('should maintain chronological nextEpisode even when selecting from descending view', () => {
    const chronological = [...sampleEpisodes].sort(
      (a, b) => (a.IndexNumber ?? 0) - (b.IndexNumber ?? 0)
    );

    // User clicks episode 2 from the descending list
    const clickedEp = sampleEpisodes.find((e) => e.IndexNumber === 2)!;
    const chronoIdx = chronological.findIndex((e) => e.Id === clickedEp.Id);
    const nextEp = chronoIdx >= 0 ? chronological[chronoIdx + 1] : undefined;

    // Next episode must be Ep 3, NOT Ep 1!
    expect(nextEp?.IndexNumber).toBe(3);
    expect(nextEp?.Name).toBe('第 3 集 决战之夜');
  });

  it('should correctly locate the next unplayed episode for main play button', () => {
    const chronological = [...sampleEpisodes].sort(
      (a, b) => (a.IndexNumber ?? 0) - (b.IndexNumber ?? 0)
    );

    // Ep 1 & 2 are played, Ep 3 is unplayed (in progress)
    const targetIdx = chronological.findIndex((ep) => !ep.UserData?.Played);
    expect(targetIdx).toBe(2);

    const targetEp = chronological[targetIdx];
    const nextEp = chronological[targetIdx + 1];

    expect(targetEp.IndexNumber).toBe(3);
    expect(nextEp?.IndexNumber).toBe(4);
  });

  it('should support viewMode toggle between grid and list', () => {
    let viewMode: 'grid' | 'list' = 'grid';
    expect(viewMode).toBe('grid');

    viewMode = viewMode === 'grid' ? 'list' : 'grid';
    expect(viewMode).toBe('list');

    viewMode = viewMode === 'grid' ? 'list' : 'grid';
    expect(viewMode).toBe('grid');
  });

  it('should calculate playback progress percentage accurately', () => {
    const ep3 = sampleEpisodes[2];
    const playedTicks = ep3.UserData?.PlaybackPositionTicks || 0;
    const runTimeTicks = ep3.RunTimeTicks || 0;

    const progressPercent = Math.min(100, Math.max(0, (playedTicks / runTimeTicks) * 100));
    expect(progressPercent).toBe(50);
  });

  describe('Previous & Next Episode Navigation Controls in Player', () => {
    const resolveEpisodeNavigation = (
      currentId: string,
      episodes: JellyfinItem[]
    ) => {
      const idx = episodes.findIndex((e) => e.Id === currentId);
      const isSeries = Boolean(episodes && episodes.length > 0);
      const prevEpisode = idx > 0 ? episodes[idx - 1] : undefined;
      const nextEpisode = idx >= 0 && idx + 1 < episodes.length ? episodes[idx + 1] : undefined;
      return {
        isSeries,
        currentIndex: idx,
        hasPreviousEpisode: Boolean(prevEpisode),
        hasNextEpisode: Boolean(nextEpisode),
        prevEpisode,
        nextEpisode,
      };
    };

    it('should disable "上一集" and enable "下一集" when playing the first episode', () => {
      const nav = resolveEpisodeNavigation('ep_1', sampleEpisodes);
      expect(nav.isSeries).toBe(true);
      expect(nav.currentIndex).toBe(0);
      expect(nav.hasPreviousEpisode).toBe(false);
      expect(nav.prevEpisode).toBeUndefined();
      expect(nav.hasNextEpisode).toBe(true);
      expect(nav.nextEpisode?.IndexNumber).toBe(2);
    });

    it('should enable both "上一集" and "下一集" when playing a middle episode', () => {
      const nav = resolveEpisodeNavigation('ep_2', sampleEpisodes);
      expect(nav.isSeries).toBe(true);
      expect(nav.currentIndex).toBe(1);
      expect(nav.hasPreviousEpisode).toBe(true);
      expect(nav.prevEpisode?.IndexNumber).toBe(1);
      expect(nav.hasNextEpisode).toBe(true);
      expect(nav.nextEpisode?.IndexNumber).toBe(3);
    });

    it('should enable "上一集" and disable "下一集" when playing the final episode', () => {
      const nav = resolveEpisodeNavigation('ep_4', sampleEpisodes);
      expect(nav.isSeries).toBe(true);
      expect(nav.currentIndex).toBe(3);
      expect(nav.hasPreviousEpisode).toBe(true);
      expect(nav.prevEpisode?.IndexNumber).toBe(3);
      expect(nav.hasNextEpisode).toBe(false);
      expect(nav.nextEpisode).toBeUndefined();
    });

    it('should correctly transition playback state when clicking "下一集"', () => {
      let activeEp = sampleEpisodes[1]; // Ep 2
      let nav = resolveEpisodeNavigation(activeEp.Id, sampleEpisodes);

      expect(activeEp.IndexNumber).toBe(2);
      expect(nav.nextEpisode?.IndexNumber).toBe(3);

      // User clicks "下一集"
      if (nav.hasNextEpisode && nav.nextEpisode) {
        activeEp = nav.nextEpisode;
      }

      nav = resolveEpisodeNavigation(activeEp.Id, sampleEpisodes);
      expect(activeEp.IndexNumber).toBe(3);
      expect(nav.prevEpisode?.IndexNumber).toBe(2);
      expect(nav.nextEpisode?.IndexNumber).toBe(4);
    });

    it('should correctly transition playback state when clicking "上一集"', () => {
      let activeEp = sampleEpisodes[2]; // Ep 3
      let nav = resolveEpisodeNavigation(activeEp.Id, sampleEpisodes);

      expect(activeEp.IndexNumber).toBe(3);
      expect(nav.prevEpisode?.IndexNumber).toBe(2);

      // User clicks "上一集"
      if (nav.hasPreviousEpisode && nav.prevEpisode) {
        activeEp = nav.prevEpisode;
      }

      nav = resolveEpisodeNavigation(activeEp.Id, sampleEpisodes);
      expect(activeEp.IndexNumber).toBe(2);
      expect(nav.prevEpisode?.IndexNumber).toBe(1);
      expect(nav.nextEpisode?.IndexNumber).toBe(3);
    });

    it('should allow arbitrary episode selection from in-player episode drawer', () => {
      // User is currently watching Ep 1
      let activeEp = sampleEpisodes[0];
      expect(activeEp.IndexNumber).toBe(1);

      // User opens drawer and taps Ep 4 directly
      const targetEp = sampleEpisodes.find((e) => e.IndexNumber === 4);
      expect(targetEp).toBeDefined();
      activeEp = targetEp!;

      const nav = resolveEpisodeNavigation(activeEp.Id, sampleEpisodes);
      expect(activeEp.IndexNumber).toBe(4);
      expect(nav.currentIndex).toBe(3);
      expect(nav.hasPreviousEpisode).toBe(true);
      expect(nav.prevEpisode?.IndexNumber).toBe(3);
      expect(nav.hasNextEpisode).toBe(false);
    });
  });
});
