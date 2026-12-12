# V9 Community and multiplayer

V9 adds an adult-only community to the existing Express, PostgreSQL and React application. Existing private learning tools and Ollama configuration continue to work independently. Community data stays out of assistant prompts.

## Eligibility and access

All accounts begin without community access. Academic level, onboarding information and self-attestation cannot grant eligibility. An operator must verify adult eligibility through their own process and grant access to the identified account. SmartStudy stores the grant timestamp, suspension timestamp and moderator flag. It collects no date of birth or identity document. The grant records the operator's eligibility decision. SmartStudy provides neither identity verification nor a public enrollment workflow.

Generate the Prisma client and apply `20261212180000_add_v9_community` before using the operator command. Run the command with restricted access to the intended database. Use the account ID from the operator's approved enrollment record.

```sh
VERIFIED_ADULT=yes node scripts/community-access.mjs grant-adult ACCOUNT_ID
VERIFIED_ADULT=yes node scripts/community-access.mjs grant-moderator ACCOUNT_ID
node scripts/community-access.mjs remove-moderator ACCOUNT_ID
node scripts/community-access.mjs suspend ACCOUNT_ID
```

A suspended account retains its study tools. Operators must review reports, handle appeals and suspension reversals, and define retention and account deletion processes before offering community access to a real cohort. Configure HTTPS and restricted origins before public hosting. Use trusted operators and a staffed review process. There is no automated review coverage.

## Privacy and communication

- A student chooses a unique username and community display name. Search uses discoverable profiles and checks blocks in both directions. Biography and interests are visible where a profile is shared. Course and institution require separate opt-ins. Email, credentials, private study schedules, mood records, notes, analytics and AI conversations are excluded.
- Friend requests, direct messaging, group and study invitations, challenge invitations and XP leaderboards have separate switches. Profile discovery and all sharing and communication switches start off. In-app notifications default on for eligible accounts with profiles.
- Friend pairs are canonical and unique in PostgreSQL. Concurrent opposite requests produce one pending request. Only the recipient can accept or decline. The sender can cancel. Either friend can remove the relationship.
- A private conversation has two account participants. Starting a thread and sending require active eligibility, accepted friendship, mutual messaging opt-in and no block. Text renders as plain text. Client-generated request keys make retries idempotent. Only the participants can retrieve history. History remains available for reading and reporting after a friendship ends or a block is set. V9 does not implement end-to-end encryption or attachments.
- Blocking drops pending and accepted connections, removes pending memberships between a group owner and the blocked student, cancels pending or active challenges and shared sessions, and removes pair notifications. Future discovery, messaging, invitations, challenges and rankings enforce the block. Existing co-memberships stay intact. Group views hide blocked profiles, posts and resources, and replies to those posts are unavailable. Unblocking does not restore removed relationships.
- Private notifications contain an event label and a navigation target. Message bodies and report details never appear in previews. Turning off notifications prevents future inserts. Each account owns its notification read state, with individual and bulk actions.

## Groups and collaboration

A group is invitation-only by default. An owner can choose approval-based discovery and a capacity from 2 to 30. Pending approvals and invitations are also bounded. Group membership and roles are checked for every workspace request.

| Capability                                                                          | Owner                        | Moderator    | Member |
| ----------------------------------------------------------------------------------- | ---------------------------- | ------------ | ------ |
| Read the workspace and active member list, post and reply, share and report content | Yes                          | Yes          | Yes    |
| Edit own post or hide own content                                                   | Yes                          | Yes          | Yes    |
| Change group settings, review join requests, hide member content                    | Yes                          | Yes          | No     |
| Remove members                                                                      | Yes                          | Members only | No     |
| Invite an eligible opted-in friend, assign roles, transfer ownership, archive       | Yes                          | No           | No     |
| Leave                                                                               | After transferring ownership | Yes          | Yes    |

Ownership transfer is transactional and preserves a single owner. Archiving removes the workspace from circulation. A resource is a confirmed study summary, HTTPS education link, or bounded copy of an owned note. Approval to share a note creates an independent copy of up to 3,500 characters. The private original remains private, and later changes to the original do not change the shared copy. The server never fetches resource links. File uploads and shared AI histories are outside this release.

Shared study sessions are time-bound invitations for two eligible students, either friends or members of the same group. Participants can accept, decline, use the existing personal timer, and mark their own completion after the planned start. The shared view shows the two self-reported completion states. Session presence and attendance earn no XP. Shared sessions leave private planner entries and focus records intact.

## Challenges and rankings

