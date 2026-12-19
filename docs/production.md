# V10 production engineering

This runbook covers the separate full-production topology. The live limited Render Free pilot and its exact rollback procedure are documented in the [limited-pilot runbook](card-free-pilot.md). The [release notes](v10-release-notes.md) distinguish verified pilot behavior from outstanding full-production work.

## Readiness and remaining gates

| Requirement                          | Status                                                                                                                                                                              |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| V9 baseline and existing application | Verified from the annotated V9 release and isolated regression suite.                                                                                                               |
| Administrative permission checks     | Implemented with password confirmation, transactional audit records, and offline role grants.                                                                                       |
| Privacy and community safety         | Community defaults off in production. Staff, support channels and legal review are pending.                                                                                         |
| Database and migration               | Twelve committed migrations, isolated staging, and a synthetic backup/restore drill.                                                                                                |
| AI                                   | Same-network-namespace Ollama is supported. Production inference requires an approved host and a new live deployment check.                                                         |
| Performance and accessibility        | Local verification only. Repeat representative load and browser checks on approved staging hardware.                                                                                |
| Image security                       | Full dependency audits passed. Container advisory evidence is separate and gates deployment artifacts.                                                                              |
| Monitoring                           | Health probes, request logs and administrator metrics are available. The pilot owner accepted operational responsibilities. Unrestricted coverage and alert routing remain pending. |
| Recovery                             | Isolated drills are documented. Production retention, scheduling and off-host storage are pending.                                                                                  |
| Public hosting and release           | Blocked on explicit authorization, infrastructure, policy review, and independent HTTPS acceptance.                                                                                 |

Before release, review container findings, approve an architecture and budget, verify the intended database and TLS, then check the exact GitHub CI runs and image identities. Perform independent public acceptance before tagging. The local Mac and its staging stack serve only as test infrastructure.

## Request path and processes

```mermaid
flowchart LR
    Student -->|HTTPS| Edge[Unprivileged Nginx and static frontend]
    Edge -->|Loopback in production| API[Node and Express]
    API -->|Dedicated TLS connection| PG[(PostgreSQL)]
    API -->|Private loopback, optional| Model[Cloud-disabled Ollama]
    Operator -->|Authenticated admin and reauthentication| API
    Migration[One-off Prisma job] -->|DDL role| PG
```

The API and frontend are separate non-root build targets. Production shares the API namespace with Nginx and optional Ollama. Only the edge HTTPS port is published. Keep the API and inference listeners on loopback. Forwarding headers are replaced by the edge. The production proxy trust policy accepts only loopback. Staging instead trusts the fixed edge container address on its isolated Compose network. Keep an external load balancer's forwarded addresses out of the trust chain unless that separate ingress topology is reviewed.

The frontend uses same-origin `/api`. Nginx disables upstream buffering so assistant text can stream. The frontend CSP allows inline style attributes used by existing React views. It restricts script execution to same-origin assets and denies framing and plugins.

## Local container staging

Build and run from the repository root. Use a new private directory for credentials and backup artifacts.

```sh
sh scripts/staging-init.sh /tmp/smartstudy-v10-staging
docker compose --env-file /tmp/smartstudy-v10-staging/staging.env -f compose.staging.yml up --build -d --wait
curl --fail --cacert /tmp/smartstudy-v10-staging/tls/tls.crt https://localhost:58443/api/ready
NODE_EXTRA_CA_CERTS=/tmp/smartstudy-v10-staging/tls/tls.crt node scripts/staging-smoke.mjs --load
sh scripts/staging-recovery.sh /tmp/smartstudy-v10-staging/staging.env /tmp/smartstudy-v10-backup
```

The certificate is for this isolated staging run. Use a trusted certificate for public hosting. The only published staging listener is `127.0.0.1:58443`. The staging database and model use named project volumes. Use `docker compose ... down` to stop services while preserving volumes. Keep the sample development Compose stack separate.

