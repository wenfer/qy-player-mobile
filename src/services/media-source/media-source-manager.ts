/**
 * Media Source Manager
 * Central registry for multi-source aggregation (Jellyfin, Emby, 115, WebDAV, OpenList).
 */

import { IMediaSourceProvider, UnifiedDirectoryResult, UnifiedStreamInfo } from './types';
import { CustomSourceStorageService } from '../storage/storage-service';
import { WebDavSourceProvider } from './providers/webdav-provider';
import { OpenListSourceProvider } from './providers/openlist-provider';

class MediaSourceManager {
  private providers: Map<string, IMediaSourceProvider> = new Map();
  private activeProviderId: string | null = null;
  private listeners: Set<(activeId: string | null) => void> = new Set();

  public registerProvider(provider: IMediaSourceProvider, makeActive = false): void {
    this.providers.set(provider.id, provider);
    if (makeActive || !this.activeProviderId) {
      this.setActiveProvider(provider.id);
    }
  }

  public initCustomSources(): void {
    const saved = CustomSourceStorageService.getCustomSources();
    for (const config of saved) {
      if (!this.providers.has(config.id)) {
        if (config.type === 'webdav') {
          const provider = new WebDavSourceProvider(config.id, config.name, {
            url: config.url,
            username: config.username,
            password: config.password,
          });
          this.registerProvider(provider, false);
        } else if (config.type === 'openlist') {
          const provider = new OpenListSourceProvider(config.id, config.name, {
            url: config.url,
            token: config.token,
          });
          this.registerProvider(provider, false);
        }
      }
    }
  }

  public unregisterProvider(id: string): void {
    this.providers.delete(id);
    if (this.activeProviderId === id) {
      const nextId = this.providers.keys().next().value || null;
      this.setActiveProvider(nextId);
    }
  }

  public setActiveProvider(id: string | null): void {
    if (id !== null && !this.providers.has(id)) {
      throw new Error(`Provider "${id}" is not registered in MediaSourceManager`);
    }
    this.activeProviderId = id;
    this.notifyListeners();
  }

  public getActiveProvider(): IMediaSourceProvider | null {
    if (!this.activeProviderId) return null;
    return this.providers.get(this.activeProviderId) || null;
  }

  public getProvider(id: string): IMediaSourceProvider | null {
    return this.providers.get(id) || null;
  }

  public getAllProviders(): IMediaSourceProvider[] {
    return Array.from(this.providers.values());
  }

  public async getDirectory(pathOrFolderId?: string): Promise<UnifiedDirectoryResult> {
    const active = this.getActiveProvider();
    if (!active) {
      return {
        currentPath: pathOrFolderId || 'root',
        items: [],
        totalCount: 0,
      };
    }
    return active.getDirectory(pathOrFolderId);
  }

  public async getStreamInfo(itemId: string, itemPath?: string): Promise<UnifiedStreamInfo> {
    const active = this.getActiveProvider();
    if (!active) {
      throw new Error('No active media source provider configured');
    }
    return active.getStreamInfo(itemId, itemPath);
  }

  public subscribe(listener: (activeId: string | null) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notifyListeners(): void {
    for (const listener of this.listeners) {
      listener(this.activeProviderId);
    }
  }

  public clear(): void {
    this.providers.clear();
    this.activeProviderId = null;
    this.notifyListeners();
  }
}

export const mediaSourceManager = new MediaSourceManager();
