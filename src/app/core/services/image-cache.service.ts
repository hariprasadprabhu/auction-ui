import { Injectable } from '@angular/core';

interface CachedImage {
  blob: Blob;
  timestamp: number;
  lastAccessed: number;
}

/**
 * Image Cache Service
 * Provides in-memory and IndexedDB caching for images to improve performance
 * Clears persistent images on reload and expires them after 6 hours
 */
@Injectable({
  providedIn: 'root',
})
export class ImageCacheService {
  private readonly DB_NAME = 'AuctionImageCache';
  private readonly STORE_NAME = 'images';
  private readonly MEMORY_CACHE = new Map<string, CachedImage>();
  private readonly MAX_CACHE_COUNT = 200;
  private readonly MAX_CACHE_BYTES = 50 * 1024 * 1024;
  private readonly MAX_AGE_MS = 6 * 60 * 60 * 1000;
  private db: IDBDatabase | null = null;
  private isHardRefresh = false;
  private readonly initialization: Promise<void>;

  constructor() {
    this.detectHardRefresh();
    this.initialization = this.initializeIndexedDB();
  }

  /**
   * Detect a page reload. Normal SPA navigation keeps the service and cache.
   */
  private detectHardRefresh(): void {
    const navigation = performance
      .getEntriesByType('navigation')
      .at(0) as PerformanceNavigationTiming | undefined;
    this.isHardRefresh = navigation?.type === 'reload';
  }

  /**
   * Initialize IndexedDB for persistent image storage
   */
  private initializeIndexedDB(): Promise<void> {
    if (typeof indexedDB === 'undefined') {
      return Promise.resolve();
    }

    return new Promise((resolve) => {
      const request = indexedDB.open(this.DB_NAME, 1);

      request.onupgradeneeded = (event: IDBVersionChangeEvent) => {
        const db = (event.target as IDBOpenDBRequest).result;
        if (!db.objectStoreNames.contains(this.STORE_NAME)) {
          db.createObjectStore(this.STORE_NAME);
        }
      };

      request.onsuccess = async (event: Event) => {
        this.db = (event.target as IDBOpenDBRequest).result;
        if (this.isHardRefresh) {
          await this.clearIndexedDBCache();
        } else {
          await this.enforceIndexedDBLimits();
        }
        resolve();
      };

      request.onerror = () => {
        console.warn('IndexedDB initialization failed, memory cache only');
        resolve();
      };
    });
  }

  /**
   * Get image from cache (memory → IndexedDB)
   */
  async getImageFromCache(url: string): Promise<Blob | null> {
    const cached = this.MEMORY_CACHE.get(url);
    if (cached) {
      if (Date.now() - cached.timestamp < this.MAX_AGE_MS) {
        cached.lastAccessed = Date.now();
        this.MEMORY_CACHE.delete(url);
        this.MEMORY_CACHE.set(url, cached);
        return cached.blob;
      }
      this.MEMORY_CACHE.delete(url);
    }

    await this.initialization;

    if (this.db) {
      return this.getFromIndexedDB(url);
    }

    return null;
  }

  /**
   * Store image in cache (memory + IndexedDB)
   */
  async cacheImage(url: string, blob: Blob): Promise<void> {
    const now = Date.now();
    this.MEMORY_CACHE.set(url, {
      blob,
      timestamp: now,
      lastAccessed: now,
    });
    this.enforceMemoryCacheLimits();

    await this.initialization;

    if (this.db) {
      await this.saveToIndexedDB(url, blob);
    }
  }

  /**
   * Get image from IndexedDB
   */
  private getFromIndexedDB(url: string): Promise<Blob | null> {
    return new Promise((resolve) => {
      if (!this.db) {
        resolve(null);
        return;
      }

      try {
        const transaction = this.db.transaction([this.STORE_NAME], 'readwrite');
        const store = transaction.objectStore(this.STORE_NAME);
        const request = store.get(url);

        request.onsuccess = () => {
          const result = request.result;
          if (result && result.blob && result.timestamp) {
            // Check if cache entry is still valid (not expired)
            if (Date.now() - result.timestamp < this.MAX_AGE_MS) {
              const cachedImage: CachedImage = {
                blob: result.blob,
                timestamp: result.timestamp,
                lastAccessed: Date.now(),
              };
              store.put({ ...cachedImage, size: result.blob.size }, url);
              this.MEMORY_CACHE.set(url, cachedImage);
              this.enforceMemoryCacheLimits();
              resolve(result.blob);
            } else {
              // Cache expired, delete it
              this.deleteFromIndexedDB(url);
              resolve(null);
            }
          } else {
            resolve(null);
          }
        };

        request.onerror = () => {
          resolve(null);
        };
      } catch {
        resolve(null);
      }
    });
  }

