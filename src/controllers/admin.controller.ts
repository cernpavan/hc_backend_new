import { Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { eq, and, or, desc, gte, count, sql } from 'drizzle-orm';
import { db, admins, users, posts, comments, reports, communities, tags } from '../config/database.js';
import { ApiError, asyncHandler } from '../middleware/errorHandler.js';
import { AuthRequest } from '../middleware/auth.js';

// Generate admin token
const generateAdminToken = (admin: { id: string; username: string; role: string }): string => {
  const expiresIn = process.env.ADMIN_JWT_EXPIRES_IN || '24h';
  return jwt.sign(
    { id: admin.id, username: admin.username, role: admin.role },
    process.env.ADMIN_JWT_SECRET as string,
    { expiresIn } as jwt.SignOptions
  );
};

// Admin login
export const adminLogin = asyncHandler(
  async (req: Request, res: Response) => {
    const { username, password } = req.body;

    const admin = await db.query.admins.findFirst({
      where: and(eq(admins.username, username), eq(admins.isActive, true)),
    });

    if (!admin) {
      throw new ApiError('Invalid credentials', 401);
    }

    const isMatch = await bcrypt.compare(password, admin.password);
    if (!isMatch) {
      throw new ApiError('Invalid credentials', 401);
    }

    await db
      .update(admins)
      .set({ lastLogin: new Date() })
      .where(eq(admins.id, admin.id));

    const token = generateAdminToken(admin);

    res.json({
      success: true,
      data: {
        admin: {
          id: admin.id,
          username: admin.username,
          name: admin.name,
          role: admin.role,
          permissions: {
            canDeletePosts: admin.canDeletePosts,
            canBanUsers: admin.canBanUsers,
            canManageReports: admin.canManageReports,
            canViewAnalytics: admin.canViewAnalytics,
            canManageSubadmins: admin.canManageSubadmins,
          },
        },
        token,
      },
    });
  }
);

// Get dashboard stats
export const getDashboard = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const [totalUsersResult, totalPostsResult, totalCommentsResult, pendingReportsResult] =
      await Promise.all([
        db.select({ total: count() }).from(users),
        db.select({ total: count() }).from(posts).where(eq(posts.isDeleted, false)),
        db.select({ total: count() }).from(comments).where(eq(comments.isDeleted, false)),
        db.select({ total: count() }).from(reports).where(eq(reports.status, 'pending')),
      ]);

    // Get today's stats
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const [todayUsersResult, todayPostsResult] = await Promise.all([
      db.select({ total: count() }).from(users).where(gte(users.createdAt, today)),
      db
        .select({ total: count() })
        .from(posts)
        .where(and(gte(posts.createdAt, today), eq(posts.isDeleted, false))),
    ]);

    res.json({
      success: true,
      data: {
        totalUsers: totalUsersResult[0].total,
        totalPosts: totalPostsResult[0].total,
        totalComments: totalCommentsResult[0].total,
        pendingReports: pendingReportsResult[0].total,
        todayUsers: todayUsersResult[0].total,
        todayPosts: todayPostsResult[0].total,
      },
    });
  }
);

// Get live stats (for real-time dashboard)
export const getLiveStats = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000);

    const recentPosts = await db.query.posts.findMany({
      where: and(gte(posts.createdAt, fiveMinutesAgo), eq(posts.isDeleted, false)),
      orderBy: [desc(posts.createdAt)],
      limit: 10,
      with: {
        author: {
          columns: {
            id: true,
            username: true,
          },
        },
      },
    });

    res.json({
      success: true,
      data: {
        recentPosts,
        timestamp: new Date(),
      },
    });
  }
);

