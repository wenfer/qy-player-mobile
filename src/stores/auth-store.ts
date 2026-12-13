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
import { networkService } from '../services/network/network-service';
import { useSyncSettingsStore } from '../services/storage/sync-settings';
import { useMusicSourceStore } from '../services/music-source/music-source-store';
import { pan115Client } from '../services/pan115/pan115-client';

let networkReconnectSubscribed = false;

export interface LoginParams {
  url: string;
  username: string;
  password: string;
  serverType?: ServerType;
  rememberMe?: boolean;
}

export interface UpdateServerParams {
  id: string;
  name?: string;
  url: string;
  username: string;
  password?: string;
  serverType?: ServerType;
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
  updateServer: (params: UpdateServerParams) => Promise<ServerConfig>;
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
      if (!networkReconnectSubscribed) {
        networkReconnectSubscribed = true;
        networkService.onReconnect(() => {
          const st = get();
          if (st.activeServer && st.reconnectStatus === 'offline' && !st.isReconnecting) {
            void st.reconnect();
          }
        });
      }
      try {
        await AuthStorageService.ensureReady();
        await CustomSourceStorageService.ensureReady();
        useSyncSettingsStore.getState().rehydrate();
        useMusicSourceStore.getState().rehydrate();
        pan115Client.reloadFromStorage();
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
     * Update an existing saved server profile
     */
    updateServer: async (params: UpdateServerParams): Promise<ServerConfig> => {
      const { servers, activeServerId } = get();
      const existing = servers.find((s) => s.id === params.id);
      if (!existing) {
        throw new ApiError('未找到要编辑的服务器', 'NOT_FOUND');
      }

      const normalizedUrl = normalizeServerUrl(params.url);
      if (!normalizedUrl) {
        throw new ApiError('请输入有效的服务器地址', 'INVALID_URL');
      }

      const trimmedUser = params.username.trim();
      if (!trimmedUser) {
        throw new ApiError('请输入用户名', 'AUTH_FAILED');
      }

      const trimmedName = params.name?.trim();
      const urlChanged = normalizedUrl !== existing.url;
      const userChanged = trimmedUser !== existing.username;
      const typeChanged = Boolean(params.serverType && params.serverType !== existing.serverType);
      const hasNewPassword = Boolean(params.password && params.password.length > 0);

      // Fast metadata-only update (name only)
      if (!urlChanged && !userChanged && !typeChanged && !hasNewPassword) {
        const updated = AuthStorageService.updateServer(existing.id, {
          name: trimmedName || existing.name,
        });
        if (!updated) {
          throw new ApiError('更新服务器配置失败', 'UNKNOWN');
        }
        const updatedServers = AuthStorageService.getServers();
        const isActive = activeServerId === existing.id;
        if (isActive) {
          clientManager.setActiveServer(updated);
        }
        set({
          servers: updatedServers,
          ...(isActive ? { activeServer: updated } : {}),
        });
        return updated;
      }

      // Reconnect / re-authenticate when connection or credential parameters changed
      set({ isLoggingIn: true, loginError: null });
      try {
        const detection = await detectServer(normalizedUrl, params.serverType);
        const { serverType, serverInfo, normalizedUrl: finalUrl } = detection;

        let accessToken = existing.accessToken;
        let userId = existing.userId;
        let resolvedUsername = trimmedUser;

        if (urlChanged && !userChanged && !typeChanged && !hasNewPassword && accessToken && userId) {
          let hostChanged = true;
          try {
            hostChanged = new URL(existing.url).host !== new URL(finalUrl).host;
          } catch {
            hostChanged = true;
          }
          if (hostChanged) {
            throw new ApiError('服务器主机地址已变更，请输入密码以重新验证', 'AUTH_FAILED');
          }
          const verifyClient =
            serverType === 'emby'
              ? new EmbyClient(finalUrl, accessToken, userId)
              : new JellyfinClient(finalUrl, accessToken, userId);
          try {
            await verifyClient.getViews();
          } catch (err) {
            if (err instanceof ApiError && err.code === 'AUTH_FAILED') {
              throw new ApiError('服务器地址已变更，请输入密码以重新验证', 'AUTH_FAILED');
            }
            throw err;
          }
        } else {
          const tempClient =
            serverType === 'emby' ? new EmbyClient(finalUrl) : new JellyfinClient(finalUrl);
          const authResult = await tempClient.authenticate(trimmedUser, params.password ?? '');
          accessToken = authResult.accessToken;
          userId = authResult.userId;
          resolvedUsername = authResult.user.Name || trimmedUser;
        }

        const updatedConfig: ServerConfig = {
          ...existing,
          id: existing.id,
          name: trimmedName || serverInfo.ServerName || existing.name,
          url: finalUrl,
          serverType,
          version: serverInfo.Version ?? existing.version,
          username: resolvedUsername,
          userId,
          accessToken,
          lastConnectedAt: Date.now(),
        };

        AuthStorageService.updateServer(existing.id, updatedConfig);
        const updatedServers = AuthStorageService.getServers();
        const isActive = activeServerId === existing.id;

        if (isActive) {
          clientManager.setActiveServer(updatedConfig);
        }

        set({
          servers: updatedServers,
          isLoggingIn: false,
          loginError: null,
          ...(isActive
            ? {
                activeServer: updatedConfig,
                isAuthenticated: true,
                reconnectStatus: 'connected',
              }
            : {}),
        });

        return updatedConfig;
      } catch (err: unknown) {
        const message =
          err instanceof ApiError
            ? err.message
            : err instanceof Error
            ? err.message
            : '更新服务器失败，请检查服务器地址与密码';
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
      void clientManager.getActiveClient()?.logoutSession();
      if (activeServerId) {
        // Clear token on current active server profile
        const updated = servers.map((s) =>
          s.id === activeServerId ? { ...s, accessToken: '' } : s
        );
        AuthStorageService.saveServers(updated);
      }

      clientManager.setActiveServer(null);

      set({
        activeServer: null,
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
