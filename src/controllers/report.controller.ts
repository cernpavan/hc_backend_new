import { Response } from 'express';
import { eq, desc } from 'drizzle-orm';
import { db, reports } from '../config/database.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { AuthRequest } from '../middleware/auth.js';

// Create report
export const createReport = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const { targetType, targetId, reason, details } = req.body;

    const reportData: any = {
      reporterId: req.user!.id,
      targetType,
      reason,
      details,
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