// Create sub-admin
export const createSubAdmin = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const { username, password, name, email, phone, permissions } = req.body;

    const existing = await db.query.admins.findFirst({
      where: or(eq(admins.username, username), eq(admins.email, email)),
    });

    if (existing) {
      throw new ApiError('Username or email already exists', 400);
    }

    const saltRounds = parseInt(process.env.BCRYPT_SALT_ROUNDS || '12');
    const hashedPassword = await bcrypt.hash(password, saltRounds);

    const [subAdmin] = await db
      .insert(admins)
      .values({
        username,
        password: hashedPassword,
        name,
        email,
        phone,
        role: 'subadmin',
        canDeletePosts: permissions?.canDeletePosts ?? true,
        canBanUsers: permissions?.canBanUsers ?? true,
        canManageReports: permissions?.canManageReports ?? true,
        canViewAnalytics: permissions?.canViewAnalytics ?? false,
        canManageSubadmins: permissions?.canManageSubadmins ?? false,
        createdById: req.user!.id,
      })
      .returning();

    res.status(201).json({
      success: true,
      data: {
        subAdmin: {
          id: subAdmin.id,
          username: subAdmin.username,
          name: subAdmin.name,
          role: subAdmin.role,
        },
      },
    });
  }
);

// Get sub-admins
export const getSubAdmins = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const subAdminsList = await db.query.admins.findMany({
      where: eq(admins.role, 'subadmin'),
      columns: {
        password: false,
      },
      orderBy: [desc(admins.createdAt)],
    });

    res.json({
      success: true,
      data: { subAdmins: subAdminsList },
    });
  }
);

// Delete sub-admin (admin only - cannot delete themselves or other admins)
export const deleteSubAdmin = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const targetId = req.params.id;

    // Check if target exists
    const target = await db.query.admins.findFirst({
      where: eq(admins.id, targetId),
    });

    if (!target) {
      throw new ApiError('Sub-admin not found', 404);
    }

    // Prevent admin from deleting themselves
    if (targetId === req.user!.id) {
      throw new ApiError('Cannot delete your own account', 403);
    }

    // Only allow deleting sub-admins, not other admins
    if (target.role === 'admin') {
      throw new ApiError('Cannot delete admin accounts', 403);
    }

    await db.delete(admins).where(eq(admins.id, targetId));

    res.json({
      success: true,
      message: 'Sub-admin deleted',
    });
  }
);

// Get all posts (admin view)
export const getAllPosts = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 50;
    const offset = (page - 1) * limit;

    const postsList = await db.query.posts.findMany({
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

    const [{ total }] = await db.select({ total: count() }).from(posts);

    res.json({
      success: true,
      data: {
        posts: postsList,
        pagination: { page, limit, total, pages: Math.ceil(total / limit) },
      },
    });
  }
);

// Soft delete post
export const softDeletePost = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const post = await db.query.posts.findFirst({
      where: eq(posts.id, req.params.id),
    });

    if (!post) throw new ApiError('Post not found', 404);

    // Note: deletedById references users table, but admins are in separate table
    // So we set it to null for admin deletions (admin ID tracked in logs if needed)
    await db
      .update(posts)
      .set({
        isSoftDeleted: true,
        deletedById: null, // Admin IDs are not in users table
        deletedAt: new Date(),
      })
      .where(eq(posts.id, req.params.id));

    res.json({ success: true, message: 'Post soft deleted' });
  }
);

// Hard delete post
export const hardDeletePost = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    await db.delete(posts).where(eq(posts.id, req.params.id));
    res.json({ success: true, message: 'Post permanently deleted' });
  }
);

// Restore post
export const restorePost = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const post = await db.query.posts.findFirst({
      where: eq(posts.id, req.params.id),
    });

    if (!post) throw new ApiError('Post not found', 404);

    await db
      .update(posts)
      .set({
        isSoftDeleted: false,
        deletedById: null,
        deletedAt: null,
      })
      .where(eq(posts.id, req.params.id));

    res.json({ success: true, message: 'Post restored' });
  }
);

// Lock post
export const lockPost = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const post = await db.query.posts.findFirst({
      where: eq(posts.id, req.params.id),
    });

    if (!post) throw new ApiError('Post not found', 404);

    await db
      .update(posts)
      .set({ isLocked: !post.isLocked })
      .where(eq(posts.id, req.params.id));

    res.json({
      success: true,
      message: `Post ${!post.isLocked ? 'locked' : 'unlocked'}`,
    });
  }
);

