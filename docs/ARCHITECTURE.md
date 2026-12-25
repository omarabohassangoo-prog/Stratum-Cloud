# Platform Service Architecture

This platform separates environment governance from **75 independent versioned service applications**, each mounted through a central API Gateway at `/api/v1/<slug>/*`.

## Core Layers

- **Environment & Secrets Engine (`src/core/environment/`)**: Parses `.env` files while preserving comments and sections, enforces immutable frozen snapshots, detects duplicates/conflicts, masks secrets, encrypts backups/history with AES-256-GCM, and logs redacted structured events.
- **API Gateway & Platform Core (`src/core/platform/`)**:
  - `ApiGateway`: Mounts all 75 independent `ServiceApplication` routers at `/api/v1/<slug>`, enforces dual authentication (user Bearer session or timing-safe internal `x-internal-token` + `x-service-id`), propagates `x-correlation-id`, applies sliding-window rate limits, caches mutating requests via `Idempotency-Key`, collects per-service latency/error metrics, and aggregates OpenAPI 3.1 contracts.
  - `CircuitBreaker`: Per-service `CLOSED` / `OPEN` / `HALF_OPEN` state machine preventing cascading failures.
  - `PlatformEventBus`: Asynchronous topic pub/sub with secret redaction, bounded retry attempts, and a Dead-Letter Queue (DLQ).
  - `ServiceHttpClient`: Outbound service-to-service client with timeouts, exponential backoff retries, correlation ID forwarding, and circuit breakers.
  - `IdempotencyStore`: TTL-based in-memory deduplication for mutating HTTP requests.
- **Independent Service Applications (`src/services/apps/`)**:
  - `ServiceApplication` base class exposes standardized `/`, `/health`, `/ready`, `/config`, `/metrics`, `/events`, `/openapi.json`, `/test`, and `/lifecycle/{open,close,restart}` routes.
  - `PlatformRuntimeApps.ts` implements real in-process domain apps for Cache, Queue, Cryptography, Confined Local File Storage, Event Bus, and Host/Node.js Monitoring.
  - `GovernanceApps.ts` implements domain apps for Authentication, Users, Feature Flags, Localization (i18n), Audit Logs, Logging, Encrypted Backups, Health Checks, and Rate Limiting.
  - `ServiceAppsFactory.ts` instantiates all 75 services with honest readiness statuses (`INTEGRATED`, `IMPLEMENTED`, `BLOCKED`, `DESIGNED`).

## Security Model

- Public probes (`/health`, `/ready`) return only operational state and never leak secrets or configuration values.
- All other `/api/v1/*` and `/api/ems/*` endpoints require a verified Bearer token or valid timing-safe internal service token.
- Authentication tokens remain strictly in client memory (never persisted to browser storage).
- Internal service tokens default to an ephemeral CSPRNG secret per boot unless `EMS_INTERNAL_TOKEN` (16+ characters) is explicitly provided in the server environment.

## Deployment Blueprints

`ApiGateway.generateDockerfile()` and `ApiGateway.generateDockerComposeSnippet()` generate container definitions per service with non-root `USER node`, pinned ports, dependency ordering, and `/api/v1/<slug>/health` healthchecks. These blueprints can be inspected and downloaded from the **Deployment** page in the admin dashboard.
