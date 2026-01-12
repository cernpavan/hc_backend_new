import { Response } from 'express';
import { eq } from 'drizzle-orm';
import { db, posts, comments } from '../config/database.js';
import { ApiError, asyncHandler } from '../middleware/errorHandler.js';
import { AuthRequest } from '../middleware/auth.js';
import { translateText as translate } from '../services/translation.service.js';

// Translate post
export const translatePost = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const { postId } = req.params;
    const { targetLanguage } = req.body;

    const post = await db.query.posts.findFirst({
      where: eq(posts.id, postId),
    });

    if (!post) {
      throw new ApiError('Post not found', 404);
    }

    // Check if translation already exists
    const cachedTranslation = targetLanguage === 'hindi'
      ? post.contentTranslatedHindi
      : targetLanguage === 'punjabi'
      ? post.contentTranslatedPunjabi
      : post.contentTranslatedEnglish;

    if (cachedTranslation) {
      return res.json({
        success: true,
        data: {
          translation: cachedTranslation,
          cached: true,
        },
      });
    }

    // Translate the content
    const translatedText = await translate(post.content, targetLanguage);

    // Cache the translation
    const updateData = targetLanguage === 'hindi'
      ? { contentTranslatedHindi: translatedText, updatedAt: new Date() }
      : targetLanguage === 'punjabi'
      ? { contentTranslatedPunjabi: translatedText, updatedAt: new Date() }
      : { contentTranslatedEnglish: translatedText, updatedAt: new Date() };

    await db
      .update(posts)
      .set(updateData)
      .where(eq(posts.id, postId));

    res.json({
      success: true,
      data: {
        translation: translatedText,
        cached: false,
      },
    });
  }
);

// Translate comment
export const translateComment = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const { commentId } = req.params;
    const { targetLanguage } = req.body;

    const comment = await db.query.comments.findFirst({
      where: eq(comments.id, commentId),
    });

    if (!comment) {
      throw new ApiError('Comment not found', 404);
    }

    // Check if translation already exists
    const cachedTranslation = targetLanguage === 'hindi'
      ? comment.contentTranslatedHindi
      : targetLanguage === 'punjabi'
      ? comment.contentTranslatedPunjabi
      : comment.contentTranslatedEnglish;

    if (cachedTranslation) {
      return res.json({
        success: true,
        data: {
          translation: cachedTranslation,
          cached: true,
        },
      });
    }

    // Translate the content
    const translatedText = await translate(comment.content, targetLanguage);

    // Cache the translation
    const updateData = targetLanguage === 'hindi'
      ? { contentTranslatedHindi: translatedText, updatedAt: new Date() }
      : targetLanguage === 'punjabi'
      ? { contentTranslatedPunjabi: translatedText, updatedAt: new Date() }
      : { contentTranslatedEnglish: translatedText, updatedAt: new Date() };

    await db
      .update(comments)
      .set(updateData)
      .where(eq(comments.id, commentId));

    res.json({
      success: true,
      data: {
        translation: translatedText,
        cached: false,
      },
    });
  }
);

// Translate generic text
export const translateText = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const { text, targetLanguage } = req.body;

    const translatedText = await translate(text, targetLanguage);

    res.json({
      success: true,
      data: { translation: translatedText },
    });
  }
);