// Get all comments
export const getAllComments = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 50;
    const offset = (page - 1) * limit;

    const commentsList = await db.query.comments.findMany({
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
        post: {
          columns: {
            id: true,
            content: true,
          },
        },
      },
    });

    res.json({ success: true, data: { comments: commentsList } });
  }
);

// Delete comment
export const deleteComment = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    // Note: deletedById references users table, but admins are in separate table
    // So we set it to null for admin deletions
    await db
      .update(comments)
      .set({
        isDeleted: true,
        deletedById: null, // Admin IDs are not in users table
      })
      .where(eq(comments.id, req.params.id));

    res.json({ success: true, message: 'Comment deleted' });
  }
);

// Get users
export const getUsers = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 50;
    const offset = (page - 1) * limit;

    const usersList = await db.query.users.findMany({
      columns: {
        password: false,
      },
      orderBy: [desc(users.createdAt)],
      offset,
      limit,
    });

    const [{ total }] = await db.select({ total: count() }).from(users);

    res.json({
      success: true,
      data: {
        users: usersList,
        pagination: { page, limit, total, pages: Math.ceil(total / limit) },
      },
    });
  }
);

// Get user details
export const getUserDetails = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const user = await db.query.users.findFirst({
      where: eq(users.id, req.params.id),
      columns: {
        password: false,
      },
    });

    if (!user) throw new ApiError('User not found', 404);

    const [postCountResult, commentCountResult, reportCountResult] = await Promise.all([
      db.select({ total: count() }).from(posts).where(eq(posts.authorId, user.id)),
      db.select({ total: count() }).from(comments).where(eq(comments.authorId, user.id)),
      db.select({ total: count() }).from(reports).where(eq(reports.targetUserId, user.id)),
    ]);

    res.json({
      success: true,
      data: {
        user,
        stats: {
          postCount: postCountResult[0].total,
          commentCount: commentCountResult[0].total,
          reportCount: reportCountResult[0].total,
        },
      },
    });
  }
);

// Shadow ban user
export const shadowBanUser = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    await db.update(users).set({ isShadowBanned: true }).where(eq(users.id, req.params.id));
    res.json({ success: true, message: 'User shadow banned' });
  }
);

// Temporary ban
export const tempBanUser = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const { days, reason } = req.body;
    const banExpiry = new Date(Date.now() + days * 24 * 60 * 60 * 1000);

    await db
      .update(users)
      .set({
        isBanned: true,
        banExpiry,
        banReason: reason,
      })
      .where(eq(users.id, req.params.id));

    res.json({ success: true, message: `User banned for ${days} days` });
  }
);

// Permanent ban
export const permanentBanUser = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const { reason } = req.body;

    await db
      .update(users)
      .set({
        isBanned: true,
        banExpiry: null,
        banReason: reason,
      })
      .where(eq(users.id, req.params.id));

    res.json({ success: true, message: 'User permanently banned' });
  }
);

// Unban user
export const unbanUser = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    await db
      .update(users)
      .set({
        isBanned: false,
        isShadowBanned: false,
        banExpiry: null,
        banReason: null,
      })
      .where(eq(users.id, req.params.id));

    res.json({ success: true, message: 'User unbanned' });
  }
);

// Block user IP
export const blockUserIP = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    // TODO: Implement IP blocking logic
    res.json({ success: true, message: 'IP blocking not yet implemented' });
  }
);

// Delete user account (admin only - hard delete with cascade)
export const deleteUser = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const userId = req.params.id;

    // Check if user exists
    const user = await db.query.users.findFirst({
      where: eq(users.id, userId),
    });

    if (!user) {
      throw new ApiError('User not found', 404);
    }

    // Hard delete user - cascades will handle posts, comments, reactions, reports
    await db.delete(users).where(eq(users.id, userId));

    res.json({
      success: true,
      message: 'User account deleted permanently',
    });
  }
);

