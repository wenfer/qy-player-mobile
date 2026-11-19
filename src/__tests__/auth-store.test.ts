import { useAuthStore } from '../stores/auth-store';
import { AuthStorageService } from '../services/storage/storage-service';
import { ServerConfig } from '../services/storage/types';
import { clientManager } from '../services/api/client-manager';
import { determineServerType } from '../services/api/server-detector';

describe('useAuthStore (AC-AUTH-02, AC-AUTH-03, AC-AUTH-04)', () => {
  const mockServer1: ServerConfig = {
    id: 'server_jf_1',
    name: 'Home Jellyfin',
    url: 'http://192.168.1.100:8096',
    serverType: 'jellyfin',
    version: '10.9.11',
    username: 'alice',
    userId: 'u_alice',
    accessToken: 'token_jf_123',
    lastConnectedAt: 1700000000000,
  };

  const mockServer2: ServerConfig = {
    id: 'server_emby_2',
    name: 'Office Emby',
    url: 'https://emby.office.com/emby',
    serverType: 'emby',
    version: '4.8.8',
    username: 'bob',
    userId: 'u_bob',
    accessToken: 'token_emby_456',
    lastConnectedAt: 1700000050000,
  };

  beforeEach(() => {
    AuthStorageService.clearAuth();
    useAuthStore.setState({
      servers: [],
      activeServerId: null,
      activeServer: null,
      isAuthenticated: false,
      isInitialized: false,
      isLoggingIn: false,
      isReconnecting: false,
      loginError: null,
      reconnectStatus: 'idle',
    });
  });

  describe('initAuth (AC-AUTH-02: Cold-start Auto Reconnect & Token Persistence)', () => {
    it('boots into unauthenticated state when no saved servers exist', async () => {
      const { initAuth } = useAuthStore.getState();
      await initAuth();

      const state = useAuthStore.getState();
      expect(state.isInitialized).toBe(true);
      expect(state.isAuthenticated).toBe(false);
      expect(state.activeServer).toBeNull();
    });

    it('immediately restores authenticated state in < 500ms when valid token exists', async () => {
      AuthStorageService.saveServers([mockServer1]);
      AuthStorageService.setActiveServerId(mockServer1.id);

      const startTime = Date.now();
      const { initAuth } = useAuthStore.getState();
      await initAuth();
      const duration = Date.now() - startTime;

      const state = useAuthStore.getState();
      expect(state.isInitialized).toBe(true);
      expect(state.isAuthenticated).toBe(true);
      expect(state.activeServer?.id).toBe(mockServer1.id);
      expect(state.activeServer?.accessToken).toBe(mockServer1.accessToken);
      expect(duration).toBeLessThan(500);

      // Verify active client singleton was configured
      const activeClient = clientManager.getActiveClient();
      expect(activeClient).not.toBeNull();
      expect(activeClient?.baseUrl).toBe(mockServer1.url);
      expect(activeClient?.accessToken).toBe(mockServer1.accessToken);
    });
  });

  describe('switchServer (AC-AUTH-04: Multi-server switching)', () => {
    it('switches between servers and updates active client and storage', async () => {
      AuthStorageService.saveServers([mockServer1, mockServer2]);
      AuthStorageService.setActiveServerId(mockServer1.id);

      useAuthStore.setState({
        servers: [mockServer1, mockServer2],
        activeServerId: mockServer1.id,
        activeServer: mockServer1,
        isAuthenticated: true,
      });

      const { switchServer } = useAuthStore.getState();
      const success = await switchServer('server_emby_2');

      expect(success).toBe(true);
      const state = useAuthStore.getState();
      expect(state.activeServerId).toBe('server_emby_2');
      expect(state.activeServer?.name).toBe('Office Emby');
      expect(state.activeServer?.serverType).toBe('emby');

      // Check persistent storage updated
      expect(AuthStorageService.getActiveServerId()).toBe('server_emby_2');

      // Check active API client updated to Emby
      const activeClient = clientManager.getActiveClient();
      expect(activeClient?.baseUrl).toBe(mockServer2.url);
      expect(activeClient?.accessToken).toBe(mockServer2.accessToken);
    });

    it('returns false for nonexistent server ID', async () => {
      const { switchServer } = useAuthStore.getState();
      const success = await switchServer('nonexistent_id');
      expect(success).toBe(false);
    });
  });

  describe('removeServer and logout', () => {
    it('removes server and falls back to remaining server', () => {
      AuthStorageService.saveServers([mockServer1, mockServer2]);
      AuthStorageService.setActiveServerId(mockServer1.id);
      useAuthStore.setState({
        servers: [mockServer1, mockServer2],
        activeServerId: mockServer1.id,
        activeServer: mockServer1,
        isAuthenticated: true,
      });

      const { removeServer } = useAuthStore.getState();
      removeServer('server_jf_1');

      const state = useAuthStore.getState();
      expect(state.servers).toHaveLength(1);
      expect(state.servers[0].id).toBe('server_emby_2');
      expect(state.activeServerId).toBe('server_emby_2');
    });

    it('logs out and sets isAuthenticated to false', () => {
      useAuthStore.setState({
        servers: [mockServer1],
        activeServerId: mockServer1.id,
        activeServer: mockServer1,
        isAuthenticated: true,
      });

      const { logout } = useAuthStore.getState();
      logout();

      const state = useAuthStore.getState();
      expect(state.isAuthenticated).toBe(false);
      expect(clientManager.getActiveClient()).toBeNull();
    });
  });

  describe('determineServerType', () => {
    it('accurately identifies Emby by version number even if server name is generic docker ID', () => {
      const dockerEmbyInfo = {
        ServerName: '38d3580a2f1a',
        Version: '4.9.5.0',
        Id: '303f32fb886b4c29a26deb6604fa7da7',
      };
      expect(determineServerType(dockerEmbyInfo)).toBe('emby');
    });

    it('identifies Jellyfin when version is >= 10.0.0', () => {
      const jfInfo = {
        ServerName: 'Home Jellyfin',
        Version: '10.9.11',
        Id: 'jf123456',
      };
      expect(determineServerType(jfInfo)).toBe('jellyfin');
    });

    it('identifies Emby when ProductName or ServerName contains emby', () => {
      expect(determineServerType({ ProductName: 'Emby Server', ServerName: 'MyNAS' })).toBe('emby');
      expect(determineServerType({ ServerName: 'Office-Emby' })).toBe('emby');
    });
  });
});
