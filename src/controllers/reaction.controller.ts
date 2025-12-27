import { Response } from 'express';
import { eq, and, sql } from 'drizzle-orm';
import { db, reactions, posts, commentReactions, comments } from '../config/database.js';
import { ApiError, asyncHandler } from '../middleware/errorHandler.js';
import { AuthRequest } from '../middleware/auth.js';

// Reaction field mapping
const reactionFieldMap: Record<string, keyof typeof posts> = {
  relatable: 'reactionRelatable',
  hot: 'reactionHot',
  feltThis: 'reactionFeltThis',
  curious: 'reactionCurious',
  sad: 'reactionSad',
  tooMuch: 'reactionTooMuch',
};

// Add reaction to post
export const addReaction = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const { postId } = req.params;
    const { reactionType } = req.body;

    const post = await db.query.posts.findFirst({
      where: eq(posts.id, postId),
    });

    if (!post || post.isDeleted) {
      throw new ApiError('Post not found', 404);
    }

    // Check if user already reacted
    const existingReaction = await db.query.reactions.findFirst({
      where: and(
        eq(reactions.userId, req.user!.id),
        eq(reactions.postId, postId)
      ),
    });

    if (existingReaction) {
      // Decrement old reaction count if different
      const oldType = existingReaction.reactionType;
      if (oldType && oldType !== reactionType) {
        const oldField = reactionFieldMap[oldType];
        if (oldField) {
          await db
            .update(posts)
            .set({
              [oldField]: sql`${posts[oldField]} - 1`,
            })
            .where(eq(posts.id, postId));
        }
      }

      // Update existing reaction
      await db
        .update(reactions)
        .set({
          reactionType,
          updatedAt: new Date(),
        })
        .where(eq(reactions.id, existingReaction.id));
    } else {
      // Create new reaction
      await db.insert(reactions).values({
        userId: req.user!.id,
        postId,
        reactionType,
      });
    }

    // Increment new reaction count
    if (reactionType) {
      const newField = reactionFieldMap[reactionType];
      if (newField) {
        await db
          .update(posts)
          .set({
            [newField]: sql`${posts[newField]} + 1`,
          })
          .where(eq(posts.id, postId));
      }
    }

    const reaction = await db.query.reactions.findFirst({
      where: and(
        eq(reactions.userId, req.user!.id),
        eq(reactions.postId, postId)
      ),
    });

    res.json({
      success: true,
      data: { reaction },
    });
  }
);

// Remove reaction
export const removeReaction = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const { postId } = req.params;

    const reaction = await db.query.reactions.findFirst({
      where: and(
        eq(reactions.userId, req.user!.id),
        eq(reactions.postId, postId)
      ),
    });

    if (!reaction) {
      throw new ApiError('Reaction not found', 404);
    }

    // Decrement reaction count
    if (reaction.reactionType) {
      const field = reactionFieldMap[reaction.reactionType];
      if (field) {
        await db
          .update(posts)
          .set({
            [field]: sql`${posts[field]} - 1`,
          })
          .where(eq(posts.id, postId));
      }
    }

    await db.delete(reactions).where(eq(reactions.id, reaction.id));

    res.json({
      success: true,
      message: 'Reaction removed',
    });
  }
);

// Vote on post
export const votePost = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const { postId } = req.params;
    const { voteType } = req.body;

    const post = await db.query.posts.findFirst({
      where: eq(posts.id, postId),
    });

    if (!post || post.isDeleted) {
      throw new ApiError('Post not found', 404);
    }

    const existingReaction = await db.query.reactions.findFirst({
      where: and(
        eq(reactions.userId, req.user!.id),
        eq(reactions.postId, postId)
      ),
    });

    // Prepare vote count updates
    const updates: Record<string, any> = {};

    if (existingReaction) {
      const oldVote = existingReaction.voteType;
      if (oldVote === 'upvote') {
        updates.upvotes = sql`${posts.upvotes} - 1`;
      }
      if (oldVote === 'downvote') {
        updates.downvotes = sql`${posts.downvotes} - 1`;
      }

      await db
        .update(reactions)
        .set({
          voteType,
          updatedAt: new Date(),
        })
        .where(eq(reactions.id, existingReaction.id));
    } else {
      await db.insert(reactions).values({
        userId: req.user!.id,
        postId,
        voteType,
      });
    }

    if (voteType === 'upvote') {
      updates.upvotes = updates.upvotes
        ? sql`${updates.upvotes} + 1`
        : sql`${posts.upvotes} + 1`;
    }
    if (voteType === 'downvote') {
      updates.downvotes = updates.downvotes
        ? sql`${updates.downvotes} + 1`
        : sql`${posts.downvotes} + 1`;
    }

    if (Object.keys(updates).length > 0) {
      await db.update(posts).set(updates).where(eq(posts.id, postId));
    }

    const updatedPost = await db.query.posts.findFirst({
      where: eq(posts.id, postId),
      columns: {
        upvotes: true,
        downvotes: true,
      },
    });

    res.json({
      success: true,
      data: {
        upvotes: updatedPost?.upvotes || 0,
        downvotes: updatedPost?.downvotes || 0,
      },
    });
  }
);