When testing real AI, add `STAGING_AI_PROVIDER=ollama` to the staging environment and raise `STAGING_AI_TIMEOUT_MS` to at most 120000 for CPU-only comparisons, and set `STAGING_COMMUNITY_ENABLED=true` only for synthetic test plans that explicitly require community features. The AI container shares the API namespace and binds only to loopback.

```sh
docker compose --env-file /tmp/smartstudy-v10-staging/staging.env -f compose.staging.yml --profile ai up -d
docker compose --env-file /tmp/smartstudy-v10-staging/staging.env -f compose.staging.yml --profile ai exec ollama ollama pull qwen2.5:1.5b
curl --fail --cacert /tmp/smartstudy-v10-staging/tls/tls.crt https://localhost:58443/api/inference-health
```

Ollama makes no hosted inference calls in this mode. The 1.5B and 7B downloads are approximately 986 MB and 4.7 GB respectively. Model size is not peak RAM. Benchmark first-token latency, memory and single-versus-concurrent requests before selecting VM capacity. Hosted AI remains unelected. A future provider requires explicit student-data review and consent where applicable. [Model catalog](https://ollama.com/library/qwen2.5) · [Ollama privacy and local mode](https://docs.ollama.com/faq)

## Production configuration

Set `APP_ENV=production`, `NODE_ENV=production`, `BIND_HOST=127.0.0.1`, `TRUSTED_PROXY=loopback`, equal exact HTTPS browser origins, an independent 32-byte hexadecimal signing secret and a PostgreSQL URL with dedicated credentials, `sslmode=require`, and `sslaccept=strict`. Provide independent migration credentials. Use `connection_limit=8&pool_timeout=5&connect_timeout=5` as an initial single-API pool budget and validate the total across processes with the database operator. Configure strict certificate verification and the managed database's CA requirements. Keep Prisma's direct migration connection separate from any transaction pooler. Production sessions use secure, HTTP-only cookies with a 12-hour lifetime. Administrative account restrictions revoke existing sessions by incrementing the account session version.

Enable community only after an adult-review process and a staffed moderation and support operation are in place. Leave Ollama disabled unless the approved host passes the live inference checks.

The production Compose file requires digest references and a TLS certificate/key directory provisioned by the deployment operator. Use the Nginx container UID for access to the key with tightly restricted host permissions. Keep the edge on loopback until the approved firewall and DNS are configured. Separate application and migration database roles. Grant runtime permissions to application tables and sequences, with default grants for future migration-created objects, and limit network paths to the approved host.

## Limited pilot environment reference

| Variables                                                                           | Purpose                                                                                                                                                |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `NODE_ENV`, `DEPLOYMENT_MODE`, `PORT`, `APP_NAME`, `LOG_LEVEL`                      | Process and deployment mode. Render supplies the port.                                                                                                 |
| `WEB_ORIGIN`, `CORS_ORIGIN`, `TRUSTED_PROXY`, `VITE_API_BASE_URL`                   | Browser origin, request trust boundary and build-time API path. Preserve the exact HTTPS origin. Browser-visible variables contain no credentials.     |
| `DATABASE_URL`, `AUTH_SECRET`, `AUTH_COOKIE_NAME`                                   | Database and session configuration. Keep the URL and signing secret server-side. Use a distinct migration credential.                                  |
| `AI_PROVIDER`, `AI_COMPATIBLE_BASE_URL`, `AI_COMPATIBLE_MODEL`, `AI_COMPATIBLE_KEY` | Server-side hosted inference settings. Keep the API key in the provider secret store. Defaults should leave AI disabled unless activated deliberately. |
| `AI_HOSTED_APPROVED`, `AI_GROQ_OWNER_PILOT`, `AI_HOSTED_ACCOUNT_IDS`                | Owner-only scope gates. Populate the allowlist with the exact approved ID. Eligibility and consent remain separate checks.                             |
| `AI_TIMEOUT_MS`, `AI_DAILY_LIMIT`, `AI_GLOBAL_DAILY_LIMIT`                          | Hosted timeout and usage budgets. Preserve the daily completed-answer allowance and existing separate attempt controls.                                |
| `COMMUNITY_ENABLED`                                                                 | Keep community disabled in the limited pilot.                                                                                                          |

Use [.env.example](../.env.example) for local defaults and the [card-free deployment guide](card-free-pilot.md) for Render and Neon configuration. See the [privacy operations guide](privacy-operations.md) for account export, deletion and disclosed processing.

## Administrator and moderation operations

Create a regular account through registration and verify the intended account ID. Grant the administrator role from an authorized operator shell using the checked-out script or the copy at `/app/operator-access.mjs` in the API image. There is no bootstrap password and there is no web endpoint for elevating administrator privileges. The script prevents revoking the final administrator. Grant community moderator access through the existing separate moderation control when an administrator also needs the evidence queue.

```sh
CONFIRM_OPERATOR_CHANGE=yes node scripts/operator-access.mjs grant-admin ACCOUNT_ID
```

Administrative operations require the actor's password, a reason and explicit confirmation. They cover adult eligibility, community suspension, account restrictions, restoration of account access, and restoration after a documented moderation hide decision. Restoring account access does not automatically reapprove community access. Use the minimum role appropriate to each duty. Require MFA at an access gateway or SSO layer before publicly exposing administration. The application currently provides password reauthentication.

## Monitoring and incident response

See the [limited pilot operations and recovery runbook](operations.md) for triage, ownership acceptance, alert routing, retention and rehearsal procedures.

- Probe `/api/live` for the API process and `/api/ready` for bounded database readiness. Probe `/api/inference-health` separately when AI is enabled. An inference outage leaves ordinary study traffic available.
- Request logs contain a generated request ID, HTTP method, status and duration. They omit request URLs, bodies, cookies, IP addresses and account IDs. Admin-only overview exposes process-local request counters, latency buckets, memory, real account counts and recent AI attempt states.
- Route proposed alerts to the designated operator when HTTPS readiness fails for three probes, the five-minute 5xx rate exceeds 2%, last verified backup age exceeds 26 hours, model readiness fails for five minutes, or disk usage exceeds 80%. Record acknowledgements and test delivery with synthetic incidents before activation.
- During an incident, triage via the protected overview and request IDs, switch off community or inference if the affected feature can be safely isolated, preserve relevant audit evidence, and record containment and follow-up. Keep support and escalation contacts in the operator runbook.

## Backup, restore and rollback

Use PostgreSQL 16 or a client compatible with the selected managed server. Write an encrypted custom-format `pg_dump` to a private location, generate a SHA-256 checksum, verify the archive listing, and copy it to encrypted off-host storage using a least-privilege service identity. Proposed targets are a 24-hour recovery point and a one-hour recovery time for the initial small cohort. These are goals, not a production backup guarantee. Schedule daily backups, monitor freshness, and rehearse restores into isolated databases. Apply any retention or legal hold through the operator's approved policy.

For application rollback, record the running image IDs and digests, take and verify a backup, and use the last accepted images with the existing database when the migration is additive and compatible. Restart the edge whenever its upstream API endpoint changes. Do not run historical code that bypasses new account restrictions on a live environment. If reverting to V9 is required, first isolate public access and review changes to account restrictions, events written after cutover and the recovery process. The tested fault injection is local only. Never restore over the original database as a routine rollback.

## CI and controlled delivery

The existing CI job runs quality, PostgreSQL migration, browser and accessibility gates. The container workflow builds ARM64 and AMD64 images, scans source and runtime images, and attaches evidence. Only images passing the advisory gate get commit-labeled archives and SHA-256 checksums. Verify both the workflow and archive before moving accepted images to an authorized registry. Record the digest for the chosen target and re-verify the OCI revision label after pulling.

The manual production workflow requires the exact integrated main commit and successful CI. Before configuring it, install a dedicated runner maintained by the authorized operator, configure environment reviewers and branch restrictions, and protect the host-side environment file. Keep `PRODUCTION_DEPLOYMENT_ENABLED` unset until authorization and staging acceptance. After the apply script succeeds, verify HTTPS, authentication, learning tools, community policy, monitoring, alert delivery, and inference from an independent network. The apply script does not tag or publish a release.