  /**
   * Save image to IndexedDB
   */
  private saveToIndexedDB(url: string, blob: Blob): Promise<void> {
    if (!this.db) return Promise.resolve();

    return new Promise((resolve) => {
      try {
        const transaction = this.db!.transaction([this.STORE_NAME], 'readwrite');
        const now = Date.now();
        transaction.objectStore(this.STORE_NAME).put(
          {
            blob,
            timestamp: now,
            lastAccessed: now,
            size: blob.size,
          },
          url,
        );
        transaction.oncomplete = () => {
          this.enforceIndexedDBLimits().finally(resolve);
        };
        transaction.onerror = () => resolve();
        transaction.onabort = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  private enforceMemoryCacheLimits(): void {
    let totalBytes = 0;
    for (const image of this.MEMORY_CACHE.values()) {
      totalBytes += image.blob.size;
    }

    while (
      this.MEMORY_CACHE.size > this.MAX_CACHE_COUNT
      || totalBytes > this.MAX_CACHE_BYTES
    ) {
      const oldestKey = this.findLeastRecentlyUsedMemoryKey();
      if (!oldestKey) break;

      totalBytes -= this.MEMORY_CACHE.get(oldestKey)?.blob.size ?? 0;
      this.MEMORY_CACHE.delete(oldestKey);
    }
  }

  private findLeastRecentlyUsedMemoryKey(): string | undefined {
    let oldestKey: string | undefined;
    let oldestAccess = Number.POSITIVE_INFINITY;

    for (const [key, image] of this.MEMORY_CACHE) {
      if (image.lastAccessed < oldestAccess) {
        oldestAccess = image.lastAccessed;
        oldestKey = key;
      }
    }

    return oldestKey;
  }

  private enforceIndexedDBLimits(): Promise<void> {
    if (!this.db) return Promise.resolve();

    return new Promise((resolve) => {
      try {
        const transaction = this.db!.transaction([this.STORE_NAME], 'readwrite');
        const store = transaction.objectStore(this.STORE_NAME);
        const entries: Array<{
          key: IDBValidKey;
          lastAccessed: number;
          size: number;
        }> = [];
        const now = Date.now();
        let totalBytes = 0;
        const request = store.openCursor();

        request.onsuccess = () => {
          const cursor = request.result;
          if (!cursor) {
            entries.sort((a, b) => a.lastAccessed - b.lastAccessed);
            let remainingCount = entries.length;
            let entryIndex = 0;
            while (
              entryIndex < entries.length
              && (
                remainingCount > this.MAX_CACHE_COUNT
                || totalBytes > this.MAX_CACHE_BYTES
              )
            ) {
              const entry = entries[entryIndex++];
              store.delete(entry.key);
              remainingCount--;
              totalBytes -= entry.size;
            }
            return;
          }

          const record = cursor.value as Partial<CachedImage> & { size?: number };
          const size = record.size ?? record.blob?.size ?? 0;
          if (!record.timestamp || now - record.timestamp >= this.MAX_AGE_MS) {
            cursor.delete();
          } else {
            entries.push({
              key: cursor.key,
              lastAccessed: record.lastAccessed ?? record.timestamp,
              size,
            });
            totalBytes += size;
          }
          cursor.continue();
        };

        transaction.oncomplete = () => resolve();
        transaction.onerror = () => resolve();
        transaction.onabort = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  /**
   * Delete specific image from IndexedDB
   */
  private deleteFromIndexedDB(url: string): void {
    if (!this.db) return;

    try {
      const transaction = this.db.transaction([this.STORE_NAME], 'readwrite');
      const store = transaction.objectStore(this.STORE_NAME);
      store.delete(url);
    } catch {
      // Silently fail
    }
  }

  /**
   * Clear all IndexedDB cache (called on hard refresh)
   */
  private clearIndexedDBCache(): Promise<void> {
    if (!this.db) return Promise.resolve();

    return new Promise((resolve) => {
      try {
        const transaction = this.db!.transaction([this.STORE_NAME], 'readwrite');
        const request = transaction.objectStore(this.STORE_NAME).clear();
        request.onsuccess = () => resolve();
        request.onerror = () => resolve();
        transaction.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  /**
   * Clear all caches (both memory and IndexedDB)
   */
  clearAllCache(): void {
    this.MEMORY_CACHE.clear();
    void this.clearIndexedDBCache();
  }

  /**
   * Get cache statistics (for debugging)
   */
  getCacheStats(): { memoryCacheSize: number; hardRefreshDetected: boolean } {
    return {
      memoryCacheSize: this.MEMORY_CACHE.size,
      hardRefreshDetected: this.isHardRefresh,
    };
  }
}
