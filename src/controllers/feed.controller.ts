import { Request, Response } from 'express';
import { eq, and, desc, gte, or, inArray, sql, count } from 'drizzle-orm';
import { db, posts, tags } from '../config/database.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { cache, feedCacheKeys, CACHE_TTL } from '../config/redis.js';

// Helper to check if it's night mode time (10 PM - 2 AM)
const isNightModeTime = (): boolean => {
  const hour = new Date().getHours();
  return hour >= 22 || hour < 2;
};

// Default tags (fallback if no tags in database) - Hindi translations
const defaultTags = [
  { slug: 'sexual-confession', name: 'Sexual Confession', nameHindi: 'यौन कन्फेशन', namePunjabi: 'ਜਿਨਸੀ ਇਕਰਾਰ' },
  { slug: 'fantasy-kinks', name: 'Fantasy / Kinks', nameHindi: 'फैंटसी / किंक्स', namePunjabi: 'ਫੈਂਟਸੀ' },
  { slug: 'relationship-affair', name: 'Relationship', nameHindi: 'रिश्ता / अफेयर', namePunjabi: 'ਰਿਸ਼ਤਾ' },
  { slug: 'guilt-regret', name: 'Guilt / Regret', nameHindi: 'अपराधबोध / पछतावा', namePunjabi: 'ਦੋਸ਼ / ਪਛਤਾਵਾ' },
  { slug: 'cheating', name: 'Cheating', nameHindi: 'धोखा / बेवफाई', namePunjabi: 'ਧੋਖਾ' },
  { slug: 'one-night-story', name: 'One Night Story', nameHindi: 'एक रात की कहानी', namePunjabi: 'ਇੱਕ ਰਾਤ ਦੀ ਕਹਾਣੀ' },
  { slug: 'adult-advice', name: 'Adult Advice', nameHindi: 'वयस्क सलाह', namePunjabi: 'ਬਾਲਗ ਸਲਾਹ' },
  { slug: 'dark-thoughts', name: 'Dark Thoughts', nameHindi: 'गहरे विचार', namePunjabi: 'ਹਨੇਰੇ ਵਿਚਾਰ' },
  { slug: 'curiosity-question', name: 'Curiosity / Question', nameHindi: 'जिज्ञासा / सवाल', namePunjabi: 'ਉਤਸੁਕਤਾ / ਸਵਾਲ' },
];

// Get available tags for posting (public)
export const getAvailableTags = asyncHandler(
  async (req: Request, res: Response) => {
    try {
      // Try to get tags from database
      const tagsList = await db
        .select()
        .from(tags)
        .where(eq(tags.isActive, true))
        .orderBy(desc(tags.postCount));

      if (tagsList.length > 0) {
        res.json({
          success: true,
          data: {
            tags: tagsList.map((tag) => ({
              id: tag.slug,
              slug: tag.slug,
              name: tag.name,
              nameHindi: tag.nameHindi,
              namePunjabi: tag.namePunjabi,
              description: tag.description,
              color: tag.color,
              postCount: tag.postCount,
            })),
          },
        });
      } else {
        // Return default tags if no tags in database
        res.json({
          success: true,
          data: {
            tags: defaultTags.map((tag) => ({
              id: tag.slug,
              slug: tag.slug,
              name: tag.name,
              nameHindi: tag.nameHindi,
              namePunjabi: tag.namePunjabi,
              description: null,
              color: '#6366f1',
              postCount: 0,
            })),
          },
        });
      }
    } catch (error) {
      // If tags table doesn't exist yet, return default tags
      res.json({
        success: true,
        data: {
          tags: defaultTags.map((tag) => ({
            id: tag.slug,
            slug: tag.slug,
            name: tag.name,
            nameHindi: tag.nameHindi,
            namePunjabi: tag.namePunjabi,
            description: null,
            color: '#6366f1',
            postCount: 0,
          })),
        },
      });
    }
  }
);

// Default items per page for optimal performance
const DEFAULT_PAGE_SIZE = 15;

// Time decay constants for trending algorithm
const DAY_IN_MS = 86400000;
// Trending decay: 6 hours = 21600 seconds (hardcoded in SQL for performance)

