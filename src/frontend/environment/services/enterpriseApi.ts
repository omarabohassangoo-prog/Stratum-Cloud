import { emsApi } from './emsApi.ts';
import type { AccessRole, OperationalMode } from '../../../core/environment/types.ts';

async function enterpriseFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'StratumPortal',
    ...(init?.headers as Record<string, string> | undefined),
  };
  const token = emsApi.getToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(url, { ...init, headers, credentials: 'include' });
  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : await res.text();
  if (!res.ok) {
    const message =
      typeof data === 'object' && data && 'error' in data
        ? String((data as { error: unknown }).error)
        : `Request failed (${res.status})`;
    throw new Error(message);
  }
  return data as T;
}

export interface SystemStatusPayload {
  currentMode: OperationalMode;
  environmentBadge: string;
  readOnly: boolean;
  allowedRoles: AccessRole[];
  customBannerEn: string;
  customBannerAr: string;
  reasonEn: string;
  reasonAr: string;
  timezone: string;
  startsAt: string | null;
  endsAt: string | null;
  updatedBy: string;
  updatedAt: string;
}

export interface CrudListPayload<T = Record<string, unknown>> {
  data: T[];
  pagination: {
    limit: number;
    offset: number;
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPreviousPage: boolean;
    nextPage: number | null;
    previousPage: number | null;
    nextCursor: string | null;
  };
}

