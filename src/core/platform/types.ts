/**
 * Shared types for the Independent Service Applications, API Gateway,
 * Service-to-Service Resilience Layer, and Event Bus.
 */

export type ImplementationStatus =
  | 'NOT_STARTED'
  | 'DESIGNED'
  | 'IMPLEMENTED'
  | 'TESTED'
  | 'INTEGRATED'
  | 'PRODUCTION_READY'
  | 'BLOCKED';

export type CircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export interface CircuitBreakerSnapshot {
  serviceId: string;
  state: CircuitState;
  failureCount: number;
  successCount: number;
  failureThreshold: number;
  resetTimeoutMs: number;
  lastFailureAt: string | null;
  lastOpenedAt: string | null;
  lastSuccessAt: string | null;
}

export interface DomainEvent<TPayload = Record<string, unknown>> {
  id: string;
  topic: string;
  sourceServiceId: string;
  correlationId: string;
  version: string;
  timestamp: string;
  payload: TPayload;
  attempts: number;
  status: 'delivered' | 'retrying' | 'dead_letter';
  lastError?: string;
}

export interface ServiceEndpointDoc {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  path: string;
  summary: string;
  summaryAr: string;
  authRequired: boolean;
  permission?: string;
  sampleBody?: Record<string, unknown>;
}

export interface ServiceApiMetrics {
  serviceId: string;
  slug: string;
  basePath: string;
  totalRequests: number;
  errorCount: number;
  avgLatencyMs: number;
  lastRequestAt: string | null;
  circuitBreaker: CircuitBreakerSnapshot;
}

export interface ServiceAppSummary {
  id: string;
  slug: string;
  basePath: string;
  categoryNumber: number;
  name: string;
  nameAr: string;
  category: string;
  categoryAr: string;
  description: string;
  descriptionAr: string;
  version: string;
  implementationStatus: ImplementationStatus;
  hasDedicatedLogic: boolean;
  requiresDatabase: boolean;
  enabled: boolean;
  state: string;
  adapterCapability: string;
  blockerReason?: string;
  blockerReasonAr?: string;
  endpoints: ServiceEndpointDoc[];
  dependencies: string[];
  configKeysCount: number;
  missingRequiredKeys: string[];
  metrics: ServiceApiMetrics;
}

export interface OpenApiSpec {
  openapi: '3.1.0';
  info: {
    title: string;
    version: string;
    description: string;
  };
  servers: Array<{ url: string; description: string }>;
  components: {
    securitySchemes: Record<string, unknown>;
  };
  paths: Record<string, Record<string, unknown>>;
}
