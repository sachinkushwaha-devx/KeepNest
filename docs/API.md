# API Conventions and Versioning

## Base URL

All API endpoints are served under `/api/v1`.

## Versioning Strategy

- API version is part of the URL path: `/api/v1/`
- Breaking changes result in a new version (e.g., `/api/v2/`)
- Non-breaking changes are additive within the same version

## Request/Response Format

- Content-Type: `application/json`
- Request bodies validated using Zod schemas (from `@monorepo/validation`)
- Response envelopes follow a consistent structure (defined in `@monorepo/api-contracts`)

## Error Handling

- Centralized error handling middleware
- Standard HTTP status codes
- Error responses include error code, message, and optional details

## Health Check

- `GET /api/v1/health` - Returns service status

## Shared Contracts

API request and response types are defined in `@monorepo/api-contracts` and shared between backend and frontend applications.