/**
 * DEFAULT FEED - Shows TRENDING content with time-decay algorithm
 * This is the main entry point for /feed
 * Optimized for performance with proper indexing and limited time window
 *
 * Trending decay cycle: 6 hours
 * - Posts less than 6 hours old get maximum boost
 * - Posts decay rapidly after 6 hours
 * - Creates fresh trending content every 6 hours
 */
export const getDefaultFeed = asyncHandler(
  async (req: Request, res: Response) => {
    const page = parseInt(req.query.page as string) || 1;
    const limit = Math.min(parseInt(req.query.limit as string) || DEFAULT_PAGE_SIZE, 30);
    const offset = (page - 1) * limit;

    // Check cache first
    const cacheKey = feedCacheKeys.default(page);
    const cached = await cache.get<any>(cacheKey);
    if (cached) {
      return res.json(cached);
    }

    // Use 7-day window for trending (with 6-hour decay cycle)
    const sevenDaysAgo = new Date(Date.now() - 7 * DAY_IN_MS);

    // Trending score formula with 6-hour decay cycle:
    // engagement_score = upvotes + (comments * 2) + relatable + hot + feltThis
    // time_decay = 1 / (1 + hours_since_post / 6)
    // final_score = engagement_score * time_decay
    // Posts older than 6 hours decay significantly, refreshing trending every 6 hours
    const postsList = await db.query.posts.findMany({
      where: and(
        eq(posts.isDeleted, false),
        eq(posts.isSoftDeleted, false),
        gte(posts.createdAt, sevenDaysAgo)
      ),
      orderBy: [
        // Trending score with 6-hour decay (21600 seconds) - newer posts get strong boost
        desc(
          sql`(${posts.upvotes} + ${posts.commentCount} * 2 + ${posts.reactionRelatable} + ${posts.reactionHot} + ${posts.reactionFeltThis}) / (1.0 + EXTRACT(EPOCH FROM (NOW() - ${posts.createdAt})) / 21600.0)`
        ),
        desc(posts.createdAt),
      ],
      offset,
      limit,
      with: {
        author: {
          columns: {
            id: true,
            username: true,
          },
        },
      },
    });

    // If no trending posts in 7 days, fallback to latest
    if (postsList.length === 0 && page === 1) {
      const latestPosts = await db.query.posts.findMany({
        where: and(eq(posts.isDeleted, false), eq(posts.isSoftDeleted, false)),
        orderBy: [desc(posts.createdAt)],
        limit,
        with: {
          author: {
            columns: {
              id: true,
              username: true,
            },
          },
        },
      });

      // Get count from cache or compute (only on page 1)
      const countCacheKey = feedCacheKeys.count('latest');
      let total = await cache.get<number>(countCacheKey);
      if (total === null) {
        const [{ total: dbTotal }] = await db
          .select({ total: count() })
          .from(posts)
          .where(and(eq(posts.isDeleted, false), eq(posts.isSoftDeleted, false)));
        total = dbTotal;
        await cache.set(countCacheKey, total, CACHE_TTL.COUNT);
      }

      const response = {
        success: true,
        data: {
          posts: latestPosts,
          feedType: 'latest_fallback',
          pagination: { page, limit, total, pages: Math.ceil(total / limit) },
        },
      };
      await cache.set(cacheKey, response, CACHE_TTL.FEED);
      return res.json(response);
    }

    // Get count from cache or compute (only compute fresh on page 1)
    const countCacheKey = feedCacheKeys.count('trending');
    let total = await cache.get<number>(countCacheKey);
    if (total === null || page === 1) {
      const [{ total: dbTotal }] = await db
        .select({ total: count() })
        .from(posts)
        .where(
          and(
            eq(posts.isDeleted, false),
            eq(posts.isSoftDeleted, false),
            gte(posts.createdAt, sevenDaysAgo)
          )
        );
      total = dbTotal;
      await cache.set(countCacheKey, total, CACHE_TTL.COUNT);
    }

    const response = {
      success: true,
      data: {
        posts: postsList,
        feedType: 'trending',
        pagination: { page, limit, total, pages: Math.ceil(total / limit) },
      },
    };

    // Cache the response
    await cache.set(cacheKey, response, CACHE_TTL.FEED);

    res.json(response);
  }
);

