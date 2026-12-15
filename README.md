# Monorepo Foundation

Productionn-grade monorepo project consisting of a React web application, Chrome browser extension, Node.js backend API, and shared TypeScript packages.

## Technology Stack

- **Package Manager**: pnpm Workspaces
- **Monorepo Orchestration**: Turborepo
- **Language**: TypeScript (strict mode)
- **Web Application**: React + Vite + Tailwind CSS
- **Browser Extension**: WXT + Chrome Manifest V3
- **Backend API**: Node.js + Express
- **Database**: MongoDB + Mongoose
- **Validation**: Zod

## Prerequisites

- Node.js >= 20
- pnpm >= 8
- MongoDB (for backend API)

## Installation

```bash
# Install dependencies
pnpm install
```

## Development Commands

```bash
# Run all apps in development mode
pnpm dev

# Build all apps
pnpm build

# Type-check all packages
pnpm type-check

# Lint all packages
pnpm lint

# Run specific app
pnpm --filter web dev
pnpm --filter extension dev
pnpm --filter api dev
```

## Project Structure

```
apps/
  web/          # React + Vite web application
  extension/    # Chrome browser extension (WXT, Manifest V3)
  api/          # Node.js + Express backend API

packages/
  shared-types/    # Shared TypeScript interfaces and types
  validation/      # Reusable Zod validation schemas
  api-contracts/   # Shared API request/response contracts

docs/              # Documentation
```

## License

Private