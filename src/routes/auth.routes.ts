import { Router } from 'express';
import { body } from 'express-validator';
import * as authController from '../controllers/auth.controller.js';
import { collectDeviceInfo } from '../middleware/deviceInfo.js';
import { protect } from '../middleware/auth.js';

const router = Router();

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
    .isIn(['telugu', 'english'])
    .withMessage('Language must be telugu or english'),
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

// Routes
router.post(
  '/register',
  collectDeviceInfo,
  registerValidation,
  authController.register
);

router.post(
  '/login',
  collectDeviceInfo,
  loginValidation,
  authController.login
);

router.post('/logout', protect, authController.logout);

router.get('/me', protect, authController.getMe);

router.post('/refresh-token', authController.refreshToken);

router.post(
  '/forgot-password',
  body('email').isEmail().withMessage('Valid email required'),
  authController.forgotPassword
);

router.post(
  '/reset-password/:token',
  body('password')
    .isLength({ min: 6 })
    .withMessage('Password must be at least 6 characters'),
  authController.resetPassword
);

// Generate random username
router.get('/generate-username', authController.generateUsername);

// Check username availability
router.get('/check-username/:username', authController.checkUsername);

export default router;
