# Security Principles

## General

- Never commit secrets, API keys, or credentials to version control
- Use `.env` files for local development (listed in `.gitignore`)
- Provide `.env.example` files with placeholder values
- All environment variables validated at application startup

## Backend API

- Centralized error handling to prevent stack trace leakage
- Request logging for audit and debugging
- Input validation using Zod schemas
- CORS configured for allowed origins only
- Rate limiting (Phase 2)

## Chrome Extension

- Minimal Chrome permissions only (no `<all_urls>` by default)
- Content Security Policy (CSP) enforced via Manifest V3
- No sensitive data stored in extension storage without encryption (Phase 2)

## Data

- MongoDB connection string via `DATABASE_URL` environment variable
- No database credentials in source code