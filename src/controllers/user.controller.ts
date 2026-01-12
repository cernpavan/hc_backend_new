import { Response } from 'express';
import bcrypt from 'bcryptjs';
import { eq, and, gte, desc, sql } from 'drizzle-orm';
import { db, users, posts, comments, reactions } from '../config/database.js';
import { ApiError, asyncHandler } from '../middleware/errorHandler.js';
import { AuthRequest } from '../middleware/auth.js';

// Get profile
export const getProfile = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const user = await db.query.users.findFirst({
      where: eq(users.id, req.user!.id),
      columns: {
        password: false,
      },
    });

    if (!user) {
      throw new ApiError('User not found', 404);
    }

    res.json({
      success: true,
      data: { user },
    });
  }
);

// Valid avatars list
const validAvatars = ['😎', '🦊', '🐱', '🐶', '🦁', '🐸', '🐼', '🦄', '🐲', '🎭', '👻', '🤖', '👽', '🦋', '🐙', '🦉', '🐝', '🌸', '⭐', '🔥'];

// Update settings
export const updateSettings = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const { language, showNsfw, theme, avatar } = req.body;

    const user = await db.query.users.findFirst({
      where: eq(users.id, req.user!.id),
    });

    if (!user) {
      throw new ApiError('User not found', 404);
    }

    const updates: Record<string, any> = { updatedAt: new Date() };
    if (language) updates.language = language;
    if (typeof showNsfw === 'boolean') updates.showNsfw = showNsfw;
    if (theme) updates.theme = theme;
    if (avatar && validAvatars.includes(avatar)) updates.avatar = avatar;

    const [updatedUser] = await db
      .update(users)
      .set(updates)
      .where(eq(users.id, req.user!.id))
      .returning({
        language: users.language,
        showNsfw: users.showNsfw,
        theme: users.theme,
        avatar: users.avatar,
      });

    res.json({
      success: true,
      data: {
        user: updatedUser,
      },
    });
  }
);

// Change username (limited to 3 times)
export const changeUsername = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const { newUsername } = req.body;

    const user = await db.query.users.findFirst({
      where: eq(users.id, req.user!.id),
    });

    if (!user) {
      throw new ApiError('User not found', 404);
    }

    if (user.usernameChangesLeft <= 0) {
      throw new ApiError('No username changes remaining', 400);
    }

    // Check if username is taken
    const existing = await db.query.users.findFirst({
      where: eq(users.username, newUsername),
    });

    if (existing) {
      throw new ApiError('Username already taken', 400);
    }

    const [updatedUser] = await db
      .update(users)
      .set({
        username: newUsername,
        usernameChangesLeft: user.usernameChangesLeft - 1,
        updatedAt: new Date(),
      })
      .where(eq(users.id, req.user!.id))
      .returning({
        username: users.username,
        usernameChangesLeft: users.usernameChangesLeft,
      });

    res.json({
      success: true,
      data: {
        username: updatedUser.username,
        changesRemaining: updatedUser.usernameChangesLeft,
      },
    });
  }
);

// Change password
export const changePassword = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const { currentPassword, newPassword } = req.body;

    const user = await db.query.users.findFirst({
      where: eq(users.id, req.user!.id),
    });

    if (!user) {
      throw new ApiError('User not found', 404);
    }

    const isMatch = await bcrypt.compare(currentPassword, user.password);
    if (!isMatch) {
      throw new ApiError('Current password is incorrect', 400);
    }

    const saltRounds = parseInt(process.env.BCRYPT_SALT_ROUNDS || '12');
    const hashedPassword = await bcrypt.hash(newPassword, saltRounds);

    await db
      .update(users)
      .set({
        password: hashedPassword,
        updatedAt: new Date(),
      })
      .where(eq(users.id, req.user!.id));

    res.json({
      success: true,
      message: 'Password changed successfully',
    });
  }
);

// Delete account (user can only delete their own account)
export const deleteAccount = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const { password } = req.body;

    // Optional password confirmation for security
    if (password) {
      const user = await db.query.users.findFirst({
        where: eq(users.id, req.user!.id),
      });

      if (!user) {
        throw new ApiError('User not found', 404);
      }

      const isMatch = await bcrypt.compare(password, user.password);
      if (!isMatch) {
        throw new ApiError('Invalid password', 400);
      }
    }

    // Delete user - cascade will handle posts, comments, reactions, etc.
    await db.delete(users).where(eq(users.id, req.user!.id));

    res.json({
      success: true,
      message: 'Account deleted successfully',
    });
  }
);

// Quick exit - clear session
export const quickExit = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    // In a stateless JWT system, we can't truly invalidate the token
    // The client should remove the token
    // We can log the quick exit for analytics

    res.json({
      success: true,
      message: 'Session cleared',
      redirect: 'https://www.google.com', // Neutral page
    });
  }
);

