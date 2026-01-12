import { Router } from 'express';
import { body } from 'express-validator';
import * as userController from '../controllers/user.controller.js';
import { protect } from '../middleware/auth.js';

const router = Router();

// All routes protected
router.use(protect);

// Get user profile
router.get('/profile', userController.getProfile);

// Update user settings
router.put(
  '/settings',
  [
    body('language')
      .optional()
      .isIn(['hindi', 'english', 'punjabi'])
      .withMessage('Language must be hindi, english, or punjabi'),
    body('showNsfw')
      .optional()
      .isBoolean()
      .withMessage('showNsfw must be boolean'),
    body('theme')
      .optional()
      .isIn(['light', 'dark'])
      .withMessage('Invalid theme'),
    body('avatar')
      .optional()
      .isString()
      .withMessage('Avatar must be a string'),
  ],
  userController.updateSettings
);

// Change username (limited)
router.put(
  '/change-username',
  body('newUsername')
    .trim()
    .isLength({ min: 3, max: 20 })
    .withMessage('Username must be 3-20 characters'),
  userController.changeUsername
);

// Change password
router.put(
  '/change-password',
  [
    body('currentPassword').notEmpty().withMessage('Current password required'),
    body('newPassword')
      .isLength({ min: 6 })
      .withMessage('New password must be at least 6 characters'),
  ],
  userController.changePassword
);

// Delete account
router.delete('/account', userController.deleteAccount);

// Clear session (quick exit)
router.post('/quick-exit', userController.quickExit);

// Get user analytics
router.get('/analytics', userController.getUserAnalytics);

export default router;
