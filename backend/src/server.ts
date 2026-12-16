// Load environment variables FIRST before any other imports
import { loadEnvironment } from './config/environment';
loadEnvironment();

import { createServer } from 'http';
import { Server } from 'socket.io';
import mongoose from 'mongoose';
import { createApp } from './app';
import { initializeRedis } from './services/redis';
import { initializeCloudinary } from './services/cloudinary';
import { setupSocketHandlers } from './services/socket';
import { startJobRefreshScheduler, stopJobRefreshScheduler, runStartupIngestionIfEmpty } from './jobs/services/refreshScheduler';
import { describeProviders } from './jobs/providers';
import { startSystemMetricsSampler } from './services/systemMetrics.service';
import { ensureGroupDiscussionTopics } from './groupDiscussion/seed/seedGroupDiscussionTopics';
import logger from './utils/logger';
import { ensureDnsFallback, forcePublicDns, isDnsError } from './utils/dnsFallback';

// Create Express app
const app = createApp();
const server = createServer(app);
const io = new Server(server, {
  cors: {
    origin: (origin, callback) => {
      // Allow requests with no origin (server-to-server, health checks)
      if (!origin) return callback(null, true);

      const allowed = [
        'http://localhost:5175',
        'http://localhost:5174',
        'http://localhost:3000',
        process.env.FRONTEND_URL,
      ].filter(Boolean) as string[];

      // Also allow any *.vercel.app preview URL
      const isVercelPreview = /^https:\/\/.*\.vercel\.app$/.test(origin);

      if (allowed.includes(origin) || isVercelPreview) {
        callback(null, true);
      } else {
        logger.warn(`Socket.IO CORS blocked origin: ${origin}`);
        callback(new Error('Not allowed by CORS'));
      }
    },
    methods: ['GET', 'POST'],
    credentials: true,
  },
});

const PORT = parseInt(process.env.PORT || '5001', 10);
// Database connection with improved error handling
const connectDB = async () => {
  try {
    const mongoUri = process.env.MONGODB_URI;
    if (!mongoUri || mongoUri.trim() === '') {
      throw new Error('MONGODB_URI is not defined in environment variables');
    }

    // Probe the system resolver; fall back to public DNS if it is broken.
    // (Without this, mongodb+srv:// discovery can fail with querySrv ECONNREFUSED.)
    await ensureDnsFallback();

    // Enhanced MongoDB connection options
    const options = {
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 30000,
      socketTimeoutMS: 45000,
      connectTimeoutMS: 30000,
    };

    // Connection event handlers
    mongoose.connection.on('connected', () => {
      logger.info('✅ Mongoose connected to MongoDB Atlas successfully');
      logger.info(`📊 Connected to database: ${mongoose.connection.name}`);
    });

    mongoose.connection.on('error', (err) => {
      logger.error('❌ Mongoose connection error:', err);

      // Check for specific error types
      if (err.message.includes('ENOTFOUND')) {
        logger.error('🌐 DNS Resolution Error: Check your internet connection');
      } else if (err.message.includes('authentication failed')) {
        logger.error('🔐 Authentication Error: Check username/password in connection string');
      } else if (err.message.includes('IP') || err.message.includes('not authorized')) {
        logger.error('🚨 IP WHITELISTING ISSUE DETECTED 🚨');
        logger.error('Please add your current IP address to MongoDB Atlas whitelist:');
        logger.error('1. Go to https://cloud.mongodb.com');
        logger.error('2. Navigate to Network Access');
        logger.error('3. Click "Add IP Address"');
        logger.error('4. Add your current IP or use 0.0.0.0/0 for development');
        logger.error('5. Save and wait 1-2 minutes for changes to take effect');
      }
    });

    mongoose.connection.on('disconnected', () => {
      logger.warn('⚠️ Mongoose disconnected from MongoDB Atlas');
    });

    mongoose.connection.on('reconnected', () => {
      logger.info('🔄 Mongoose reconnected to MongoDB Atlas');
    });

    // Handle process termination
    process.on('SIGINT', async () => {
      await mongoose.connection.close();
      logger.info('🛑 Mongoose connection closed due to app termination');
      process.exit(0);
    });

    // Attempt connection with retry logic
    let retries = 3;
    while (retries > 0) {
      try {
        await mongoose.connect(mongoUri, options);
        logger.info('🎉 MongoDB Atlas connected successfully');
        break;
      } catch (error: any) {
        retries--;
        logger.error(`❌ Connection attempt failed. Retries left: ${retries}`);

        // If SRV/DNS discovery failed, retry with public resolvers before
        // burning another connection attempt.
        if (isDnsError(error)) {
          logger.warn('🌐 DNS resolver failure detected — retrying with public DNS (8.8.8.8, 1.1.1.1)');
          forcePublicDns();
        }

        if (retries === 0) {
          throw error;
        }

        // Wait 5 seconds before retry
        await new Promise(resolve => setTimeout(resolve, 5000));
      }
    }

  } catch (error: any) {
    logger.error('💥 MongoDB connection error:', error.message);

    // Detailed error analysis
    if (error.message.includes('IP') || error.message.includes('whitelist') || error.message.includes('not authorized')) {
      logger.error('🚨 IP WHITELISTING ISSUE DETECTED 🚨');
      logger.error('SOLUTION: Add your IP to MongoDB Atlas Network Access');
      logger.error('Current error suggests your IP address is not whitelisted');
    } else if (error.message.includes('authentication failed')) {
      logger.error('🔐 AUTHENTICATION ISSUE DETECTED 🔐');
      logger.error('SOLUTION: Check your username and password in the connection string');
    } else if (error.message.includes('ENOTFOUND') || error.message.includes('querySrv')) {
      logger.error('🌐 DNS/NETWORK ISSUE DETECTED 🌐');
      logger.error('SOLUTION: Check your internet connection and cluster URL');
    }

    // In development, continue without database
    if (process.env.NODE_ENV !== 'production') {
      logger.warn('🔧 Continuing in development mode without database connection');
      logger.warn('⚠️ Some features requiring database will not work');
    } else {
      logger.error('🚨 Production mode: Cannot continue without database');
      process.exit(1);
    }
  }
};

