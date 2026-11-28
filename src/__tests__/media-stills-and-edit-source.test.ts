import { JellyfinClient, JellyfinItem } from '../services/api/jellyfin-client';
import { EmbyClient } from '../services/api/emby-client';
import { extractItemStills } from '../services/api/media-stills-helper';
import {
  AuthStorageService,
  CustomSourceStorageService,
} from '../services/storage/storage-service';
import { CustomSourceConfig, ServerConfig } from '../services/storage/types';
import { useAuthStore } from '../stores/auth-store';
import { clientManager } from '../services/api/client-manager';

describe('Media Stills Extraction', () => {
  it('returns empty array when item has no BackdropImageTags or ScreenshotImageTags', () => {
    const client = new JellyfinClient('http://192.168.1.100:8096', 'tok', 'u1');
    const item: JellyfinItem = {
      Id: 'movie_1',
      Name: 'No Stills Movie',
      Type: 'Movie',
      ImageTags: { Primary: 'primary_tag' },
    };

    expect(extractItemStills(item, client)).toEqual([]);
  });

  it('extracts indexed Backdrop and Screenshot URLs for Jellyfin and Emby and filters failed URLs', () => {
    const jfClient = new JellyfinClient('http://192.168.1.100:8096', 'tok', 'u1');
    const embyClient = new EmbyClient('http://192.168.1.101:8096', 'tok', 'u1');

    const item: JellyfinItem = {
      Id: 'movie_2',
      Name: 'With Stills',
      Type: 'Movie',
      BackdropImageTags: ['bd0', 'bd1'],
      ScreenshotImageTags: ['sc0'],
    };

    const jfStills = extractItemStills(item, jfClient);
    expect(jfStills).toHaveLength(3);
    expect(jfStills[0].thumbnailUrl).toBe(
      'http://192.168.1.100:8096/Items/movie_2/Images/Backdrop/0?maxHeight=540&quality=90&tag=bd0'
    );
    expect(jfStills[1].thumbnailUrl).toBe(
      'http://192.168.1.100:8096/Items/movie_2/Images/Backdrop/1?maxHeight=540&quality=90&tag=bd1'
    );
    expect(jfStills[2].thumbnailUrl).toBe(
      'http://192.168.1.100:8096/Items/movie_2/Images/Screenshot/0?maxHeight=540&quality=90&tag=sc0'
    );

    const embyStills = extractItemStills(item, embyClient, new Set([
      'http://192.168.1.101:8096/emby/Items/movie_2/Images/Backdrop/1?maxHeight=540&quality=90&tag=bd1',
    ]));
    expect(embyStills).toHaveLength(2);
    expect(embyStills[0].thumbnailUrl).toContain('/emby/Items/movie_2/Images/Backdrop/0');
    expect(embyStills[1].thumbnailUrl).toContain('/emby/Items/movie_2/Images/Screenshot/0');
  });
});

describe('Editing Saved Media Sources', () => {
  const baseServer: ServerConfig = {
    id: 'srv_1',
    name: 'Home NAS',
    url: 'http://192.168.1.10:8096',
    serverType: 'jellyfin',
    version: '10.9.11',
    username: 'alice',
    userId: 'u_alice',
    accessToken: 'token_abc',
    lastConnectedAt: 1700000000000,
  };

  beforeEach(() => {
    AuthStorageService.clearAuth();
    CustomSourceStorageService.saveCustomSources([]);
    clientManager.setActiveServer(null);
    useAuthStore.setState({
      servers: [],
      activeServerId: null,
      activeServer: null,
      isAuthenticated: false,
      isInitialized: true,
      isLoggingIn: false,
      isReconnecting: false,
      loginError: null,
      reconnectStatus: 'idle',
    });
  });

  it('updates server name metadata in-place without network calls', async () => {
    AuthStorageService.saveServers([baseServer]);
    AuthStorageService.setActiveServerId(baseServer.id);
    clientManager.setActiveServer(baseServer);
    useAuthStore.setState({
      servers: [baseServer],
      activeServerId: baseServer.id,
      activeServer: baseServer,
      isAuthenticated: true,
    });

    const updated = await useAuthStore.getState().updateServer({
      id: baseServer.id,
      name: 'Living Room Jellyfin',
      url: baseServer.url,
      username: baseServer.username,
      serverType: baseServer.serverType,
    });

    expect(updated.name).toBe('Living Room Jellyfin');
    expect(useAuthStore.getState().activeServer?.name).toBe('Living Room Jellyfin');
    expect(AuthStorageService.getServers()[0].name).toBe('Living Room Jellyfin');
  });

  it('updates CustomSourceConfig in-place via CustomSourceStorageService.updateCustomSource', () => {
    const initial: CustomSourceConfig = {
      id: 'webdav_1',
      name: 'Old DAV',
      type: 'webdav',
      url: 'http://192.168.1.20:5005',
      username: 'user1',
      password: 'pw1',
      basePath: '/media',
      createdAt: 1700000000000,
    };
    CustomSourceStorageService.addCustomSource(initial);

    CustomSourceStorageService.updateCustomSource({
      ...initial,
      name: 'Updated DAV',
      url: 'http://192.168.1.25:5006',
      basePath: '/videos',
    });

    const list = CustomSourceStorageService.getCustomSources();
    expect(list).toHaveLength(1);
    expect(list[0].name).toBe('Updated DAV');
    expect(list[0].url).toBe('http://192.168.1.25:5006');
    expect(list[0].basePath).toBe('/videos');
  });

  it('recreates active client in clientManager when server URL or type is edited', () => {
    clientManager.setActiveServer(baseServer);
    const firstClient = clientManager.getActiveClient();
    expect(firstClient?.baseUrl).toBe('http://192.168.1.10:8096');

    clientManager.setActiveServer({
      ...baseServer,
      url: 'http://192.168.1.99:8096/emby',
      serverType: 'emby',
    });
    const updatedClient = clientManager.getActiveClient();
    expect(updatedClient).not.toBe(firstClient);
    expect(updatedClient).toBeInstanceOf(EmbyClient);
    expect(updatedClient?.baseUrl).toBe('http://192.168.1.99:8096/emby');
  });
});
