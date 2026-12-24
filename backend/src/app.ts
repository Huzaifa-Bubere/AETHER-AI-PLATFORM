import express, { Application } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import compression from 'compression';

// Import routes
import authRoutes from './routes/auth';
import userRoutes from './routes/user';
import resumeRoutes from './routes/resume';
import resumeBuilderRoutes from './routes/resumeBuilder';
import interviewRoutes from './interview/routes/interview.routes';
// Legacy interview surface: media analysis routes (/analyze/video, /analyze/audio)
// and feedback endpoints that the room page and python-integration tests expect.
import interviewMediaRoutes from './routes/interview';
import feedbackRoutes from './routes/feedback';
import adminRoutes from './routes/admin';
import codeExecutionRoutes from './routes/codeExecution';
import paymentRoutes from './routes/payment';
import subscriptionRoutes from './routes/subscription';
import analyticsRoutes from './routes/analytics';
import practiceRoutes from './routes/practice';
import schedulingRoutes from './routes/scheduling';
import healthRoutes from './routes/health';
import aptitudeAdminRoutes from './routes/aptitudeAdmin.routes';
import aptitudeStudentRoutes from './routes/aptitudeStudent.routes';
import adaptiveInterviewRoutes from './routes/adaptiveInterview.routes';
import ragRoutes from './routes/rag';
import codingRoutes from './coding/routes/coding.routes';
import codingAdminRoutes from './coding/routes/coding.admin.routes';
import debuggingRoutes from './debugging/routes/debugging.routes';
import debuggingAdminRoutes from './debugging/routes/debugging.admin.routes';
import integrityRoutes from './integrity/integrity.service';
import careerRoutes from './career/routes/career.routes';
import careerAdminRoutes from './career/routes/careerAdmin.routes';
import roleProgressRoutes from './career/routes/roleProgress.routes';
import activityRoutes from './routes/activity';
import dashboardRoutes from './routes/dashboard';
import profileRoutes from './routes/profile';
import jobsRoutes from './jobs/routes/jobs.routes';
import groupDiscussionRoutes from './groupDiscussion/routes/groupDiscussion.routes';
import systemDesignRoutes from './systemDesign/routes/systemDesign.routes';
import systemDesignAdminRoutes from './systemDesign/routes/systemDesign.admin.routes';
import featureDeploymentRoutes from './featureDeployment/routes/featureDeployment.routes';
import featureDeploymentPreviewRoutes from './featureDeployment/routes/preview.routes';
import featureDeploymentAdminRoutes from './featureDeployment/routes/featureDeployment.admin.routes';
import databaseRoundRoutes from './databaseRound/routes/database.routes';
import databaseRoundAdminRoutes from './databaseRound/routes/database.admin.routes';
import aiCodingRoutes from './aiCoding/routes/aiCoding.routes';
import aiCodingAdminRoutes from './aiCoding/routes/aiCoding.admin.routes';
import securityRoutes from './security/routes/security.routes';
import securityAdminRoutes from './security/routes/security.admin.routes';
import devopsRoutes from './devops/routes/devops.routes';
import devopsAdminRoutes from './devops/routes/devops.admin.routes';

// Import middleware
import { errorHandler } from './middleware/errorHandler';
import { notFound } from './middleware/notFound';
import { authenticateToken, requireAdmin, requireCandidate } from './middleware/auth';
import { apiLimiter, authLimiter, assessmentLimiter } from './middleware/rateLimiter';
import { validateInput } from './middleware/sanitizer';
import { recordRequest } from './services/systemMetrics.service';
import logger from './utils/logger';

/**
 * Create and configure Express application
 * Separated from server.ts for testing purposes
 */
