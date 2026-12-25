import crypto from 'node:crypto';
import type { DatabaseEngine } from '../database/index.ts';
import type { ActorContext } from '../environment/types.ts';

export interface CrudResourceConfig {
  resource: string;
  tableName: string;
  primaryKey: string;
  defaultSortColumn: string;
  defaultSortOrder?: 'ASC' | 'DESC';
  tenantScoped?: boolean;
  softDelete?: boolean;
  searchableColumns: string[];
  readableColumns: string[];
  writableColumns: string[];
  protectedColumns: string[];
  requiredOnCreate: string[];
}

export interface EnterprisePaginationMeta {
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
}

export interface CrudListResponse<T = Record<string, unknown>> {
  data: T[];
  pagination: EnterprisePaginationMeta;
}

export const ENTERPRISE_CRUD_RESOURCES: Record<string, CrudResourceConfig> = {
  users: {
    resource: 'users',
    tableName: 'users',
    primaryKey: 'id',
    defaultSortColumn: 'created_at',
    defaultSortOrder: 'DESC',
    tenantScoped: true,
    softDelete: true,
    searchableColumns: ['email', 'name', 'primary_role'],
    readableColumns: ['id', 'tenant_id', 'organization_id', 'email', 'name', 'primary_role', 'email_verified', 'status', 'mfa_enabled', 'last_login_at', 'created_at', 'updated_at'],
    writableColumns: ['name', 'primary_role', 'status'],
    protectedColumns: ['id', 'password_hash', 'password_salt', 'tenant_id', 'created_at'],
    requiredOnCreate: ['email', 'name'],
  },
  tenants: {
    resource: 'tenants',
    tableName: 'tenants',
    primaryKey: 'id',
    defaultSortColumn: 'created_at',
    defaultSortOrder: 'DESC',
    tenantScoped: false,
    softDelete: true,
    searchableColumns: ['slug', 'name', 'name_ar', 'plan'],
    readableColumns: ['id', 'slug', 'name', 'name_ar', 'plan', 'status', 'isolation_mode', 'created_at', 'updated_at'],
    writableColumns: ['name', 'name_ar', 'plan', 'status', 'isolation_mode'],
    protectedColumns: ['id', 'slug', 'created_at'],
    requiredOnCreate: ['slug', 'name'],
  },
  notifications: {
    resource: 'notifications',
    tableName: 'notifications',
    primaryKey: 'id',
    defaultSortColumn: 'created_at',
    defaultSortOrder: 'DESC',
    tenantScoped: true,
    searchableColumns: ['title_en', 'title_ar', 'category', 'source_service'],
    readableColumns: ['id', 'event_id', 'type', 'category', 'severity', 'priority', 'title_en', 'title_ar', 'description_en', 'description_ar', 'source_service', 'read_status', 'delivery_status', 'created_at'],
    writableColumns: ['read_status'],
    protectedColumns: ['id', 'event_id', 'tenant_id', 'created_at'],
    requiredOnCreate: ['title_en', 'category'],
  },
  warnings: {
    resource: 'warnings',
    tableName: 'platform_warnings',
    primaryKey: 'id',
    defaultSortColumn: 'created_at',
    defaultSortOrder: 'DESC',
    tenantScoped: true,
    searchableColumns: ['warning_code', 'category', 'title_en', 'title_ar', 'source_service'],
    readableColumns: ['id', 'warning_code', 'category', 'severity', 'source_service', 'title_en', 'title_ar', 'description_en', 'description_ar', 'affected_resource', 'recommended_action_en', 'recommended_action_ar', 'acknowledged', 'acknowledged_by', 'escalated', 'status', 'created_at'],
    writableColumns: ['status', 'acknowledged', 'escalated'],
    protectedColumns: ['id', 'warning_code', 'tenant_id', 'created_at'],
    requiredOnCreate: ['title_en', 'category', 'severity'],
  },
  gdpr_requests: {
    resource: 'gdpr_requests',
    tableName: 'gdpr_subject_requests',
    primaryKey: 'id',
    defaultSortColumn: 'created_at',
    defaultSortOrder: 'DESC',
    tenantScoped: true,
    searchableColumns: ['subject_email', 'request_type', 'status'],
    readableColumns: ['id', 'tenant_id', 'subject_email', 'request_type', 'status', 'notes', 'resolution_summary', 'handled_by', 'due_at', 'completed_at', 'created_at'],
    writableColumns: ['status', 'resolution_summary', 'notes', 'handled_by'],
    protectedColumns: ['id', 'tenant_id', 'created_at'],
    requiredOnCreate: ['subject_email', 'request_type'],
  },
  report_templates: {
    resource: 'report_templates',
    tableName: 'report_templates',
    primaryKey: 'id',
    defaultSortColumn: 'created_at',
    defaultSortOrder: 'DESC',
    searchableColumns: ['template_key', 'data_source', 'name_en', 'name_ar'],
    readableColumns: ['id', 'template_key', 'data_source', 'name_en', 'name_ar', 'description_en', 'description_ar', 'schedule_cron', 'active', 'created_at', 'updated_at'],
    writableColumns: ['name_en', 'name_ar', 'description_en', 'description_ar', 'schedule_cron', 'active'],
    protectedColumns: ['id', 'template_key', 'created_at'],
    requiredOnCreate: ['template_key', 'data_source', 'name_en'],
  },
  invoice_templates: {
    resource: 'invoice_templates',
    tableName: 'invoice_templates',
    primaryKey: 'id',
    defaultSortColumn: 'updated_at',
    defaultSortOrder: 'DESC',
    searchableColumns: ['template_key', 'name_en', 'name_ar', 'company_name_en'],
    readableColumns: ['id', 'template_key', 'name_en', 'name_ar', 'company_name_en', 'company_name_ar', 'tax_number', 'default_tax_rate', 'primary_color', 'layout_variant', 'include_qr', 'version', 'is_default', 'updated_at'],
    writableColumns: ['name_en', 'name_ar', 'company_name_en', 'company_name_ar', 'tax_number', 'default_tax_rate', 'primary_color', 'layout_variant', 'include_qr', 'footer_notes_en', 'footer_notes_ar', 'is_default'],
    protectedColumns: ['id', 'template_key'],
    requiredOnCreate: ['template_key', 'name_en'],
  },
};

