import { Router } from 'express';
import { body } from 'express-validator';
import * as reportController from '../controllers/report.controller.js';
import { protect } from '../middleware/auth.js';

const router = Router();

// All routes protected
router.use(protect);

// Create report
router.post(
  '/',
  [
    body('targetType')
      .isIn(['post', 'comment', 'user'])
      .withMessage('Invalid target type'),
    body('targetId')
      .notEmpty()
      .withMessage('Target ID is required'),
    body('reason')
      .isIn([
        'minors',
        'non-consensual',
        'extreme-abuse',
        'spam',
        'fake-stories',
        'personal-data',
        'threats',
        'other',
      ])
      .withMessage('Invalid report reason'),
    body('details')
      .optional()
      .isLength({ max: 1000 })
      .withMessage('Details must be max 1000 characters'),
  ],
  reportController.createReport
);

// Get my reports
router.get('/my-reports', reportController.getMyReports);

export default router;
