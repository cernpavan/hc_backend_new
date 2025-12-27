import { Router } from 'express';
import { body } from 'express-validator';
import * as commentController from '../controllers/comment.controller.js';
import { protect } from '../middleware/auth.js';

const router = Router();

// Validation
const commentValidation = [
  body('content')
    .trim()
    .isLength({ min: 1, max: 2000 })
    .withMessage('Comment must be 1-2000 characters'),
];

// Public routes
router.get('/post/:postId', commentController.getComments);

// Protected routes
router.use(protect);

router.post(
  '/post/:postId',
  commentValidation,
  commentController.createComment
);

router.post(
  '/post/:postId/reply/:parentId',
  commentValidation,
  commentController.replyToComment
);

router.put(
  '/:id',
  commentValidation,
  commentController.updateComment
);

router.delete('/:id', commentController.deleteComment);

export default router;
