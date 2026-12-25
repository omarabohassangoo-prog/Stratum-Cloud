# Independent Service Applications Inventory

Every service category from `config/enterprise.env.example` (75 total, 624 unique environment keys) is instantiated as an independent `ServiceApplication` and mounted at `/api/v1/<slug>/*`.

## Status Legend

- `INTEGRATED` (15): Full domain routes, live in-process runtime logic, event publishing, and management UI integration.
- `IMPLEMENTED` (10): Dedicated platform-core service wrapper with standardized `/health`, `/ready`, `/config`, `/metrics`, `/events`, `/openapi.json`, `/test`, and `/lifecycle/*` endpoints.
- `BLOCKED` (22): Requires external infrastructure, daemons, or third-party credentials (never faked as running).
- `DESIGNED` (28): Standardized versioned API contract, configuration isolation, and lifecycle controls ready for domain adapter attachment.

## Integrated Services (15)

| Service ID | Base Path | Notes |
| --- | --- | --- |
| `authentication` | `/api/v1/auth` | Caller identity, RBAC matrix, auth policy |
| `users_accounts` | `/api/v1/users` | Scoped account listing & creation |
| `cache` | `/api/v1/cache` | Real in-memory TTL cache CRUD & stats |
| `queue_background_jobs` | `/api/v1/queue` | Job enqueue, secret redaction, processor |
| `cryptography` | `/api/v1/cryptography` | SHA-256 digest, CSPRNG token, AES-256-GCM self-test |
| `file_storage` | `/api/v1/storage` | Confined `./storage` listing & I/O probe |
| `event_bus` | `/api/v1/event-bus` | Topic inspection, redacted publish, DLQ |
| `monitoring` | `/api/v1/monitoring` | Live Node.js CPU, heap, RSS, host RAM, uptime |
| `feature_flags` | `/api/v1/feature-flags` | Real boolean toggle persisted to snapshot manager |
| `localization_translation` | `/api/v1/i18n` | Bilingual Arabic (RTL) / English (LTR) settings |
| `audit_logs` | `/api/v1/audit-logs` | Masked configuration audit history |
| `logging` | `/api/v1/logging` | Redacted structured runtime logs |
| `backup_restore` | `/api/v1/backup` | AES-256-GCM encrypted backup list & create |
| `health_checks` | `/api/v1/health-checks` | Aggregated platform health summary |
| `rate_limiting` | `/api/v1/rate-limiting` | Active throttling window & quota inspection |

## Implemented Core Wrappers (10)

`application`, `runtime`, `config` (`environment_configuration`), `http-server`, `gateway` (`api_gateway`), `rbac` (`authorization_rbac`), `secrets` (`secrets_management`), `maintenance` (`maintenance_diagnostics`), `api-docs` (`api_documentation_swagger`), `api-versioning`.

## Blocked on External Infrastructure / Credentials (22)

`database`, `redis`, `email`, `sms`, `whatsapp`, `push`, `payments`, `object-storage`, `cdn`, `antivirus`, `ai`, `embeddings`, `vector-db`, `oauth`, `errors`, `tracing`, `metrics`, `cloud`, `kubernetes`, `docker`, `infrastructure`, `tls`.

## Designed (28)

All remaining categories from `src/core/platform/serviceSlugs.ts` (`tenants`, `migrations`, `sessions`, `images`, `documents`, `scheduler`, `websocket`, `notifications`, `billing`, `invoices`, `search`, `fulltext`, `ai-models`, `analytics`, `reporting`, `activity-logs`, `firewall`, `cors-csrf`, `disaster-recovery`, `data-retention`, `privacy`, `ab-testing`, `webhooks`, `api-keys`, `multi-region`, `load-balancer`, `auto-scaling`, `deployment`).

## Standard Endpoints on Every Service

- `GET /api/v1/<slug>/health` (public, no secrets)
- `GET /api/v1/<slug>/ready` (public, no secrets)
- `GET /api/v1/<slug>/` (service metadata & endpoint directory)
- `GET /api/v1/<slug>/config` (masked service-scoped configuration)
- `GET /api/v1/<slug>/metrics` (request count, error count, avg latency, circuit breaker)
- `GET /api/v1/<slug>/events` (service-scoped event history)
- `GET /api/v1/<slug>/openapi.json` (OpenAPI 3.1 service contract)
- `POST /api/v1/<slug>/test` (diagnostic test execution)
- `POST /api/v1/<slug>/lifecycle/{open,close,restart}` (RBAC-protected lifecycle control)