export function createApp(): Application {
  const app = express();

  // Security middleware
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        scriptSrc: ["'self'", "https://js.stripe.com"],
        imgSrc: ["'self'", "data:", "https:", "https://*.stripe.com"],
        frameSrc: ["'self'", "https://js.stripe.com", "https://hooks.stripe.com"],
        connectSrc: ["'self'", "https://api.stripe.com"],
        fontSrc: ["'self'", "https:", "data:"],
        formAction: ["'self'"],
        frameAncestors: ["'self'"],
        objectSrc: ["'none'"],
        scriptSrcAttr: ["'none'"],
        upgradeInsecureRequests: [],
      },
    },
    crossOriginOpenerPolicy: { policy: "same-origin" },
    crossOriginResourcePolicy: { policy: "same-origin" },
    originAgentCluster: true,
  }));

  // CORS configuration
  const corsOptions = {
    origin: function (origin: string | undefined, callback: Function) {
      // Allow requests with no origin (Render health checks, curl, mobile)
      if (!origin) return callback(null, true);

      const allowedOrigins = [
        'http://localhost:5175',
        'http://localhost:5174',
        'http://localhost:3000',
        process.env.FRONTEND_URL,
      ].filter(Boolean) as string[];

      // Allow any *.vercel.app URL (covers all preview + production deployments)
      const isVercel = /^https:\/\/.*\.vercel\.app$/.test(origin);
      // Allow any *.onrender.com URL (covers Render preview services)
      const isRender = /^https:\/\/.*\.onrender\.com$/.test(origin);

      if (
        allowedOrigins.includes(origin) ||
        isVercel ||
        isRender ||
        process.env.NODE_ENV === 'test'
      ) {
        callback(null, true);
      } else {
        logger.warn(`CORS blocked origin: ${origin}`);
        // In development, allow anyway to avoid blocking local testing
        if (process.env.NODE_ENV !== 'production') {
          callback(null, true);
        } else {
          callback(new Error('Not allowed by CORS'));
        }
      }
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
    exposedHeaders: ['Content-Range', 'X-Content-Range'],
    maxAge: 600
  };

  app.use(cors(corsOptions));

  // Body parsing middleware
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true, limit: '10mb' }));

  // Security middleware - Sanitization
  app.use(validateInput);

  // Compression middleware
  app.use(compression());

  // Real request counter for the admin System Metrics panel. One in-memory
  // increment per request — no external metrics backend required.
  app.use((_req, _res, next) => {
    recordRequest();
    next();
  });

  // Logging middleware (skip in test environment)
  if (process.env.NODE_ENV !== 'test') {
    app.use(morgan('combined', {
      stream: {
        write: (message: string) => logger.info(message.trim()),
      },
    }));
  }

  // Root route — confirms API is live
  app.get('/', (req, res) => {
    res.status(200).json({
      name: 'AETHER — Backend API',
      status: 'running',
      version: '1.0.0',
      health: '/health',
      api: '/api',
    });
  });

  // Health check endpoints
  app.get('/health', (req, res) => {
    res.status(200).json({
      status: 'OK',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      environment: process.env.NODE_ENV || 'development',
    });
  });

  app.get('/api/health', (req, res) => {
    res.status(200).json({
      status: 'OK',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      environment: process.env.NODE_ENV || 'development',
    });
  });

  // API routes - EXACT paths that tests expect
  app.use('/api/auth', authLimiter, authRoutes);
  app.use('/api/user', apiLimiter, authenticateToken, userRoutes);
  // Deterministic ATS + Resume Builder (versions, JD match, PDF data).
  //
  // Mounted BEFORE the legacy router: `resumeRoutes` declares `GET /:id`, which
  // matched the literal path `/api/resume/versions` first and ran
  // `Resume.findById('versions')` — a CastError on every version-list request,
  // logged as "Error fetching resume: Cast to ObjectId failed for value
  // \"versions\"". The builder router declares only literal paths (/ats/*,
  // /versions/*), so mounting it first cannot shadow a legacy route.
  app.use('/api/resume', apiLimiter, authenticateToken, requireCandidate, resumeBuilderRoutes);
  app.use('/api/resume', apiLimiter, authenticateToken, requireCandidate, resumeRoutes);
  app.use('/api/interview', authenticateToken, requireCandidate, assessmentLimiter, interviewRoutes);
  // Restore the legacy media-analysis routes c8e9e64 unmounted (they extend the
  // same /:id paths with /analyze/* subroutes; mounted AFTER the agent router).
  app.use('/api/interview', authenticateToken, requireCandidate, assessmentLimiter, interviewMediaRoutes);
  app.use('/api/feedback', apiLimiter, authenticateToken, feedbackRoutes);
  app.use('/api/admin', apiLimiter, authenticateToken, requireAdmin, adminRoutes);
  app.use('/api/code', apiLimiter, codeExecutionRoutes);
  app.use('/api/payment', apiLimiter, paymentRoutes);
  app.use('/api/subscription', apiLimiter, subscriptionRoutes);
  app.use('/api/analytics', apiLimiter, analyticsRoutes);
  // One request paints the whole home dashboard (spec §14).
  app.use('/api/dashboard', apiLimiter, dashboardRoutes);
  app.use('/api/profile', apiLimiter, profileRoutes);
  // AETHER Jobs + Job Fit (spec §49–§70).
  app.use('/api/jobs', apiLimiter, jobsRoutes);
  app.use('/api/group-discussion', apiLimiter, groupDiscussionRoutes);
  // AETHER System Design Round (candidate + admin). Candidate routes apply
  // their own assessment-aware rate limiters inside the router so autosave is not
  // blocked by the general 100-request apiLimiter.
  app.use('/api/system-design', authenticateToken, requireCandidate, systemDesignRoutes);
  app.use('/api/admin/system-design', apiLimiter, authenticateToken, requireAdmin, systemDesignAdminRoutes);
  app.use('/api/practice', apiLimiter, authenticateToken, requireCandidate, practiceRoutes);
  app.use('/api/scheduling', apiLimiter, authenticateToken, requireCandidate, schedulingRoutes);
  app.use('/api/health', healthRoutes); // no auth — public health check
  app.use('/api/admin/aptitude', apiLimiter, aptitudeAdminRoutes); // auth+admin check happens inside the router
  app.use('/api/admin/rag', apiLimiter, ragRoutes);
  app.use('/api/aptitude', aptitudeStudentRoutes); // auth and assessment limits are applied inside
  // Voice-first adaptive interview (own engine — sessions, cross-questions,
  // recordings, reports). The generic /api/interview agent engine stays mounted
  // above for the classic flow; the voice-first client targets these routes.
  app.use('/api/adaptive-interview', authenticateToken, requireCandidate, assessmentLimiter, adaptiveInterviewRoutes);

  // AETHER Coding module (candidate + admin)
  app.use('/api/debugging', authenticateToken, requireCandidate, debuggingRoutes);
  app.use('/api/admin/debugging', apiLimiter, authenticateToken, requireAdmin, debuggingAdminRoutes);
  app.use('/api/feature-deployment/preview', featureDeploymentPreviewRoutes);
  app.use('/api/feature-deployment', authenticateToken, requireCandidate, featureDeploymentRoutes);
  app.use('/api/admin/feature-deployment', apiLimiter, authenticateToken, requireAdmin, featureDeploymentAdminRoutes);
  // AETHER Database Round (candidate + admin). Candidate router has its own assessment limiter.
  app.use('/api/database', authenticateToken, requireCandidate, databaseRoundRoutes);
  app.use('/api/admin/database', apiLimiter, authenticateToken, requireAdmin, databaseRoundAdminRoutes);
  // AETHER AI Coding Round (two-stage project repair + feature implementation).
  // The preview proxy is token-scoped and reuses the shared isolated workspace preview registry.
  app.use('/api/ai-coding/preview', featureDeploymentPreviewRoutes);
  app.use('/api/ai-coding', authenticateToken, requireCandidate, aiCodingRoutes);
  app.use('/api/admin/ai-coding', apiLimiter, authenticateToken, requireAdmin, aiCodingAdminRoutes);
  // AETHER Security Round (candidate + admin). Candidate router applies its own assessment limiter.
  app.use('/api/security', authenticateToken, requireCandidate, securityRoutes);
  app.use('/api/admin/security', apiLimiter, authenticateToken, requireAdmin, securityAdminRoutes);
  // AETHER DevOps Round (candidate + admin). Candidate router applies its own assessment limiter.
  app.use('/api/devops', authenticateToken, requireCandidate, devopsRoutes);
  app.use('/api/admin/devops', apiLimiter, authenticateToken, requireAdmin, devopsAdminRoutes);
  app.use('/api/coding', apiLimiter, authenticateToken, requireCandidate, codingRoutes);
  app.use('/api/admin/coding', apiLimiter, authenticateToken, requireAdmin, codingAdminRoutes);

  // AETHER shared Assessment Integrity system (Aptitude / Technical / Coding / Interview)
  app.use('/api/integrity', apiLimiter, authenticateToken, requireCandidate, integrityRoutes);

  // AETHER Career Learning + Career Intelligence module
  app.use('/api/careers', apiLimiter, careerRoutes);
  // Multi-role goals + requirement matrix. Mounted after careerRoutes; paths
  // are distinct so the two routers coexist without shadowing each other.
  app.use('/api/careers', apiLimiter, roleProgressRoutes);
  app.use('/api/admin/careers', apiLimiter, careerAdminRoutes);

  // AETHER activity + streak (auth applied inside the router).
  app.use('/api/activity', apiLimiter, activityRoutes);

  // Error handling middleware (must be last)
  app.use(notFound);
  app.use(errorHandler);

  return app;
}

// Export app instance for testing
export default createApp();
