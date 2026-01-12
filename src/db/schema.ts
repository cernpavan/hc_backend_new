import {
  pgTable,
  uuid,
  varchar,
  text,
  boolean,
  timestamp,
  integer,
  jsonb,
  pgEnum,
  uniqueIndex,
  index,
} from 'drizzle-orm/pg-core';
import { relations } from 'drizzle-orm';

// ============ ENUMS ============
export const userRoleEnum = pgEnum('user_role', ['user', 'admin', 'subadmin']);
export const languageEnum = pgEnum('language', ['hindi', 'english', 'punjabi']);
export const themeEnum = pgEnum('theme', ['light', 'dark']);
export const adminRoleEnum = pgEnum('admin_role', ['admin', 'subadmin']);

export const postTagEnum = pgEnum('post_tag', [
  'sexual-confession',
  'fantasy-kinks',
  'relationship-affair',
  'guilt-regret',
  'cheating',
  'one-night-story',
  'adult-advice',
  'dark-thoughts',
  'curiosity-question',
]);

export const nsfwLevelEnum = pgEnum('nsfw_level', ['normal', 'explicit', 'extreme']);
export const moodEnum = pgEnum('mood', ['horny', 'lonely', 'guilty', 'curious', 'happy']);
export const adviceModeEnum = pgEnum('advice_mode', ['want-advice', 'just-sharing']);
export const expiryOptionEnum = pgEnum('expiry_option', ['24h', '7d', '30d', 'never']);

export const reactionTypeEnum = pgEnum('reaction_type', [
  'relatable',
  'hot',
  'feltThis',
  'curious',
  'sad',
  'tooMuch',
]);
export const voteTypeEnum = pgEnum('vote_type', ['upvote', 'downvote']);

export const reportReasonEnum = pgEnum('report_reason', [
  'minors',
  'non-consensual',
  'extreme-abuse',
  'spam',
  'fake-stories',
  'personal-data',
  'threats',
  'other',
]);
export const reportStatusEnum = pgEnum('report_status', [
  'pending',
  'reviewed',
  'action-taken',
  'dismissed',
]);
export const reportTargetTypeEnum = pgEnum('report_target_type', ['post', 'comment', 'user']);

// ============ TABLES ============

// Communities table
export const communities = pgTable(
  'communities',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: varchar('name', { length: 100 }).notNull().unique(),
    description: text('description'),
    slug: varchar('slug', { length: 100 }).notNull().unique(),
    icon: varchar('icon', { length: 50 }),
    color: varchar('color', { length: 20 }),
    postCount: integer('post_count').default(0).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => ({
    nameIdx: uniqueIndex('communities_name_idx').on(table.name),
    slugIdx: uniqueIndex('communities_slug_idx').on(table.slug),
  })
);

// Tags table (admin-managed)
export const tags = pgTable(
  'tags',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    slug: varchar('slug', { length: 100 }).notNull().unique(),
    name: varchar('name', { length: 100 }).notNull(),
    nameHindi: varchar('name_hindi', { length: 100 }),
    namePunjabi: varchar('name_punjabi', { length: 100 }),
    description: text('description'),
    color: varchar('color', { length: 20 }).default('#6366f1'),
    postCount: integer('post_count').default(0).notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => ({
    slugIdx: uniqueIndex('tags_slug_idx').on(table.slug),
    activeIdx: index('tags_active_idx').on(table.isActive),
  })
);

