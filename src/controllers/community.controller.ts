import { Request, Response } from 'express';
import { eq, desc, and, sql } from 'drizzle-orm';
import { db, communities, posts } from '../config/database.js';
import { ApiError, asyncHandler } from '../middleware/errorHandler.js';

// Get all communities
export const getCommunities = asyncHandler(
  async (req: Request, res: Response) => {
    const communitiesList = await db
      .select()
      .from(communities)
      .orderBy(desc(communities.postCount));

    res.json({
      success: true,
      data: { communities: communitiesList },
    });
  }
);

// Get single community by slug
export const getCommunityBySlug = asyncHandler(
  async (req: Request, res: Response) => {
    const { slug } = req.params;

    const community = await db.query.communities.findFirst({
      where: eq(communities.slug, slug),
    });

    if (!community) {
      throw new ApiError('Community not found', 404);
    }

    res.json({
      success: true,
      data: { community },
    });
  }
);

// Get posts in a community
export const getCommunityPosts = asyncHandler(
  async (req: Request, res: Response) => {
    const { slug } = req.params;
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 20;
    const offset = (page - 1) * limit;
    const filter = req.query.filter as string || 'latest';

    // Find community
    const community = await db.query.communities.findFirst({
      where: eq(communities.slug, slug),
    });

    if (!community) {
      throw new ApiError('Community not found', 404);
    }

    // Base query conditions
    const baseConditions = and(
      eq(posts.communityId, community.id),
      eq(posts.isDeleted, false),
      eq(posts.isSoftDeleted, false)
    );

    // Determine ordering based on filter
    let orderByClause;
    switch (filter) {
      case 'trending':
        // Trending: Most reactions + votes in last 24h
        orderByClause = [
          desc(sql`(${posts.upvotes} + ${posts.reactionRelatable} + ${posts.reactionHot} + ${posts.reactionFeltThis})`),
          desc(posts.createdAt),
        ];
        break;
      case 'relatable':
        orderByClause = [desc(posts.reactionRelatable), desc(posts.createdAt)];
        break;
      case 'commented':
        orderByClause = [desc(posts.commentCount), desc(posts.createdAt)];
        break;
      default: // latest
        orderByClause = [desc(posts.createdAt)];
    }

    // Get posts
    const postsList = await db.query.posts.findMany({
      where: baseConditions,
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
        community: {
          columns: {
            id: true,
            name: true,
            slug: true,
            icon: true,
            color: true,
          },
        },
      },
    });

    // Get total count
    const [{ total }] = await db
      .select({ total: sql<number>`count(*)::int` })
      .from(posts)
      .where(baseConditions);

    res.json({
      success: true,
      data: {
        posts: postsList,
        community,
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
