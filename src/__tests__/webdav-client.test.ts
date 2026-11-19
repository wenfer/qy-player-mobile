import { WebDavClient } from '../services/webdav/webdav-client';

describe('WebDavClient', () => {
  const samplePropfindXml = `<?xml version="1.0" encoding="utf-8"?>
<D:multistatus xmlns:D="DAV:">
  <D:response>
    <D:href>/movies/</D:href>
    <D:propstat>
      <D:prop>
        <D:displayname>movies</D:displayname>
        <D:resourcetype><D:collection/></D:resourcetype>
      </D:prop>
      <D:status>HTTP/1.1 200 OK</D:status>
    </D:propstat>
  </D:response>
  <D:response>
    <D:href>/movies/Dune.Part.Two.2024.mkv</D:href>
    <D:propstat>
      <D:prop>
        <D:displayname>Dune.Part.Two.2024.mkv</D:displayname>
        <D:getcontentlength>15728640000</D:getcontentlength>
        <D:resourcetype/>
        <D:getcontenttype>video/x-matroska</D:getcontenttype>
        <D:getlastmodified>Mon, 18 Nov 2024 10:00:00 GMT</D:getlastmodified>
      </D:prop>
      <D:status>HTTP/1.1 200 OK</D:status>
    </D:propstat>
  </D:response>
  <D:response>
    <D:href>/movies/Dune.Part.Two.2024.nfo</D:href>
    <D:propstat>
      <D:prop>
        <D:displayname>Dune.Part.Two.2024.nfo</D:displayname>
        <D:getcontentlength>2048</D:getcontentlength>
        <D:resourcetype/>
        <D:getcontenttype>text/xml</D:getcontenttype>
      </D:prop>
      <D:status>HTTP/1.1 200 OK</D:status>
    </D:propstat>
  </D:response>
  <D:response>
    <D:href>/movies/poster.jpg</D:href>
    <D:propstat>
      <D:prop>
        <D:displayname>poster.jpg</D:displayname>
        <D:getcontentlength>1048576</D:getcontentlength>
        <D:resourcetype/>
        <D:getcontenttype>image/jpeg</D:getcontenttype>
      </D:prop>
      <D:status>HTTP/1.1 200 OK</D:status>
    </D:propstat>
  </D:response>
  <D:response>
    <D:href>/movies/soundtrack.flac</D:href>
    <D:propstat>
      <D:prop>
        <D:displayname>soundtrack.flac</D:displayname>
        <D:getcontentlength>52428800</D:getcontentlength>
        <D:resourcetype/>
        <D:getcontenttype>audio/flac</D:getcontenttype>
      </D:prop>
      <D:status>HTTP/1.1 200 OK</D:status>
    </D:propstat>
  </D:response>
  <D:response>
    <D:href>/movies/subtitles/</D:href>
    <D:propstat>
      <D:prop>
        <D:displayname>subtitles</D:displayname>
        <D:resourcetype><D:collection/></D:resourcetype>
      </D:prop>
      <D:status>HTTP/1.1 200 OK</D:status>
    </D:propstat>
  </D:response>
</D:multistatus>`;

  it('correctly creates auth headers and stream URLs', () => {
    const client = new WebDavClient({
      url: 'http://192.168.1.10:5005',
      username: 'admin',
      password: 'secretpassword',
    });

    const headers = client.getAuthHeaders();
    expect(headers.Authorization).toBeDefined();
    expect(headers.Authorization).toMatch(/^Basic /);

    const streamUrl = client.buildStreamUrl('/movies/Dune.mkv');
    expect(streamUrl).toBe('http://192.168.1.10:5005/movies/Dune.mkv');
  });

  it('parses WebDAV PROPFIND multistatus XML and categorizes media items', () => {
    const client = new WebDavClient({
      url: 'http://192.168.1.10:5005',
    });

    const items = client.parseMultiStatus(samplePropfindXml, '/movies');
    expect(items.length).toBe(5);

    const videoItem = items.find((i) => i.name === 'Dune.Part.Two.2024.mkv');
    expect(videoItem).toBeDefined();
    expect(videoItem?.mediaCategory).toBe('video');
    expect(videoItem?.isDirectory).toBe(false);
    expect(videoItem?.sizeBytes).toBe(15728640000);
    expect(videoItem?.streamUrl).toBe('http://192.168.1.10:5005/movies/Dune.Part.Two.2024.mkv');

    const nfoItem = items.find((i) => i.name === 'Dune.Part.Two.2024.nfo');
    expect(nfoItem).toBeDefined();
    expect(nfoItem?.mediaCategory).toBe('nfo');

    const posterItem = items.find((i) => i.name === 'poster.jpg');
    expect(posterItem).toBeDefined();
    expect(posterItem?.mediaCategory).toBe('image');

    const audioItem = items.find((i) => i.name === 'soundtrack.flac');
    expect(audioItem).toBeDefined();
    expect(audioItem?.mediaCategory).toBe('audio');

    const subDir = items.find((i) => i.name === 'subtitles');
    expect(subDir).toBeDefined();
    expect(subDir?.isDirectory).toBe(true);
  });
});
