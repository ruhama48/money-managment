import dotenv from 'dotenv';

dotenv.config();

const DEFAULT_TIMEZONE = 'Africa/Addis_Ababa';
const DEV_FALLBACK_SESSION_SECRET = 'dev-only-insecure-session-secret-change-me';
const ALLOWED_SAMESITE = new Set(['lax', 'strict', 'none']);

const nodeEnv = process.env.NODE_ENV || 'development';
const isProduction = nodeEnv === 'production';

const rawSameSite = (process.env.SESSION_COOKIE_SAMESITE || 'lax').toLowerCase();
const sessionCookieSameSite = ALLOWED_SAMESITE.has(rawSameSite) ? rawSameSite : 'lax';

const corsOriginRaw = process.env.CORS_ORIGIN || 'http://localhost:5173';
const corsOrigins = corsOriginRaw
  .split(',')
  .map((origin) => origin.trim().replace(/\/+$/, ''))
  .filter(Boolean);

const sessionSecret = process.env.SESSION_SECRET || DEV_FALLBACK_SESSION_SECRET;
const databaseUrl = process.env.DATABASE_URL || '';

if (isProduction) {
  const missing = [];
  if (!databaseUrl) missing.push('DATABASE_URL');
  if (!process.env.CORS_ORIGIN) missing.push('CORS_ORIGIN');
  if (
    !process.env.SESSION_SECRET ||
    sessionSecret === DEV_FALLBACK_SESSION_SECRET ||
    sessionSecret.length < 32
  ) {
    missing.push('SESSION_SECRET (must be at least 32 characters)');
  }
  if (missing.length > 0) {
    throw new Error(
      `Invalid production environment configuration: missing or weak ${missing.join(', ')}.`,
    );
  }
}

export const env = {
  port: Number(process.env.PORT) || 5000,
  nodeEnv,
  isProduction,
  corsOrigin: corsOriginRaw,
  corsOrigins,
  appTimezone: process.env.APP_TIMEZONE || DEFAULT_TIMEZONE,
  databaseUrl,
  sessionSecret,
  sessionCookieName: process.env.SESSION_COOKIE_NAME || 'myfinance_session',
  sessionCookieSameSite,
  sessionTtlDays: Number(process.env.SESSION_TTL_DAYS) || 7,
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT) || 587,
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.SMTP_FROM || process.env.EMAIL_FROM || '',
  },
};
