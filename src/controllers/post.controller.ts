import { and, count, desc, eq, sql } from 'drizzle-orm';
import { Request, Response } from 'express';
import { validationResult } from 'express-validator';
import { communities, db, posts } from '../config/database.js';
import { cache } from '../config/redis.js';
import { AuthRequest } from '../middleware/auth.js';
import { ApiError, asyncHandler } from '../middleware/errorHandler.js';
import { uploadToStorage } from '../services/storage.service.js';


// Get posts with pagination
export const getPosts = asyncHandler(
  async (req: Request, res: Response) => {
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 20;
    const offset = (page - 1) * limit;

    const postsList = await db.query.posts.findMany({
      where: and(
        eq(posts.isDeleted, false),
        eq(posts.isSoftDeleted, false)
      ),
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
      .where(and(eq(posts.isDeleted, false), eq(posts.isSoftDeleted, false)));

    res.json({
      success: true,
      data: {
        posts: postsList,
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

// Get single post
export const getPost = asyncHandler(
  async (req: Request, res: Response) => {
    const post = await db.query.posts.findFirst({
      where: eq(posts.id, req.params.id),
      with: {
        author: {
          columns: {
            id: true,
            username: true,
          },
        },
      },
    });

    if (!post || post.isDeleted) {
      throw new ApiError('Post not found', 404);
    }

    res.json({
      success: true,
      data: { post },
    });
  }
);

// Create post
export const createPost = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      throw new ApiError(errors.array()[0].msg, 400);
    }

    const {
      title,
      content,
      tags,
      nsfwLevel,
      mood,
      adviceMode,
      expiryOption,
      isStory,
      authorAlias,
      communityId,
    } = req.body;

    // Validate community if provided
    if (communityId) {
      const community = await db.query.communities.findFirst({
        where: eq(communities.id, communityId),
      });
      if (!community) {
        throw new ApiError('Invalid community', 400);
      }
    }

    // Handle image uploads
    let imageUrls: string[] = [];
    if (req.files && Array.isArray(req.files)) {
      for (const file of req.files) {
        const url = await uploadToStorage(file);
        imageUrls.push(url);
      }
    }

    // Calculate expiry date if needed
    let expiresAt: Date | null = null;
    if (expiryOption && expiryOption !== 'never') {
      const now = new Date();
      switch (expiryOption) {
        case '24h':
          expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000);
          break;
        case '7d':
          expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
          break;
        case '30d':
          expiresAt = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
          break;
      }
    }

    const result = await db
      .insert(posts)
      .values({
        authorId: req.user!.id,
        authorAlias,
        communityId: communityId || null,
        title,
        content,
        tags: tags || [],
        nsfwLevel: nsfwLevel || 'normal',
        mood,
        adviceMode: adviceMode || 'just-sharing',
        expiryOption: expiryOption || 'never',
        expiresAt,
        isStory: isStory || false,
        images: imageUrls,
      })
      .returning();

    // Update community post count if community was selected
    if (communityId) {
      await db
        .update(communities)
        .set({
          postCount: sql`${communities.postCount} + 1`,
          updatedAt: new Date(),
        })
        .where(eq(communities.id, communityId));
    }

    const post = result[0];

    if (!post || !post.id) {
      throw new ApiError('Failed to create post', 500);
    }

    // Construct response with author info from current user
    const postWithAuthor = {
      ...post,
      author: {
        id: req.user!.id,
        username: req.user!.username,
      },
    };

    // Invalidate feed caches so new post appears immediately
    await Promise.all([
      cache.delPattern('feed:*'),
      cache.delPattern('count:*'),
    ]);

    res.status(201).json({
      success: true,
      data: { post: postWithAuthor },
    });
  }
);

// Update post
export const updatePost = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const post = await db.query.posts.findFirst({
      where: eq(posts.id, req.params.id),
    });

    if (!post) {
      throw new ApiError('Post not found', 404);
    }

    if (post.authorId !== req.user!.id) {
      throw new ApiError('Not authorized to update this post', 403);
    }

    const { title, content, tags, nsfwLevel, mood, adviceMode } = req.body;

    const [updatedPost] = await db
      .update(posts)
      .set({
        title: title || post.title,
        content: content || post.content,
        tags: tags || post.tags,
        nsfwLevel: nsfwLevel || post.nsfwLevel,
        mood: mood || post.mood,
        adviceMode: adviceMode || post.adviceMode,
        updatedAt: new Date(),
      })
      .where(eq(posts.id, req.params.id))
      .returning();

    res.json({
      success: true,
      data: { post: updatedPost },
    });
  }
);

// Delete post (user's own)
export const deletePost = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const post = await db.query.posts.findFirst({
      where: eq(posts.id, req.params.id),
    });

    if (!post) {
      throw new ApiError('Post not found', 404);
    }

    if (post.authorId !== req.user!.id) {
      throw new ApiError('Not authorized to delete this post', 403);
    }

    await db
      .update(posts)
      .set({ isDeleted: true, updatedAt: new Date() })
      .where(eq(posts.id, req.params.id));

    res.json({
      success: true,
      message: 'Post deleted successfully',
    });
  }
);

// Get my posts
export const getMyPosts = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 20;
    const offset = (page - 1) * limit;

    const postsList = await db.query.posts.findMany({
      where: and(
        eq(posts.authorId, req.user!.id),
        eq(posts.isDeleted, false)
      ),
      orderBy: [desc(posts.createdAt)],
      offset,
      limit,
    });

    const [{ total }] = await db
      .select({ total: count() })
      .from(posts)
      .where(and(eq(posts.authorId, req.user!.id), eq(posts.isDeleted, false)));

    res.json({
      success: true,
      data: {
        posts: postsList,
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