// Remove vote
export const removeVote = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const { postId } = req.params;

    const reaction = await db.query.reactions.findFirst({
      where: and(
        eq(reactions.userId, req.user!.id),
        eq(reactions.postId, postId)
      ),
    });

    if (!reaction || !reaction.voteType) {
      throw new ApiError('Vote not found', 404);
    }

    const post = await db.query.posts.findFirst({
      where: eq(posts.id, postId),
    });

    if (post) {
      const updates: Record<string, any> = {};
      if (reaction.voteType === 'upvote') {
        updates.upvotes = sql`${posts.upvotes} - 1`;
      }
      if (reaction.voteType === 'downvote') {
        updates.downvotes = sql`${posts.downvotes} - 1`;
      }

      if (Object.keys(updates).length > 0) {
        await db.update(posts).set(updates).where(eq(posts.id, postId));
      }
    }

    await db
      .update(reactions)
      .set({
        voteType: null,
        updatedAt: new Date(),
      })
      .where(eq(reactions.id, reaction.id));

    res.json({
      success: true,
      message: 'Vote removed',
    });
  }
);

// Get user's reaction on post
export const getMyReaction = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const { postId } = req.params;

    const reaction = await db.query.reactions.findFirst({
      where: and(
        eq(reactions.userId, req.user!.id),
        eq(reactions.postId, postId)
      ),
    });

    res.json({
      success: true,
      data: {
        reaction: reaction
          ? {
              reactionType: reaction.reactionType,
              voteType: reaction.voteType,
            }
          : null,
      },
    });
  }
);

// ============ COMMENT VOTING ============

// Vote on comment
export const voteComment = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const { commentId } = req.params;
    const { voteType } = req.body;

    const comment = await db.query.comments.findFirst({
      where: eq(comments.id, commentId),
    });

    if (!comment || comment.isDeleted) {
      throw new ApiError('Comment not found', 404);
    }

    const existingVote = await db.query.commentReactions.findFirst({
      where: and(
        eq(commentReactions.userId, req.user!.id),
        eq(commentReactions.commentId, commentId)
      ),
    });

    // Prepare vote count updates
    const updates: Record<string, any> = {};

    if (existingVote) {
      const oldVote = existingVote.voteType;
      if (oldVote === 'upvote') {
        updates.upvotes = sql`${comments.upvotes} - 1`;
      }
      if (oldVote === 'downvote') {
        updates.downvotes = sql`${comments.downvotes} - 1`;
      }

      await db
        .update(commentReactions)
        .set({
          voteType,
          updatedAt: new Date(),
        })
        .where(eq(commentReactions.id, existingVote.id));
    } else {
      await db.insert(commentReactions).values({
        userId: req.user!.id,
        commentId,
        voteType,
      });
    }

    if (voteType === 'upvote') {
      updates.upvotes = updates.upvotes
        ? sql`${updates.upvotes} + 1`
        : sql`${comments.upvotes} + 1`;
    }
    if (voteType === 'downvote') {
      updates.downvotes = updates.downvotes
        ? sql`${updates.downvotes} + 1`
        : sql`${comments.downvotes} + 1`;
    }

    if (Object.keys(updates).length > 0) {
      await db.update(comments).set(updates).where(eq(comments.id, commentId));
    }

    const updatedComment = await db.query.comments.findFirst({
      where: eq(comments.id, commentId),
      columns: {
        upvotes: true,
        downvotes: true,
      },
    });

    res.json({
      success: true,
      data: {
        upvotes: updatedComment?.upvotes || 0,
        downvotes: updatedComment?.downvotes || 0,
      },
    });
  }
);

// Remove comment vote
export const removeCommentVote = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const { commentId } = req.params;

    const vote = await db.query.commentReactions.findFirst({
      where: and(
        eq(commentReactions.userId, req.user!.id),
        eq(commentReactions.commentId, commentId)
      ),
    });

    if (!vote) {
      throw new ApiError('Vote not found', 404);
    }

    const comment = await db.query.comments.findFirst({
      where: eq(comments.id, commentId),
    });

    if (comment) {
      const updates: Record<string, any> = {};
      if (vote.voteType === 'upvote') {
        updates.upvotes = sql`${comments.upvotes} - 1`;
      }
      if (vote.voteType === 'downvote') {
        updates.downvotes = sql`${comments.downvotes} - 1`;
      }

      if (Object.keys(updates).length > 0) {
        await db.update(comments).set(updates).where(eq(comments.id, commentId));
      }
    }

    await db.delete(commentReactions).where(eq(commentReactions.id, vote.id));

    res.json({
      success: true,
      message: 'Vote removed',
    });
  }
);

// Get user's vote on a comment
export const getMyCommentVote = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const { commentId } = req.params;

    const vote = await db.query.commentReactions.findFirst({
      where: and(
        eq(commentReactions.userId, req.user!.id),
        eq(commentReactions.commentId, commentId)
      ),
    });

    res.json({
      success: true,
      data: {
        voteType: vote ? vote.voteType : null,
      },
    });
  }
);
