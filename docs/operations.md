# Limited pilot operations

## Ownership and alert delivery

The project owner approves deployment, rollback, access changes, retention, expenditure, and incident communications. A designated operator reviews alerts, triages incidents, verifies recoveries, and records evidence. These are proposed responsibilities. Record explicit acceptance, a delivery address kept outside Git, and a backup contact before enabling alerts or promising coverage.

Use Render's built-in readiness checks and failure notifications, provider status pages, and on-demand probes after an incident or deploy. Start with a daily console review for errors, quota, and backup freshness. Render's health checks cover running instances. External probes that repeatedly wake the Free service would defeat its idle behavior and are excluded. Free provider dashboards have limited history. Preserve sanitized incident evidence promptly. Verify delivery and acknowledgement with a synthetic incident after an operator accepts the role.

| Signal                         | First action                                                                                                                                                                                                              |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Service outage or repeated 5xx | Check Render events, active SHA, and health. Probe HTTPS readiness once and compare request IDs and timings with application events. Distinguish a failed health probe from a user workflow failure.                      |
| Database failures              | Check Neon status, compute and transfer limits, connection errors, and migration status. Preserve writes and investigate before changing credentials or database endpoints.                                               |
| Security or privacy incident   | Restrict the affected surface, preserve sanitized evidence, revoke or rotate affected credentials through the owner, and assess scope and notification needs. Keep personal data and credentials out of tickets and logs. |
| AI provider failure            | Check Groq status, moderation and inference outcomes, and saved-answer accounting. Leave study tools available. Use the disabled state if containment is needed.                                                          |
| Quota exhaustion               | Show reset or retry information and wait for the documented reset. Preserve the 10 completed answers, one-minute cooldown, and separate attempt limits. A budget or quota incident never authorizes a paid fallback.      |
| Missing backup                 | Escalate when the newest independently retrievable verified copy reaches 26 hours. Check the backup execution, destination, and key custody.                                                                              |

An incident record includes UTC times, affected routes or coarse workflow names, request IDs, deployment SHA, sanitized event codes, impact, and clearance criteria. Recovery requires HTTPS readiness and a targeted synthetic smoke check. Code rollback uses the verified previous SHA with the existing compatible database. A destructive recovery requires explicit approval.

### Readiness investigation

Three GET requests on December 19, 2026 returned 503 from application telemetry in 1509, 1503, and 1508 ms. The application has a 1500 ms database readiness deadline. No probe rejection, restart, or assistant failure marker appeared in the sampled windows. This makes readiness deadline expiry a strong hypothesis. The route and underlying source of latency remain unconfirmed. Pausing the isolated synthetic PostgreSQL reproduced an HTTP 503 from readiness in 1.525 seconds, followed by HTTP 200 after resuming the database. A current production readiness probe returned 200. Recurrence warrants correlating the health-check route with Neon connection and compute metrics during the event. Do not classify these as Render edge cold starts based on timing alone.

[Render health checks](https://render.com/docs/health-checks) · [Render notifications](https://render.com/docs/notifications) · [Render Free limits](https://render.com/docs/free)

## Database backup and recovery

**Schedule ready for acceptance. Recurring off-host backup is pending.** Use a daily encrypted logical backup at 02:00 UTC and one additional verified backup before migrations. Keep seven daily copies and four weekly copies. Record last verified copy and retention privately. Review exceptions for deletion requests and legal holds with the owner. Run an isolated restore quarterly and after schema or recovery-tool changes.

Use a least-privilege backup connection to the direct Neon endpoint with certificate verification. Encrypt the custom-format archive on the trusted execution host with authenticated encryption and a dedicated recovery key. Keep the recovery key separate from archives and from the application authentication secret. Verify the ciphertext checksum and authenticated decryption and archive contents before reporting success. Retain an encrypted copy on an existing owner-controlled separate physical device or removable volume if the owner confirms capacity, access and separate custody. No new account, payment method, or storage purchase is required for existing hardware. A verified encrypted Neon-native snapshot can supplement recovery but shares the database provider's failure domain. Neon Free's instant restore window is limited to six hours and the change-history allowance. Keep customer dumps out of Git and public GitHub Actions artifacts. A local archive on the execution host alone does not establish off-host or recurring coverage.

Restore with the production-compatible PostgreSQL tools into a new isolated database. Start with a synthetic rehearsal using `scripts/staging-recovery.sh`. For a real recovery, authenticate the archive, restore transactionally with errors fatal, verify migration history, constraints, counts, and key workflows, then test the app against that target with external features disabled. Restrict access to the isolated environment. Never restore over the live database. Require a separate approval and verified credentials for any cutover. Remove temporary plaintext after verification.

The pilot targets a 24-hour RPO and one-hour RTO. Those are proposed objectives. The local synthetic dump and restore matched 12 migrations and the fixture row counts in one second. The exact candidate application then started on the restored database and passed HTTPS readiness, fresh synthetic login and saved-note retrieval. This measures local archive processing, excluding retrieval, decryption, incident handling and cutover time. The existing encrypted pre-AI snapshot is local and does not demonstrate current recovery coverage.

[Neon Free limits](https://neon.com/docs/introduction/plans) · [PostgreSQL restore reference](https://www.postgresql.org/docs/current/app-pgrestore.html)
