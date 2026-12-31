# MyFinance Production Deployment & Backup Guide

## 1. Environment Variables Checklist
Configure these secrets in your hosting provider (never commit `.env` files to GitHub):

- **Backend** (see `backend/.env.example`):
  - `NODE_ENV=production`
  - `PORT` (provided by host or `5000`)
  - `APP_TIMEZONE=Africa/Addis_Ababa`
  - `DATABASE_URL` (PostgreSQL connection string with SSL enabled)
  - `SESSION_SECRET` (random string, minimum 32 characters)
  - `SESSION_COOKIE_NAME=myfinance_session`
  - `SESSION_COOKIE_SAMESITE=none` (required when frontend and backend are on different domains over HTTPS, e.g. Vercel + Render; use `lax` only for same-site deployments)
  - `SESSION_TTL_DAYS=7`
  - `CORS_ORIGIN` (comma-separated exact HTTPS origins, e.g. `https://myfinance-sandy-kappa.vercel.app`)
  - **Optional SMTP** (for password reset emails): `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`
- **Frontend**:
  - `VITE_API_URL` (for cross-origin production, set to your HTTPS API URL ending in `/api`, e.g. `https://myfinance-backend-zgs8.onrender.com/api`)

Generate a strong `SESSION_SECRET`:
```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

## 2. Production Database Migrations
Always preserve migration history and **never** run `prisma migrate reset` or `prisma db push` in production:

```bash
cd backend
npm ci --include=dev     # ensures Prisma CLI (in devDependencies) is installed even when NODE_ENV=production
npm run build            # runs: prisma generate
npm run db:migrate:deploy # runs: prisma migrate deploy
npm start
```

## 3. Frontend Production Build
```bash
cd frontend
npm ci
npm run build            # outputs static PWA bundle to frontend/dist/
```

## 4. Database Backup & Recovery (PostgreSQL)

### Create a compressed backup
```bash
pg_dump "$DATABASE_URL" -Fc -f "myfinance-backup-$(date +%Y%m%d-%H%M).dump"
```

### Restore a backup into a target database
```bash
pg_restore --no-owner --clean --if-exists -d "$TARGET_DATABASE_URL" myfinance-backup-YYYYMMDD-HHMM.dump
```

### Recommended Backup Policy
- Enable automated daily backups (minimum 7–30 day retention) on your managed PostgreSQL provider.
- Take a manual `pg_dump` before applying any schema migration in production.
- Store encrypted backup copies outside the primary database host and periodically test restores against a staging database.
