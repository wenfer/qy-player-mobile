import {
  AuthStorageService,
  CustomSourceStorageService,
  authStorage,
  preferencesStorage,
} from '../services/storage/storage-service';
import { ServerConfig, CustomSourceConfig } from '../services/storage/types';

describe('AuthStorageService (Token Persistent Storage)', () => {
  beforeEach(() => {
    AuthStorageService.clearAuth();
  });

  const mockServer1: ServerConfig = {
    id: 'srv_1',
    name: 'Home Jellyfin',
    url: 'http://192.168.1.100:8096',
    serverType: 'jellyfin',
    version: '10.9.11',
    username: 'user1',
    userId: 'u_1',
    accessToken: 'token_123',
    lastConnectedAt: 1700000000000,
  };

  const mockServer2: ServerConfig = {
    id: 'srv_2',
    name: 'Remote Emby',
    url: 'https://emby.mycloud.com/emby',
    serverType: 'emby',
    version: '4.8.8',
    username: 'user2',
    userId: 'u_2',
    accessToken: 'token_456',
    lastConnectedAt: 1700000050000,
  };

  it('starts with empty servers and null active server', () => {
    expect(AuthStorageService.getServers()).toEqual([]);
    expect(AuthStorageService.getActiveServerId()).toBeNull();
    expect(AuthStorageService.getActiveServer()).toBeNull();
  });

  it('saves and retrieves servers', () => {
    AuthStorageService.saveServers([mockServer1, mockServer2]);
    const servers = AuthStorageService.getServers();
    expect(servers).toHaveLength(2);
    expect(servers[0].id).toBe('srv_1');
    expect(servers[1].id).toBe('srv_2');
  });

  it('upserts a new server and updates an existing server', () => {
    AuthStorageService.upsertServer(mockServer1);
    expect(AuthStorageService.getServers()).toHaveLength(1);

    // Update the same server
    const updatedServer1 = { ...mockServer1, username: 'user1_updated', accessToken: 'new_token' };
    AuthStorageService.upsertServer(updatedServer1);
    const servers = AuthStorageService.getServers();
    expect(servers).toHaveLength(1);
    expect(servers[0].username).toBe('user1_updated');
    expect(servers[0].accessToken).toBe('new_token');
  });

  it('sets and gets active server', () => {
    AuthStorageService.saveServers([mockServer1, mockServer2]);
    AuthStorageService.setActiveServerId('srv_2');

    expect(AuthStorageService.getActiveServerId()).toBe('srv_2');
    const active = AuthStorageService.getActiveServer();
    expect(active?.id).toBe('srv_2');
    expect(active?.name).toBe('Remote Emby');
  });

  it('removes a server and updates active server accordingly', () => {
    AuthStorageService.saveServers([mockServer1, mockServer2]);
    AuthStorageService.setActiveServerId('srv_1');

    AuthStorageService.removeServer('srv_1');
    const remaining = AuthStorageService.getServers();
    expect(remaining).toHaveLength(1);
    expect(remaining[0].id).toBe('srv_2');
    // Active server automatically switches to next available
    expect(AuthStorageService.getActiveServerId()).toBe('srv_2');
  });

  it('manages auto reconnect preference', () => {
    expect(AuthStorageService.getAutoReconnect()).toBe(true); // default true
    AuthStorageService.setAutoReconnect(false);
    expect(AuthStorageService.getAutoReconnect()).toBe(false);
    AuthStorageService.setAutoReconnect(true);
    expect(AuthStorageService.getAutoReconnect()).toBe(true);
  });

  it('stores accessToken in encrypted format rather than plaintext in storage', () => {
    AuthStorageService.saveServers([mockServer1]);
    const rawStorage = authStorage.getString('saved_servers');
    expect(rawStorage).toBeDefined();
    // Verify plaintext token does NOT exist in raw storage string
    expect(rawStorage).not.toContain('"accessToken":"token_123"');
    // Verify encrypted prefix exists
    expect(rawStorage).toContain('"accessToken":"enc3:');

    // Transparently restores plaintext on getServers()
    const restored = AuthStorageService.getServers();
    expect(restored[0].accessToken).toBe('token_123');
  });
});

describe('CustomSourceStorageService (WebDAV / OpenList Mount Sources)', () => {
  beforeEach(() => {
    CustomSourceStorageService.saveCustomSources([]);
  });

  const mockWebDav: CustomSourceConfig = {
    id: 'src_webdav_1',
    name: 'Home NAS WebDAV',
    type: 'webdav',
    url: 'http://192.168.1.100:5005/dav',
    username: 'admin',
    password: 'secret_password',
    createdAt: 1700000000000,
  };

  const mockOpenList: CustomSourceConfig = {
    id: 'src_openlist_1',
    name: 'OpenList Cloud Share',
    type: 'openlist',
    url: 'https://openlist.example.com',
    token: 'openlist-token-xyz',
    basePath: '/movies',
    createdAt: 1700000010000,
  };

  it('starts with empty custom sources', () => {
    expect(CustomSourceStorageService.getCustomSources()).toEqual([]);
  });

  it('saves and retrieves custom sources', () => {
    CustomSourceStorageService.saveCustomSources([mockWebDav, mockOpenList]);
    const sources = CustomSourceStorageService.getCustomSources();
    expect(sources).toHaveLength(2);
    expect(sources[0].name).toBe('Home NAS WebDAV');
    expect(sources[1].name).toBe('OpenList Cloud Share');
  });

  it('adds and updates custom sources', () => {
    CustomSourceStorageService.addCustomSource(mockWebDav);
    expect(CustomSourceStorageService.getCustomSources()).toHaveLength(1);

    // Update with same ID
    const updated = { ...mockWebDav, name: 'Home NAS WebDAV Updated' };
    CustomSourceStorageService.addCustomSource(updated);
    const sources = CustomSourceStorageService.getCustomSources();
    expect(sources).toHaveLength(1);
    expect(sources[0].name).toBe('Home NAS WebDAV Updated');
  });

  it('removes a custom source by ID', () => {
    CustomSourceStorageService.saveCustomSources([mockWebDav, mockOpenList]);
    expect(CustomSourceStorageService.getCustomSources()).toHaveLength(2);

    CustomSourceStorageService.removeCustomSource('src_webdav_1');
    const remaining = CustomSourceStorageService.getCustomSources();
    expect(remaining).toHaveLength(1);
    expect(remaining[0].id).toBe('src_openlist_1');
  });

  it('stores WebDAV passwords and OpenList tokens in encrypted format in storage', () => {
    CustomSourceStorageService.saveCustomSources([mockWebDav, mockOpenList]);
    const rawStorage = preferencesStorage.getString('custom_media_sources');
    expect(rawStorage).toBeDefined();
    // Plaintext password and token must NOT exist in raw storage
    expect(rawStorage).not.toContain('"password":"secret_password"');
    expect(rawStorage).not.toContain('"token":"openlist-token-xyz"');
    // Encrypted prefix enc3: must exist
    expect(rawStorage).toContain('"password":"enc3:');
    expect(rawStorage).toContain('"token":"enc3:');

    // Restores original credentials transparently
    const restored = CustomSourceStorageService.getCustomSources();
    expect(restored[0].password).toBe('secret_password');
    expect(restored[1].token).toBe('openlist-token-xyz');
  });
});
