import { Router } from 'express';
import { body } from 'express-validator';
import * as translationController from '../controllers/translation.controller.js';
import { protect } from '../middleware/auth.js';

const router = Router();

// All routes protected
router.use(protect);

// Translate post
router.post(
  '/post/:postId',
  body('targetLanguage')
    .isIn(['telugu', 'english'])
    .withMessage('Target language must be telugu or english'),
  translationController.translatePost
);

// Translate comment
router.post(
  '/comment/:commentId',
  body('targetLanguage')
    .isIn(['telugu', 'english'])
    .withMessage('Target language must be telugu or english'),
  translationController.translateComment
);

// Translate text (generic)
router.post(
  '/text',
  [
    body('text')
      .trim()
      .isLength({ min: 1, max: 10000 })
      .withMessage('Text must be 1-10000 characters'),
    body('targetLanguage')
      .isIn(['telugu', 'english'])
      .withMessage('Target language must be telugu or english'),
  ],
  translationController.translateText
);

export default router;