// Get latest feed
export const getLatestFeed = asyncHandler(
  async (req: Request, res: Response) => {
    const page = parseInt(req.query.page as string) || 1;
    const limit = Math.min(parseInt(req.query.limit as string) || DEFAULT_PAGE_SIZE, 30);
    const offset = (page - 1) * limit;

    // Check cache first
    const cacheKey = feedCacheKeys.latest(page);
    const cached = await cache.get<any>(cacheKey);
    if (cached) {
      return res.json(cached);
    }

    const postsList = await db.query.posts.findMany({
      where: and(eq(posts.isDeleted, false), eq(posts.isSoftDeleted, false)),
      orderBy: [desc(posts.createdAt)],
      offset,
      limit,
      with: {
        author: {
          columns: {
            id: true,
            username: true,
          },
        },
      },
    });

    // Get count from cache or compute
    const countCacheKey = feedCacheKeys.count('latest');
    let total = await cache.get<number>(countCacheKey);
    if (total === null) {
      const [{ total: dbTotal }] = await db
        .select({ total: count() })
        .from(posts)
        .where(and(eq(posts.isDeleted, false), eq(posts.isSoftDeleted, false)));
      total = dbTotal;
      await cache.set(countCacheKey, total, CACHE_TTL.COUNT);
    }

    const response = {
      success: true,
      data: {
        posts: postsList,
        pagination: { page, limit, total, pages: Math.ceil(total / limit) },
      },
    };

    await cache.set(cacheKey, response, CACHE_TTL.FEED);
    res.json(response);
  }
);

// Get trending feed (based on engagement in last 24 hours)
export const getTrendingFeed = asyncHandler(
  async (req: Request, res: Response) => {
    const page = parseInt(req.query.page as string) || 1;
    const limit = Math.min(parseInt(req.query.limit as string) || DEFAULT_PAGE_SIZE, 30);
    const offset = (page - 1) * limit;

    // Check cache first
    const cacheKey = feedCacheKeys.trending(page);
    const cached = await cache.get<any>(cacheKey);
    if (cached) {
      return res.json(cached);
    }

    const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);

    // Use raw SQL for complex aggregation
    const postsList = await db.query.posts.findMany({
      where: and(
        eq(posts.isDeleted, false),
        eq(posts.isSoftDeleted, false),
        gte(posts.createdAt, oneDayAgo)
      ),
      orderBy: [
        desc(
          sql`${posts.upvotes} + ${posts.commentCount} * 2 + ${posts.reactionRelatable} + ${posts.reactionHot} + ${posts.reactionFeltThis}`
        ),
        desc(posts.createdAt),
      ],
      offset,
      limit,
      with: {
        author: {
          columns: {
            id: true,
            username: true,
          },
        },
      },
    });

    // Get count from cache or compute
    const countCacheKey = feedCacheKeys.count('trending24h');
    let total = await cache.get<number>(countCacheKey);
    if (total === null) {
      const [{ total: dbTotal }] = await db
        .select({ total: count() })
        .from(posts)
        .where(
          and(
            eq(posts.isDeleted, false),
            eq(posts.isSoftDeleted, false),
            gte(posts.createdAt, oneDayAgo)
          )
        );
      total = dbTotal;
      await cache.set(countCacheKey, total, CACHE_TTL.COUNT);
    }

    const response = {
      success: true,
      data: {
        posts: postsList,
        pagination: { page, limit, total, pages: Math.ceil(total / limit) },
      },
    };

    await cache.set(cacheKey, response, CACHE_TTL.FEED);
    res.json(response);
  }
);

