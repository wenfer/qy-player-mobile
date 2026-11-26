import { create } from 'zustand';
import { ServerConfig, ServerType } from '../services/storage/types';
import { AuthStorageService, CustomSourceStorageService } from '../services/storage/storage-service';
import { clientManager } from '../services/api/client-manager';
import { detectServer } from '../services/api/server-detector';
import { JellyfinClient } from '../services/api/jellyfin-client';
import { EmbyClient } from '../services/api/emby-client';
import { ApiError } from '../services/api/errors';
import { normalizeServerUrl } from '../services/api/url-helper';
import { mediaSourceManager } from '../services/media-source/media-source-manager';

export interface LoginParams {
  url: string;
  username: string;
  password: string;
  serverType?: ServerType;
  rememberMe?: boolean;
}

export interface AuthState {
  servers: ServerConfig[];
  activeServerId: string | null;
  activeServer: ServerConfig | null;
  isAuthenticated: boolean;
  isInitialized: boolean;
  isLoggingIn: boolean;
  isReconnecting: boolean;
  loginError: string | null;
  reconnectStatus: 'idle' | 'checking' | 'connected' | 'offline' | 'expired';

  // Actions
  initAuth: () => Promise<void>;
  login: (params: LoginParams) => Promise<ServerConfig>;
  switchServer: (serverId: string) => Promise<boolean>;
  removeServer: (serverId: string) => void;
  logout: () => void;
  reconnect: () => Promise<boolean>;
  clearError: () => void;
}

