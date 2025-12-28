import Redis from 'ioredis';
import { logger } from '../utils/logger.js';

// Redis connection URL from environment (optional - falls back to in-memory cache)
const REDIS_URL = process.env.REDIS_URL;

// In-memory cache fallback when Redis is not available
const memoryCache = new Map<string, { data: string; expiry: number }>();

// Create Redis client only if URL is provided
let redis: Redis | null = null;
let isRedisConnected = false;

if (REDIS_URL) {
  try {
    redis = new Redis(REDIS_URL, {
      maxRetriesPerRequest: 3,
      retryStrategy: (times) => {
        if (times > 3) {
          logger.warn('Redis connection failed after 3 retries, using in-memory cache');
          return null; // Stop retrying
        }
        return Math.min(times * 100, 3000);
      },
      lazyConnect: true,
    });

    redis.on('connect', () => {
      isRedisConnected = true;
      logger.info('Redis connected successfully');
    });

    redis.on('error', (err) => {
      isRedisConnected = false;
      logger.warn('Redis connection error:', err.message);
    });

    redis.on('close', () => {
      isRedisConnected = false;
    });

    // Try to connect
    redis.connect().catch((err) => {
      logger.warn('Redis initial connection failed:', err.message);
      redis = null;
    });
  } catch (err) {
    logger.warn('Redis initialization failed, using in-memory cache');
    redis = null;
  }
}

/**
 * Cache utility with automatic Redis/memory fallback
 */
export const cache = {
  /**
   * Get value from cache
   */
  async get<T>(key: string): Promise<T | null> {
    try {
      if (redis && isRedisConnected) {
        const value = await redis.get(key);
        return value ? JSON.parse(value) : null;
      }

      // Fallback to memory cache
      const cached = memoryCache.get(key);
      if (cached && cached.expiry > Date.now()) {
        return JSON.parse(cached.data);
      }
      memoryCache.delete(key);
      return null;
    } catch (err) {
      logger.error('Cache get error:', err);
      return null;
    }
  },

  /**
   * Set value in cache with TTL (in seconds)
   */
  async set(key: string, value: any, ttlSeconds: number = 60): Promise<void> {
    try {
      const serialized = JSON.stringify(value);

      if (redis && isRedisConnected) {
        await redis.setex(key, ttlSeconds, serialized);
      } else {
        // Fallback to memory cache
        memoryCache.set(key, {
          data: serialized,
          expiry: Date.now() + ttlSeconds * 1000,
        });

        // Limit memory cache size
        if (memoryCache.size > 1000) {
          const oldestKey = memoryCache.keys().next().value;
          if (oldestKey) memoryCache.delete(oldestKey);
        }
      }
    } catch (err) {
      logger.error('Cache set error:', err);
    }
  },

  /**
   * Delete key from cache
   */
  async del(key: string): Promise<void> {
    try {
      if (redis && isRedisConnected) {
        await redis.del(key);
      }
      memoryCache.delete(key);
    } catch (err) {
      logger.error('Cache del error:', err);
    }
  },

  /**
   * Delete keys matching pattern
   */
  async delPattern(pattern: string): Promise<void> {
    try {
      if (redis && isRedisConnected) {
        const keys = await redis.keys(pattern);
        if (keys.length > 0) {
          await redis.del(...keys);
        }
      }

      // Also clear from memory cache
      for (const key of memoryCache.keys()) {
        if (key.includes(pattern.replace('*', ''))) {
          memoryCache.delete(key);
        }
      }
    } catch (err) {
      logger.error('Cache delPattern error:', err);
    }
  },

  /**
   * Check if Redis is connected
   */
  isConnected(): boolean {
    return isRedisConnected;
  },
};

// Cache key generators for different feed types
export const feedCacheKeys = {
  default: (page: number) => `feed:default:${page}`,
  latest: (page: number) => `feed:latest:${page}`,
  trending: (page: number) => `feed:trending:${page}`,
  relatable: (page: number) => `feed:relatable:${page}`,
  commented: (page: number) => `feed:commented:${page}`,
  nightMode: (page: number) => `feed:night:${page}`,
  byTag: (tag: string, sort: string, page: number) => `feed:tag:${tag}:${sort}:${page}`,
  count: (type: string) => `count:${type}`,
};

// Cache TTLs in seconds - Optimized for performance
// Higher TTLs = better LCP, but less fresh content
// Trade-off: 60s delay in new posts appearing is acceptable for performance gains
export const CACHE_TTL = {
  FEED: 60, // 60 seconds for feeds (balance between freshness and performance)
  FEED_TRENDING: 120, // 2 minutes for trending (changes less frequently)
  FEED_TOP: 300, // 5 minutes for top/relatable (stable content)
  COUNT: 300, // 5 minutes for counts
  TAGS: 900, // 15 minutes for tag list (rarely changes)
  POST_DETAIL: 60, // 60 seconds for individual posts
  USER_POSTS: 120, // 2 minutes for user's posts
};

export default redis;
