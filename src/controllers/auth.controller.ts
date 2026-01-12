import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { validationResult } from 'express-validator';
import { eq } from 'drizzle-orm';
import { db, users, userDeviceInfo } from '../config/database.js';
import { ApiError, asyncHandler } from '../middleware/errorHandler.js';
import { RequestWithDevice } from '../middleware/deviceInfo.js';
import { generateRandomUsername } from '../utils/usernameGenerator.js';

// Generate JWT token
const generateToken = (id: string, username: string, role: string): string => {
  const expiresIn = process.env.JWT_EXPIRES_IN || '7d';
  return jwt.sign(
    { id, username, role },
    process.env.JWT_SECRET as string,
    { expiresIn } as jwt.SignOptions
  );
};

// Hash password
const hashPassword = async (password: string): Promise<string> => {
  const saltRounds = parseInt(process.env.BCRYPT_SALT_ROUNDS || '12');
  return bcrypt.hash(password, saltRounds);
};

// Compare password
const comparePassword = async (password: string, hash: string): Promise<boolean> => {
  return bcrypt.compare(password, hash);
};

// Register new user
export const register = asyncHandler(
  async (req: RequestWithDevice, res: Response, next: NextFunction) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      throw new ApiError(errors.array()[0].msg, 400);
    }

    const { username, password, email, language, ageVerified, termsAccepted, avatar } = req.body;

    // Check if username exists
    const existingUser = await db.query.users.findFirst({
      where: eq(users.username, username),
    });
    if (existingUser) {
      throw new ApiError('Username already taken', 400);
    }

    // Check if email exists (if provided)
    if (email) {
      const existingEmail = await db.query.users.findFirst({
        where: eq(users.email, email),
      });
      if (existingEmail) {
        throw new ApiError('Email already registered', 400);
      }
    }

    // Hash password
    const hashedPassword = await hashPassword(password);

    // Default avatars list for validation
    const validAvatars = ['😎', '🦊', '🐱', '🐶', '🦁', '🐸', '🐼', '🦄', '🐲', '🎭', '👻', '🤖', '👽', '🦋', '🐙', '🦉', '🐝', '🌸', '⭐', '🔥'];
    const selectedAvatar = avatar && validAvatars.includes(avatar) ? avatar : '😎';

    // Create user
    const [user] = await db
      .insert(users)
      .values({
        username,
        password: hashedPassword,
        email,
        avatar: selectedAvatar,
        language: language || 'english',
        ageVerified: ageVerified || false,
        termsAccepted: termsAccepted || false,
      })
      .returning();

    // Store device info
    if (req.deviceInfo) {
      await db.insert(userDeviceInfo).values({
        userId: user.id,
        ip: req.deviceInfo.ip,
        country: req.deviceInfo.country,
        region: req.deviceInfo.region,
        city: req.deviceInfo.city,
        browser: req.deviceInfo.browser,
        os: req.deviceInfo.os,
        device: req.deviceInfo.device || req.deviceInfo.deviceType,
      });
    }

    const token = generateToken(user.id, user.username, user.role);

    res.status(201).json({
      success: true,
      data: {
        user: {
          id: user.id,
          username: user.username,
          avatar: user.avatar,
          language: user.language,
          theme: user.theme,
        },
        token,
      },
    });
  }
);

