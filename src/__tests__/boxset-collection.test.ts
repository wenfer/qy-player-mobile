import { JellyfinItem } from '../services/api/jellyfin-client';
import {
  sortBoxSetItems,
  resolveNextCollectionItem,
} from '../core/utils/media-navigation-helpers';

describe('BoxSet / Film Collection Resolution', () => {
  const mockCollectionFilms: JellyfinItem[] = [
    {
      Id: 'film_3',
      Name: '阿凡达：火与烬',
      Type: 'Movie',
      ProductionYear: 2025,
      RunTimeTicks: 114000000000,
    },
    {
      Id: 'film_1',
      Name: '阿凡达',
      Type: 'Movie',
      ProductionYear: 2009,
      RunTimeTicks: 97200000000,
    },
    {
      Id: 'film_2',
      Name: '阿凡达：水之道',
      Type: 'Movie',
      ProductionYear: 2022,
      RunTimeTicks: 115200000000,
    },
  ];

  it('should sort franchise collection films chronologically by ProductionYear', () => {
    const sorted = sortBoxSetItems(mockCollectionFilms);

    expect(sorted[0].Name).toBe('阿凡达');
    expect(sorted[1].Name).toBe('阿凡达：水之道');
    expect(sorted[2].Name).toBe('阿凡达：火与烬');
  });

  it('should identify next film in franchise for continuous playback', () => {
    const nextFilm = resolveNextCollectionItem('film_1', mockCollectionFilms);
    expect(nextFilm).toBeDefined();
    expect(nextFilm?.Name).toBe('阿凡达：水之道');

    expect(resolveNextCollectionItem('film_3', mockCollectionFilms)).toBeUndefined();
  });
});
