export const documentDirectory = 'file:///mock/documents/';
export const cacheDirectory = 'file:///mock/cache/';

export const getInfoAsync = jest.fn().mockResolvedValue({
  exists: true,
  size: 104857600, // 100MB
  isDirectory: false,
  uri: 'file:///mock/documents/offline_media/test.mp4',
});

export const makeDirectoryAsync = jest.fn().mockResolvedValue(undefined);
export const deleteAsync = jest.fn().mockResolvedValue(undefined);
export const readDirectoryAsync = jest.fn().mockResolvedValue([]);
export const readAsStringAsync = jest.fn().mockResolvedValue('');
export const writeAsStringAsync = jest.fn().mockResolvedValue(undefined);

export const createDownloadResumable = jest.fn((uri, fileUri, options, callback) => {
  return {
    downloadAsync: jest.fn().mockImplementation(async () => {
      if (callback) {
        callback({
          totalBytesWritten: 104857600,
          totalBytesExpectedToWrite: 104857600,
        });
      }
      return { uri: fileUri, status: 200 };
    }),
    pauseAsync: jest.fn().mockResolvedValue({
      fileUri,
      options,
      url: uri,
      resumeData: 'resume_data_mock',
    }),
    resumeAsync: jest.fn().mockResolvedValue({ uri: fileUri, status: 200 }),
    savable: () => ({ url: uri, fileUri }),
  };
});

export const downloadAsync = jest.fn().mockResolvedValue({
  uri: 'file:///mock/documents/offline_media/test.mp4',
  status: 200,
});

export const StorageAccessFramework = {
  requestDirectoryPermissionsAsync: jest.fn().mockResolvedValue({
    granted: true,
    directoryUri: 'content://com.android.externalstorage.documents/tree/primary%3AMusic',
  }),
  readDirectoryAsync: jest.fn().mockResolvedValue([]),
};