// Get reports
export const getReports = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const { status } = req.query;

    const reportsList = await db.query.reports.findMany({
      where: status ? eq(reports.status, status as any) : undefined,
      orderBy: [desc(reports.createdAt)],
      with: {
        reporter: {
          columns: {
            id: true,
            username: true,
          },
        },
        targetPost: {
          columns: {
            id: true,
            content: true,
          },
        },
        targetComment: {
          columns: {
            id: true,
            content: true,
          },
        },
        targetUser: {
          columns: {
            id: true,
            username: true,
          },
        },
      },
    });

    res.json({ success: true, data: { reports: reportsList } });
  }
);

// Get report details
export const getReportDetails = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const report = await db.query.reports.findFirst({
      where: eq(reports.id, req.params.id),
      with: {
        reporter: {
          columns: {
            id: true,
            username: true,
          },
        },
        targetPost: true,
        targetComment: true,
        targetUser: {
          columns: {
            password: false,
          },
        },
      },
    });

    if (!report) throw new ApiError('Report not found', 404);

    res.json({ success: true, data: { report } });
  }
);

// Take action on report
export const takeReportAction = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const { action } = req.body;

    await db
      .update(reports)
      .set({
        status: 'action-taken',
        actionTaken: action,
        reviewedById: req.user!.id,
        reviewedAt: new Date(),
      })
      .where(eq(reports.id, req.params.id));

    res.json({ success: true, message: 'Action taken on report' });
  }
);

// Dismiss report
export const dismissReport = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    await db
      .update(reports)
      .set({
        status: 'dismissed',
        reviewedById: req.user!.id,
        reviewedAt: new Date(),
      })
      .where(eq(reports.id, req.params.id));

    res.json({ success: true, message: 'Report dismissed' });
  }
);

// Analytics stubs
export const getAnalyticsOverview = asyncHandler(async (req: AuthRequest, res: Response) => {
  res.json({ success: true, data: { message: 'Analytics overview - coming soon' } });
});

export const getUserAnalytics = asyncHandler(async (req: AuthRequest, res: Response) => {
  res.json({ success: true, data: { message: 'User analytics - coming soon' } });
});

export const getPostAnalytics = asyncHandler(async (req: AuthRequest, res: Response) => {
  res.json({ success: true, data: { message: 'Post analytics - coming soon' } });
});

export const getReactionAnalytics = asyncHandler(async (req: AuthRequest, res: Response) => {
  res.json({ success: true, data: { message: 'Reaction analytics - coming soon' } });
});

export const getReportAnalytics = asyncHandler(async (req: AuthRequest, res: Response) => {
  res.json({ success: true, data: { message: 'Report analytics - coming soon' } });
});

// ============ COMMUNITY MANAGEMENT ============

// Create community
export const createCommunity = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const { name, description, slug, icon, color } = req.body;

    // Check if slug already exists
    const existing = await db.query.communities.findFirst({
      where: or(eq(communities.slug, slug), eq(communities.name, name)),
    });

    if (existing) {
      throw new ApiError('Community with this name or slug already exists', 400);
    }

    const [community] = await db
      .insert(communities)
      .values({
        name,
        description,
        slug,
        icon,
        color,
      })
      .returning();

    res.status(201).json({
      success: true,
      data: { community },
      message: 'Community created successfully',
    });
  }
);

// Update community
export const updateCommunity = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const { id } = req.params;
    const { name, description, slug, icon, color } = req.body;

    const community = await db.query.communities.findFirst({
      where: eq(communities.id, id),
    });

    if (!community) {
      throw new ApiError('Community not found', 404);
    }

    // Check if new slug/name conflicts with another community
    if (slug !== community.slug || name !== community.name) {
      const existing = await db.query.communities.findFirst({
        where: and(
          or(eq(communities.slug, slug), eq(communities.name, name)),
          sql`${communities.id} != ${id}`
        ),
      });

      if (existing) {
        throw new ApiError('Community with this name or slug already exists', 400);
      }
    }

    const [updatedCommunity] = await db
      .update(communities)
      .set({
        name,
        description,
        slug,
        icon,
        color,
        updatedAt: new Date(),
      })
      .where(eq(communities.id, id))
      .returning();

    res.json({
      success: true,
      data: { community: updatedCommunity },
      message: 'Community updated successfully',
    });
  }
);

