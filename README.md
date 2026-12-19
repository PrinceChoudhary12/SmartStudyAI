# SmartStudy AI

SmartStudy AI is a full-stack learning platform for student organization, study tracking, quiz and flashcard review, and an owner-only hosted study assistant.

## Current status

The [limited SmartStudy pilot](https://smartstudy-ai-pilot.onrender.com) runs on Render Free and Neon Free. Its study tools are available online. Hosted AI is restricted to one approved adult owner account for private development and testing, with separate per-session processing consent. Community is disabled. The live product release is V10.0.0. The [V10.1.0 candidate](VERSION) adds [desktop and mobile installation](docs/pwa.md), a public offline screen, and an [academic calendar with exams, revision planning, and reminders](docs/academic-reminders.md). See the [V10 release notes](docs/v10-release-notes.md) and [release history](https://github.com/PrinceChoudhary12/SmartStudyAI/releases).

### Verified completion

- v1.0.0 foundation: monorepo, app shell, health route, shared config
- v2.0.0 UI foundation: dashboard, routing, responsive app shell, authenticated view flow
- v3.0.0 auth and database foundation: Prisma + Postgres, secure auth, JWT cookies, middleware
- v4.0.0 study management: subjects, chapters, notes, study sessions, mood tracking
- v5.0.0 quiz and flashcard engine: quiz CRUD, scoring, flashcard review, spaced-repeat progress tracking, and ownership protections

### V10.0.0 limited cloud pilot

V10 adds administrator controls, strict environment checks, non-root containers, isolated HTTPS staging, request diagnostics, and guarded deployment. The restricted assistant includes professional Markdown, conversation history, bounded response recovery, and a completed-answer counter. See the [architecture](docs/architecture.md), [limited-pilot runbook](docs/card-free-pilot.md), [full-production runbook](docs/production.md), and [privacy and moderation procedures](docs/privacy-operations.md).

### v9 Community and multiplayer

Operator-approved adult accounts can connect with friends, exchange private messages, create study groups, share confirmed resources, and take asynchronous quiz and Number Sequence challenges. Community discovery and competitive participation are opt-in. See the [community guide](docs/community.md) for eligibility, moderation, and local testing.

### v8 AI Study Assistant

V8 adds local Ollama tutoring, private conversations, study material assistance, and editable drafts for quizzes, flashcards and planner tasks. The provider is disabled by default. Apply the additive Prisma migration and follow the [assistant setup and API guide](docs/assistant.md) to enable the local provider.

### v7 gamification and analytics

V7 adds server-awarded XP, learning levels, private badges, UTC study streaks, daily and weekly goals, and dedicated analytics. Apply `20261212090000_add_v7_progress` through the existing Prisma deployment workflow. The [progress guide](docs/progress.md) describes reward qualifications, historical data, and the API.

### v6.0.0 Brain Gym

- Memory Match with easy, medium, and hard boards
- deterministic Number Sequence puzzles with server-checked answer traces
- Reaction Test with early-click and invalid-timing handling
- Attention Scan with eight visual code-matching rounds and server-checked scoring
- authenticated, private result history and all-time personal-best scores
- additive Prisma migration for persisted results

The server recalculates scores from Memory Match, Number Sequence and Attention Scan submissions. Reaction timing and elapsed duration are browser measurements.

### v5.0.0 release details

The release was validated with the project scripts and a live PostgreSQL instance before the merge into `main` and the tag creation.

- branch: `feature/v5-quiz-flashcards`
- merged into: `main`
- verified release commit: `HEAD` of `main` at the time of tagging
- tag: `v5.0.0`

## Local development

See the [setup guide](docs/setup.md) for installation and the [operations runbook](docs/operations.md) for incident handling, backup and recovery.

Requirements:

- Node.js 20+
- pnpm 9+
- PostgreSQL 16 or a local compatible PostgreSQL instance

Setup:

```bash
corepack enable
corepack prepare pnpm@9.15.4 --activate
pnpm install
cp .env.example .env
# set DATABASE_URL and AUTH_SECRET in your local environment before running Prisma
pnpm --dir apps/api exec prisma generate
pnpm --dir apps/api exec prisma migrate dev
pnpm dev
```

Then open:

- frontend: http://localhost:5173
- API health check: http://localhost:5000/api/health
- auth endpoints: http://localhost:5000/api/auth/*

## Environment configuration

```env
APP_NAME=SmartStudy AI
NODE_ENV=development
PORT=5000
CORS_ORIGIN=http://localhost:5173
WEB_ORIGIN=http://localhost:5173
DATABASE_URL=postgresql://postgres@localhost:5432/smartstudy_ai?schema=public
AUTH_SECRET=replace-with-a-long-random-secret-at-least-32-characters
AUTH_COOKIE_NAME=smartstudy_session
VITE_API_BASE_URL=http://localhost:5000/api
```

## Prisma commands

```bash
pnpm --dir apps/api exec prisma validate
pnpm --dir apps/api exec prisma generate
pnpm --dir apps/api exec prisma migrate dev
pnpm --dir apps/api exec prisma migrate status
```

## API endpoints

### Authentication

- `POST /api/auth/register`
- `POST /api/auth/login`
- `POST /api/auth/logout`
- `GET /api/auth/me`

### Study tools

- `GET /api/subjects`
- `POST /api/subjects`
- `GET /api/study-sessions`
- `POST /api/study-sessions`
- `GET /api/moods`
- `POST /api/moods`

### v5 quiz and flashcard tools

- `GET /api/quizzes`
- `POST /api/quizzes`
- `GET /api/quizzes/:id`
- `PATCH /api/quizzes/:id`
- `DELETE /api/quizzes/:id`
- `POST /api/quizzes/:quizId/attempts`
- `GET /api/quizzes/:quizId/attempts`
- `GET /api/quiz-attempts/:id`
- `GET /api/flashcard-decks`
- `POST /api/flashcard-decks`
- `GET /api/flashcard-decks/:id`
- `POST /api/flashcards/:id/review`
- `GET /api/flashcards/:id/progress`

### v6 Brain Gym

- `GET /api/brain-gym/results?limit=20` — list up to 50 recent results and all-time personal bests for the authenticated user
- `POST /api/brain-gym/results` — validate and persist a completed result; score and accuracy are calculated server-side
- `GET /api/brain-gym/results/:id` — retrieve a result owned by the authenticated user

Attention Scan uses eight rounds of similar character codes with four, six, or eight choices per round. The API replays the seeded board and scores the submitted selections. Brain Gym results remain private across all four games.

Academic onboarding includes competitive-exam programmes, custom specializations, optional study goals and searchable general subject suggestions. Editing academic preferences preserves existing study records.

## Security notes

- Production requires an explicit database URL, HTTPS origins and a unique signing secret.
- Login and registration are rate-limited. Cross-origin writes from unapproved origins and malformed, compressed or oversized JSON are rejected.
- passwords are stored only as bcrypt hashes
- authentication tokens are issued server-side and stored in HTTP-only cookies
- no auth token is stored in localStorage
- quiz answers are scored server-side and correct answers are not exposed before or after submission via public quiz payloads
- ownership checks protect quizzes, decks, cards, and attempts
- Brain Gym result endpoints require authentication and scope reads to the current user
- client-reported reaction and elapsed timing can be bounded but cannot be independently verified by the server

## Quality checks

```bash
pnpm install --frozen-lockfile
pnpm format:check
pnpm lint
pnpm typecheck
pnpm build
pnpm --dir apps/api exec prisma validate
pnpm --dir apps/api exec prisma migrate status
```

For integration and browser verification, use an isolated database whose name ends in `_test`. The API suite deletes fixtures in that database. Follow the [setup guide](docs/setup.md#quality-checks) to apply migrations and run both suites.

## Git workflow

- keep the current feature branch for the active milestone
- do not merge into `main` until the branch has passed validation
- do not create tags or releases until checks and integration are verified
- Complete V8 release verification before starting V9 community features.