// Get most relatable feed
export const getMostRelatableFeed = asyncHandler(
  async (req: Request, res: Response) => {
    const page = parseInt(req.query.page as string) || 1;
    const limit = Math.min(parseInt(req.query.limit as string) || DEFAULT_PAGE_SIZE, 30);
    const offset = (page - 1) * limit;

    // Check cache first
    const cacheKey = feedCacheKeys.relatable(page);
    const cached = await cache.get<any>(cacheKey);
    if (cached) {
      return res.json(cached);
    }

    const postsList = await db.query.posts.findMany({
      where: and(eq(posts.isDeleted, false), eq(posts.isSoftDeleted, false)),
      orderBy: [desc(posts.reactionRelatable), desc(posts.createdAt)],
      offset,
      limit,
      with: {
        author: {
          columns: {
            id: true,
            username: true,
          },
        },
      },
    });

    // Use cached latest count (same filter)
    const countCacheKey = feedCacheKeys.count('latest');
    let total = await cache.get<number>(countCacheKey);
    if (total === null) {
      const [{ total: dbTotal }] = await db
        .select({ total: count() })
        .from(posts)
        .where(and(eq(posts.isDeleted, false), eq(posts.isSoftDeleted, false)));
      total = dbTotal;
      await cache.set(countCacheKey, total, CACHE_TTL.COUNT);
    }

    const response = {
      success: true,
      data: {
        posts: postsList,
        pagination: { page, limit, total, pages: Math.ceil(total / limit) },
      },
    };

    await cache.set(cacheKey, response, CACHE_TTL.FEED);
    res.json(response);
  }
);

// Get most commented feed
export const getMostCommentedFeed = asyncHandler(
  async (req: Request, res: Response) => {
    const page = parseInt(req.query.page as string) || 1;
    const limit = Math.min(parseInt(req.query.limit as string) || DEFAULT_PAGE_SIZE, 30);
    const offset = (page - 1) * limit;

    // Check cache first
    const cacheKey = feedCacheKeys.commented(page);
    const cached = await cache.get<any>(cacheKey);
    if (cached) {
      return res.json(cached);
    }

    const postsList = await db.query.posts.findMany({
      where: and(eq(posts.isDeleted, false), eq(posts.isSoftDeleted, false)),
      orderBy: [desc(posts.commentCount), desc(posts.createdAt)],
      offset,
      limit,
      with: {
        author: {
          columns: {
            id: true,
            username: true,
          },
        },
      },
    });

    // Use cached latest count (same filter)
    const countCacheKey = feedCacheKeys.count('latest');
    let total = await cache.get<number>(countCacheKey);
    if (total === null) {
      const [{ total: dbTotal }] = await db
        .select({ total: count() })
        .from(posts)
        .where(and(eq(posts.isDeleted, false), eq(posts.isSoftDeleted, false)));
      total = dbTotal;
      await cache.set(countCacheKey, total, CACHE_TTL.COUNT);
    }

    const response = {
      success: true,
      data: {
        posts: postsList,
        pagination: { page, limit, total, pages: Math.ceil(total / limit) },
      },
    };

    await cache.set(cacheKey, response, CACHE_TTL.FEED);
    res.json(response);
  }
);

// Get posts by tag
export const getByTag = asyncHandler(
  async (req: Request, res: Response) => {
    const { tag } = req.params;
    const page = parseInt(req.query.page as string) || 1;
    const limit = Math.min(parseInt(req.query.limit as string) || DEFAULT_PAGE_SIZE, 30);
    const sort = (req.query.sort as string) || 'latest';
    const offset = (page - 1) * limit;

    // Determine sort order based on sort parameter
    let orderByClause;
    switch (sort) {
      case 'trending':
        orderByClause = [
          desc(
            sql`${posts.upvotes} + ${posts.commentCount} * 2 + ${posts.reactionRelatable} + ${posts.reactionHot}`
          ),
          desc(posts.createdAt),
        ];
        break;
      case 'top':
        orderByClause = [desc(sql`${posts.upvotes} - ${posts.downvotes}`), desc(posts.createdAt)];
        break;
      case 'latest':
      default:
        orderByClause = [desc(posts.createdAt)];
        break;
    }

    // Use JSON contains for tags array
    const postsList = await db.query.posts.findMany({
      where: and(
        eq(posts.isDeleted, false),
        eq(posts.isSoftDeleted, false),
        sql`${posts.tags} @> ${JSON.stringify([tag])}::jsonb`
      ),
      orderBy: orderByClause,
      offset,
      limit,
      with: {
        author: {
          columns: {
            id: true,
            username: true,
          },
        },
      },
    });

    const [{ total }] = await db
      .select({ total: count() })
      .from(posts)
      .where(
        and(
          eq(posts.isDeleted, false),
          eq(posts.isSoftDeleted, false),
          sql`${posts.tags} @> ${JSON.stringify([tag])}::jsonb`
        )
      );

    res.json({
      success: true,
      data: {
        posts: postsList,
        tag,
        sort,
        pagination: { page, limit, total, pages: Math.ceil(total / limit) },
      },
    });
  }
);

