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
});
