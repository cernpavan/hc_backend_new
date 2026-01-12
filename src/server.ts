import compression from 'compression';
import cors from 'cors';
import dotenv from 'dotenv';
import express, { Express, NextFunction, Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { checkDBConnection, connectDB } from './config/database.js';
import { errorHandler } from './middleware/errorHandler.js';
import { logger } from './utils/logger.js';

// Route imports
import adminRoutes from './routes/admin.routes.js';
import authRoutes from './routes/auth.routes.js';
import commentRoutes from './routes/comment.routes.js';
import communityRoutes from './routes/community.routes.js';
import feedRoutes from './routes/feed.routes.js';
import postRoutes from './routes/post.routes.js';
import reactionRoutes from './routes/reaction.routes.js';
import reportRoutes from './routes/report.routes.js';
import translationRoutes from './routes/translation.routes.js';
import userRoutes from './routes/user.routes.js';

dotenv.config();

const app: Express = express();
const PORT = process.env.PORT || 5000;

// Trust proxy (required for Render, Heroku, etc.)
app.set('trust proxy', 1);

// Allowed origins for CORS
const allowedOrigins = [
  'http://localhost:5173',
  'http://localhost:3000',
  'https://tc-test-v1.pages.dev',
  'https://tc-backedn-v12.onrender.com',
  // Add any additional frontend URLs here
  ...(process.env.CORS_ORIGIN?.split(',') || [])
];

// CORS configuration - MUST be before other middleware
const corsOptions: cors.CorsOptions = {
  origin: function (origin, callback) {
    // Allow requests with no origin (like mobile apps, curl, Postman)
    if (!origin) return callback(null, true);

    if (allowedOrigins.includes(origin)) {
      return callback(null, true);
    }

    // Log blocked origins for debugging
    console.log('CORS blocked origin:', origin);
    return callback(new Error('CORS not allowed: ' + origin));
  },
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
  credentials: true,
  optionsSuccessStatus: 200 // For legacy browser support
};

// Apply CORS middleware
app.use(cors(corsOptions));

// Handle preflight requests explicitly
app.options('*', cors(corsOptions));

// Security middleware (after CORS)
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' }
}));

// Compression middleware - reduces response size by 60-80%
app.use(compression({
  level: 6, // Balanced compression level (1-9)
  threshold: 1024, // Only compress responses > 1KB
  filter: (req, res) => {
    // Don't compress if client doesn't accept it
    if (req.headers['x-no-compression']) {
      return false;
    }
    // Use compression's default filter
    return compression.filter(req, res);
  }
}));

// Rate limiting
const limiter = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || '900000'), // 15 minutes
  max: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS || '100'),
  message: { error: 'Too many requests, please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/api', limiter);

// Body parsing
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Request logging middleware
app.use((req: Request, res: Response, next: NextFunction) => {
  logger.info(`${req.method} ${req.path}`, {
    ip: req.ip,
    userAgent: req.get('user-agent'),
  });
  next();
});

// API Cache-Control middleware for CDN edge caching
app.use('/api/feed', (req: Request, res: Response, next: NextFunction) => {
  // Only cache GET requests for non-authenticated users
  if (req.method === 'GET' && !req.headers.authorization) {
    // Cache feed responses at CDN edge for 30s, allow stale for 60s while revalidating
    res.set('Cache-Control', 'public, max-age=30, stale-while-revalidate=60, stale-if-error=300');
    res.set('Vary', 'Accept-Encoding');
  }
  next();
});

// Health check
app.get('/health', async (req: Request, res: Response) => {
  const isDBConnected = await checkDBConnection();

  res.json({
    status: isDBConnected ? 'ok' : 'degraded',
    timestamp: new Date().toISOString(),
    environment: process.env.NODE_ENV,
    database: {
      type: 'PostgreSQL (NeonDB)',
      status: isDBConnected ? 'connected' : 'disconnected',
      connected: isDBConnected,
    },
  });
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/posts', postRoutes);
app.use('/api/comments', commentRoutes);
app.use('/api/reactions', reactionRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/translate', translationRoutes);
app.use('/api/users', userRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/feed', feedRoutes);
app.use('/api/communities', communityRoutes);

// 404 handler
app.use((req: Request, res: Response) => {
  res.status(404).json({ error: 'Route not found' });
});

// Global error handler
app.use(errorHandler);

// Start server
const startServer = async () => {
  try {
    await connectDB();

    app.listen(Number(PORT), '0.0.0.0', () => {
      logger.info(`Server running on port ${PORT} in ${process.env.NODE_ENV} mode`);
    });
  } catch (error) {
    logger.error('Failed to start server:', error);
    process.exit(1);
  }
};

startServer();

export default app;