// Initialize services
const initializeServices = async () => {
  try {
    // Initialize Redis (optional for development)
    try {
      await initializeRedis();
      logger.info('Redis initialized successfully');
    } catch (error) {
      logger.warn('Redis initialization failed - continuing without Redis');
      logger.debug('Redis error:', error);
    }

    // Initialize Cloudinary (optional for development)
    try {
      initializeCloudinary();
      logger.info('Cloudinary initialized successfully');
    } catch (error) {
      logger.warn('Cloudinary initialization failed - continuing without Cloudinary');
      logger.debug('Cloudinary error:', error);
    }

    // Setup Socket.IO handlers
    setupSocketHandlers(io);
    logger.info('Socket.IO handlers initialized successfully');

    // Real system telemetry for the admin dashboard: a bounded in-process
    // sample ring (CPU from os.cpus() tick deltas, memory, request count).
    startSystemMetricsSampler();
    logger.info('System metrics sampler started');

    // Scheduled job refresh (spec §63). Runs on an interval, never on a page
    // load, so opening /jobs does not call every external provider.
    try {
      startJobRefreshScheduler();
    } catch (error) {
      logger.warn('[jobs] scheduler failed to start - job listings will use stored data only');
    }

    // State which job sources are live, and what a disabled one is missing.
    // Hints name environment variables only — never their values.
    for (const provider of describeProviders()) {
      if (provider.configured) {
        logger.info(`[jobs] provider active: ${provider.name}`);
      } else {
        logger.info(`[jobs] provider inactive: ${provider.name} — ${provider.hint}`);
      }
    }

    // First-startup ingestion (spec Part AY). Fire-and-forget and BOUNDED: a
    // fresh database with a configured provider would otherwise show an empty
    // Jobs page for a full refresh interval. Startup is never blocked by it.
    void runStartupIngestionIfEmpty()
      .then(result => logger.info(`[jobs] startup ingestion ${result.ran ? 'ran' : 'skipped'}: ${result.reason}`))
      .catch(error => logger.warn('[jobs] startup ingestion failed to run', { err: (error as Error).message }));

  } catch (error) {
    logger.error('Service initialization error:', error);
    logger.warn('Some services failed to initialize - continuing with basic functionality');
  }
};

// Graceful shutdown
let shuttingDown = false;

