import AsyncStorage from '@react-native-async-storage/async-storage';
import { getSupabaseClient } from './supabase';

const TABLE_NAME = 'user_store_data';
const LEGACY_STORE_KEYS = [
  '@smart_shop_inventory',
  '@smart_shop_sales',
  '@smart_shop_restock_v1',
  '@smart_shop_detector',
  '@smart_shop_context',
  '@smart_shop_chat',
];
let activeUserId: string | null = null;
const syncStatusListeners = new Set<(error: boolean) => void>();
const writeVersions = new Map<string, number>();
const queuedWrites = new Map<string, QueuedWrite>();
const inFlightWrites = new Map<string, Promise<void>>();

interface QueuedWrite {
  userId: string;
  key: string;
  value: string;
  version: number;
  waiters: Array<{ resolve: () => void; reject: (error: unknown) => void }>;
  timer: ReturnType<typeof setTimeout>;
}

export function setActiveStorageUser(userId: string | null): void {
  activeUserId = userId;
}

export function subscribeToCloudSyncStatus(
  listener: (hasError: boolean) => void
): () => void {
  syncStatusListeners.add(listener);
  return () => syncStatusListeners.delete(listener);
}

export async function clearAccountData(): Promise<void> {
  const userId = activeUserId;
  if (!userId) {
    throw new Error('Sign in before clearing account data.');
  }

  const queuePrefix = `${userId}:`;
  while (true) {
    const queuedKeys = [...queuedWrites.keys()].filter((key) => key.startsWith(queuePrefix));
    const activeWritesForUser = [...inFlightWrites.entries()]
      .filter(([key]) => key.startsWith(queuePrefix))
      .map(([, write]) => write.catch(() => undefined));
    if (queuedKeys.length === 0 && activeWritesForUser.length === 0) break;
    await Promise.all([
      ...queuedKeys.map((key) => flushQueuedWrite(key).catch(() => undefined)),
      ...activeWritesForUser,
    ]);
  }

  const { error } = await getSupabaseClient()
    .from(TABLE_NAME)
    .delete()
    .eq('user_id', userId);
  if (error) {
    reportSyncStatus(true);
    throw error;
  }

  const keys = await AsyncStorage.getAllKeys();
  const userCachePrefix = `@smart_shop_cloud:${userId}:`;
  const pendingPrefix = `@smart_shop_cloud_pending:${userId}:`;
  const keysToRemove = keys.filter(
    (key) =>
      key.startsWith(userCachePrefix) ||
      key.startsWith(pendingPrefix) ||
      LEGACY_STORE_KEYS.includes(key)
  );
  if (keysToRemove.length > 0) {
    await AsyncStorage.multiRemove(keysToRemove);
  }
  reportSyncStatus(false);
}

function reportSyncStatus(hasError: boolean): void {
  syncStatusListeners.forEach((listener) => listener(hasError));
}

function cacheKey(userId: string, key: string): string {
  return `@smart_shop_cloud:${userId}:${key}`;
}

function pendingKey(userId: string, key: string): string {
  return `@smart_shop_cloud_pending:${userId}:${key}`;
}

function getCloudValue(key: string, value: string): unknown {
  const parsedValue: unknown = JSON.parse(value);
  if (key !== '@smart_shop_inventory' || !Array.isArray(parsedValue)) {
    return parsedValue;
  }

  return parsedValue.map((product) => {
    if (
      typeof product !== 'object' ||
      product === null ||
      !('photoUri' in product) ||
      typeof product.photoUri !== 'string' ||
      /^https?:\/\//i.test(product.photoUri)
    ) {
      return product;
    }

    const { photoUri: _localPhotoUri, ...syncedProduct } = product;
    return syncedProduct;
  });
}

async function syncValue(userId: string, key: string, value: string): Promise<void> {
  const cloudValue = getCloudValue(key, value);
  const { error } = await getSupabaseClient()
    .from(TABLE_NAME)
    .upsert(
      { user_id: userId, store_key: key, data: cloudValue },
      { onConflict: 'user_id,store_key' }
    );

  if (error) throw error;

  if ((await AsyncStorage.getItem(pendingKey(userId, key))) === value) {
    await AsyncStorage.removeItem(pendingKey(userId, key));
  }
  reportSyncStatus(false);
}

