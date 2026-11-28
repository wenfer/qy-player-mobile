import { useState, useEffect } from 'react';
import { CustomSourceStorageService } from './storage-service';
import { CustomSourceConfig } from './types';

export function useCustomSources(): CustomSourceConfig[] {
  const [sources, setSources] = useState<CustomSourceConfig[]>(() =>
    CustomSourceStorageService.getCustomSources()
  );

  useEffect(() => {
    const sync = () => {
      setSources(CustomSourceStorageService.getCustomSources());
    };
    const unsubscribe = CustomSourceStorageService.subscribe(sync);
    return unsubscribe;
  }, []);

  return sources;
}
