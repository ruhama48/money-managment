import { env } from '../config/env.js';

export function notFoundHandler(req, _res, next) {
  const error = new Error(`Route not found: ${req.method} ${req.originalUrl}`);
  error.statusCode = 404;
  next(error);
}

export function errorHandler(err, req, res, _next) {
  const statusCode = err.statusCode || 500;
  const isServerError = statusCode >= 500;

  if (isServerError && env.nodeEnv !== 'test') {
    // Log metadata only — never request bodies, passwords, cookies, or financial data
    console.error(
      `[ERROR] ${statusCode} ${req.method} ${req.originalUrl} - ${err.message || 'Unknown error'}`,
    );
  }

  const payload = {
    error: {
      message: isServerError && env.isProduction
        ? 'An unexpected server error occurred.'
        : err.message || 'An unexpected error occurred.',
      statusCode,
    },
  };

  if (env.nodeEnv === 'development' && isServerError && err.stack) {
    payload.error.stack = err.stack;
  }

  res.status(statusCode).json(payload);
}