// Login user
export const login = asyncHandler(
  async (req: RequestWithDevice, res: Response, next: NextFunction) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      throw new ApiError(errors.array()[0].msg, 400);
    }

    const { username, password } = req.body;

    const user = await db.query.users.findFirst({
      where: eq(users.username, username),
    });

    if (!user) {
      throw new ApiError('Invalid credentials', 401);
    }

    if (user.isBanned) {
      throw new ApiError('Account has been banned', 403);
    }

    const isMatch = await comparePassword(password, user.password);
    if (!isMatch) {
      throw new ApiError('Invalid credentials', 401);
    }

    // Update last login
    await db
      .update(users)
      .set({ lastLogin: new Date() })
      .where(eq(users.id, user.id));

    // Store device info
    if (req.deviceInfo) {
      await db.insert(userDeviceInfo).values({
        userId: user.id,
        ip: req.deviceInfo.ip,
        country: req.deviceInfo.country,
        region: req.deviceInfo.region,
        city: req.deviceInfo.city,
        browser: req.deviceInfo.browser,
        os: req.deviceInfo.os,
        device: req.deviceInfo.device || req.deviceInfo.deviceType,
      });
    }

    const token = generateToken(user.id, user.username, user.role);

    res.json({
      success: true,
      data: {
        user: {
          id: user.id,
          username: user.username,
          avatar: user.avatar,
          language: user.language,
          theme: user.theme,
          showNsfw: user.showNsfw,
        },
        token,
      },
    });
  }
);

// Logout
export const logout = asyncHandler(
  async (req: Request, res: Response) => {
    // JWT is stateless, so we just send success
    // Client should remove the token
    res.json({
      success: true,
      message: 'Logged out successfully',
    });
  }
);

// Get current user
export const getMe = asyncHandler(
  async (req: any, res: Response) => {
    const user = await db.query.users.findFirst({
      where: eq(users.id, req.user.id),
      columns: {
        password: false,
      },
    });

    if (!user) {
      throw new ApiError('User not found', 404);
    }

    res.json({
      success: true,
      data: { user },
    });
  }
);

// Refresh token
export const refreshToken = asyncHandler(
  async (req: Request, res: Response) => {
    const { token } = req.body;

    if (!token) {
      throw new ApiError('Token required', 400);
    }

    try {
      const decoded = jwt.verify(token, process.env.JWT_SECRET as string) as any;

      // SECURITY FIX: Verify user still exists and is not banned before issuing new token
      const user = await db.query.users.findFirst({
        where: eq(users.id, decoded.id),
        columns: {
          id: true,
          username: true,
          role: true,
          isBanned: true,
        },
      });

      if (!user) {
        throw new ApiError('User not found', 401);
      }

      if (user.isBanned) {
        throw new ApiError('Account is banned', 403);
      }

      // Issue new token with fresh user data
      const newToken = generateToken(user.id, user.username, user.role);

      res.json({
        success: true,
        data: { token: newToken },
      });
    } catch (err) {
      if (err instanceof ApiError) {
        throw err;
      }
      throw new ApiError('Invalid token', 401);
    }
  }
);

// Forgot password
export const forgotPassword = asyncHandler(
  async (req: Request, res: Response) => {
    const { email } = req.body;

    const user = await db.query.users.findFirst({
      where: eq(users.email, email),
    });

    if (!user) {
      // Don't reveal if email exists
      res.json({
        success: true,
        message: 'If email exists, reset link will be sent',
      });
      return;
    }

    // TODO: Implement email sending with reset token
    res.json({
      success: true,
      message: 'If email exists, reset link will be sent',
    });
  }
);

// Reset password
export const resetPassword = asyncHandler(
  async (req: Request, res: Response) => {
    // TODO: Implement password reset with token verification
    throw new ApiError('Not implemented yet', 501);
  }
);

// Generate random username
export const generateUsername = asyncHandler(
  async (req: Request, res: Response) => {
    let username = generateRandomUsername();
    let exists = await db.query.users.findFirst({
      where: eq(users.username, username),
    });

    // Try up to 5 times to get unique username
    let attempts = 0;
    while (exists && attempts < 5) {
      username = generateRandomUsername();
      exists = await db.query.users.findFirst({
        where: eq(users.username, username),
      });
      attempts++;
    }

    res.json({
      success: true,
      data: { username },
    });
  }
);

// Check username availability
export const checkUsername = asyncHandler(
  async (req: Request, res: Response) => {
    const { username } = req.params;

    const exists = await db.query.users.findFirst({
      where: eq(users.username, username),
    });

    res.json({
      success: true,
      data: { available: !exists },
    });
  }
);