// Search posts with PostgreSQL full-text search
export const searchPosts = asyncHandler(
  async (req: Request, res: Response) => {
    const { q, sort } = req.query;
    const page = parseInt(req.query.page as string) || 1;
    const limit = Math.min(parseInt(req.query.limit as string) || DEFAULT_PAGE_SIZE, 30);
    const offset = (page - 1) * limit;

    if (!q || typeof q !== 'string' || q.trim().length < 2) {
      return res.status(400).json({
        success: false,
        message: 'Search query must be at least 2 characters',
      });
    }

    const searchQuery = q.trim();
    // SECURITY: Create ILIKE pattern safely
    const ilikePart = `%${searchQuery}%`;

    // Determine sort order: 'new', 'top', 'comments', or 'relevance' (default)
    const sortBy = (sort as string) || 'relevance';

    // SECURITY FIX: Use parameterized queries instead of string interpolation
    // Build different queries based on sort to avoid dynamic ORDER BY (SQL injection risk)
    let searchResults;
    let countResult;

    if (sortBy === 'new') {
      // Sort by newest first
      searchResults = await db.execute(sql`
        WITH search_query AS (
          SELECT COALESCE(
            websearch_to_tsquery('english', ${searchQuery}),
            plainto_tsquery('english', ${searchQuery})
          ) AS query
        )
        SELECT
          p.id, p.author_id, p.author_alias, p.content,
          p.content_translated_hindi, p.content_translated_punjabi, p.content_translated_english,
          p.images, p.tags, p.nsfw_level, p.mood, p.advice_mode,
          p.expiry_option, p.expires_at, p.is_story, p.upvotes, p.downvotes,
          p.reaction_relatable, p.reaction_hot, p.reaction_felt_this,
          p.reaction_curious, p.reaction_sad, p.reaction_too_much,
          p.comment_count, p.created_at, p.updated_at,
          u.id AS user_id, u.username,
          ts_rank_cd(p.search_vector, sq.query, 32) AS rank,
          ts_headline('english', p.content, sq.query,
            'StartSel=<mark>, StopSel=</mark>, MaxWords=40, MinWords=20, ShortWord=3, HighlightAll=FALSE, MaxFragments=2, FragmentDelimiter= ... '
          ) AS snippet
        FROM posts p
        CROSS JOIN search_query sq
        LEFT JOIN users u ON p.author_id = u.id
        WHERE p.is_deleted = false AND p.is_soft_deleted = false
          AND (p.search_vector @@ sq.query OR p.content ILIKE ${ilikePart})
        ORDER BY p.created_at DESC
        LIMIT ${limit} OFFSET ${offset}
      `);
    } else if (sortBy === 'top') {
      // Sort by score (upvotes - downvotes)
      searchResults = await db.execute(sql`
        WITH search_query AS (
          SELECT COALESCE(
            websearch_to_tsquery('english', ${searchQuery}),
            plainto_tsquery('english', ${searchQuery})
          ) AS query
        )
        SELECT
          p.id, p.author_id, p.author_alias, p.content,
          p.content_translated_hindi, p.content_translated_punjabi, p.content_translated_english,
          p.images, p.tags, p.nsfw_level, p.mood, p.advice_mode,
          p.expiry_option, p.expires_at, p.is_story, p.upvotes, p.downvotes,
          p.reaction_relatable, p.reaction_hot, p.reaction_felt_this,
          p.reaction_curious, p.reaction_sad, p.reaction_too_much,
          p.comment_count, p.created_at, p.updated_at,
          u.id AS user_id, u.username,
          ts_rank_cd(p.search_vector, sq.query, 32) AS rank,
          ts_headline('english', p.content, sq.query,
            'StartSel=<mark>, StopSel=</mark>, MaxWords=40, MinWords=20, ShortWord=3, HighlightAll=FALSE, MaxFragments=2, FragmentDelimiter= ... '
          ) AS snippet
        FROM posts p
        CROSS JOIN search_query sq
        LEFT JOIN users u ON p.author_id = u.id
        WHERE p.is_deleted = false AND p.is_soft_deleted = false
          AND (p.search_vector @@ sq.query OR p.content ILIKE ${ilikePart})
        ORDER BY (p.upvotes - p.downvotes) DESC, p.created_at DESC
        LIMIT ${limit} OFFSET ${offset}
      `);
    } else if (sortBy === 'comments') {
      // Sort by comment count
      searchResults = await db.execute(sql`
        WITH search_query AS (
          SELECT COALESCE(
            websearch_to_tsquery('english', ${searchQuery}),
            plainto_tsquery('english', ${searchQuery})
          ) AS query
        )
        SELECT
          p.id, p.author_id, p.author_alias, p.content,
          p.content_translated_hindi, p.content_translated_punjabi, p.content_translated_english,
          p.images, p.tags, p.nsfw_level, p.mood, p.advice_mode,
          p.expiry_option, p.expires_at, p.is_story, p.upvotes, p.downvotes,
          p.reaction_relatable, p.reaction_hot, p.reaction_felt_this,
          p.reaction_curious, p.reaction_sad, p.reaction_too_much,
          p.comment_count, p.created_at, p.updated_at,
          u.id AS user_id, u.username,
          ts_rank_cd(p.search_vector, sq.query, 32) AS rank,
          ts_headline('english', p.content, sq.query,
            'StartSel=<mark>, StopSel=</mark>, MaxWords=40, MinWords=20, ShortWord=3, HighlightAll=FALSE, MaxFragments=2, FragmentDelimiter= ... '
          ) AS snippet
        FROM posts p
        CROSS JOIN search_query sq
        LEFT JOIN users u ON p.author_id = u.id
        WHERE p.is_deleted = false AND p.is_soft_deleted = false
          AND (p.search_vector @@ sq.query OR p.content ILIKE ${ilikePart})
        ORDER BY p.comment_count DESC, p.created_at DESC
        LIMIT ${limit} OFFSET ${offset}
      `);
    } else {
      // Default: sort by relevance
      searchResults = await db.execute(sql`
        WITH search_query AS (
          SELECT COALESCE(
            websearch_to_tsquery('english', ${searchQuery}),
            plainto_tsquery('english', ${searchQuery})
          ) AS query
        )
        SELECT
          p.id, p.author_id, p.author_alias, p.content,
          p.content_translated_hindi, p.content_translated_punjabi, p.content_translated_english,
          p.images, p.tags, p.nsfw_level, p.mood, p.advice_mode,
          p.expiry_option, p.expires_at, p.is_story, p.upvotes, p.downvotes,
          p.reaction_relatable, p.reaction_hot, p.reaction_felt_this,
          p.reaction_curious, p.reaction_sad, p.reaction_too_much,
          p.comment_count, p.created_at, p.updated_at,
          u.id AS user_id, u.username,
          ts_rank_cd(p.search_vector, sq.query, 32) AS rank,
          ts_headline('english', p.content, sq.query,
            'StartSel=<mark>, StopSel=</mark>, MaxWords=40, MinWords=20, ShortWord=3, HighlightAll=FALSE, MaxFragments=2, FragmentDelimiter= ... '
          ) AS snippet
        FROM posts p
        CROSS JOIN search_query sq
        LEFT JOIN users u ON p.author_id = u.id
        WHERE p.is_deleted = false AND p.is_soft_deleted = false
          AND (p.search_vector @@ sq.query OR p.content ILIKE ${ilikePart})
        ORDER BY CASE WHEN p.search_vector @@ sq.query
          THEN ts_rank_cd(p.search_vector, sq.query, 32) ELSE 0 END DESC, p.created_at DESC
        LIMIT ${limit} OFFSET ${offset}
      `);
    }

    // Get total count for pagination (parameterized)
    countResult = await db.execute(sql`
      WITH search_query AS (
        SELECT COALESCE(
          websearch_to_tsquery('english', ${searchQuery}),
          plainto_tsquery('english', ${searchQuery})
        ) AS query
      )
      SELECT COUNT(*) as total
      FROM posts p
      CROSS JOIN search_query sq
      WHERE p.is_deleted = false AND p.is_soft_deleted = false
        AND (p.search_vector @@ sq.query OR p.content ILIKE ${ilikePart})
    `);

    const total = parseInt((countResult.rows[0] as any)?.total || '0', 10);

    // Transform results to match the expected Post format
    const transformedPosts = (searchResults.rows as any[]).map((row) => ({
      id: row.id,
      authorId: row.author_id,
      authorAlias: row.author_alias,
      content: row.content,
      contentTranslatedHindi: row.content_translated_hindi,
      contentTranslatedPunjabi: row.content_translated_punjabi,
      contentTranslatedEnglish: row.content_translated_english,
      images: row.images,
      tags: row.tags,
      nsfwLevel: row.nsfw_level,
      mood: row.mood,
      adviceMode: row.advice_mode,
      expiryOption: row.expiry_option,
      expiresAt: row.expires_at,
      isStory: row.is_story,
      upvotes: row.upvotes,
      downvotes: row.downvotes,
      reactionRelatable: row.reaction_relatable,
      reactionHot: row.reaction_hot,
      reactionFeltThis: row.reaction_felt_this,
      reactionCurious: row.reaction_curious,
      reactionSad: row.reaction_sad,
      reactionTooMuch: row.reaction_too_much,
      commentCount: row.comment_count,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      author: {
        id: row.user_id,
        username: row.username,
      },
      // Search-specific fields
      snippet: row.snippet,
      relevanceScore: row.rank,
    }));

    res.json({
      success: true,
      data: {
        posts: transformedPosts,
        query: searchQuery,
        sort: sortBy,
        pagination: {
          page,
          limit,
          total,
          pages: Math.ceil(total / limit),
        },
      },
    });
  }
);

