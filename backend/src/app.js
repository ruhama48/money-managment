import express from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { env } from './config/env.js';
import apiRoutes from './routes/index.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';

const app = express();

// Trust first reverse proxy in production (accurate req.ip and secure cookies)
if (env.isProduction) {
  app.set('trust proxy', 1);
}

// Security HTTP headers
app.use(helmet());

// Allow requests from the configured frontend origin(s)
app.use(
  cors({
    origin(origin, callback) {
      // Allow non-browser requests (no Origin header) such as health checks
      if (!origin) return callback(null, true);
      if (env.corsOrigins.includes(origin)) {
        return callback(null, true);
      }
      const corsError = new Error(`CORS origin not allowed: ${origin}`);
      corsError.statusCode = 403;
      return callback(corsError);
    },
    credentials: true,
  }),
);

// Request logging (skip noise in automated tests)
if (env.nodeEnv !== 'test') {
  app.use(morgan(env.isProduction ? 'combined' : 'dev'));
}

// Parse JSON request bodies and HTTP-only session cookies
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

// Root endpoint for quick browser sanity checks
app.get('/', (_req, res) => {
  res.json({
    message: 'Welcome to the MyFinance API. Check /api/health for status.',
  });
});

// Mount REST API routes
app.use('/api', apiRoutes);

// 404 and centralized error handling
app.use(notFoundHandler);
app.use(errorHandler);

export default app;
