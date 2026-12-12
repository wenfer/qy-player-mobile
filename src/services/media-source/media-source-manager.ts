/**
 * Media Source Manager
 * Central registry for multi-source aggregation (Jellyfin, Emby, 115, WebDAV, OpenList).
 */

import {
  DirectoryQueryOptions,
  IMediaSourceProvider,
  UnifiedDirectoryResult,
  UnifiedStreamInfo,
  UnifiedMediaItem,
} from './types';
import { CustomSourceStorageService } from '../storage/storage-service';
import { WebDavSourceProvider } from './providers/webdav-provider';
import { OpenListSourceProvider } from './providers/openlist-provider';
import { Pan115SourceProvider } from './providers/pan115-provider';
import { pan115Client } from '../pan115/pan115-client';
import { withTimeout } from '../network/timeout-helper';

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
    this.syncPan115Provider();
  }

  public syncPan115Provider(isLoggedIn = pan115Client.isLoggedIn()): void {
    const pan115Id = 'pan115_default';
    if (isLoggedIn) {
      if (!this.providers.has(pan115Id)) {
        this.registerProvider(new Pan115SourceProvider(pan115Id, '115 网盘'), false);
      }
    } else if (this.providers.has(pan115Id)) {
      this.unregisterProvider(pan115Id);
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

  public async getDirectory(
    pathOrFolderId?: string,
    options?: DirectoryQueryOptions
  ): Promise<UnifiedDirectoryResult> {
    const active = this.getActiveProvider();
    if (!active) {
      return {
        currentPath: pathOrFolderId || 'root',
        items: [],
        totalCount: 0,
        hasMore: false,
      };
    }
    return active.getDirectory(pathOrFolderId, options);
  }

  public async getStreamInfo(itemId: string, itemPath?: string): Promise<UnifiedStreamInfo> {
    const active = this.getActiveProvider();
    if (!active) {
      throw new Error('No active media source provider configured');
    }
    return active.getStreamInfo(itemId, itemPath);
  }

  /**
   * Performs parallel search across all registered providers or a specified provider
   */
  public async searchAll(
    query: string,
    targetProviderId?: string
  ): Promise<{ provider: IMediaSourceProvider; items: UnifiedMediaItem[] }[]> {
    const trimmed = query.trim();
    if (!trimmed) return [];

    let targetProviders: IMediaSourceProvider[] = [];
    if (targetProviderId && targetProviderId !== 'all') {
      const p = this.providers.get(targetProviderId);
      if (p) targetProviders = [p];
    } else {
      targetProviders = Array.from(this.providers.values());
    }

    const searchPromises = targetProviders.map(async (p) => {
      try {
        if (typeof p.search === 'function') {
          const items = await withTimeout(p.search(trimmed), 8000);
          return { provider: p, items };
        }
        return { provider: p, items: [] };
      } catch (err) {
        console.warn(`[MediaSourceManager] search failed for provider "${p.name}":`, err);
        return { provider: p, items: [] };
      }
    });

    const results = await Promise.allSettled(searchPromises);
    const validResults: { provider: IMediaSourceProvider; items: UnifiedMediaItem[] }[] = [];

    for (const r of results) {
      if (r.status === 'fulfilled' && r.value.items.length > 0) {
        validResults.push(r.value);
      }
    }

    return validResults;
  }

  /**
   * Flattens multi-source search results into a unified list of media items
   */
  public async searchUnified(
    query: string,
    targetProviderId?: string
  ): Promise<UnifiedMediaItem[]> {
    const grouped = await this.searchAll(query, targetProviderId);
    return grouped.flatMap((g) => g.items);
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
