import { createNavigationContainerRef } from '@react-navigation/native';

export const navigationRef = createNavigationContainerRef();

export function navigateTab(tabName: string, params?: Record<string, any>) {
  if (navigationRef.isReady()) {
    (navigationRef as any).navigate(tabName, params);
  }
}