export const enterpriseApi = {
  // Auth extras (MFA, Sessions, Devices, Maintenance)
  loginWithMfa: (payload: { email: string; password: string; mfaCode?: string; deviceConsent?: boolean }) =>
    enterpriseFetch<{
      token: string;
      user: { id: string; email: string; name: string; role: AccessRole };
      redirectPath: string;
      deviceId: string | null;
      permissions: string[];
    }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  enrollMfa: () =>
    enterpriseFetch<{ secret: string; otpauthUrl: string; recoveryCodes: string[] }>('/api/auth/mfa/enroll', {
      method: 'POST',
    }),

  verifyMfa: (code: string) =>
    enterpriseFetch<{ mfaEnabled: boolean }>('/api/auth/mfa/verify', {
      method: 'POST',
      body: JSON.stringify({ code }),
    }),

  disableMfa: () =>
    enterpriseFetch<{ mfaEnabled: boolean }>('/api/auth/mfa/disable', {
      method: 'POST',
    }),

  listSessionsAndDevices: () =>
    enterpriseFetch<{
      sessions: Array<Record<string, unknown>>;
      devices: Array<Record<string, unknown>>;
    }>('/api/auth/sessions'),

  revokeAllSessions: (userId?: string) =>
    enterpriseFetch<{ revokedCount: number; userId: string }>('/api/auth/sessions/revoke-all', {
      method: 'POST',
      body: JSON.stringify(userId ? { userId } : {}),
    }),

  revokeDevice: (deviceId: string) =>
    enterpriseFetch<{ revoked: boolean }>(`/api/auth/devices/${encodeURIComponent(deviceId)}/revoke`, {
      method: 'POST',
    }),

  setServiceMaintenance: (serviceId: string, active: boolean, reasonEn: string, reasonAr: string) =>
    enterpriseFetch<{ serviceId: string; maintenance: boolean; state: string }>(
      `/api/ems/services/${encodeURIComponent(serviceId)}/maintenance`,
      {
        method: 'POST',
        body: JSON.stringify({ active, reasonEn, reasonAr }),
      }
    ),

  recoverService: (serviceId: string, reason = 'Operator recovery check') =>
    enterpriseFetch<{ recovered: boolean; state: string; detail: string }>(
      `/api/ems/services/${encodeURIComponent(serviceId)}/recover`,
      {
        method: 'POST',
        body: JSON.stringify({ reason }),
      }
    ),

  // 1. System Status & 14 Operational Modes
  getSystemStatus: () => enterpriseFetch<{ status: SystemStatusPayload }>('/api/v1/enterprise/system-status'),

  setSystemMode: (payload: {
    mode: OperationalMode;
    readOnly?: boolean;
    allowedRoles?: AccessRole[];
    customBannerEn?: string;
    customBannerAr?: string;
    reasonEn?: string;
    reasonAr?: string;
    timezone?: string;
  }) =>
    enterpriseFetch<{ status: SystemStatusPayload }>('/api/v1/enterprise/system-status/mode', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  getSystemSchedules: () =>
    enterpriseFetch<{ schedules: Array<Record<string, unknown>>; history: Array<Record<string, unknown>> }>(
      '/api/v1/enterprise/system-status/schedules'
    ),

  addSystemSchedule: (payload: {
    titleEn: string;
    titleAr: string;
    mode: OperationalMode;
    timezone: string;
    startsAt: string;
    endsAt: string;
  }) =>
    enterpriseFetch<{ schedule: Record<string, unknown> }>('/api/v1/enterprise/system-status/schedules', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // 2. Email Engine & 20 Templates
  getEmailOverview: () =>
    enterpriseFetch<{
      transport: { configured: boolean; host: string; port: number; reason: string };
      templateCount: number;
      providers: Array<Record<string, unknown>>;
      accounts: Array<Record<string, unknown>>;
      queue: Array<Record<string, unknown>>;
      logs: Array<Record<string, unknown>>;
      suppression: Array<Record<string, unknown>>;
      bounces: Array<Record<string, unknown>>;
    }>('/api/v1/enterprise/email/overview'),

  getEmailTemplates: (category?: string) =>
    enterpriseFetch<{ templates: Array<Record<string, unknown>> }>(
      `/api/v1/enterprise/email/templates${category ? `?category=${encodeURIComponent(category)}` : ''}`
    ),

  previewEmailTemplate: (key: string, locale: 'ar' | 'en') =>
    enterpriseFetch<{ subject: string; html: string; text: string }>(
      `/api/v1/enterprise/email/templates/${encodeURIComponent(key)}/preview?locale=${locale}`
    ),

  updateEmailTemplate: (
    key: string,
    patch: { subject_en?: string; subject_ar?: string; text_en?: string; text_ar?: string; active?: number }
  ) =>
    enterpriseFetch<{ template: Record<string, unknown> }>(
      `/api/v1/enterprise/email/templates/${encodeURIComponent(key)}`,
      {
        method: 'PUT',
        body: JSON.stringify(patch),
      }
    ),

  sendTemplatedEmail: (payload: {
    templateKey: string;
    recipientEmail: string;
    locale: 'ar' | 'en';
    variables?: Record<string, string>;
  }) =>
    enterpriseFetch<{ queueId: string; status: string; transportDetail: string; subject: string }>(
      '/api/v1/enterprise/email/send',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  testEmailProvider: () =>
    enterpriseFetch<{ ok: boolean; providerId: string; status: string; message: string; latencyMs: number }>(
      '/api/v1/enterprise/email/test-provider',
      {
        method: 'POST',
        body: JSON.stringify({ providerId: 'prov_primary_smtp' }),
      }
    ),

  addEmailSuppression: (payload: { email: string; reason: string; notes?: string }) =>
    enterpriseFetch<{ suppressed: boolean }>('/api/v1/enterprise/email/suppression', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // 3. Notifications & 10 Channels
  listNotifications: (params?: { category?: string; severity?: string; unreadOnly?: boolean; limit?: number; offset?: number }) => {
    const sp = new URLSearchParams();
    if (params?.category) sp.set('category', params.category);
    if (params?.severity) sp.set('severity', params.severity);
    if (params?.unreadOnly) sp.set('unreadOnly', 'true');
    if (params?.limit) sp.set('limit', String(params.limit));
    if (params?.offset) sp.set('offset', String(params.offset));
    const qs = sp.toString() ? `?${sp.toString()}` : '';
    return enterpriseFetch<{ items: Array<Record<string, unknown>>; total: number; unreadCount: number }>(
      `/api/v1/enterprise/notifications${qs}`
    );
  },

  dispatchNotification: (payload: {
    category: string;
    severity: 'info' | 'low' | 'medium' | 'high' | 'critical';
    titleEn: string;
    titleAr: string;
    descriptionEn?: string;
    descriptionAr?: string;
    channels?: string[];
  }) =>
    enterpriseFetch<{ notificationId: string; deduplicated: boolean; channelResults: Record<string, string> }>(
      '/api/v1/enterprise/notifications',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  markNotificationRead: (id: string) =>
    enterpriseFetch<{ updated: boolean }>(`/api/v1/enterprise/notifications/${encodeURIComponent(id)}/read`, {
      method: 'POST',
    }),

  markAllNotificationsRead: () =>
    enterpriseFetch<{ updated: number }>('/api/v1/enterprise/notifications/read-all', {
      method: 'POST',
    }),

  getNotificationChannels: () =>
    enterpriseFetch<{
      channels: Array<Record<string, unknown>>;
      logs: Array<Record<string, unknown>>;
      preferences: Array<Record<string, unknown>>;
    }>('/api/v1/enterprise/notifications/channels'),

  updateNotificationChannel: (key: string, patch: { enabled?: boolean; rate_limit_per_min?: number }) =>
    enterpriseFetch<{ channel: Record<string, unknown> }>(
      `/api/v1/enterprise/notifications/channels/${encodeURIComponent(key)}`,
      {
        method: 'PUT',
        body: JSON.stringify(patch),
      }
    ),

  testNotificationChannel: (key: string) =>
    enterpriseFetch<{ ok: boolean; status: string; message: string }>(
      `/api/v1/enterprise/notifications/channels/${encodeURIComponent(key)}/test`,
      { method: 'POST' }
    ),

  updateNotificationPreference: (payload: { category: string; channelKey: string; enabled: boolean; consentGranted: boolean }) =>
    enterpriseFetch<{ preferences: Array<Record<string, unknown>> }>('/api/v1/enterprise/notifications/preferences', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  // 4. Separate Errors & Warnings
  listErrors: (params?: { status?: string; severity?: string; category?: string; limit?: number }) => {
    const sp = new URLSearchParams();
    if (params?.status) sp.set('status', params.status);
    if (params?.severity) sp.set('severity', params.severity);
    if (params?.category) sp.set('category', params.category);
    if (params?.limit) sp.set('limit', String(params.limit));
    return enterpriseFetch<{
      items: Array<Record<string, unknown>>;
      total: number;
      includeProtectedDiagnostics: boolean;
    }>(`/api/v1/enterprise/errors${sp.toString() ? `?${sp.toString()}` : ''}`);
  },

  updateErrorWorkflow: (id: string, patch: { status?: string; assignedTo?: string; resolutionNotes?: string }) =>
    enterpriseFetch<{ errorRecord: Record<string, unknown> }>(`/api/v1/enterprise/errors/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  listWarnings: (params?: { status?: string; severity?: string; category?: string; limit?: number }) => {
    const sp = new URLSearchParams();
    if (params?.status) sp.set('status', params.status);
    if (params?.severity) sp.set('severity', params.severity);
    if (params?.category) sp.set('category', params.category);
    if (params?.limit) sp.set('limit', String(params.limit));
    return enterpriseFetch<{ items: Array<Record<string, unknown>>; total: number }>(
      `/api/v1/enterprise/warnings${sp.toString() ? `?${sp.toString()}` : ''}`
    );
  },

  createWarning: (payload: {
    category: string;
    severity: 'low' | 'medium' | 'high' | 'critical';
    sourceService: string;
    titleEn: string;
    titleAr: string;
    descriptionEn: string;
    descriptionAr: string;
  }) =>
    enterpriseFetch<{ warning: Record<string, unknown> }>('/api/v1/enterprise/warnings', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  warningAction: (id: string, action: 'acknowledge' | 'resolve' | 'escalate' | 'suppress') =>
    enterpriseFetch<{ warning: Record<string, unknown> }>(
      `/api/v1/enterprise/warnings/${encodeURIComponent(id)}/${action}`,
      { method: 'POST', body: JSON.stringify({}) }
    ),

  // 5. RBAC & Dashboard Routes
  getRbacOverview: () =>
    enterpriseFetch<{
      roleMatrix: Record<string, string[]>;
      inheritance: Record<string, string[]>;
      policies: Array<Record<string, unknown>>;
      unauthorizedAttempts: Array<Record<string, unknown>>;
      dashboardRoutes: Array<Record<string, unknown>>;
    }>('/api/v1/enterprise/rbac/overview'),

  createRbacPolicy: (payload: {
    roleId: AccessRole;
    resource: string;
    action: string;
    effect: 'allow' | 'deny';
    conditions?: Record<string, unknown>;
    allowedFields?: string[];
    deniedFields?: string[];
  }) =>
    enterpriseFetch<{ id: string; createdAt: string }>('/api/v1/enterprise/rbac/policies', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  testRbacAccess: (payload: { role: AccessRole; resource: string; action: string; permission?: string }) =>
    enterpriseFetch<{ role: string; resource: string; action: string; allowed: boolean; reason: string }>(
      '/api/v1/enterprise/rbac/test-access',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  updateDashboardRoute: (role: AccessRole, payload: { routePath: string; labelEn?: string; labelAr?: string }) =>
    enterpriseFetch<{ route: Record<string, unknown> }>(
      `/api/v1/enterprise/rbac/dashboard-routes/${encodeURIComponent(role)}`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      }
    ),

  // 6. Generic Enterprise CRUD
  crudList: (resource: string, params?: { page?: number; pageSize?: number; search?: string; sortOrder?: 'ASC' | 'DESC'; status?: string }) => {
    const sp = new URLSearchParams();
    if (params?.page) sp.set('page', String(params.page));
    if (params?.pageSize) sp.set('pageSize', String(params.pageSize));
    if (params?.search) sp.set('search', params.search);
    if (params?.sortOrder) sp.set('sortOrder', params.sortOrder);
    if (params?.status) sp.set('status', params.status);
    return enterpriseFetch<CrudListPayload>(`/api/v1/enterprise/crud/${encodeURIComponent(resource)}?${sp.toString()}`);
  },

  crudGetById: (resource: string, id: string) =>
    enterpriseFetch<{ data: Record<string, unknown> }>(`/api/v1/enterprise/crud/${encodeURIComponent(resource)}/${encodeURIComponent(id)}`),

  crudPatchById: (resource: string, id: string, patch: Record<string, unknown>) =>
    enterpriseFetch<{ data: Record<string, unknown> }>(`/api/v1/enterprise/crud/${encodeURIComponent(resource)}/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  crudDeleteById: (resource: string, id: string) =>
    enterpriseFetch<{ deleted: boolean; id: string }>(`/api/v1/enterprise/crud/${encodeURIComponent(resource)}/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  // 7. Invoices & Templates
  listInvoiceTemplates: () =>
    enterpriseFetch<{ templates: Array<Record<string, unknown>> }>('/api/v1/enterprise/invoices/templates'),

  updateInvoiceTemplate: (id: string, patch: Record<string, unknown>) =>
    enterpriseFetch<{ template: Record<string, unknown> }>(`/api/v1/enterprise/invoices/templates/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(patch),
    }),

  listInvoices: () =>
    enterpriseFetch<{ items: Array<Record<string, unknown>>; total: number }>('/api/v1/enterprise/invoices'),

  createInvoice: (payload: {
    currency?: string;
    status?: 'draft' | 'issued' | 'paid' | 'void';
    recipientEmail?: string;
    items: Array<{ descriptionEn: string; descriptionAr?: string; quantity: number; unitPriceCents: number; discountCents?: number; taxRate?: number }>;
  }) =>
    enterpriseFetch<Record<string, unknown>>('/api/v1/enterprise/invoices', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  async downloadInvoice(id: string, format: 'html' | 'pdf', locale: 'ar' | 'en'): Promise<{ blobUrl: string; filename: string; contentType: string }> {
    const token = emsApi.getToken();
    const res = await fetch(`/api/v1/enterprise/invoices/${encodeURIComponent(id)}/render?format=${format}&locale=${locale}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      credentials: 'include',
    });
    if (!res.ok) throw new Error(`Invoice export failed (${res.status})`);
    const blob = await res.blob();
    return {
      blobUrl: URL.createObjectURL(blob),
      filename: `invoice-${id}.${format}`,
      contentType: res.headers.get('content-type') || 'application/octet-stream',
    };
  },

  // 8. Reports (19 SQLite sources)
  getReportTemplates: () =>
    enterpriseFetch<{ templates: Array<Record<string, unknown>>; executions: Array<Record<string, unknown>> }>(
      '/api/v1/enterprise/reports/templates'
    ),

  runReport: (payload: { dataSource: string; format: 'json' | 'csv' | 'excel_xls' | 'html_pdf'; limit?: number; locale: 'ar' | 'en' }) =>
    enterpriseFetch<{
      executionId: string;
      filename: string;
      contentType: string;
      rowCount: number;
      columns: string[];
      rows: Array<Record<string, unknown>>;
      body: string;
    }>('/api/v1/enterprise/reports/run', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // 9. Performance & Benchmark
  getPerformanceMetrics: () =>
    enterpriseFetch<{
      api: { totalRequests: number; errorRatePercent: number; throughputPerMin: number; p50LatencyMs: number; p95LatencyMs: number; p99LatencyMs: number; samples: number };
      database: { totalQueries: number; totalErrors: number; avgLatencyMs: number; maxLatencyMs: number; cacheHits: number; cacheMisses: number; cacheHitRatePercent: number };
      websocket: { connectedClients: number; authenticatedClients: number };
      memoryMb: { rss: number; heapUsed: number };
      uptimeSeconds: number;
    }>('/api/v1/enterprise/performance/metrics'),

  runBenchmark: (iterations = 200) =>
    enterpriseFetch<{ benchmark: { iterations: number; dbQueryTotalMs: number; dbP95Ms: number; dbThroughputOpsSec: number } }>(
      '/api/v1/enterprise/performance/benchmark',
      {
        method: 'POST',
        body: JSON.stringify({ iterations }),
      }
    ),

  // 10. GDPR & Privacy
  getPrivacyOverview: () =>
    enterpriseFetch<{
      inventory: Array<Record<string, unknown>>;
      processingRecords: Array<Record<string, unknown>>;
      retentionPolicies: Array<Record<string, unknown>>;
      subjectRequests: Array<Record<string, unknown>>;
      breachIncidents: Array<Record<string, unknown>>;
      consents: Array<Record<string, unknown>>;
    }>('/api/v1/enterprise/privacy/overview'),

  createSubjectRequest: (payload: {
    subjectEmail: string;
    requestType: 'access' | 'rectification' | 'erasure' | 'restriction' | 'portability' | 'objection';
    notes?: string;
  }) =>
    enterpriseFetch<{ request: Record<string, unknown> }>('/api/v1/enterprise/privacy/requests', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  processSubjectRequest: (id: string, action: 'complete' | 'reject', resolutionSummary?: string) =>
    enterpriseFetch<{ request: Record<string, unknown>; portabilityBundle?: Record<string, unknown> }>(
      `/api/v1/enterprise/privacy/requests/${encodeURIComponent(id)}/process`,
      {
        method: 'POST',
        body: JSON.stringify({ action, resolutionSummary }),
      }
    ),

  reportPrivacyBreach: (payload: {
    titleEn: string;
    titleAr: string;
    severity: 'low' | 'medium' | 'high' | 'critical';
    affectedRecordsEstimate: number;
    authorityNotificationRequired: boolean;
  }) =>
    enterpriseFetch<{ incident: Record<string, unknown> }>('/api/v1/enterprise/privacy/breaches', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};
