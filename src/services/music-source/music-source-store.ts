import { create } from 'zustand';
import { storageService } from '../storage/storage-service';
import {
  deobfuscateCredential,
  obfuscateCredential,
} from '../storage/credential-security';
import {
  ImportedMusicSource,
  LxMusicSourceConfig,
  SubsonicSourceConfig,
} from './types';

const MUSIC_SOURCES_STORAGE_KEY = '@qy_imported_music_sources_v1';
const ACTIVE_MUSIC_SOURCE_KEY = '@qy_active_music_source_id_v1';

export type ActiveMusicSourceId = 'emby' | 'local' | string;

interface MusicSourceStoreState {
  sources: ImportedMusicSource[];
  activeSourceId: ActiveMusicSourceId;
  addSubsonicSource: (
    config: Omit<SubsonicSourceConfig, 'id' | 'type' | 'createdAt'>
  ) => SubsonicSourceConfig;
  addLxSource: (
    config: Omit<LxMusicSourceConfig, 'id' | 'type' | 'createdAt'>
  ) => LxMusicSourceConfig;
  updateLxSource: (
    id: string,
    patch: Partial<Omit<LxMusicSourceConfig, 'id' | 'type' | 'createdAt'>>
  ) => void;
  removeSource: (id: string) => void;
  setActiveSourceId: (id: ActiveMusicSourceId) => void;
  getActiveImportedSource: () => ImportedMusicSource | undefined;
  rehydrate: () => void;
}

function loadSources(): ImportedMusicSource[] {
  try {
    const raw = storageService.preferences.getString(MUSIC_SOURCES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return (parsed as ImportedMusicSource[]).map((src) =>
      src.type === 'subsonic' && src.password
        ? { ...src, password: deobfuscateCredential(src.password) }
        : src
    );
  } catch {
    return [];
  }
}

function saveSources(sources: ImportedMusicSource[]): void {
  const secured = sources.map((src) =>
    src.type === 'subsonic' && src.password
      ? { ...src, password: obfuscateCredential(src.password) }
      : src
  );
  storageService.preferences.setString(MUSIC_SOURCES_STORAGE_KEY, JSON.stringify(secured));
}

function loadActiveSourceId(): ActiveMusicSourceId {
  return storageService.preferences.getString(ACTIVE_MUSIC_SOURCE_KEY) || 'emby';
}

export const useMusicSourceStore = create<MusicSourceStoreState>((set, get) => ({
  sources: loadSources(),
  activeSourceId: loadActiveSourceId(),

  addSubsonicSource: (config) => {
    const created: SubsonicSourceConfig = {
      ...config,
      id: `subsonic_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      type: 'subsonic',
      createdAt: Date.now(),
    };
    const next = [...get().sources, created];
    saveSources(next);
    storageService.preferences.setString(ACTIVE_MUSIC_SOURCE_KEY, created.id);
    set({ sources: next, activeSourceId: created.id });
    return created;
  },

  addLxSource: (config) => {
    const created: LxMusicSourceConfig = {
      ...config,
      id: `lx_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      type: 'lx',
      createdAt: Date.now(),
    };
    const next = [...get().sources, created];
    saveSources(next);
    storageService.preferences.setString(ACTIVE_MUSIC_SOURCE_KEY, created.id);
    set({ sources: next, activeSourceId: created.id });
    return created;
  },

  updateLxSource: (id, patch) => {
    const next = get().sources.map((src) =>
      src.id === id && src.type === 'lx'
        ? {
            ...src,
            ...patch,
          }
        : src
    );
    saveSources(next);
    set({ sources: next });
  },

  removeSource: (id) => {
    const next = get().sources.filter((s) => s.id !== id);
    saveSources(next);
    const nextActive = get().activeSourceId === id ? 'emby' : get().activeSourceId;
    storageService.preferences.setString(ACTIVE_MUSIC_SOURCE_KEY, nextActive);
    set({ sources: next, activeSourceId: nextActive });
  },

  setActiveSourceId: (id) => {
    storageService.preferences.setString(ACTIVE_MUSIC_SOURCE_KEY, id);
    set({ activeSourceId: id });
  },

  getActiveImportedSource: () => {
    const { sources, activeSourceId } = get();
    if (activeSourceId === 'emby' || activeSourceId === 'local') return undefined;
    return sources.find((s) => s.id === activeSourceId);
  },

  rehydrate: () => {
    set({
      sources: loadSources(),
      activeSourceId: loadActiveSourceId(),
    });
  },
}));