export class CrudEngine {
  private readonly db: DatabaseEngine;

  constructor(db: DatabaseEngine) {
    this.db = db;
  }

  public getResourceConfig(resource: string): CrudResourceConfig {
    const cfg = ENTERPRISE_CRUD_RESOURCES[resource];
    if (!cfg) {
      const err = new Error(`Unsupported CRUD resource "${resource}".`);
      (err as Error & { statusCode?: number }).statusCode = 404;
      throw err;
    }
    return cfg;
  }

  public list(
    resource: string,
    actor: ActorContext,
    query: {
      page?: number;
      pageSize?: number;
      limit?: number;
      offset?: number;
      cursor?: string;
      search?: string;
      sortBy?: string;
      sortOrder?: 'ASC' | 'DESC';
      status?: string;
      tenantId?: string;
    } = {}
  ): CrudListResponse {
    const cfg = this.getResourceConfig(resource);
    const limit = Math.min(100, Math.max(1, Number(query.limit ?? query.pageSize ?? 20)));
    const page = Math.max(1, Number(query.page ?? (query.offset ? Math.floor(Number(query.offset) / limit) + 1 : 1)));
    const offset = query.offset !== undefined ? Math.max(0, Number(query.offset)) : (page - 1) * limit;

    const sortCol = cfg.readableColumns.includes(query.sortBy || '') ? query.sortBy! : cfg.defaultSortColumn;
    const sortDir = query.sortOrder === 'ASC' ? 'ASC' : 'DESC';

    const whereClauses: string[] = [];
    const params: Array<string | number> = [];

    if (cfg.softDelete) {
      whereClauses.push('deleted_at IS NULL');
    }
    if (cfg.tenantScoped && actor.role !== 'super_admin' && query.tenantId) {
      whereClauses.push('tenant_id = ?');
      params.push(query.tenantId);
    } else if (cfg.tenantScoped && query.tenantId) {
      whereClauses.push('tenant_id = ?');
      params.push(query.tenantId);
    }
    if (query.status && cfg.readableColumns.includes('status')) {
      whereClauses.push('status = ?');
      params.push(query.status);
    }
    if (query.cursor && cfg.readableColumns.includes(cfg.defaultSortColumn)) {
      whereClauses.push(`${cfg.defaultSortColumn} ${sortDir === 'DESC' ? '<' : '>'} ?`);
      params.push(query.cursor);
    }
    if (query.search && query.search.trim()) {
      const term = `%${query.search.trim()}%`;
      const likes = cfg.searchableColumns.map((col) => `${col} LIKE ?`);
      if (likes.length > 0) {
        whereClauses.push(`(${likes.join(' OR ')})`);
        for (let i = 0; i < likes.length; i++) params.push(term);
      }
    }

    const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';
    const totalRow = this.db.connection.get<{ c: number }>(
      `SELECT COUNT(*) AS c FROM ${cfg.tableName} ${whereSql}`,
      params,
      cfg.tableName
    );
    const total = Number(totalRow?.c ?? 0);

    const rows = this.db.connection.all<Record<string, unknown>>(
      `SELECT ${cfg.readableColumns.join(', ')} FROM ${cfg.tableName} ${whereSql} ORDER BY ${sortCol} ${sortDir} LIMIT ? OFFSET ?`,
      [...params, limit, offset],
      cfg.tableName
    );

    const totalPages = Math.max(1, Math.ceil(total / limit));
    const currentPage = Math.min(totalPages, page);
    const hasNextPage = offset + rows.length < total;
    const hasPreviousPage = offset > 0;
    const lastRow = rows[rows.length - 1];
    const nextCursor = hasNextPage && lastRow ? String(lastRow[cfg.defaultSortColumn] ?? '') : null;

    return {
      data: rows,
      pagination: {
        limit,
        offset,
        page: currentPage,
        pageSize: limit,
        total,
        totalPages,
        hasNextPage,
        hasPreviousPage,
        nextPage: hasNextPage ? currentPage + 1 : null,
        previousPage: hasPreviousPage ? Math.max(1, currentPage - 1) : null,
        nextCursor,
      },
    };
  }

