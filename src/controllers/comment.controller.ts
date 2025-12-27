import { Response } from 'express';
import { eq, and, isNull, desc, count, sql } from 'drizzle-orm';
import { db, comments, posts } from '../config/database.js';
import { ApiError, asyncHandler } from '../middleware/errorHandler.js';
import { AuthRequest } from '../middleware/auth.js';

// Recursive function to fetch all nested replies
async function fetchNestedReplies(commentId: string, maxDepth: number = 10, currentDepth: number = 0): Promise<any[]> {
  if (currentDepth >= maxDepth) {
    return [];
  }

  const replies = await db.query.comments.findMany({
    where: and(
      eq(comments.parentCommentId, commentId),
      eq(comments.isDeleted, false)
    ),
    orderBy: [desc(comments.createdAt)],
    with: {
      author: {
        columns: {
          id: true,
          username: true,
        },
      },
    },
  });

  // Recursively fetch replies for each reply
  const repliesWithNested = await Promise.all(
    replies.map(async (reply) => ({
      ...reply,
      replies: await fetchNestedReplies(reply.id, maxDepth, currentDepth + 1),
    }))
  );

  return repliesWithNested;
}

// Get comments for a post
export const getComments = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const { postId } = req.params;
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 20;
    const offset = (page - 1) * limit;

    // Get root comments (no parent)
    const rootComments = await db.query.comments.findMany({
      where: and(
        eq(comments.postId, postId),
        isNull(comments.parentCommentId),
        eq(comments.isDeleted, false)
      ),
      orderBy: [desc(comments.createdAt)],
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

    // Fetch all nested replies recursively for each root comment
    const commentsWithAllReplies = await Promise.all(
      rootComments.map(async (comment) => ({
        ...comment,
        replies: await fetchNestedReplies(comment.id),
      }))
    );

    const [{ total }] = await db
      .select({ total: count() })
      .from(comments)
      .where(
        and(
          eq(comments.postId, postId),
          isNull(comments.parentCommentId),
          eq(comments.isDeleted, false)
        )
      );

    res.json({
      success: true,
      data: {
        comments: commentsWithAllReplies,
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

// Create comment
export const createComment = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const { postId } = req.params;
    const { content } = req.body;

    const post = await db.query.posts.findFirst({
      where: eq(posts.id, postId),
    });

    if (!post || post.isDeleted) {
      throw new ApiError('Post not found', 404);
    }

    if (post.isLocked) {
      throw new ApiError('Post is locked for comments', 403);
    }

    const [comment] = await db
      .insert(comments)
      .values({
        postId,
        authorId: req.user!.id,
        content,
      })
      .returning();

    // Update comment count
    await db
      .update(posts)
      .set({
        commentCount: sql`${posts.commentCount} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(posts.id, postId));

    // Fetch with author info
    const commentWithAuthor = await db.query.comments.findFirst({
      where: eq(comments.id, comment.id),
      with: {
        author: {
          columns: {
            id: true,
            username: true,
          },
        },
      },
    });

    res.status(201).json({
      success: true,
      data: { comment: { ...commentWithAuthor, replies: [] } },
    });
  }
);

// Reply to comment
export const replyToComment = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const { postId, parentId } = req.params;
    const { content } = req.body;

    const post = await db.query.posts.findFirst({
      where: eq(posts.id, postId),
    });

    if (!post || post.isDeleted) {
      throw new ApiError('Post not found', 404);
    }

    if (post.isLocked) {
      throw new ApiError('Post is locked for comments', 403);
    }

    const parentComment = await db.query.comments.findFirst({
      where: eq(comments.id, parentId),
    });

    if (!parentComment || parentComment.isDeleted) {
      throw new ApiError('Parent comment not found', 404);
    }

    const [reply] = await db
      .insert(comments)
      .values({
        postId,
        authorId: req.user!.id,
        content,
        parentCommentId: parentId,
      })
      .returning();

    // Update post comment count
    await db
      .update(posts)
      .set({
        commentCount: sql`${posts.commentCount} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(posts.id, postId));

    // Fetch with author info
    const replyWithAuthor = await db.query.comments.findFirst({
      where: eq(comments.id, reply.id),
      with: {
        author: {
          columns: {
            id: true,
            username: true,
          },
        },
      },
    });

    res.status(201).json({
      success: true,
      data: { comment: { ...replyWithAuthor, replies: [] } },
    });
  }
);

// Update comment
export const updateComment = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const { id } = req.params;
    const { content } = req.body;

    const comment = await db.query.comments.findFirst({
      where: eq(comments.id, id),
    });

    if (!comment || comment.isDeleted) {
      throw new ApiError('Comment not found', 404);
    }

    if (comment.authorId !== req.user!.id) {
      throw new ApiError('Not authorized to update this comment', 403);
    }

    const [updatedComment] = await db
      .update(comments)
      .set({
        content,
        updatedAt: new Date(),
      })
      .where(eq(comments.id, id))
      .returning();

    res.json({
      success: true,
      data: { comment: updatedComment },
    });
  }
);

// Delete comment
export const deleteComment = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const { id } = req.params;

    const comment = await db.query.comments.findFirst({
      where: eq(comments.id, id),
    });

    if (!comment || comment.isDeleted) {
      throw new ApiError('Comment not found', 404);
    }

    if (comment.authorId !== req.user!.id) {
      throw new ApiError('Not authorized to delete this comment', 403);
    }

    await db
      .update(comments)
      .set({
        isDeleted: true,
        updatedAt: new Date(),
      })
      .where(eq(comments.id, id));

    // Update post comment count
    await db
      .update(posts)
      .set({
        commentCount: sql`${posts.commentCount} - 1`,
        updatedAt: new Date(),
      })
      .where(eq(posts.id, comment.postId));

    res.json({
      success: true,
      message: 'Comment deleted successfully',
    });
  }
);
