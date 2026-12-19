# Architecture overview

SmartStudy AI is a pnpm workspace. The React and Vite web app consumes the Express JSON API with authentication cookies. The API verifies session identity and uses Prisma and PostgreSQL to scope study records to their owners. `packages/shared` contains shared game rules and contracts, alongside the configuration and UI packages.

## Learning records and progress

Study sessions, planner tasks, quiz attempts, flashcard progress, and Brain Gym results remain owned by their original modules. Qualifying writes also feed the progress ledger inside the source transaction. The account lock coordinates activity and goal writes, while unique database keys make rewards and unlocks idempotent. XP level thresholds and eligibility caps live in the server policy module.

Analytics group records in PostgreSQL by time bucket, activity and subject ownership. The progress API combines aggregates with bounded recent histories. Dedicated React routes present private progress, achievements and goals using the existing application shell. The [progress guide](progress.md) details the contracts and the distinction between historical analytics and eligible rewards.

## Release verification

GitHub Actions installs the locked workspace, generates the Prisma client, applies migrations against dedicated PostgreSQL, and verifies APIs and Chromium workflows. Production startup requires explicit database configuration, HTTPS origins and a signing secret. The limited pilot has a separate manual Render deployment path. Full-production operations and public community access require separate review.

## AI Study Assistant

The limited pilot serves the React UI and Express API on one Render HTTPS origin. Express serves the SPA and immutable assets. Prisma connects to the existing Neon PostgreSQL database through a pooled TLS connection with strict certificate validation. The separate full-production web image uses non-root nginx with unchanged TLS and proxy configuration. The app, data store, and inference service run on their respective hosts. A local machine is used for operator actions and synthetic testing, rather than serving live requests.

## Hosted assistant boundaries

1. Express authenticates the session and checks that it matches the single server-side allowlist entry. Password-confirmed 18+ self-attestation is stored on the account. The assistant requires separate consent for the current processing notice and model.
2. The API sends the user prompt and bounded recent conversation context to Groq. Saved notes, academic profiles, progress data, and attachments stay outside the hosted request path.
3. Groq input moderation runs before generation and output moderation runs before any hosted text is released. GPT-OSS 120B handles general questions. A narrow set of verified facts and arithmetic uses server-generated answers, still subject to moderation. Moderation and factual validation serve different purposes.
4. A truncated or oversized answer can trigger one bounded recovery attempt. A complete moderated answer and its usage record are persisted transactionally before display. Failed attempts remain subject to the separate attempt cap and one-minute cooldown. The daily completed allowance is 10 per account.
5. Conversation history and drafts are scoped to their owner. The web app renders Markdown, math, and code as safe UI elements. AI and community remain restricted independently.

See the [assistant guide](assistant.md) for consent, provider data controls, and rollback procedures.

## Academic calendar and reminders

Academic events and reminder jobs are scoped by account and stored in PostgreSQL. The existing same-origin API serves the calendar, exam scheduler, notification centre, and preferences. The PWA worker keeps a public-asset cache and handles generic Web Push separately from network-only account traffic. A Cloudflare Worker uses a read-only Neon role to check for due work. Only a nonempty tick calls the authenticated Render dispatcher. See the [academic reminders runbook](academic-reminders.md) for the lease, retry, time-zone, and deployment model.
