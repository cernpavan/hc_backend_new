import { Router, Request, Response, NextFunction } from 'express';
import { body, query } from 'express-validator';
import * as postController from '../controllers/post.controller.js';
import { protect } from '../middleware/auth.js';
import { uploadImages } from '../middleware/upload.js';

const router = Router();

// Middleware to normalize tags field (handles tags[] from FormData)
const normalizeTags = (req: Request, res: Response, next: NextFunction) => {
  // Handle tags[] from FormData (comes as array with [] notation)
  if (req.body['tags[]']) {
    req.body.tags = Array.isArray(req.body['tags[]'])
      ? req.body['tags[]']
      : [req.body['tags[]']];
    delete req.body['tags[]'];
  }
  // Handle JSON string tags (fallback)
  if (typeof req.body.tags === 'string') {
    try {
      req.body.tags = JSON.parse(req.body.tags);
    } catch (e) {
      // If not valid JSON, wrap in array
      req.body.tags = [req.body.tags];
    }
  }
  next();
};

// Validation rules
// Note: Tag validation is done in the controller to allow dynamic tags from database
const createPostValidation = [
  body('title')
    .trim()
    .isLength({ min: 3, max: 200 })
    .withMessage('Title must be 3-200 characters'),
  body('content')
    .trim()
    .isLength({ min: 10, max: 10000 })
    .withMessage('Content must be 10-10000 characters'),
  body('tags')
    .isArray({ min: 1, max: 3 })
    .withMessage('Select 1-3 tags'),
  body('tags.*')
    .isString()
    .isLength({ min: 1, max: 100 })
    .withMessage('Invalid tag format'),
  body('nsfwLevel')
    .optional()
    .isIn(['normal', 'explicit', 'extreme'])
    .withMessage('Invalid NSFW level'),
  body('mood')
    .optional()
    .isIn(['horny', 'lonely', 'guilty', 'curious', 'happy'])
    .withMessage('Invalid mood'),
  body('adviceMode')
    .optional()
    .isIn(['want-advice', 'just-sharing'])
    .withMessage('Invalid advice mode'),
  body('expiryOption')
    .optional()
    .isIn(['24h', '7d', '30d', 'never'])
    .withMessage('Invalid expiry option'),
];

// Public routes
router.get('/', postController.getPosts);
router.get('/:id', postController.getPost);

// Protected routes
router.use(protect);

router.post(
  '/',
  uploadImages,
  normalizeTags,
  createPostValidation,
  postController.createPost
);

router.put(
  '/:id',
  normalizeTags,
  createPostValidation,
  postController.updatePost
);

router.delete('/:id', postController.deletePost);

// Get user's own posts
router.get('/user/my-posts', postController.getMyPosts);

export default router;
