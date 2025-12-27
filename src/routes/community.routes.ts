import { Router } from 'express';
import {
  getCommunities,
  getCommunityBySlug,
  getCommunityPosts,
} from '../controllers/community.controller.js';

const router = Router();

// Public routes
router.get('/', getCommunities);
router.get('/:slug', getCommunityBySlug);
router.get('/:slug/posts', getCommunityPosts);

export default router;
