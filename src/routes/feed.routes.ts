import { Router } from 'express';
import { query } from 'express-validator';
import * as feedController from '../controllers/feed.controller.js';
import { protect } from '../middleware/auth.js';

const router = Router();

// Pagination validation
const paginationValidation = [
  query('page')
    .optional()
    .isInt({ min: 1 })
    .withMessage('Page must be a positive integer'),
  query('limit')
    .optional()
    .isInt({ min: 1, max: 50 })
    .withMessage('Limit must be 1-50'),
];

// Get available tags (public)
router.get('/tags', feedController.getAvailableTags);

// DEFAULT FEED - Shows trending content (main entry point)
// This is the primary feed endpoint that users see first
router.get('/', paginationValidation, feedController.getDefaultFeed);

// Public feeds
router.get('/latest', paginationValidation, feedController.getLatestFeed);
router.get('/trending', paginationValidation, feedController.getTrendingFeed);
router.get('/most-relatable', paginationValidation, feedController.getMostRelatableFeed);
router.get('/most-commented', paginationValidation, feedController.getMostCommentedFeed);

// Filter by tag
router.get(
  '/tag/:tag',
  paginationValidation,
  feedController.getByTag
);

// Search posts with full-text search
router.get(
  '/search',
  [
    query('q').trim().isLength({ min: 2 }).withMessage('Query must be at least 2 characters'),
    query('sort')
      .optional()
      .isIn(['relevance', 'new', 'top', 'comments'])
      .withMessage('Sort must be one of: relevance, new, top, comments'),
    ...paginationValidation,
  ],
  feedController.searchPosts
);

// Search suggestions (autocomplete)
router.get(
  '/search/suggestions',
  [
    query('q').trim().isLength({ min: 2 }).withMessage('Query must be at least 2 characters'),
  ],
  feedController.getSearchSuggestions
);

// Night mode feed (prioritizes emotional/NSFW content)
router.get('/night-mode', paginationValidation, feedController.getNightModeFeed);

// Kahaniya (Stories) community feed (tag-based filtering)
// Supports sort: trending (default), latest, hot, relatable
router.get(
  '/kahaniya',
  [
    query('sort')
      .optional()
      .isIn(['trending', 'latest', 'hot', 'relatable'])
      .withMessage('Sort must be one of: trending, latest, hot, relatable'),
    ...paginationValidation,
  ],
  feedController.getKahaniyaFeed
);

export default router;
