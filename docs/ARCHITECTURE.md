# Architecture Document

## Application Responsibilities

### Web Application (`apps/web`)
- React + Vite frontend application
- Serves the main user interface
- Built with Tailwind CSS for styling
- TypeScript throughout

### Chrome Extension (`apps/extension`)
- WXT framework with Chrome Manifest V3
- Background service worker
- Content scripts
- Popup UI
- Side panel
- Storage, messaging, and adapters layers
- Minimal permissions only

### Backend API (`apps/api`)
- Node.js + Express REST API
- TypeScript throughout
- Modular directory structure
- MongoDB + Mongoose database infrastructure
- API versioning under `/api/v1`
- Centralized error handling
- Request logging
- Health check endpoint

### Shared Packages (`packages/`)

- **shared-types**: Shared TypeScript interfaces and types used across all applications
- **validation**: Reusable Zod validation schemas
- **api-contracts**: Shared API request and response contracts

## Monorepo Architecture

- pnpm Workspaces for package management
- Turborepo for task orchestration and caching
- TypeScript project references for type safety across packages
- Each application and package has its own `tsconfig.json` extending `tsconfig.base.json`

## Application Communication

- Web application communicates with backend API via REST (fetch/axios)
- Chrome extension communicates with backend API via REST (fetch)
- Shared types and contracts ensure consistency across boundaries
- No direct communication between web app and extension