// Delete community
export const deleteCommunity = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const { id } = req.params;

    const community = await db.query.communities.findFirst({
      where: eq(communities.id, id),
    });

    if (!community) {
      throw new ApiError('Community not found', 404);
    }

    // Check if community has posts
    if (community.postCount > 0) {
      throw new ApiError(
        'Cannot delete community with existing posts. Please move or delete posts first.',
        400
      );
    }

    await db.delete(communities).where(eq(communities.id, id));

    res.json({
      success: true,
      message: 'Community deleted successfully',
    });
  }
);

// Get all communities (admin view with stats)
export const getAllCommunities = asyncHandler(
  async (req: AuthRequest, res: Response) => {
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

// ============ TAG MANAGEMENT ============

// Get all tags
export const getAllTags = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const tagsList = await db
      .select()
      .from(tags)
      .orderBy(desc(tags.createdAt));

    res.json({
      success: true,
      data: { tags: tagsList },
    });
  }
);

// Create tag
export const createTag = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const { name, slug, nameHindi, namePunjabi, description, color } = req.body;

    const normalizedSlug = slug.toLowerCase().replace(/[^a-z0-9-]/g, '-');

    // Check if slug already exists
    const [existing] = await db
      .select()
      .from(tags)
      .where(eq(tags.slug, normalizedSlug))
      .limit(1);

    if (existing) {
      throw new ApiError('Tag with this slug already exists', 400);
    }

    const [tag] = await db
      .insert(tags)
      .values({
        name,
        slug: normalizedSlug,
        nameHindi,
        namePunjabi,
        description,
        color: color || '#6366f1',
      })
      .returning();

    res.status(201).json({
      success: true,
      data: { tag },
      message: 'Tag created successfully',
    });
  }
);

// Update tag
export const updateTag = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const { id } = req.params;
    const { name, slug, nameHindi, namePunjabi, description, color, isActive } = req.body;

    const [tag] = await db
      .select()
      .from(tags)
      .where(eq(tags.id, id))
      .limit(1);

    if (!tag) {
      throw new ApiError('Tag not found', 404);
    }

    // Check if new slug conflicts with another tag
    if (slug && slug !== tag.slug) {
      const normalizedSlug = slug.toLowerCase().replace(/[^a-z0-9-]/g, '-');
      const [existing] = await db
        .select()
        .from(tags)
        .where(and(eq(tags.slug, normalizedSlug), sql`${tags.id} != ${id}`))
        .limit(1);

      if (existing) {
        throw new ApiError('Tag with this slug already exists', 400);
      }
    }

    const [updatedTag] = await db
      .update(tags)
      .set({
        name: name || tag.name,
        slug: slug ? slug.toLowerCase().replace(/[^a-z0-9-]/g, '-') : tag.slug,
        nameHindi: nameHindi !== undefined ? nameHindi : tag.nameHindi,
        namePunjabi: namePunjabi !== undefined ? namePunjabi : tag.namePunjabi,
        description: description !== undefined ? description : tag.description,
        color: color || tag.color,
        isActive: isActive !== undefined ? isActive : tag.isActive,
        updatedAt: new Date(),
      })
      .where(eq(tags.id, id))
      .returning();

    res.json({
      success: true,
      data: { tag: updatedTag },
      message: 'Tag updated successfully',
    });
  }
);

// Delete tag
export const deleteTag = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const { id } = req.params;

    const [tag] = await db
      .select()
      .from(tags)
      .where(eq(tags.id, id))
      .limit(1);

    if (!tag) {
      throw new ApiError('Tag not found', 404);
    }

    // Check if tag is used in posts
    if (tag.postCount > 0) {
      throw new ApiError(
        'Cannot delete tag with existing posts. Please remove this tag from posts first or deactivate it.',
        400
      );
    }

    await db.delete(tags).where(eq(tags.id, id));

    res.json({
      success: true,
      message: 'Tag deleted successfully',
    });
  }
);