// Get user analytics
export const getUserAnalytics = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const { timeFilter = 'all' } = req.query;
    const userId = req.user!.id;

    // Calculate date range based on filter
    let dateFilter: Date | undefined;
    const now = new Date();

    switch (timeFilter) {
      case 'today':
        dateFilter = new Date(now.setHours(0, 0, 0, 0));
        break;
      case 'week':
        dateFilter = new Date(now.setDate(now.getDate() - 7));
        break;
      case 'month':
        dateFilter = new Date(now.setMonth(now.getMonth() - 1));
        break;
      default:
        dateFilter = undefined;
    }

    // Build where clause for posts
    const postWhere = dateFilter
      ? and(eq(posts.authorId, userId), gte(posts.createdAt, dateFilter))
      : eq(posts.authorId, userId);

    // Get user posts
    const userPosts = await db.query.posts.findMany({
      where: postWhere,
      columns: {
        id: true,
        title: true,
        upvotes: true,
        downvotes: true,
        commentCount: true,
        reactionRelatable: true,
        reactionHot: true,
        reactionFeltThis: true,
        reactionCurious: true,
        reactionSad: true,
        reactionTooMuch: true,
        createdAt: true,
      },
      orderBy: desc(posts.createdAt),
    });

    // Calculate stats
    const totalPosts = userPosts.length;
    const totalLikes = userPosts.reduce((sum, p) => sum + p.upvotes, 0);
    const totalComments = userPosts.reduce((sum, p) => sum + p.commentCount, 0);
    const totalReactions =
      userPosts.reduce((sum, p) => sum + p.reactionRelatable, 0) +
      userPosts.reduce((sum, p) => sum + p.reactionHot, 0) +
      userPosts.reduce((sum, p) => sum + p.reactionFeltThis, 0) +
      userPosts.reduce((sum, p) => sum + p.reactionCurious, 0) +
      userPosts.reduce((sum, p) => sum + p.reactionSad, 0) +
      userPosts.reduce((sum, p) => sum + p.reactionTooMuch, 0);

    // Find best post
    const bestPost = userPosts.reduce(
      (best, post) => {
        const score = post.upvotes * 2 + post.commentCount + post.reactionRelatable;
        const bestScore =
          best.upvotes * 2 + best.commentCount + (best.reactionRelatable || 0);
        return score > bestScore ? post : best;
      },
      userPosts[0] || null
    );

    // Calculate activity for last 7 days
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

    const recentPosts = await db.query.posts.findMany({
      where: and(eq(posts.authorId, userId), gte(posts.createdAt, sevenDaysAgo)),
      columns: {
        createdAt: true,
      },
    });

    // Group by day
    const activityByDay = Array.from({ length: 7 }, (_, i) => {
      const date = new Date();
      date.setDate(date.getDate() - (6 - i));
      date.setHours(0, 0, 0, 0);
      const nextDay = new Date(date);
      nextDay.setDate(nextDay.getDate() + 1);

      const count = recentPosts.filter((p) => {
        const postDate = new Date(p.createdAt);
        return postDate >= date && postDate < nextDay;
      }).length;

      return {
        date: date.toISOString().split('T')[0],
        count,
      };
    });

    // Calculate streak
    const allUserPosts = await db.query.posts.findMany({
      where: eq(posts.authorId, userId),
      columns: {
        createdAt: true,
      },
      orderBy: desc(posts.createdAt),
    });

    let streak = 0;
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    for (let i = 0; i < 365; i++) {
      const checkDate = new Date(today);
      checkDate.setDate(checkDate.getDate() - i);
      const nextDay = new Date(checkDate);
      nextDay.setDate(nextDay.getDate() + 1);

      const hasPost = allUserPosts.some((p) => {
        const postDate = new Date(p.createdAt);
        postDate.setHours(0, 0, 0, 0);
        return postDate >= checkDate && postDate < nextDay;
      });

      if (hasPost) {
        streak++;
      } else if (i > 0) {
        // Allow one day gap for today
        break;
      }
    }

    // Calculate engagement score
    const engagementScore = Math.min(
      100,
      Math.floor(
        totalPosts * 10 + totalLikes * 2 + totalComments * 3 + totalReactions * 1
      )
    );

    // Determine achievements
    const achievements = [];
    if (totalPosts >= 1) achievements.push('first-post');
    if (totalPosts >= 10) achievements.push('10-posts');
    if (totalPosts >= 50) achievements.push('50-posts');
    if (totalLikes >= 100) achievements.push('100-likes');
    if (totalLikes >= 500) achievements.push('500-likes');
    if (totalComments >= 50) achievements.push('50-comments');
    if (streak >= 7) achievements.push('week-streak');
    if (streak >= 30) achievements.push('month-streak');
    if (bestPost && bestPost.upvotes >= 50) achievements.push('trending-author');

    res.json({
      success: true,
      data: {
        stats: {
          totalPosts,
          totalLikes,
          totalComments,
          totalReactions,
          engagementScore,
        },
        bestPost: bestPost
          ? {
              id: bestPost.id,
              title: bestPost.title,
              upvotes: bestPost.upvotes,
              commentCount: bestPost.commentCount,
            }
          : null,
        activityGraph: activityByDay,
        streak,
        achievements,
        timeFilter,
      },
    });
  }
);