- Challenge invitations expire after seven days. The recipient accepts or declines. The host can cancel an invitation or an accepted challenge before the first submission. The server records one attempt per participant and completes the challenge after both submit.
- Quizzes use a frozen snapshot of 1–20 valid questions selected from the host's quiz. Both participants receive the same options and points. The challenge payload keeps answers server-side, and the quiz author may already know the answers from creating the quiz. Quiz challenges are intended for practice.
- Number Sequence uses the existing shared puzzle generator with a server-generated seed, five identical puzzles, and one difficulty for both participants. Scoring compares submitted options against server-held answers. Scores are compared by accuracy, with equal scores tied. The API accepts answers and rejects client-supplied scores. Neither challenge type grants extra XP.
- Memory Match, Reaction Test and Attention Scan remain individual or warm-up games in V9. Browser timing is not a fair competitive signal. Synchronized rooms, online presence and typing indicators are outside this asynchronous release.
- XP leaderboards use existing server-awarded progress events and opt-in profiles, scoped to friends or active group memberships. Week starts Monday at 00:00 UTC, and month starts on day one at 00:00 UTC. Equal XP shares a rank, with username ordering within the tie. Zero-XP profiles do not appear, and there is no global board.

## Reporting and moderation

Students can report visible profiles, received messages, and authorized group posts or resources. A report stores a bounded evidence snapshot, category and optional details. A target receives no report or reporter identity. The reporter sees their report status. An explicitly granted moderator sees the evidence queue, can dismiss, hide reported content or suspend community access, and records a reason. A platform moderation decision and its audit record are written in one transaction. A moderator cannot act on their own reports or suspend another moderator. Group role controls cover group content management. Platform reporting is the audited escalation path.

## Implementation and operations

PostgreSQL persists eligibility, profiles, connections, blocks, conversations and messages, groups and memberships, posts, resources, challenges and attempts, shared sessions, notifications, reports, moderation decisions and rate-limit counters. An additive Prisma migration creates these tables, unique constraints, indexes and foreign keys. Community writes and access changes use the same transaction-scoped advisory lock to serialize permission-sensitive updates across API instances. This favors correctness at cohort scale. Replace the global lock with ordered scoped locks after measuring contention and rechecking concurrent transitions.

The browser uses authenticated polling at 8–15 second intervals for active views, with non-overlapping requests, cancellation, background-tab pauses and backoff up to 60 seconds. Polling requires neither sticky sockets nor Redis. API processes enforce a per-account burst limits for writes and separate read areas, and PostgreSQL enforces durable hourly limits on high-abuse writes such as friend requests, messages, challenges and reports. A multi-instance deployment should add a shared edge limit, monitor query load and lock waits, and set retention for notifications, quota rows, content and report evidence. Use full PostgreSQL backups for the self-referencing discussion table and test restore procedures.

## API

All routes are under `/api/community`, require the existing authenticated cookie, and use `Cache-Control: no-store`. Capability, participant and membership checks run on the server independently of the UI.

| Area                       | Paths                                                                                                                                                                  |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Profile and student search | `GET/PUT /profile`, `GET /discover`                                                                                                                                    |
| Friends and blocks         | `GET /connections`, `POST /connections/:id`, `GET /blocks`, `PUT/DELETE /blocks/:id`                                                                                   |
| Messaging                  | `GET /messages`, `PUT /messages/with/:id`, `GET/POST /messages/:id`, `PUT /messages/:id/read`                                                                          |
| Groups and roles           | `GET/POST /groups`, `GET/PUT /groups/:id`, `POST /groups/:id/membership`, `POST /groups/:id/archive`                                                                   |
| Discussions and resources  | `GET/POST /groups/:id/posts`, `PATCH /groups/:group/posts/:id`, `GET/POST /groups/:id/resources`, `GET /groups/:id/shareable-notes`, `DELETE /groups/:group/:kind/:id` |
| Competitive practice       | `GET /challenge-quizzes`, `GET/POST /challenges`, `GET/PUT /challenges/:id`, `POST /challenges/:id/attempt`                                                            |
| Shared study and XP        | `GET/POST /activities`, `PUT /activities/:id`, `GET /leaderboard`                                                                                                      |
| Notifications              | `GET /notifications`, `PUT /notifications/:id/read`, `PUT /notifications/read-all`                                                                                     |
| Safety                     | `GET/POST /reports`, `GET /moderation`, `PUT /moderation/:id`                                                                                                          |

## Verification

Use an isolated PostgreSQL database ending in `_test`. Run `pnpm --dir apps/api exec prisma migrate deploy`, `pnpm test`, and `pnpm test:browser`. The browser suite registers four isolated accounts, grants synthetic adult eligibility through the operator command, and checks access restrictions, messaging, groups, scores, opt-in XP, blocking and moderation. It also checks the new pages at four widths in both themes and runs WCAG-tagged axe checks.
