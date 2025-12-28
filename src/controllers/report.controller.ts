import { Response } from 'express';
import { eq, desc } from 'drizzle-orm';
import { validationResult } from 'express-validator';
import { db, reports, posts, comments, users } from '../config/database.js';
import { asyncHandler, ApiError } from '../middleware/errorHandler.js';
import { AuthRequest } from '../middleware/auth.js';

// UUID validation regex
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// Create report
export const createReport = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    // SECURITY FIX: Check validation results
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      throw new ApiError(errors.array()[0].msg, 400);
    }

    const { targetType, targetId, reason, details } = req.body;

    // SECURITY FIX: Validate targetId is a valid UUID
    if (!UUID_REGEX.test(targetId)) {
      throw new ApiError('Invalid target ID format', 400);
    }

    // SECURITY FIX: Verify target exists before creating report
    let targetExists = false;
    if (targetType === 'post') {
      const post = await db.query.posts.findFirst({
        where: eq(posts.id, targetId),
        columns: { id: true },
      });
      targetExists = !!post;
    } else if (targetType === 'comment') {
      const comment = await db.query.comments.findFirst({
        where: eq(comments.id, targetId),
        columns: { id: true },
      });
      targetExists = !!comment;
    } else if (targetType === 'user') {
      const user = await db.query.users.findFirst({
        where: eq(users.id, targetId),
        columns: { id: true },
      });
      targetExists = !!user;
    }

    if (!targetExists) {
      throw new ApiError(`${targetType} not found`, 404);
    }

    // Sanitize details (trim and limit length)
    const sanitizedDetails = details ? String(details).trim().slice(0, 1000) : null;

    const reportData: any = {
      reporterId: req.user!.id,
      targetType,
      reason,
      details: sanitizedDetails,
    };

    // Set the appropriate target field
    if (targetType === 'post') {
      reportData.targetPostId = targetId;
    } else if (targetType === 'comment') {
      reportData.targetCommentId = targetId;
    } else if (targetType === 'user') {
      reportData.targetUserId = targetId;
    }

    const [report] = await db.insert(reports).values(reportData).returning();

    res.status(201).json({
      success: true,
      data: { report },
      message: 'Report submitted successfully',
    });
  }
);

// Get my reports
export const getMyReports = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const reportsList = await db.query.reports.findMany({
      where: eq(reports.reporterId, req.user!.id),
      orderBy: [desc(reports.createdAt)],
      limit: 50,
    });

    res.json({
      success: true,
      data: { reports: reportsList },
    });
  }
);
