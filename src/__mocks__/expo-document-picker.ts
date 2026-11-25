export const getDocumentAsync = jest.fn().mockResolvedValue({
  canceled: false,
  assets: [
    {
      uri: 'file:///data/user/0/cache/sample_subtitle.srt',
      name: 'sample_subtitle.srt',
      size: 1024,
      mimeType: 'application/x-subrip',
    },
  ],
});
