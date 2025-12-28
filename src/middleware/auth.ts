import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { eq, and } from 'drizzle-orm';
import { ApiError } from './errorHandler.js';
import { db, users, admins } from '../config/database.js';

export interface AuthRequest extends Request {
  user?: {
    id: string;
    username: string;
    role: 'user' | 'admin' | 'subadmin';
  };
}

export const protect = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new ApiError('Not authorized, no token', 401);
    }

    const token = authHeader.split(' ')[1];

    try {
      const decoded = jwt.verify(
        token,
        process.env.JWT_SECRET as string
      ) as { id: string; username: string; role: string };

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
        throw new ApiError('Account has been banned', 403);
      }

      req.user = {
        id: user.id,
        username: user.username,
        role: user.role,
      };

      next();
    } catch (err) {
      throw new ApiError('Not authorized, token invalid', 401);
    }
  } catch (error) {
    next(error);
  }
};

export const adminProtect = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new ApiError('Not authorized, no token', 401);
    }

    const token = authHeader.split(' ')[1];

    try {
      const decoded = jwt.verify(
        token,
        process.env.ADMIN_JWT_SECRET as string
      ) as { id: string; username: string; role: string };

      if (decoded.role !== 'admin' && decoded.role !== 'subadmin') {
        throw new ApiError('Not authorized as admin', 403);
      }

      // SECURITY FIX: Verify admin exists and is active in database
      const admin = await db.query.admins.findFirst({
        where: and(
          eq(admins.id, decoded.id),
          eq(admins.isActive, true)
        ),
        columns: {
          id: true,
          username: true,
          role: true,
          isActive: true,
        },
      });

      if (!admin) {
        throw new ApiError('Admin not found or inactive', 401);
      }

      req.user = {
        id: admin.id,
        username: admin.username,
        role: admin.role as 'admin' | 'subadmin',
      };

      next();
    } catch (err) {
      if (err instanceof ApiError) {
        throw err;
      }
      throw new ApiError('Not authorized, token invalid', 401);
    }
  } catch (error) {
    next(error);
  }
};

export const adminOnly = (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): void => {
  if (req.user?.role !== 'admin') {
    return next(new ApiError('Admin access required', 403));
  }
  next();
};
