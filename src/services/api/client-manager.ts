import { ServerConfig } from '../storage/types';
import { JellyfinClient, JellyfinClientOptions } from './jellyfin-client';
import { EmbyClient } from './emby-client';

class ClientManager {
  private activeClient: JellyfinClient | null = null;
  private currentServerId: string | null = null;
  private onUnauthorizedHandler?: () => void;

  public setOnUnauthorizedHandler(handler?: () => void): void {
    this.onUnauthorizedHandler = handler;
    if (this.activeClient) {
      this.activeClient.setOnUnauthorized(handler);
    }
  }

  public createClient(server: ServerConfig, options?: JellyfinClientOptions): JellyfinClient {
    const opts: JellyfinClientOptions = {
      ...options,
      onUnauthorized: options?.onUnauthorized || this.onUnauthorizedHandler,
    };

    if (server.serverType === 'emby') {
      return new EmbyClient(server.url, server.accessToken, server.userId, opts);
    }
    return new JellyfinClient(server.url, server.accessToken, server.userId, opts);
  }

  public setActiveServer(server: ServerConfig | null): JellyfinClient | null {
    if (!server) {
      this.activeClient = null;
      this.currentServerId = null;
      return null;
    }

    if (this.activeClient && this.currentServerId === server.id) {
      this.activeClient.updateAuth(server.accessToken, server.userId);
      return this.activeClient;
    }

    this.activeClient = this.createClient(server);
    this.currentServerId = server.id;
    return this.activeClient;
  }

  public getActiveClient(): JellyfinClient | null {
    return this.activeClient;
  }

  public getCurrentServerId(): string | null {
    return this.currentServerId;
  }
}

export const clientManager = new ClientManager();
