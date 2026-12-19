# Setup Guide

## Prerequisites

- Node.js 20 or later
- pnpm 9.15.4 or later

## Install

```bash
corepack enable
corepack prepare pnpm@9.15.4 --activate
pnpm install
cp .env.example .env
# set DATABASE_URL and AUTH_SECRET before running Prisma or the API
```

## Local PostgreSQL

For local verification, use a PostgreSQL 16 instance and set:

```bash
export DATABASE_URL='postgresql://postgres@localhost:5432/smartstudy_ai?schema=public'
export AUTH_SECRET='replace-with-a-long-random-secret-at-least-32-characters'
```

## Run locally

```bash
pnpm dev
```

This starts the API and web app together.

- Frontend: http://localhost:5173
- Backend: http://localhost:5000/api/health

## Production-style build

```bash
pnpm build
```

## Quality checks

```bash
pnpm lint
pnpm typecheck
pnpm format:check
pnpm build
```

Create a separate local PostgreSQL database for tests. Its name must end in `_test`. The integration suite clears application tables as part of its fixtures.

```bash
export DATABASE_URL='postgresql://postgres@localhost:5432/smartstudy_test?schema=public'
pnpm --dir apps/api exec prisma validate
pnpm --dir apps/api exec prisma generate
pnpm --dir apps/api exec prisma migrate deploy
pnpm --dir apps/api exec prisma migrate status
pnpm test
pnpm exec playwright install chromium
pnpm build
pnpm test:browser
```