// Search suggestions (autocomplete)
export const getSearchSuggestions = asyncHandler(
  async (req: Request, res: Response) => {
    const { q } = req.query;

    if (!q || typeof q !== 'string' || q.trim().length < 2) {
      return res.json({
        success: true,
        data: { suggestions: [] },
      });
    }

    const searchQuery = q.trim();
    // SECURITY: Create ILIKE pattern as separate variable for clarity
    // Drizzle's sql`` template properly parameterizes this value
    const searchPattern = `%${searchQuery}%`;

    // Get unique tags and moods that match the query
    const suggestions = await db.execute(sql`
      WITH tag_matches AS (
        SELECT DISTINCT jsonb_array_elements_text(tags) as suggestion, 'tag' as type
        FROM posts
        WHERE
          is_deleted = false
          AND is_soft_deleted = false
          AND EXISTS (
            SELECT 1 FROM jsonb_array_elements_text(tags) t
            WHERE t ILIKE ${searchPattern}
          )
        LIMIT 5
      ),
      content_matches AS (
        SELECT DISTINCT
          SUBSTRING(content FROM 1 FOR 50) || '...' as suggestion,
          'content' as type
        FROM posts
        WHERE
          is_deleted = false
          AND is_soft_deleted = false
          AND content ILIKE ${searchPattern}
        LIMIT 5
      )
      SELECT suggestion, type FROM tag_matches
      UNION ALL
      SELECT suggestion, type FROM content_matches
      LIMIT 10
    `);

    res.json({
      success: true,
      data: {
        suggestions: (suggestions.rows as any[]).map((row) => ({
          text: row.suggestion,
          type: row.type,
        })),
      },
    });
  }
);

