# Architecture overview

SmartStudy AI is a pnpm workspace. The React and Vite web app consumes the Express JSON API with authentication cookies. The API verifies session identity and uses Prisma and PostgreSQL to scope study records to their owners. `packages/shared` contains shared game rules and contracts, alongside the configuration and UI packages.

## Learning records and progress

Study sessions, planner tasks, quiz attempts, flashcard progress, and Brain Gym results remain owned by their original modules. Qualifying writes also feed the progress ledger inside the source transaction. The account lock coordinates activity and goal writes, while unique database keys make rewards and unlocks idempotent. XP level thresholds and eligibility caps live in the server policy module.

Analytics group records in PostgreSQL by time bucket, activity and subject ownership. The progress API combines aggregates with bounded recent histories. Dedicated React routes present private progress, achievements and goals using the existing application shell. The [progress guide](progress.md) details the contracts and the distinction between historical analytics and eligible rewards.

## Release verification

GitHub Actions installs the locked workspace, generates the Prisma client, applies migrations against dedicated PostgreSQL, and verifies APIs and Chromium workflows. Production startup requires explicit database configuration, HTTPS origins and a signing secret. Public deployment and community ranking are later roadmap milestones.

## AI Study Assistant

The assistant isolates the local provider behind the API. PostgreSQL stores owner-scoped conversations, drafts and request usage. Generation uses bounded provider calls and validates structured output before transactional confirmation. The [assistant guide](assistant.md) describes the data flow and trust boundaries.