/**
 * Shut down within nodemon's restart window.
 *
 * `server.close()` waits for every open connection, and a live Socket.IO session
 * (the interview UI keeps one open) would hold the LISTENING socket until the
 * old 30-second force-exit. Meanwhile nodemon has already spawned the
 * replacement process, which then fails with EADDRINUSE. Closing websockets and
 * keep-alive sockets, then exiting quickly, keeps restarts clean.
 */
const gracefulShutdown = (signal: string) => {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info(`Received ${signal}. Starting graceful shutdown...`);

  try {
    stopJobRefreshScheduler();
  } catch { /* timer already gone */ }

  // Drop websocket clients so their connections cannot delay the close.
  try {
    io.disconnectSockets(true);
  } catch { /* engine not initialised */ }

  server.close(() => {
    logger.info('HTTP server closed');
    mongoose.connection.close().then(() => {
      logger.info('MongoDB connection closed');
      process.exit(0);
    }).catch(() => process.exit(0));
  });

  // Release keep-alive sockets immediately (Node >= 18.2).
  (server as any).closeAllConnections?.();

  // nodemon starts the replacement child quickly; do not hold the port longer.
  setTimeout(() => {
    logger.warn('Forcing shutdown — the port must be free for the restarted process');
    process.exit(0);
  }, 1500);
};

// Handle shutdown signals. SIGUSR2 is what nodemon sends on restart.
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGUSR2', () => gracefulShutdown('SIGUSR2'));

// Handle uncaught exceptions
process.on('uncaughtException', (error) => {
  logger.error('Uncaught Exception:', error);
  process.exit(1);
});

process.on('unhandledRejection', (reason, promise) => {
  logger.error('Unhandled Rejection at:', promise, 'reason:', reason);

  // Don't exit on unhandled rejections in development
  if (process.env.NODE_ENV === 'production') {
    process.exit(1);
  } else {
    logger.warn('⚠️  Unhandled rejection detected but continuing in development mode');
  }
});

/**
 * Listen on PORT, retrying briefly if the previous process has not released it.
 *
 * During `nodemon` restarts the outgoing child can still hold the LISTENING
 * socket for a moment. Treating that transient overlap as fatal (process.exit) is
 * what turned every reload into "listen EADDRINUSE" and left the backend down.
 * A genuinely occupied port still fails, after the bounded retries.
 */
const MAX_LISTEN_ATTEMPTS = 12;
const LISTEN_RETRY_MS = 500;

const listenWithRetry = (attempt = 1): void => {
  const onListening = () => {
    server.off('error', onError);
    logger.info(`🚀 Server running on port ${PORT}`);
    logger.info(`🏥 Health: http://localhost:${PORT}/health`);
    logger.info(`📡 API: http://localhost:${PORT}/api`);

    // Permanent handler for errors raised after a successful bind.
    server.on('error', (error: any) => {
      logger.error('Server error:', error);
      process.exit(1);
    });
  };

  const onError = (error: any) => {
    server.off('listening', onListening);
    if (error?.code === 'EADDRINUSE' && attempt < MAX_LISTEN_ATTEMPTS) {
      logger.warn(
        `Port ${PORT} is still held by a previous process (attempt ${attempt}/${MAX_LISTEN_ATTEMPTS}); retrying in ${LISTEN_RETRY_MS} ms`,
      );
      setTimeout(() => listenWithRetry(attempt + 1), LISTEN_RETRY_MS);
      return;
    }
    logger.error('Server error:', error);
    process.exit(1);
  };

  server.once('listening', onListening);
  server.once('error', onError);
  server.listen(PORT, '0.0.0.0');
};

// Start server
const startServer = async () => {
  try {
    logger.info('=== STARTING BACKEND SERVER ===');
    logger.info(`Environment: ${process.env.NODE_ENV || 'development'}`);
    logger.info(`Port: ${PORT}`);
    logger.info(`MongoDB URI: ${process.env.MONGODB_URI ? 'Configured' : 'NOT CONFIGURED'}`);

    await connectDB();
    // Database-backed default practice library. Existing admin-managed topics are
    // never overwritten; this only inserts missing professional seed records.
    if (mongoose.connection.readyState === 1) {
      try { await ensureGroupDiscussionTopics(); logger.info('Group Discussion topic library ready'); }
      catch (error) { logger.warn('Group Discussion topic seed failed; admin topics remain available'); }
    }
    await initializeServices();

    listenWithRetry();

  } catch (error) {
    logger.error('Failed to start server:', error);
    process.exit(1);
  }
};

startServer();

export { app, io };