// Night mode tags - hardcoded for security (no user input)
const NIGHT_MODE_TAGS = [
  'sexual-confession',
  'fantasy-kinks',
  'one-night-story',
  'guilt-regret',
  'dark-thoughts',
];

// Night mode feed (emotional/NSFW heavy)
export const getNightModeFeed = asyncHandler(
  async (req: Request, res: Response) => {
    const page = parseInt(req.query.page as string) || 1;
    const limit = Math.min(parseInt(req.query.limit as string) || DEFAULT_PAGE_SIZE, 30);
    const offset = (page - 1) * limit;

    // SECURITY FIX: Use parameterized query instead of sql.raw()
    const whereCondition = and(
      eq(posts.isDeleted, false),
      eq(posts.isSoftDeleted, false),
      or(
        sql`${posts.tags} ?| ARRAY[${sql.join(NIGHT_MODE_TAGS.map(t => sql`${t}`), sql`, `)}]`,
        inArray(posts.nsfwLevel, ['explicit', 'extreme']),
        inArray(posts.mood, ['horny', 'lonely', 'guilty'])
      )
    );

    const postsList = await db.query.posts.findMany({
      where: whereCondition,
      orderBy: [desc(posts.createdAt)],
      offset,
      limit,
      with: {
        author: {
          columns: {
            id: true,
            username: true,
          },
        },
      },
    });

    const [{ total }] = await db
      .select({ total: count() })
      .from(posts)
      .where(whereCondition);

    res.json({
      success: true,
      data: {
        posts: postsList,
        isNightMode: isNightModeTime(),
        pagination: { page, limit, total, pages: Math.ceil(total / limit) },
      },
    });
  }
);