// Users table
export const users = pgTable(
  'users',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    username: varchar('username', { length: 20 }).notNull().unique(),
    password: varchar('password', { length: 255 }).notNull(),
    email: varchar('email', { length: 255 }),
    avatar: varchar('avatar', { length: 10 }).default('😎').notNull(),
    role: userRoleEnum('role').default('user').notNull(),
    language: languageEnum('language').default('english').notNull(),
    ageVerified: boolean('age_verified').default(false).notNull(),
    termsAccepted: boolean('terms_accepted').default(false).notNull(),
    showNsfw: boolean('show_nsfw').default(false).notNull(),
    theme: themeEnum('theme').default('dark').notNull(),
    isBanned: boolean('is_banned').default(false).notNull(),
    isShadowBanned: boolean('is_shadow_banned').default(false).notNull(),
    banReason: text('ban_reason'),
    banExpiry: timestamp('ban_expiry'),
    usernameChangesLeft: integer('username_changes_left').default(3).notNull(),
    lastLogin: timestamp('last_login'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => ({
    usernameIdx: uniqueIndex('users_username_idx').on(table.username),
    emailIdx: index('users_email_idx').on(table.email),
    createdAtIdx: index('users_created_at_idx').on(table.createdAt),
  })
);

// User device info (separate table for 1:many relationship)
export const userDeviceInfo = pgTable(
  'user_device_info',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    ip: varchar('ip', { length: 45 }),
    country: varchar('country', { length: 100 }),
    region: varchar('region', { length: 100 }),
    city: varchar('city', { length: 100 }),
    browser: varchar('browser', { length: 100 }),
    os: varchar('os', { length: 100 }),
    device: varchar('device', { length: 100 }),
    timestamp: timestamp('timestamp').defaultNow().notNull(),
  },
  (table) => ({
    userIdIdx: index('device_info_user_id_idx').on(table.userId),
  })
);

// Posts table
export const posts = pgTable(
  'posts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    authorId: uuid('author_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    communityId: uuid('community_id').references(() => communities.id, { onDelete: 'set null' }),
    authorAlias: varchar('author_alias', { length: 50 }),
    title: varchar('title', { length: 200 }).notNull(),
    content: text('content').notNull(),
    contentTranslatedHindi: text('content_translated_hindi'),
    contentTranslatedEnglish: text('content_translated_english'),
    contentTranslatedPunjabi: text('content_translated_punjabi'),
    images: jsonb('images').$type<string[]>().default([]),
    tags: jsonb('tags').$type<string[]>().notNull().default([]),
    nsfwLevel: nsfwLevelEnum('nsfw_level').default('normal').notNull(),
    mood: moodEnum('mood'),
    adviceMode: adviceModeEnum('advice_mode').default('just-sharing').notNull(),
    expiryOption: expiryOptionEnum('expiry_option').default('never').notNull(),
    expiresAt: timestamp('expires_at'),
    isStory: boolean('is_story').default(false).notNull(),
    storyParts: jsonb('story_parts').$type<string[]>().default([]),
    upvotes: integer('upvotes').default(0).notNull(),
    downvotes: integer('downvotes').default(0).notNull(),
    reactionRelatable: integer('reaction_relatable').default(0).notNull(),
    reactionHot: integer('reaction_hot').default(0).notNull(),
    reactionFeltThis: integer('reaction_felt_this').default(0).notNull(),
    reactionCurious: integer('reaction_curious').default(0).notNull(),
    reactionSad: integer('reaction_sad').default(0).notNull(),
    reactionTooMuch: integer('reaction_too_much').default(0).notNull(),
    commentCount: integer('comment_count').default(0).notNull(),
    isDeleted: boolean('is_deleted').default(false).notNull(),
    isLocked: boolean('is_locked').default(false).notNull(),
    isSoftDeleted: boolean('is_soft_deleted').default(false).notNull(),
    deletedById: uuid('deleted_by_id').references(() => users.id),
    deletedAt: timestamp('deleted_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => ({
    authorIdIdx: index('posts_author_id_idx').on(table.authorId),
    communityIdIdx: index('posts_community_id_idx').on(table.communityId),
    createdAtIdx: index('posts_created_at_idx').on(table.createdAt),
    tagsIdx: index('posts_tags_idx').on(table.tags),
    expiresAtIdx: index('posts_expires_at_idx').on(table.expiresAt),
    deletedIdx: index('posts_deleted_idx').on(table.isDeleted, table.isSoftDeleted),
    // Composite index for trending feed queries - optimizes WHERE + ORDER BY
    trendingFeedIdx: index('posts_trending_feed_idx').on(
      table.isDeleted,
      table.isSoftDeleted,
      table.createdAt
    ),
    // Index for engagement columns used in trending score calculation
    engagementIdx: index('posts_engagement_idx').on(
      table.upvotes,
      table.commentCount,
      table.reactionRelatable,
      table.reactionHot,
      table.reactionFeltThis
    ),
  })
);

