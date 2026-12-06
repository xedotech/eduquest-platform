# Security Policy

## Supported Versions

Security fixes are applied to the `main` branch of **EduQuest Platform**.

## Reporting a Vulnerability

If you discover a security vulnerability in EduQuest Platform, please **do not** open a public GitHub issue with exploit details. Instead, report it privately to the repository maintainer via GitHub Security Advisories or private contact with:

- A clear description of the issue and affected component (`backend/`, `workers/eduquest-api/`, or `frontend/`)
- Steps to reproduce or a minimal proof of concept
- Potential impact and suggested remediation, if known

## Security Hardening Controls

- **Flask Backend (`backend/`)**
  - `FLASK_SECRET_KEY` must be configured and at least 32 characters long in production (`FLASK_ENV=production` or `ENVIRONMENT=production`); dev/test environments generate an ephemeral key.
  - Firebase Admin token verification (`verify_firebase_token`) fails closed whenever credentials are missing or tokens are invalid.
  - All `/api/users` endpoints enforce `@require_auth`, strict input validation, SQLAlchemy `IntegrityError` handling (`409`), and ownership/admin authorization (`403` on cross-user access).
  - CORS is restricted via `ALLOWED_ORIGINS` (defaulting to local Vite/React origins; never wildcard `*`).
  - Security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`) are attached to every response.

- **Cloudflare Workers API (`workers/eduquest-api/`)**
  - Supabase credentials (`SUPABASE_URL`, `SUPABASE_ANON_KEY`) are injected exclusively via environment variables / `wrangler secret put` and `.dev.vars` locally.
  - CORS uses an allowlist driven by `ALLOWED_ORIGIN` with `Vary: Origin` rather than wildcard `*`.
  - PostgREST queries validate table/column identifiers and encode filter parameters using `URLSearchParams` and `encodeURIComponent`.
  - Mutable endpoints enforce Bearer JWT verification and field whitelisting.

- **Frontend (`frontend/`)**
  - All Supabase and Firebase settings are sourced from `import.meta.env.VITE_*` variables.
  - Production builds fail explicitly when required Supabase environment variables are absent rather than falling back to mock authentication.

## Credential Rotation Notice

Prior pre-hardening snapshots of this repository contained placeholder/demo credentials in source files and `wrangler.toml`, including:

- A hardcoded Flask development `SECRET_KEY`
- A demo Firebase Realtime Database URL
- A demo Supabase project URL and `anon` JWT key

All hardcoded credentials, local SQLite databases, and dependency directories were purged from repository history during the `main` branch hardening release. **If you previously forked or deployed those earlier values, rotate your Supabase `anon`/service keys, Firebase service account keys, and `FLASK_SECRET_KEY` immediately before running in production.**