export const useAuthStore = create<AuthState>((set, get) => {
  // Listen for unauthorized 401 events from any API call
  clientManager.setOnUnauthorizedHandler(() => {
    const { activeServer } = get();
    if (activeServer) {
      set({
        isAuthenticated: false,
        reconnectStatus: 'expired',
        loginError: '登录凭据已过期，请重新登录',
      });
    }
  });

  return {
    servers: [],
    activeServerId: null,
    activeServer: null,
    isAuthenticated: false,
    isInitialized: false,
    isLoggingIn: false,
    isReconnecting: false,
    loginError: null,
    reconnectStatus: 'idle',

    clearError: () => set({ loginError: null }),

    /**
     * Initializes auth state on app cold start (AC-AUTH-02)
     * Rapid restore under 500ms using persisted storage
     */
    initAuth: async () => {
      try {
        await AuthStorageService.ensureReady();
        await CustomSourceStorageService.ensureReady();
        mediaSourceManager.initCustomSources();
        const servers = AuthStorageService.getServers();
        const activeServer = AuthStorageService.getActiveServer();
        const activeServerId = activeServer?.id ?? null;

        if (activeServer && activeServer.accessToken && activeServer.userId) {
          // Immediately set active client and authenticated state for instant boot (< 500ms)
          clientManager.setActiveServer(activeServer);

          set({
            servers,
            activeServerId,
            activeServer,
            isAuthenticated: true,
            isInitialized: true,
            reconnectStatus: 'checking',
          });

          // Non-blocking background health check
          if (AuthStorageService.getAutoReconnect()) {
            setTimeout(async () => {
              try {
                const client = clientManager.getActiveClient();
                if (client) {
                  await client.discover();
                  set({ reconnectStatus: 'connected' });
                }
              } catch (err: unknown) {
                const apiErr = err as ApiError;
                if (apiErr.code === 'AUTH_FAILED') {
                  set({
                    isAuthenticated: false,
                    reconnectStatus: 'expired',
                    loginError: '服务器会话已过期，请重新登录',
                  });
                } else {
                  // Network issue or offline, retain login state for offline access
                  set({ reconnectStatus: 'offline' });
                }
              }
            }, 50);
          }
        } else {
          set({
            servers,
            activeServerId: null,
            activeServer: null,
            isAuthenticated: false,
            isInitialized: true,
            reconnectStatus: 'idle',
          });
        }
      } catch (err) {
        set({
          servers: [],
          activeServerId: null,
          activeServer: null,
          isAuthenticated: false,
          isInitialized: true,
          loginError: err instanceof Error ? err.message : '初始化失败',
        });
      }
    },

    /**
     * Login to a Jellyfin/Emby server
     * Detects server type, authenticates, and stores credentials
     */
    login: async (params: LoginParams): Promise<ServerConfig> => {
      set({ isLoggingIn: true, loginError: null });

      try {
        const normalizedUrl = normalizeServerUrl(params.url);
        if (!normalizedUrl) {
          throw new ApiError('请输入有效的服务器地址', 'INVALID_URL');
        }

        if (!params.username.trim()) {
          throw new ApiError('请输入用户名', 'AUTH_FAILED');
        }

        // 1. Detect server type and public info
        const detection = await detectServer(normalizedUrl, params.serverType);
        const { serverType, serverInfo, normalizedUrl: finalUrl } = detection;

        // 2. Perform authentication with the detected client
        const tempClient =
          serverType === 'emby'
            ? new EmbyClient(finalUrl)
            : new JellyfinClient(finalUrl);

        const authResult = await tempClient.authenticate(
          params.username.trim(),
          params.password
        );

        // 3. Assemble server profile
        const serverConfig: ServerConfig = {
          id: serverInfo.Id || `${serverType}_${Date.now()}`,
          name: serverInfo.ServerName || (serverType === 'emby' ? 'Emby Server' : 'Jellyfin Server'),
          url: finalUrl,
          serverType,
          version: serverInfo.Version,
          username: authResult.user.Name,
          userId: authResult.userId,
          accessToken: authResult.accessToken,
          lastConnectedAt: Date.now(),
        };

        // 4. Save to persistent storage (MMKV / Storage adapter)
        AuthStorageService.upsertServer(serverConfig);
        AuthStorageService.setActiveServerId(serverConfig.id);

        if (params.rememberMe !== undefined) {
          AuthStorageService.setAutoReconnect(params.rememberMe);
        }

        // 5. Update active API client singleton
        clientManager.setActiveServer(serverConfig);

        const updatedServers = AuthStorageService.getServers();

        set({
          servers: updatedServers,
          activeServerId: serverConfig.id,
          activeServer: serverConfig,
          isAuthenticated: true,
          isLoggingIn: false,
          loginError: null,
          reconnectStatus: 'connected',
        });

        return serverConfig;
      } catch (err: unknown) {
        const message =
          err instanceof ApiError
            ? err.message
            : err instanceof Error
            ? err.message
            : '登录连接失败，请检查服务器地址与密码';
        set({ isLoggingIn: false, loginError: message });
        throw err;
      }
    },

    /**
     * Switch to another saved server (AC-AUTH-04)
     */
    switchServer: async (serverId: string): Promise<boolean> => {
      const { servers } = get();
      const targetServer = servers.find((s) => s.id === serverId);
      if (!targetServer) {
        return false;
      }

      // Immediately switch active server so UI updates & modal closes without blocking on network
      AuthStorageService.setActiveServerId(serverId);
      clientManager.setActiveServer(targetServer);

      set({
        activeServerId: serverId,
        activeServer: targetServer,
        isAuthenticated: true,
        isReconnecting: false,
        reconnectStatus: 'checking',
      });

      // Verify connectivity in background without blocking caller
      const client = clientManager.getActiveClient();
      if (client) {
        client
          .discover()
          .then(() => {
            if (get().activeServerId === serverId) {
              set({ reconnectStatus: 'connected' });
            }
          })
          .catch(() => {
            if (get().activeServerId === serverId) {
              set({ reconnectStatus: 'offline' });
            }
          });
      } else {
        set({ reconnectStatus: 'offline' });
      }

      return true;
    },

    /**
     * Removes a server profile
     */
    removeServer: (serverId: string) => {
      AuthStorageService.removeServer(serverId);
      const remainingServers = AuthStorageService.getServers();
      const activeServer = AuthStorageService.getActiveServer();

      if (!activeServer) {
        clientManager.setActiveServer(null);
        set({
          servers: remainingServers,
          activeServerId: null,
          activeServer: null,
          isAuthenticated: false,
          reconnectStatus: 'idle',
        });
      } else {
        clientManager.setActiveServer(activeServer);
        set({
          servers: remainingServers,
          activeServerId: activeServer.id,
          activeServer,
        });
      }
    },

    /**
     * Log out from current server
     */
    logout: () => {
      const { activeServerId, servers } = get();
      if (activeServerId) {
        // Clear token on current active server profile
        const updated = servers.map((s) =>
          s.id === activeServerId ? { ...s, accessToken: '' } : s
        );
        AuthStorageService.saveServers(updated);
      }

      clientManager.setActiveServer(null);

      set({
        isAuthenticated: false,
        reconnectStatus: 'idle',
        loginError: null,
      });
    },

    /**
     * Reconnect to the active server
     */
    reconnect: async (): Promise<boolean> => {
      const { activeServer } = get();
      if (!activeServer) return false;

      set({ isReconnecting: true, reconnectStatus: 'checking' });
      try {
        const client = clientManager.setActiveServer(activeServer);
        if (client) {
          await client.discover();
          set({
            isReconnecting: false,
            isAuthenticated: true,
            reconnectStatus: 'connected',
            loginError: null,
          });
          return true;
        }
        set({ isReconnecting: false, reconnectStatus: 'offline' });
        return false;
      } catch (err: unknown) {
        const apiErr = err as ApiError;
        set({
          isReconnecting: false,
          reconnectStatus: apiErr.code === 'AUTH_FAILED' ? 'expired' : 'offline',
          loginError: apiErr.message || '重连失败',
        });
        return false;
      }
    },
  };
});