// Comments table (with self-referencing for threading)
export const comments = pgTable(
  'comments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    postId: uuid('post_id')
      .notNull()
      .references(() => posts.id, { onDelete: 'cascade' }),
    authorId: uuid('author_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    content: text('content').notNull(),
    contentTranslatedHindi: text('content_translated_hindi'),
    contentTranslatedEnglish: text('content_translated_english'),
    contentTranslatedPunjabi: text('content_translated_punjabi'),
    parentCommentId: uuid('parent_comment_id'),
    upvotes: integer('upvotes').default(0).notNull(),
    downvotes: integer('downvotes').default(0).notNull(),
    isDeleted: boolean('is_deleted').default(false).notNull(),
    isSoftDeleted: boolean('is_soft_deleted').default(false).notNull(),
    deletedById: uuid('deleted_by_id').references(() => users.id),
    deletedAt: timestamp('deleted_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => ({
    postIdIdx: index('comments_post_id_idx').on(table.postId),
    authorIdIdx: index('comments_author_id_idx').on(table.authorId),
    parentCommentIdx: index('comments_parent_comment_idx').on(table.parentCommentId),
    createdAtIdx: index('comments_created_at_idx').on(table.createdAt),
  })
);

// Reactions table
export const reactions = pgTable(
  'reactions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    postId: uuid('post_id')
      .notNull()
      .references(() => posts.id, { onDelete: 'cascade' }),
    reactionType: reactionTypeEnum('reaction_type'),
    voteType: voteTypeEnum('vote_type'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => ({
    userPostUniqueIdx: uniqueIndex('reactions_user_post_unique_idx').on(
      table.userId,
      table.postId
    ),
    postReactionIdx: index('reactions_post_reaction_idx').on(table.postId, table.reactionType),
  })
);

// Comment reactions table
export const commentReactions = pgTable(
  'comment_reactions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    commentId: uuid('comment_id')
      .notNull()
      .references(() => comments.id, { onDelete: 'cascade' }),
    voteType: voteTypeEnum('vote_type').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => ({
    userCommentUniqueIdx: uniqueIndex('comment_reactions_user_comment_unique_idx').on(
      table.userId,
      table.commentId
    ),
    commentVoteIdx: index('comment_reactions_comment_vote_idx').on(table.commentId, table.voteType),
  })
);

// Reports table
export const reports = pgTable(
  'reports',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    reporterId: uuid('reporter_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    targetType: reportTargetTypeEnum('target_type').notNull(),
    targetPostId: uuid('target_post_id').references(() => posts.id, { onDelete: 'cascade' }),
    targetCommentId: uuid('target_comment_id').references(() => comments.id, {
      onDelete: 'cascade',
    }),
    targetUserId: uuid('target_user_id').references(() => users.id, { onDelete: 'cascade' }),
    reason: reportReasonEnum('reason').notNull(),
    details: text('details'),
    status: reportStatusEnum('status').default('pending').notNull(),
    reviewedById: uuid('reviewed_by_id').references(() => users.id),
    reviewedAt: timestamp('reviewed_at'),
    actionTaken: text('action_taken'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => ({
    statusIdx: index('reports_status_idx').on(table.status),
    reporterIdx: index('reports_reporter_idx').on(table.reporterId),
    targetPostIdx: index('reports_target_post_idx').on(table.targetPostId),
    targetUserIdx: index('reports_target_user_idx').on(table.targetUserId),
    createdAtIdx: index('reports_created_at_idx').on(table.createdAt),
  })
);

// Admins table
export const admins = pgTable(
  'admins',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    username: varchar('username', { length: 20 }).notNull().unique(),
    password: varchar('password', { length: 255 }).notNull(),
    name: varchar('name', { length: 100 }).notNull(),
    email: varchar('email', { length: 255 }).notNull().unique(),
    phone: varchar('phone', { length: 20 }),
    role: adminRoleEnum('role').default('subadmin').notNull(),
    canDeletePosts: boolean('can_delete_posts').default(true).notNull(),
    canBanUsers: boolean('can_ban_users').default(true).notNull(),
    canManageReports: boolean('can_manage_reports').default(true).notNull(),
    canViewAnalytics: boolean('can_view_analytics').default(false).notNull(),
    canManageSubadmins: boolean('can_manage_subadmins').default(false).notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    lastLogin: timestamp('last_login'),
    createdById: uuid('created_by_id'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => ({
    usernameIdx: uniqueIndex('admins_username_idx').on(table.username),
    emailIdx: uniqueIndex('admins_email_idx').on(table.email),
  })
);

// ============ RELATIONS ============

export const communitiesRelations = relations(communities, ({ many }) => ({
  posts: many(posts),
}));

export const usersRelations = relations(users, ({ many }) => ({
  deviceInfo: many(userDeviceInfo),
  posts: many(posts),
  comments: many(comments),
  reactions: many(reactions),
  commentReactions: many(commentReactions),
  reports: many(reports),
}));

export const userDeviceInfoRelations = relations(userDeviceInfo, ({ one }) => ({
  user: one(users, {
    fields: [userDeviceInfo.userId],
    references: [users.id],
  }),
}));

export const postsRelations = relations(posts, ({ one, many }) => ({
  author: one(users, {
    fields: [posts.authorId],
    references: [users.id],
  }),
  community: one(communities, {
    fields: [posts.communityId],
    references: [communities.id],
  }),
  deletedBy: one(users, {
    fields: [posts.deletedById],
    references: [users.id],
  }),
  comments: many(comments),
  reactions: many(reactions),
  reports: many(reports),
}));

export const commentsRelations = relations(comments, ({ one, many }) => ({
  post: one(posts, {
    fields: [comments.postId],
    references: [posts.id],
  }),
  author: one(users, {
    fields: [comments.authorId],
    references: [users.id],
  }),
  parentComment: one(comments, {
    fields: [comments.parentCommentId],
    references: [comments.id],
    relationName: 'commentReplies',
  }),
  replies: many(comments, { relationName: 'commentReplies' }),
  commentReactions: many(commentReactions),
  deletedBy: one(users, {
    fields: [comments.deletedById],
    references: [users.id],
  }),
}));

export const reactionsRelations = relations(reactions, ({ one }) => ({
  user: one(users, {
    fields: [reactions.userId],
    references: [users.id],
  }),
  post: one(posts, {
    fields: [reactions.postId],
    references: [posts.id],
  }),
}));

export const commentReactionsRelations = relations(commentReactions, ({ one }) => ({
  user: one(users, {
    fields: [commentReactions.userId],
    references: [users.id],
  }),
  comment: one(comments, {
    fields: [commentReactions.commentId],
    references: [comments.id],
  }),
}));

export const reportsRelations = relations(reports, ({ one }) => ({
  reporter: one(users, {
    fields: [reports.reporterId],
    references: [users.id],
  }),
  targetPost: one(posts, {
    fields: [reports.targetPostId],
    references: [posts.id],
  }),
  targetComment: one(comments, {
    fields: [reports.targetCommentId],
    references: [comments.id],
  }),
  targetUser: one(users, {
    fields: [reports.targetUserId],
    references: [users.id],
  }),
  reviewedBy: one(users, {
    fields: [reports.reviewedById],
    references: [users.id],
  }),
}));

export const adminsRelations = relations(admins, ({ one }) => ({
  createdBy: one(admins, {
    fields: [admins.createdById],
    references: [admins.id],
  }),
}));

// ============ TYPES ============

export type Community = typeof communities.$inferSelect;
export type NewCommunity = typeof communities.$inferInsert;
export type Tag = typeof tags.$inferSelect;
export type NewTag = typeof tags.$inferInsert;
export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type Post = typeof posts.$inferSelect;
export type NewPost = typeof posts.$inferInsert;
export type Comment = typeof comments.$inferSelect;
export type NewComment = typeof comments.$inferInsert;
export type Reaction = typeof reactions.$inferSelect;
export type NewReaction = typeof reactions.$inferInsert;
export type CommentReaction = typeof commentReactions.$inferSelect;
export type NewCommentReaction = typeof commentReactions.$inferInsert;
export type Report = typeof reports.$inferSelect;
export type NewReport = typeof reports.$inferInsert;
export type Admin = typeof admins.$inferSelect;
export type NewAdmin = typeof admins.$inferInsert;
export type UserDeviceInfo = typeof userDeviceInfo.$inferSelect;
export type NewUserDeviceInfo = typeof userDeviceInfo.$inferInsert;
