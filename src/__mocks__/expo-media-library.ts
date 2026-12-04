export const MediaType = {
  audio: 'audio',
  photo: 'photo',
  video: 'video',
  unknown: 'unknown',
} as const;

export const SortBy = {
  creationTime: 'creationTime',
  modificationTime: 'modificationTime',
  duration: 'duration',
} as const;

export const requestPermissionsAsync = jest.fn().mockResolvedValue({
  granted: true,
  status: 'granted',
});

export const getAssetsAsync = jest.fn().mockResolvedValue({
  assets: [],
  endCursor: '0',
  hasNextPage: false,
  totalCount: 0,
});