  public getById(resource: string, id: string): Record<string, unknown> | undefined {
    const cfg = this.getResourceConfig(resource);
    const softFilter = cfg.softDelete ? ' AND deleted_at IS NULL' : '';
    return this.db.connection.get<Record<string, unknown>>(
      `SELECT ${cfg.readableColumns.join(', ')} FROM ${cfg.tableName} WHERE ${cfg.primaryKey} = ?${softFilter}`,
      [id],
      cfg.tableName
    );
  }

  public updateById(resource: string, id: string, payload: Record<string, unknown>, actor: ActorContext): Record<string, unknown> {
    const cfg = this.getResourceConfig(resource);
    const existing = this.getById(resource, id);
    if (!existing) {
      const err = new Error(`${resource} record "${id}" not found.`);
      (err as Error & { statusCode?: number }).statusCode = 404;
      throw err;
    }

    // Strict protected field guard (mass-assignment protection)
    for (const protectedKey of cfg.protectedColumns) {
      if (protectedKey in payload) {
        const err = new Error(`Modification of protected field "${protectedKey}" is forbidden.`);
        (err as Error & { statusCode?: number; code?: string }).statusCode = 400;
        (err as Error & { statusCode?: number; code?: string }).code = 'PROTECTED_FIELD';
        throw err;
      }
    }

    const updates: string[] = [];
    const params: Array<string | number | null> = [];
    for (const col of cfg.writableColumns) {
      if (col in payload && payload[col] !== undefined) {
        updates.push(`${col} = ?`);
        const val = payload[col];
        params.push(typeof val === 'boolean' ? (val ? 1 : 0) : (val as string | number | null));
      }
    }

    if (updates.length === 0) {
      throw new Error('No writable fields supplied for update.');
    }

    if (cfg.readableColumns.includes('updated_at')) {
      updates.push('updated_at = ?');
      params.push(new Date().toISOString());
    }

    params.push(id);
    this.db.connection.run(
      `UPDATE ${cfg.tableName} SET ${updates.join(', ')} WHERE ${cfg.primaryKey} = ?`,
      params,
      cfg.tableName,
      `CRUD_UPDATE:${actor.email}`
    );

    return this.getById(resource, id)!;
  }

  public deleteById(resource: string, id: string, actor: ActorContext): { deleted: boolean; id: string } {
    const cfg = this.getResourceConfig(resource);
    const existing = this.getById(resource, id);
    if (!existing) {
      const err = new Error(`${resource} record "${id}" not found.`);
      (err as Error & { statusCode?: number }).statusCode = 404;
      throw err;
    }
    if (cfg.softDelete) {
      const now = new Date().toISOString();
      this.db.connection.run(
        `UPDATE ${cfg.tableName} SET deleted_at = ?, updated_at = ? WHERE ${cfg.primaryKey} = ?`,
        [now, now, id],
        cfg.tableName,
        `CRUD_SOFT_DELETE:${actor.email}`
      );
    } else {
      this.db.connection.run(
        `DELETE FROM ${cfg.tableName} WHERE ${cfg.primaryKey} = ?`,
        [id],
        cfg.tableName,
        `CRUD_DELETE:${actor.email}`
      );
    }
    return { deleted: true, id };
  }
}
