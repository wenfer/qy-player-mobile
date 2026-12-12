const secureStoreMemory = new Map<string, string>();

export function __resetSecureStoreForTests(): void {
  secureStoreMemory.clear();
}

export function getItem(key: string): string | null {
  return secureStoreMemory.get(key) ?? null;
}

export function setItem(key: string, value: string): void {
  secureStoreMemory.set(key, value);
}

export async function getItemAsync(key: string): Promise<string | null> {
  return secureStoreMemory.get(key) ?? null;
}

export async function setItemAsync(key: string, value: string): Promise<void> {
  secureStoreMemory.set(key, value);
}

export async function deleteItemAsync(key: string): Promise<void> {
  secureStoreMemory.delete(key);
}

export async function isAvailableAsync(): Promise<boolean> {
  return true;
}

export async function canUseBiometricAuthentication(): Promise<boolean> {
  return false;
}