async function flushQueuedWrite(queueKey: string): Promise<void> {
  const queued = queuedWrites.get(queueKey);
  if (!queued) return;

  clearTimeout(queued.timer);
  queuedWrites.delete(queueKey);

  const previousWrite = inFlightWrites.get(queueKey) || Promise.resolve();
  const write = previousWrite
    .catch(() => undefined)
    .then(async () => {
      if (writeVersions.get(queueKey) === queued.version) {
        await AsyncStorage.setItem(cacheKey(queued.userId, queued.key), queued.value);
        await AsyncStorage.setItem(pendingKey(queued.userId, queued.key), queued.value);
      }
      await syncValue(queued.userId, queued.key, queued.value);
    });
  inFlightWrites.set(queueKey, write);

  try {
    await write;
    queued.waiters.forEach(({ resolve }) => resolve());
  } catch (error) {
    reportSyncStatus(true);
    queued.waiters.forEach(({ reject }) => reject(error));
    throw error;
  } finally {
    if (inFlightWrites.get(queueKey) === write) {
      inFlightWrites.delete(queueKey);
    }
    if (queuedWrites.has(queueKey)) {
      void flushQueuedWrite(queueKey).catch(() => undefined);
    }
  }
}

function scheduleWrite(
  userId: string,
  key: string,
  value: string,
  version: number
): Promise<void> {
  const queueKey = `${userId}:${key}`;
  return new Promise<void>((resolve, reject) => {
    let queued = queuedWrites.get(queueKey);
    if (!queued) {
      queued = {
        userId,
        key,
        value,
        version,
        waiters: [],
        timer: setTimeout(() => undefined, 0),
      };
      queuedWrites.set(queueKey, queued);
    }

    if (version >= queued.version) {
      queued.value = value;
      queued.version = version;
    }
    queued.waiters.push({ resolve, reject });
    clearTimeout(queued.timer);
    queued.timer = setTimeout(() => {
      void flushQueuedWrite(queueKey).catch(() => undefined);
    }, 100);
  });
}

export const accountStorage = {
  async getItem(key: string): Promise<string | null> {
    const userId = activeUserId;
    if (!userId) {
      return AsyncStorage.getItem(key);
    }

    const queuedValue = await AsyncStorage.getItem(pendingKey(userId, key));
    if (queuedValue !== null) {
      try {
        await accountStorage.setItem(key, queuedValue);
      } catch (error) {
        reportSyncStatus(true);
        console.error(`[AccountStorage] Could not sync pending data for ${key}:`, error);
      }
      return queuedValue;
    }

    const client = getSupabaseClient();
    const { data, error } = await client
      .from(TABLE_NAME)
      .select('data')
      .eq('user_id', userId)
      .eq('store_key', key)
      .maybeSingle();

    if (error) {
      const cachedValue = await AsyncStorage.getItem(cacheKey(userId, key));
      if (cachedValue !== null) {
        reportSyncStatus(true);
        console.error(`[AccountStorage] Cloud read failed for ${key}; using local cache:`, error);
        return cachedValue;
      }
      throw error;
    }

    if (!data) {
      return AsyncStorage.getItem(cacheKey(userId, key));
    }

    const serialized = JSON.stringify(data.data);
    await AsyncStorage.setItem(cacheKey(userId, key), serialized);
    reportSyncStatus(false);
    return serialized;
  },

  async setItem(key: string, value: string): Promise<void> {
    const userId = activeUserId;
    if (!userId) {
      await AsyncStorage.setItem(key, value);
      return;
    }

    const queueKey = `${userId}:${key}`;
    const version = (writeVersions.get(queueKey) || 0) + 1;
    writeVersions.set(queueKey, version);
    await AsyncStorage.setItem(cacheKey(userId, key), value);
    if (writeVersions.get(queueKey) === version) {
      await AsyncStorage.setItem(pendingKey(userId, key), value);
    }
    await scheduleWrite(userId, key, value, version);
  },
};
