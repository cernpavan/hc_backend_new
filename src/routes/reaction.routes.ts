import { Router } from 'express';
import { body } from 'express-validator';
import * as reactionController from '../controllers/reaction.controller.js';
import { protect } from '../middleware/auth.js';

const router = Router();

// Protected routes - require authentication
// Add/update reaction
router.post(
  '/post/:postId',
  protect,
  body('reactionType')
    .optional()
    .isIn(['relatable', 'hot', 'feltThis', 'curious', 'sad', 'tooMuch'])
    .withMessage('Invalid reaction type'),
  reactionController.addReaction
);

// Remove reaction
router.delete('/post/:postId', protect, reactionController.removeReaction);

// Vote on post
router.post(
  '/post/:postId/vote',
  protect,
  body('voteType')
    .isIn(['upvote', 'downvote'])
    .withMessage('Vote type must be upvote or downvote'),
  reactionController.votePost
);

// Remove vote
router.delete('/post/:postId/vote', protect, reactionController.removeVote);

// Get user's reaction on a post (protected)
router.get('/post/:postId/my-reaction', protect, reactionController.getMyReaction);

// Comment voting routes
router.post(
  '/comment/:commentId/vote',
  protect,
  body('voteType')
    .isIn(['upvote', 'downvote'])
    .withMessage('Vote type must be upvote or downvote'),
  reactionController.voteComment
);

router.delete('/comment/:commentId/vote', protect, reactionController.removeCommentVote);

router.get('/comment/:commentId/my-vote', protect, reactionController.getMyCommentVote);

export default router;
