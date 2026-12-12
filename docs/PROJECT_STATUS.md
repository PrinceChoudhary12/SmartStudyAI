# SmartStudy AI project status

December 11, 2026

This report covers **v6.0.0 Brain Gym**, academic onboarding and planner work. GitHub records the final CI and publication results. [V6 pull request](https://github.com/PrinceChoudhary12/SmartStudyAI/pull/1) · [Release history](https://github.com/PrinceChoudhary12/SmartStudyAI/releases)

## Phase Zero baseline

The following sections capture the starting audit. The v6 stabilization results are recorded below.

### Repository and runtime

- Authoritative checkout is `~/Desktop/SmartStudy AI`. The chat opened in a separate backup containing 19 duplicate source files and no Git metadata.
- Starting branch `feature/v6-brain-gym` pointed to `3e3c720046446e77181422108034b85f64e2f2e7`. There were 24 modified tracked files, 10 untracked feature paths, and no staged changes. The tracked Shared TypeScript build cache is generated.
- Local and GitHub `main` matched HEAD. The newest local and remote tag was annotated `v5.0.0`, which resolves to the same commit. GitHub had v3–v5 feature refs and no v6 branch or tag. The local v2 branch is historical.
- The six-project pnpm workspace uses React, React Router, Vite, Express, PostgreSQL and Prisma. Shared code contains API contracts and game rules. Config and UI packages provide foundations. The frontend calls Express with credentialed requests. Express validates session cookies and scopes Prisma queries by user.
- Host verification used arm64 macOS, Node 26.7.0 and pnpm 9.15.4. CI uses Node 20. PostgreSQL was listening on 5432 and a web service on 5173. Verification used a fresh PostgreSQL 16 instance on 55463 and a copied workspace without the checkout's environment files.
- Runtime configuration includes `DATABASE_URL`, `AUTH_SECRET`, `AUTH_COOKIE_NAME`, `NODE_ENV`, `PORT`, `CORS_ORIGIN`, `WEB_ORIGIN`, `APP_NAME` and frontend `VITE_API_BASE_URL`. Normal commands are `pnpm dev`, `pnpm build`, and `pnpm --dir apps/api start` after building. The Compose configuration is for local development. The architecture guide still describes v1. The entry point imports `src/app/App.tsx`; a separate `src/App.tsx` remains from the older shell.

### Roadmap and feature evidence

**Verified working** applies to the exercised behavior in each row. API paths below are relative to `/api`.

| Version and module                                            | Status                     | UI, API, models and remaining work                                                                                                                                                                                                                                                            |
| ------------------------------------------------------------- | -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| V1 workspace                                                  | VERIFIED WORKING           | Frozen install and production build passed. Fresh installs need explicit Prisma generation. CI currently installs, lints, typechecks and builds. Add generation and isolated integration testing to CI.                                                                                       |
| V2 shell, theme and responsiveness                            | IMPLEMENTED BUT UNVERIFIED | `AppShell` and `ThemeToggle` provide navigation and a local-storage preference. Chrome passed the responsive smoke matrix. Complete visual, accessibility and populated-state checks before release.                                                                                          |
| V2/V6 dashboard                                               | PARTIALLY IMPLEMENTED      | `/` uses academic account data, subjects, sessions, planner tasks and practice links. Review data states, progress insights and deadline behavior against requirements.                                                                                                                       |
| V3 registration, login, logout and protected routes           | VERIFIED WORKING           | `/register`, `/login`, `/auth/register`, `/auth/login`, `/auth/logout`, `/auth/me`, `User`. API tests exercise login, validation, duplicate registration, cookie handling and unauthenticated access. Production session hardening remains.                                                   |
| V6 academic onboarding, course selection and profile          | PARTIALLY IMPLEMENTED      | `/setup`, `/profile`, `GET/PUT /profile`, `PATCH /auth/me`, `EducationProfile`, `User`, `Subject`. Tests cover persistence, ownership and existing subject retention. Competitive-exam category, study goals, searchable subject suggestions and reliable custom specialization entry remain. |
| V4 subjects                                                   | VERIFIED WORKING           | `/subjects`, `/subjects`, `Subject`. API tests cover private creation and listing. Check rename, duplicate prevention across entry points and destructive deletion UI.                                                                                                                        |
| V4 chapters, topics, notes and resources                      | PARTIALLY IMPLEMENTED      | `/subjects`, `/study`, chapter and note CRUD, `Chapter`, `Note`. Separate topic and resource workflows and focused coverage remain.                                                                                                                                                           |
| V4/V6 planner, calendar and timetable                         | PARTIALLY IMPLEMENTED      | `/planner`, `/planner/tasks`, `PlannerTask`. API tests verify persistence and scoping. Full calendar and recurring timetable remain.                                                                                                                                                          |
| V4 focus timer and Pomodoro                                   | PARTIALLY IMPLEMENTED      | `/study`, `/study-sessions`, `StudySession`. Session creation and ownership passed. Browser timing, resumption and full Pomodoro cycles need coverage.                                                                                                                                        |
| V4 mood tracking                                              | VERIFIED WORKING           | `/mood`, `/moods`, `MoodEntry`. Valid creation and invalid input tests passed.                                                                                                                                                                                                                |
| V5 quiz engine                                                | VERIFIED WORKING           | `/quizzes`, quiz, question and attempt endpoints, `Quiz`, `QuizQuestion`, `QuizAttempt`. Tests cover authentication, answer privacy, grading and malformed attempts.                                                                                                                          |
| V5 flashcards and revision progress                           | VERIFIED WORKING           | `/flashcards`, deck, card and review endpoints, `FlashcardDeck`, `Flashcard`, `FlashcardProgress`. Tests cover deck ownership and review persistence.                                                                                                                                         |
| V6 Brain Gym, Memory Match, Number Sequence and Reaction Test | PARTIALLY IMPLEMENTED      | `/brain-gym`, `GET/POST /brain-gym/results`, `GET /brain-gym/results/:id`, `BrainGymResult`. Shared-rule and API tests exercise traces, scores and isolation. Number Sequence covers arithmetic logic. A distinct attention exercise and broader logic coverage remain.                       |
| V6 result persistence and bests                               | VERIFIED WORKING           | Existing private result storage plus all-time per-game bests independent of recent history. Test covers older high score and cross-account access. Client timing remains self-reported.                                                                                                       |
| V7 progress analytics, XP, levels, badges, streaks and goals  | NOT IMPLEMENTED            | Existing study and practice history can supply inputs. No unified analytics or gamification persistence.                                                                                                                                                                                      |
| V8 assistant and chat history                                 | NOT IMPLEMENTED            | `/assistant` displays provider setup messaging. Provider adapter, API, conversations, usage limits and credentials are future work.                                                                                                                                                           |
| V9 friends, groups and multiplayer                            | NOT IMPLEMENTED            | No routes, models or tests found for these workflows.                                                                                                                                                                                                                                         |
| V10 settings, notifications and administration                | PARTIALLY IMPLEMENTED      | `/settings` exposes theme and account links. Dedicated notifications, privacy controls, password/session management and administration remain.                                                                                                                                                |
| V10 security and deployment                                   | PARTIALLY IMPLEMENTED      | Cookie and ownership baselines plus liveness endpoint exist. Production secrets, dependency remediation, rate limiting, readiness, monitoring, backups, rollback and public deployment remain.                                                                                                |

### Quality gates

| Command                                                                      | Result                                                                                                                                                                                               |
| ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm install --frozen-lockfile`                                             | Exit 0. Installed six projects.                                                                                                                                                                      |
| `pnpm format:check`                                                          | Baseline and final exit 1 with the same 16 pre-existing files flagged.                                                                                                                               |
| `pnpm lint` and `pnpm typecheck`                                             | Baseline exit 0.                                                                                                                                                                                     |
| `pnpm --dir apps/api exec prisma validate/generate`                          | Both exit 0.                                                                                                                                                                                         |
| `pnpm --dir apps/api exec prisma migrate deploy` and `prisma migrate status` | Both exit 0 against the isolated database. All five migrations applied from scratch, including Brain Gym and education profile/planner.                                                              |
| `pnpm test`                                                                  | Baseline exit 0, 30 tests in two files. After the fix exit 0, 31 tests in two files. Both runs built the workspace successfully.                                                                     |
| `pnpm audit --json`                                                          | Advisories reported. Registry summary contains 5 critical, 12 high, 16 moderate and 1 low across runtime and development dependencies. Applicability needs review by dependency and deployment mode. |
| `git diff --check`                                                           | Baseline exit 2 for an extra blank line at the end of the Prisma schema. Final exit 0 after removing it.                                                                                             |

### Browser verification

Headless Chrome exercised registration, custom program and subject onboarding, dashboard redirect and authenticated Brain Gym access against the isolated API and PostgreSQL. It then completed all five Number Sequence questions, saved a 500-point result and confirmed that personal best after reload. Eleven signed-in routes at widths of 390, 768, 1280 and 1440 pixels passed horizontal overflow, theme application and first Tab focus checks in both themes (88 combinations). This was a smoke pass. Full game coverage, visual review and accessible interaction testing remain.

### Release blockers and next work

1. Close the v6 game scope and verify every game at supported difficulties in a browser, including retry, refresh and result persistence. Keep unverifiable timing separate from future public ranking or rewards.
2. Finish academic personalization before features depend on it. The wizard currently loses the custom specialization field after the first edit, uses one generic academic-details step and lacks competitive exam and study goal support. Subject creation checks names in application code. Review concurrency and database-level enforcement without deleting existing records.
3. Address the security gate. High priority includes disallowing the built-in auth secret in production and triaging the registry's critical/high advisories, including runtime proxy/parser dependencies and development tooling. Add abuse limits and confirm cookie, origin and proxy settings. Review asynchronous Express 4 error propagation, full error logging, and destructive integration tests that default to the ordinary database when unconfigured.
4. Make CI reproduce the clean test environment. Add Prisma generation, migrations against an isolated PostgreSQL service, test execution and browser smoke checks. Resolve formatting and diff hygiene before tagging.
5. Verify a populated fixture, keyboard sequences, contrast and responsive navigation across the product. Exercise the existing dashboard and study workflows before starting V7.
6. Deployment remains behind the roadmap acceptance gates. No hosting decision, public URL, push, tag or deployment was made during this pass.

## V6 stabilization

The branch started at `3e3c720` with 24 modified tracked files, 11 untracked paths and no staged changes. Remote `main` pointed to the same commit. Existing v6 work, the personal-best fix and the prior migrations were retained.

### Brain Gym

| Exercise        | Completion and persistence                                                                                                                                                                                                                             |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Memory Match    | Three board sizes, move counting, mismatch locking, restart and private results. The server reconstructs the board and checks the move trace.                                                                                                          |
| Number Sequence | Five deterministic arithmetic patterns, wrong-answer tracking, difficulty, restart and private results. The server checks the answer trace and calculates the score.                                                                                   |
| Reaction Test   | Random waits, false-start detection, restart, visibility interruption and bounded timing values. Timing remains self-reported and unsuitable for trusted competitive rankings.                                                                         |
| Attention Scan  | Eight rounds of exact code identification with four, six or eight choices per round. Native keyboard controls, progress feedback, restart and private results. The API replays the seeded rounds, rejects malformed selections and computes the score. |
| History         | Recent results and per-game, all-time personal bests are scoped by user. Tests cover older scores beyond the recent-history cutoff.                                                                                                                    |

### Academic profile and interface

- Competitive exam preparation and optional study goals are saved by the existing profile APIs. Custom specializations and searchable general subject suggestions are available in onboarding and through the profile edit action.
- Onboarding, subject creation and renaming serialize name checks per account. Academic edits preserve study records and existing subject IDs.
- The account menu groups Profile, Settings and Log out. Mobile keyboard navigation restores focus after closing. Primary-button and muted-text contrast were improved.
- Dashboard data includes the academic profile, task due dates, study time, saved quiz and deck counts and Brain Gym personal-best summaries. The assistant remains an explicitly unavailable V8 feature.
- Two additive migrations extend the game and education enums and add optional `EducationProfile.studyGoals`. Existing installations can apply both through the normal Prisma deploy workflow.

### Security and dependency review

Production startup requires an explicit database URL, HTTPS origins and a unique signing secret. Credential endpoints have an in-process per-IP limit. Configure trusted proxy behavior and shared rate limits for the eventual multi-instance deployment. The API rejects cross-origin writes from unapproved origins and oversized, compressed and malformed JSON. Express 5 sends rejected async operations to the generic error handler. Integration tests require an isolated database named with the `_test` suffix.

The baseline registry audit reported **34 findings** (5 critical, 12 high, 16 moderate, 1 low). Both the final full audit and the production-only audit returned exit 0 and zero findings for the locked graph. The advisory review below records the previous exposure and the verified replacement. The audits cover published package advisories.

| Before and after                                                                 | Advisory IDs and severity                                                                                                                                                                                           | Location and applicability                                                                                                                                                                                                                              |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vite 5.4.21 → 6.4.6; esbuild 0.21.5 → 0.25.12 / 0.28.2                           | GHSA-4w7w-66w2-5vf9, GHSA-v6wh-96g9-6wx3, GHSA-698v-4r3x-3vcv, GHSA-r825-w8mm-5pxw, GHSA-rq7h-c2jc-7f22, GHSA-fx2h-pf6j-xcff, GHSA-67mh-4wv8-2f99 (moderate); GHSA-587h-7wmj-h5pm (high); GHSA-9jrq-w75r-8gcw (low) | Direct web development/build and transitive bundler. Local development server exposure varies by host, OS and configuration. Static production assets use no Vite or esbuild server. Revalidated builds and browser flows after the Vite major upgrade. |
| Vitest and mocker 2.1.9 → 4.1.12; Tinypool 1.1.1 removed                         | GHSA-5xrq-8626-4rwp, GHSA-5gmw-xhrv-c9v3, GHSA-85c8-ppgw-ccpr (critical); GHSA-82fw-gwwq-j7x9 and GHSA-qxg6-89mg-rqv8 (moderate)                                                                                    | Development-only testing. The normal command uses a one-shot runner with no test UI or mock service exposed. Restricted discovery to source tests after the upgrade exposed duplicate compiled test copies.                                             |
| Express 4 → 5.3.0; proxy-addr 2.0.7 → 2.0.8; body-parser 1.20.8 → 2.4.0          | GHSA-jqcg-44mw-7w3h (critical); GHSA-27r3-jxmh-p828 (high)                                                                                                                                                          | Direct API framework and runtime proxy/parser dependencies. The prior application used JSON parsing and left Express proxy trust disabled. Updated dependencies, bounded the body parser and verified existing JSON and query behavior.                 |
| Zod 3.25.76 → 4.6.7                                                              | GHSA-mrhx-c7xc-m3w5 (high)                                                                                                                                                                                          | Direct runtime validation in the API and workspace. Constrained arrays are used in several request schemas. Verified accepted and rejected inputs after the major update.                                                                               |
| React Router 7.18.3 → 7.18.7                                                     | GHSA-2rq8-3rm6-2w8f and GHSA-qhgm-jj2j-75wj (high); GHSA-mjj8-rxh9-q8f5 (moderate)                                                                                                                                  | Browser router through react-router-dom. The web app uses client-side routes with no app SSR server. Updated the compatible minor line and verified navigation.                                                                                         |
| brace-expansion 1.1.18 and 5.0.9 → 1.1.21 and 5.0.12; minimatch 10.2.6 → 11.0.10 | GHSA-q2hr-2g5m-vwhr, GHSA-g3hv-75wg-m249 and GHSA-c859-jr93-m5j4 (moderate); GHSA-qhr7-859c-m2p7 and GHSA-6j4f-fj2g-mc7p (high). Intermediate minimatch 11.0.8 also had GHSA-3924-r96c-gp9w (low).                  | Transitive lint glob parsing uses repository file patterns. Tested the pinned minimatch upgrade with ESLint.                                                                                                                                            |
| cross-spawn 7.0.6 → 7.1.1; qs 6.16.0 → 6.16.1; source-map-js 1.2.1 → 1.3.0       | GHSA-ghv9-86vm-4v8m (critical); GHSA-m6qr-m48x-3xhh, GHSA-w3gc-668g-rf8f, GHSA-68fv-2mgg-jv7q (high); GHSA-6pq8-jhm2-2vcw (moderate)                                                                                | Transitive process spawning, query handling and source-map tooling. The vulnerable qs path that survived direct updates was in Supertest, and the process-spawning issues applied on Windows. Verified the final dependency graph and local tooling.    |

### Release candidate verification

On macOS arm64 with Node 26 and pnpm 9.15.4, frozen installation, formatting, lint, type checking, production build and both dependency audits passed. Prisma validated and generated successfully, applied all seven migrations to a fresh `smartstudy_v6_final_test` database and reported an up-to-date schema. The existing database was not used. `pnpm test` passed **43** unit and API tests across three files.

All **three** Chrome browser scenarios passed. They cover actual game completion and persistence for all four exercises, including keyboard-played Attention Scan, restart and interrupted Reaction Test. They also verify custom onboarding, logout, a returning user and an all-time best after login. Twelve signed-in routes passed layout and initial-focus smoke checks at 375, 768, 1024 and 1440 pixels in both themes (**96 combinations**). The WCAG A/AA axe checks passed on the 12 routes in both themes at the desktop viewport. This coverage is scoped to the tested states and does not certify full accessibility.

### Release checklist

- [x] Preserve the audited checkout and verify the personal-best fix.
- [x] Format the affected workspace files and update the CI quality job.
- [x] Add Attention Scan, academic changes and additive migrations.
- [x] Review and remediate the registry findings.
- [x] Finish final local browser and accessibility gates.
- [x] Review the staged changes and push the feature branch.
- GitHub records the pull request checks, integration and tagged release.

## V7 release candidate

The V7 branch starts from the published, annotated V6 tag at `38854bc`. The baseline frozen install, lint, type checks, 43 unit/API tests and three Chromium scenarios passed against isolated PostgreSQL. The code and migration preserve V6 history and introduce a private progress ledger without historical rewards. The [V7 progress guide](progress.md) describes the policy, storage model, API and limitations.

The V7 migration was exercised both from an empty PostgreSQL database and from V6 with an existing account and focus session. The upgrade preserved the session and yielded an empty XP ledger. GitHub release checks and publication state remain authoritative.

### V7 verification

Local frozen installation, formatting, lint, TypeScript checks and the production build passed. Sixty unit and API tests covered reward rollback, concurrency, level and UTC boundaries, database aggregation with 1,100 records and account isolation. Four Chromium scenarios covered V6 workflows and the V7 path from onboarding through a real goal completion, a level-up, an achievement unlock, reload and two-account isolation. The responsive matrix spans 15 routes, four viewport widths and both themes (120 combinations), with axe scans of all 15 routes in both themes.

Prisma validated and generated the client. All eight migrations applied to an empty database. The V6-to-V7 upgrade used the published V6 schema with a representative account and session. Both full and production dependency audits reported zero advisories for the checked lockfile. See [GitHub releases](https://github.com/PrinceChoudhary12/SmartStudyAI/releases) for publication status.

## V8 AI Study Assistant release candidate

V8 started from the clean, published V7 baseline at `d4a622f`. The baseline passed the frozen install, formatting, lint, type checking, production build, 60 unit/API tests and four Chromium scenarios. V8 adds local Ollama, private messages and drafts, explicit context selection, streamed responses, confirmation workflows, and database-backed request limits. See the [assistant guide](assistant.md) for provider decisions, setup and the API reference.

### Verification

- The genuine local Ollama 0.40.22 instance ran with cloud features disabled and `qwen2.5:1.5b`. A synthetic student test streamed a real answer, reopened its history, previewed and confirmed one quiz, one flashcard deck and one study plan. The successful smoke run reported 774 input and 330 output tokens across four generation requests.
- Prisma validated and generated successfully. All nine migrations applied to fresh PostgreSQL. A seeded upgrade from V7 preserved the account, study session, 20 XP, an achievement and a goal. It created no retroactive conversations. The ordinary database was not used.
- Formatting, lint, type checking, the production build and 73 unit/API tests passed. Five Chromium scenarios covered the new assistant using the explicitly labeled fixture, plus the V7 regression suite. The 15-route, four-viewport, two-theme matrix ran 120 layout checks and 30 axe scans.
- Full and production dependency audits reported zero known findings for the checked lockfile. No new runtime package was added.
- UTF-8 text and selected saved notes are available. PDF ingestion, OCR, and cloud-provider adapters remain outside V8. Hosting and V9 community work remain separate milestones. GitHub records final release status.

## V9 Community release candidate

- The annotated V8 tag, local and remote main, and successful release CI agreed on `e27d0206ce28066f49b257c87d75bf9d7ee748ab`.
- Baseline verification passed all 73 unit and API tests and five Chromium scenarios. V9 adds community authorization and collaboration coverage and a four-account Chromium journey.
- A fresh PostgreSQL 16 database applied all ten migrations. An independent V8 upgrade preserved all 16 seeded historical rows across accounts, academic profiles, notes, focus sessions, quiz results, flashcards, Brain Gym, XP, achievements, goals and AI chat.
- Community use requires operator-approved adult enrollment. See the [community guide](community.md) for operational and moderation requirements before public hosting.

## V10 production candidate

- V9 baseline verified at `9eb66c16305cd7355fc74510f89ba0dda7909c8e`. The baseline passed 78 unit and API tests and six Chromium scenarios.
- Isolated HTTPS staging on `https://localhost:58443` applied 11 migrations and passed authentication, onboarding, persistence, readiness, and disabled-community checks. The first backup and restore drill completed in 2 seconds. The controlled API failure and restoration of the recorded working image completed in 8 seconds.
- The 1, 5 and 15 client read workload completed without request errors. On the minimal runtime image the measured p95 was 5, 13 and 22 ms on local Docker Desktop. These values describe short staging bursts only.
- Container advisory scans originally found vulnerable image packages. The minimal distroless API and Alpine runtime with a patched Nginx package yielded zero HIGH or CRITICAL Trivy findings in the ARM64 API and frontend scans.
- The operator must approve and provision a public target, supply reviewed privacy and terms notices, staff moderation before opening community, and configure actual alerts and backup retention. See the [production runbook](production.md) and [hosting review](hosting-review.md).
- The V9-to-V10 upgrade comparison preserved all 24 seeded historical rows, including learning, private AI and community records. Authentication and a saved private note worked against the separately restored database.
- The distroless API and patched Nginx targets also built for AMD64 and produced zero HIGH or CRITICAL Trivy findings. The source secret scan reported no findings.
- CPU-only staging verified genuine Ollama streaming and persistence through HTTPS. Quiz draft generation timed out at both 60 and 120 seconds, so the staging draft smoke and final production AI performance gate remain incomplete.
- A separate native V10 run with cloud-disabled Ollama `qwen2.5:1.5b` passed four real requests, covering streaming, durable history, and all three explicitly confirmed draft types. Ollama recorded 774 input and 312 output tokens. This verifies the V10 adapter and workflows. The target inference host still has to pass its own latency and readiness checks.
- Offline operator bootstrap, its audit record, and protection against revoking the final administrator passed against the isolated upgraded database.

### Card-free pilot candidate

- Render Free and Neon Free provide the documented card-free preview path. Hosted AI and public community remain disabled in pilot mode.
- Local production-mode smoke verified same-origin assets and deep links, secure cookie flags, private note creation, account export and deletion, and separate disabled inference and community states. First readiness took 34 ms after local bind. The process used 132 MiB RSS and one database connection at the sampled point. This does not estimate Render cold starts or load capacity.
- All 11 migrations applied to a fresh isolated PostgreSQL 16 database with strict TLS and a dedicated test CA. No migrations were added.
- 84 unit and API tests, seven Chromium scenarios and their 51 axe scans passed locally. Build, lint, type checks, full and production audits, and source secret scan passed.
- The existing V10 recovery drill, V9 upgrade comparison and genuine native Ollama results remain applicable historical evidence. Render, Neon, public monitoring and cloud inference have not been exercised.
