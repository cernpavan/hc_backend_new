import { Router } from 'express';
import { body } from 'express-validator';
import * as adminController from '../controllers/admin.controller.js';
import { adminProtect, adminOnly } from '../middleware/auth.js';

const router = Router();

// Admin login (public)
router.post(
  '/login',
  [
    body('username').trim().notEmpty().withMessage('Username required'),
    body('password').notEmpty().withMessage('Password required'),
  ],
  adminController.adminLogin
);

// All other routes require admin authentication
router.use(adminProtect);

// Dashboard
router.get('/dashboard', adminController.getDashboard);
router.get('/dashboard/live', adminController.getLiveStats);

// Sub-admin management (admin only)
router.post(
  '/subadmin',
  adminOnly,
  [
    body('username').trim().isLength({ min: 3, max: 20 }),
    body('password').isLength({ min: 6 }),
    body('name').trim().notEmpty(),
    body('email').isEmail(),
  ],
  adminController.createSubAdmin
);
router.get('/subadmins', adminOnly, adminController.getSubAdmins);
router.delete('/subadmin/:id', adminOnly, adminController.deleteSubAdmin);

// Content moderation
router.get('/posts', adminController.getAllPosts);
router.post('/posts/:id/soft-delete', adminController.softDeletePost);
router.post('/posts/:id/hard-delete', adminController.hardDeletePost);
router.post('/posts/:id/restore', adminController.restorePost);
router.post('/posts/:id/lock', adminController.lockPost);

// Comments moderation
router.get('/comments', adminController.getAllComments);
router.delete('/comments/:id', adminController.deleteComment);

// User management
router.get('/users', adminController.getUsers);
router.get('/users/:id', adminController.getUserDetails);
router.post('/users/:id/shadow-ban', adminController.shadowBanUser);
router.post('/users/:id/temp-ban', adminController.tempBanUser);
router.post('/users/:id/permanent-ban', adminController.permanentBanUser);
router.post('/users/:id/unban', adminController.unbanUser);
router.post('/users/:id/block-ip', adminController.blockUserIP);
router.delete('/users/:id', adminOnly, adminController.deleteUser); // Admin only - hard delete user

// Reports
router.get('/reports', adminController.getReports);
router.get('/reports/:id', adminController.getReportDetails);
router.post('/reports/:id/action', adminController.takeReportAction);
router.post('/reports/:id/dismiss', adminController.dismissReport);

// Analytics
router.get('/analytics/overview', adminController.getAnalyticsOverview);
router.get('/analytics/users', adminController.getUserAnalytics);
router.get('/analytics/posts', adminController.getPostAnalytics);
router.get('/analytics/reactions', adminController.getReactionAnalytics);
router.get('/analytics/reports', adminController.getReportAnalytics);

// Community management (admin only)
router.get('/communities', adminController.getAllCommunities);
router.post(
  '/communities',
  adminOnly,
  [
    body('name').trim().isLength({ min: 3, max: 100 }).withMessage('Name must be 3-100 characters'),
    body('slug').trim().isLength({ min: 3, max: 100 }).withMessage('Slug must be 3-100 characters'),
    body('description').optional(),
    body('icon').optional().isLength({ max: 50 }),
    body('color').optional().isLength({ max: 20 }),
  ],
  adminController.createCommunity
);
router.put(
  '/communities/:id',
  adminOnly,
  [
    body('name').trim().isLength({ min: 3, max: 100 }),
    body('slug').trim().isLength({ min: 3, max: 100 }),
  ],
  adminController.updateCommunity
);
router.delete('/communities/:id', adminOnly, adminController.deleteCommunity);

// Tag management (admin only for create/update/delete, subadmin can view)
router.get('/tags', adminController.getAllTags);
router.post(
  '/tags',
  adminOnly,
  [
    body('name').trim().isLength({ min: 2, max: 100 }).withMessage('Name must be 2-100 characters'),
    body('slug').trim().isLength({ min: 2, max: 100 }).withMessage('Slug must be 2-100 characters'),
    body('nameHindi').optional().trim().isLength({ max: 100 }),
    body('namePunjabi').optional().trim().isLength({ max: 100 }),
    body('description').optional().trim(),
    body('color').optional().isLength({ max: 20 }),
  ],
  adminController.createTag
);
router.put(
  '/tags/:id',
  adminOnly,
  [
    body('name').trim().isLength({ min: 2, max: 100 }).withMessage('Name must be 2-100 characters'),
    body('slug').trim().isLength({ min: 2, max: 100 }).withMessage('Slug must be 2-100 characters'),
    body('nameHindi').optional().trim().isLength({ max: 100 }),
    body('namePunjabi').optional().trim().isLength({ max: 100 }),
    body('description').optional().trim(),
    body('color').optional().isLength({ max: 20 }),
  ],
  adminController.updateTag
);
router.delete('/tags/:id', adminOnly, adminController.deleteTag);

export default router;
