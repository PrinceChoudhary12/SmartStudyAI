# SmartStudy AI V10.0.0 release notes

**Limited Cloud Pilot**

The limited pilot is live on `09f2a2a678e5bb2aab79ae2135059f3994a5ec15`. The rollback target is `7a9f00830d46fdb70cde8ae9701d5cbf252d8f02`.

## Highlights

- Private study tools with academic onboarding, planner, notes, quizzes, flashcards, Brain Gym, progress and analytics.
- Database reliability improvements for planner rewards and private data export, plus guarded deployment and sanitized operational diagnostics.
- Responsive assistant with private history, follow-ups, regeneration, safe Markdown links, tables, code, and equations.
- Hosted AI for one allowlisted adult owner with separate consent, input and output moderation, and inference Zero Data Retention. Community remains disabled.
- Detailed answers use bounded recovery. Only saved completed answers count toward the daily allowance. Failed attempts remain subject to the attempt cap and cooldown.
- Dual-architecture security remediation pins a signed Wolfi package source for the non-root web runtime while preserving HTTPS health checks and proxy configuration.

## Acceptance status

| Check                        | Evidence                                                                                                                                 |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Exact candidate CI           | 121 API tests, browser and accessibility checks, dependency audit, and amd64 and arm64 container and secret checks passed.               |
| Production HTTPS and data    | Readiness, Neon connectivity, synthetic authentication, onboarding, planner access, and note persistence passed.                         |
| Owner AI                     | The marked Docker and Kubernetes response was saved, rendered its comparison table, and registered one attempt and one completed answer. |
| Account restriction          | An unallowlisted synthetic account received HTTP 403 for AI generation and was deleted after verification.                               |
| Release and operating limits | Render Free is intended for limited pilot use. Public student AI and community stay disabled.                                            |

[Draft PR #9](https://github.com/PrinceChoudhary12/SmartStudyAI/pull/9) · [Quality workflow](https://github.com/PrinceChoudhary12/SmartStudyAI/actions/runs/50474270439) · [Container scans](https://github.com/PrinceChoudhary12/SmartStudyAI/actions/runs/50474270402)

## Integration and rollback

Draft PRs #6 through #9 form a stack from the deployment branch back to main. The tested live SHA contains the stack. Use a single reviewed integration branch based on that SHA with only release documentation above it, then validate its merge tree against current main. Merge once using a history-preserving method. Recheck CI on the resulting main SHA and verify the release commit and tag target before publishing. Application rollback uses the SHA above with the existing database.

## Pilot verification and deferred requirements

- The owner reported reopening the saved ZQ-741 table after a fresh login and obtaining a new hosted response from a separate device with the MacBook offline.
- Three application GETs returned HTTP 503 near the 1.5-second readiness deadline. The route and underlying latency source remain unconfirmed. See the [operations runbook](operations.md) for the observed timings and next diagnostic step.
- Render Hobby showed no card, $0 unbilled services and pipeline minutes, and two $0 invoice-history entries. Neon Free showed 34.31 MB for the SmartStudy project and disabled invoice viewing. Groq showed Free and organization usage graphs. Neon and Groq invoice and payment-method details remain unconfirmed. Keep production usage within the Free plans.
- The project owner accepted operator responsibilities. Alert delivery through a designated route has yet to be demonstrated. Off-host backup and recurring scheduling are explicitly deferred for the limited pilot. The encrypted local production copy and isolated synthetic restore were verified. Loss of the MacBook could make the local copy and its Keychain recovery key unavailable. Full-production acceptance still requires recovery coverage, support and incident processes, privacy, safeguarding, and independent acceptance reviews.
- Broader AI access and community require separate policy and operational approval. Keep both outside the limited-pilot scope.

[Architecture](architecture.md) · [Limited-pilot deployment](card-free-pilot.md) · [Full-production runbook](production.md) · [Operations and recovery](operations.md)
