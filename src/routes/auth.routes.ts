import { Router } from 'express';
import { body } from 'express-validator';
import rateLimit from 'express-rate-limit';
import * as authController from '../controllers/auth.controller.js';
import { collectDeviceInfo } from '../middleware/deviceInfo.js';
import { protect } from '../middleware/auth.js';

const router = Router();

// SECURITY: Strict rate limiting for auth endpoints to prevent brute force attacks
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5, // 5 attempts per window
  message: {
    success: false,
    error: 'Too many authentication attempts. Please try again after 15 minutes.'
  },
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true, // Don't count successful logins
});

// Stricter limiter for password reset (prevent email enumeration)
const passwordResetLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 3, // 3 attempts per hour
  message: {
    success: false,
    error: 'Too many password reset attempts. Please try again after 1 hour.'
  },
  standardHeaders: true,
  legacyHeaders: false,
});

// Rate limiter for username checks (prevent enumeration)
const usernameLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 10, // 10 checks per minute
  message: {
    success: false,
    error: 'Too many requests. Please slow down.'
  },
  standardHeaders: true,
  legacyHeaders: false,
});

// Validation rules
const registerValidation = [
  body('username')
    .trim()
    .isLength({ min: 3, max: 20 })
    .withMessage('Username must be 3-20 characters'),
  body('password')
    .isLength({ min: 6 })
    .withMessage('Password must be at least 6 characters'),
  body('email')
    .optional()
    .isEmail()
    .withMessage('Invalid email format'),
  body('language')
    .optional()
    .isIn(['hindi', 'english', 'punjabi'])
    .withMessage('Language must be hindi, english, or punjabi'),
  body('ageVerified')
    .custom((value) => value === true || value === 'true')
    .withMessage('You must confirm you are 18+ years old'),
  body('termsAccepted')
    .custom((value) => value === true || value === 'true')
    .withMessage('You must accept the terms and conditions'),
];

const loginValidation = [
  body('username').trim().notEmpty().withMessage('Username is required'),
  body('password').notEmpty().withMessage('Password is required'),
];

// Routes with security rate limiting
router.post(
  '/register',
  authLimiter, // SECURITY: Rate limit registration
  collectDeviceInfo,
  registerValidation,
  authController.register
);

router.post(
  '/login',
  authLimiter, // SECURITY: Rate limit login attempts
  collectDeviceInfo,
  loginValidation,
  authController.login
);

router.post('/logout', protect, authController.logout);

router.get('/me', protect, authController.getMe);

router.post('/refresh-token', authLimiter, authController.refreshToken);

router.post(
  '/forgot-password',
  passwordResetLimiter, // SECURITY: Strict rate limit for password reset
  body('email').isEmail().withMessage('Valid email required'),
  authController.forgotPassword
);

router.post(
  '/reset-password/:token',
  passwordResetLimiter, // SECURITY: Strict rate limit for password reset
  body('password')
    .isLength({ min: 6 })
    .withMessage('Password must be at least 6 characters'),
  authController.resetPassword
);

// Generate random username
router.get('/generate-username', authController.generateUsername);

// Check username availability
router.get('/check-username/:username', usernameLimiter, authController.checkUsername);

export default router;