// Kahaniya tags - posts with these tags appear in Kahaniya (Stories) community
const KAHANIYA_TAGS = [
  'sexual-confession',
  'fantasy-kinks',
  'one-night-story',
  'cheating',
  'dark-thoughts',
];

/**
 * KAHANIYA FEED - Tag-based community feed (Hindi stories)
 * Shows posts that have any of the Kahaniya tags
 * Supports sorting: trending, latest, hot, relatable
 */
export const getKahaniyaFeed = asyncHandler(
  async (req: Request, res: Response) => {
    const page = parseInt(req.query.page as string) || 1;
    const limit = Math.min(parseInt(req.query.limit as string) || DEFAULT_PAGE_SIZE, 30);
    const sort = (req.query.sort as string) || 'trending';
    const offset = (page - 1) * limit;

    // Cache key includes sort option
    const cacheKey = `feed:kahaniya:${sort}:${page}`;
    const cached = await cache.get<any>(cacheKey);
    if (cached) {
      return res.json(cached);
    }

    // Filter: posts with any of the Kahaniya tags
    // Using PostgreSQL ?| operator to check if tags array contains any of the specified tags
    const baseWhere = and(
      eq(posts.isDeleted, false),
      eq(posts.isSoftDeleted, false),
      sql`${posts.tags} ?| ARRAY[${sql.join(KAHANIYA_TAGS.map(t => sql`${t}`), sql`, `)}]`
    );

    // Determine sort order
    let orderByClause;
    switch (sort) {
      case 'latest':
        orderByClause = [desc(posts.createdAt)];
        break;
      case 'hot':
        // Hot = high engagement reactions (hot + feltThis)
        orderByClause = [
          desc(sql`${posts.reactionHot} + ${posts.reactionFeltThis}`),
          desc(posts.createdAt),
        ];
        break;
      case 'relatable':
        orderByClause = [desc(posts.reactionRelatable), desc(posts.createdAt)];
        break;
      case 'trending':
      default:
        // Trending with time decay (6-hour cycle)
        orderByClause = [
          desc(
            sql`(${posts.upvotes} + ${posts.commentCount} * 2 + ${posts.reactionRelatable} + ${posts.reactionHot} + ${posts.reactionFeltThis}) / (1.0 + EXTRACT(EPOCH FROM (NOW() - ${posts.createdAt})) / 21600.0)`
          ),
          desc(posts.createdAt),
        ];
        break;
    }

    const postsList = await db.query.posts.findMany({
      where: baseWhere,
      orderBy: orderByClause,
      offset,
      limit,
      with: {
        author: {
          columns: {
            id: true,
            username: true,
          },
        },
      },
    });

    // Get count from cache or compute
    const countCacheKey = `count:kahaniya`;
    let total = await cache.get<number>(countCacheKey);
    if (total === null) {
      const [{ total: dbTotal }] = await db
        .select({ total: count() })
        .from(posts)
        .where(baseWhere);
      total = dbTotal;
      await cache.set(countCacheKey, total, CACHE_TTL.COUNT);
    }

    const response = {
      success: true,
      data: {
        posts: postsList,
        community: 'kahaniya',
        sort,
        tags: KAHANIYA_TAGS,
        pagination: { page, limit, total, pages: Math.ceil(total / limit) },
      },
    };

    await cache.set(cacheKey, response, CACHE_TTL.FEED);
    res.json(response);
  }
);
