import crypto from 'node:crypto';
import type express from 'express';
import type { DatabaseBackupRecord, DatabaseEngine } from '../../../core/database/index.ts';
import type { PlatformRepositories } from '../../../repositories/index.ts';
import { ServiceApplication, type ServiceAppOptions, type ServiceAppRequest } from '../ServiceApplication.ts';

function sanitizeBackupRecord(b: DatabaseBackupRecord) {
  return {
    id: b.id,
    fileName: b.fileName,
    sizeBytes: b.sizeBytes,
    checksumSha256: b.checksumSha256,
    schemaVersion: b.schemaVersion,
    integrityVerified: b.integrityVerified,
    triggerType: b.triggerType,
    note: b.note,
    createdBy: b.createdBy,
    createdAt: b.createdAt,
  };
}

/**
 * Independent SQLite Database Management Application (`/api/v1/database/*`)
 * Exposes safe database health, performance, schema inspection, parameterized
 * table exploration, integrity verification, WAL checkpointing, backups, and restore.
 */
export class DatabaseServiceApp extends ServiceApplication {
  private readonly repos: PlatformRepositories;
  private readonly dbEngine: DatabaseEngine;

  constructor(options: ServiceAppOptions, repos: PlatformRepositories) {
    super(options);
    this.repos = repos;
    this.dbEngine = repos.engine;

    this.registerEndpointDoc({ method: 'GET', path: '/engine-health', summary: 'Live SQLite health, WAL mode, schema version, and row counts', summaryAr: 'صحة محرك SQLite وإصدار المخطط وعدد السجلات', authRequired: true, permission: 'service:read' });
    this.registerEndpointDoc({ method: 'GET', path: '/performance', summary: 'Query latency, cache hit rate, slow queries, and prepared statement metrics', summaryAr: 'مؤشرات الأداء وذاكرة القراءة والاستعلامات', authRequired: true, permission: 'service:read' });
    this.registerEndpointDoc({ method: 'GET', path: '/schema', summary: 'Inspect registered SQLite tables, columns, foreign keys, and indexes', summaryAr: 'استعراض الجداول والأعمدة والعلاقات والفهارس', authRequired: true, permission: 'service:read' });
    this.registerEndpointDoc({ method: 'GET', path: '/tables/:table', summary: 'Safe paginated inspection of a whitelisted SQLite table with redacted sensitive columns', summaryAr: 'تصفح آمن ومصفى لجدول قاعدة بيانات', authRequired: true, permission: 'service:read' });
    this.registerEndpointDoc({ method: 'GET', path: '/backups', summary: 'List SQLite backups with SHA-256 checksums', summaryAr: 'عرض النسخ الاحتياطية لقاعدة البيانات وبصمات SHA-256', authRequired: true, permission: 'service:read' });
    this.registerEndpointDoc({ method: 'POST', path: '/backups', summary: 'Create an online SQLite backup with integrity probe', summaryAr: 'إنشاء نسخة احتياطية فورية لقاعدة البيانات مع التحقق', authRequired: true, permission: 'backup:manage', sampleBody: { reason: 'Scheduled admin backup' } });
    this.registerEndpointDoc({ method: 'POST', path: '/backups/:id/verify', summary: 'Verify SHA-256 checksum and SQLite integrity on a backup', summaryAr: 'التحقق من سلامة النسخة الاحتياطية', authRequired: true, permission: 'backup:manage' });
    this.registerEndpointDoc({ method: 'POST', path: '/backups/:id/restore', summary: 'Restore database from a verified backup after creating a safety snapshot', summaryAr: 'استعادة قاعدة البيانات من نسخة موثقة بعد حفظ نسخة أمان', authRequired: true, permission: 'backup:manage' });
    this.registerEndpointDoc({ method: 'POST', path: '/integrity-check', summary: 'Execute PRAGMA integrity_check and foreign_key_check', summaryAr: 'فحص سلامة قاعدة البيانات والمفاتيح الأجنبية', authRequired: true, permission: 'backup:manage' });
    this.registerEndpointDoc({ method: 'POST', path: '/checkpoint', summary: 'Flush and truncate SQLite WAL journal safely', summaryAr: 'تفريغ سجل WAL بأمان', authRequired: true, permission: 'backup:manage' });
    this.registerEndpointDoc({ method: 'GET', path: '/recovery-logs', summary: 'List backup verification and restore recovery history', summaryAr: 'سجل عمليات الاستعادة والتحقق من النسخ', authRequired: true, permission: 'service:read' });
  }

  protected override mountDomainRoutes(router: express.Router): void {
    router.get('/engine-health', (req: ServiceAppRequest, res) => {
      try {
        this.ems.accessControl.assertPermission(req.actor!, 'service:read');
        const deep = req.query.deep === 'true';
        const report = this.dbEngine.getHealth(deep);
        res.json(report);
      } catch (err) {
        this.sendError(res, err);
      }
    });

    router.get('/performance', (req: ServiceAppRequest, res) => {
      try {
        this.ems.accessControl.assertPermission(req.actor!, 'service:read');
        res.json(this.dbEngine.getPerformance());
      } catch (err) {
        this.sendError(res, err);
      }
    });

    router.get('/schema', (req: ServiceAppRequest, res) => {
      try {
        this.ems.accessControl.assertPermission(req.actor!, 'service:read');
        const tables = this.dbEngine.schemaRegistry.getAllTables();
        res.json({
          driver: 'sqlite',
          schemaVersion: this.dbEngine.versionManager.getCurrentVersion(),
          tableCount: tables.length,
          tables,
        });
      } catch (err) {
        this.sendError(res, err);
      }
    });

    router.get('/tables/:table', (req: ServiceAppRequest, res) => {
      try {
        this.ems.accessControl.assertPermission(req.actor!, 'service:read');
        const table = String(req.params.table).trim();
        const page = Math.max(1, Number(req.query.page ?? 1));
        const limit = Math.max(1, Math.min(100, Number(req.query.pageSize ?? req.query.limit ?? 20)));
        const offset = (page - 1) * limit;
        const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 120) : undefined;
        const sortOrder = req.query.orderDir === 'ASC' || req.query.sortOrder === 'ASC' ? 'ASC' : 'DESC';

        const meta = this.dbEngine.schemaRegistry.getTableMeta(table);
        if (!meta) {
          res.status(404).json({ error: `Table "${table}" not found.` });
          return;
        }
        const data = this.dbEngine.inspectTable(table, { limit, offset, search, sortOrder });
        res.json({
          table: meta.name,
          primaryKey: meta.primaryKey,
          columns: meta.columns,
          redactedColumns: meta.sensitiveColumns,
          page,
          pageSize: limit,
          ...data,
        });
      } catch (err) {
        this.sendError(res, err);
      }
    });

    router.get('/backups', (req: ServiceAppRequest, res) => {
      try {
        this.ems.accessControl.assertPermission(req.actor!, 'service:read');
        const backups = this.dbEngine.backupManager.listBackups().map(sanitizeBackupRecord);
        res.json({ backups });
      } catch (err) {
        this.sendError(res, err);
      }
    });

    router.post('/backups', async (req: ServiceAppRequest, res) => {
      try {
        this.ems.accessControl.assertPermission(req.actor!, 'backup:manage');
        const note = String(req.body?.reason ?? req.body?.note ?? 'Manual database backup').trim().slice(0, 200);
        const backup = await this.dbEngine.backupManager.createBackup({
          triggerType: 'manual',
          createdBy: req.actor!.email,
          note,
        });
        this.repos.auditLogs.append({
          actorId: req.actor!.id,
          actorEmail: req.actor!.email,
          actorRole: req.actor!.role,
          area: 'database',
          action: 'CREATE_DB_BACKUP',
          targetType: 'backup',
          targetId: backup.id,
          summary: `Created SQLite backup v${backup.schemaVersion} (${backup.sizeBytes} bytes)`,
        });
        await this.eventBus.publish({
          topic: 'database.backup.created',
          sourceServiceId: this.id,
          correlationId: req.correlationId,
          payload: { backupId: backup.id, schemaVersion: backup.schemaVersion, integrityVerified: backup.integrityVerified },
        });
        res.status(201).json({ backup: sanitizeBackupRecord(backup) });
      } catch (err) {
        this.sendError(res, err);
      }
    });

    router.post('/backups/:id/verify', (req: ServiceAppRequest, res) => {
      try {
        this.ems.accessControl.assertPermission(req.actor!, 'backup:manage');
        const id = String(req.params.id).trim();
        const result = this.dbEngine.backupManager.verifyBackupById(id);
        this.repos.auditLogs.append({
          actorId: req.actor!.id,
          actorEmail: req.actor!.email,
          actorRole: req.actor!.role,
          area: 'database',
          action: 'VERIFY_DB_BACKUP',
          targetType: 'backup',
          targetId: id,
          summary: `Verification valid=${result.valid}`,
        });
        res.json({
          valid: result.valid,
          record: result.record ? sanitizeBackupRecord(result.record) : undefined,
        });
      } catch (err) {
        this.sendError(res, err);
      }
    });

    router.post('/backups/:id/restore', async (req: ServiceAppRequest, res) => {
      try {
        this.ems.accessControl.assertPermission(req.actor!, 'backup:manage');
        if (req.actor!.role !== 'super_admin' && req.actor!.role !== 'admin') {
          const err = new Error('Database restore requires administrator privileges.');
          (err as Error & { statusCode?: number }).statusCode = 403;
          throw err;
        }
        const id = String(req.params.id).trim();
        const outcome = await this.dbEngine.restoreManager.restoreBackup(id, req.actor!.email);
        this.dbEngine.invalidateAllCaches();
        this.repos.auditLogs.append({
          actorId: req.actor!.id,
          actorEmail: req.actor!.email,
          actorRole: req.actor!.role,
          area: 'database',
          action: 'RESTORE_DB_BACKUP',
          targetType: 'backup',
          targetId: id,
          summary: `Restored SQLite DB from ${id} (pre-restore snapshot: ${outcome.preRestoreBackupId})`,
        });
        await this.eventBus.publish({
          topic: 'database.backup.restored',
          sourceServiceId: this.id,
          correlationId: req.correlationId,
          payload: { restoredFromId: id, preRestoreBackupId: outcome.preRestoreBackupId, integrityOk: outcome.integrityOk },
        });
        res.json(outcome);
      } catch (err) {
        this.sendError(res, err);
      }
    });

    router.post('/integrity-check', (req: ServiceAppRequest, res) => {
      try {
        this.ems.accessControl.assertPermission(req.actor!, 'backup:manage');
        const report = this.dbEngine.integrityChecker.runFullCheck();
        res.json(report);
      } catch (err) {
        this.sendError(res, err);
      }
    });

    router.post('/checkpoint', (req: ServiceAppRequest, res) => {
      try {
        this.ems.accessControl.assertPermission(req.actor!, 'backup:manage');
        this.dbEngine.checkpointWal();
        res.json({ checkpointed: true, timestamp: new Date().toISOString() });
      } catch (err) {
        this.sendError(res, err);
      }
    });

    router.get('/recovery-logs', (req: ServiceAppRequest, res) => {
      try {
        this.ems.accessControl.assertPermission(req.actor!, 'service:read');
        const logs = this.dbEngine.connection.all<{
          id: string;
          operation: string;
          backup_file: string;
          checksum: string;
          status: string;
          actor_email: string;
          details: string;
          created_at: string;
        }>(
          'SELECT id, operation, backup_file, checksum, status, actor_email, details, created_at FROM database_recovery_logs ORDER BY created_at DESC LIMIT 50',
          [],
          'database_recovery_logs'
        );
        res.json({ logs });
      } catch (err) {
        this.sendError(res, err);
      }
    });
  }
}

/**
 * Independent Database Migrations Application (`/api/v1/database-migrations/*`)
 */
export class DatabaseMigrationsServiceApp extends ServiceApplication {
  private readonly repos: PlatformRepositories;

  constructor(options: ServiceAppOptions, repos: PlatformRepositories) {
    super(options);
    this.repos = repos;
    this.registerEndpointDoc({ method: 'GET', path: '/status', summary: 'Inspect schema version and applied SQLite migrations', summaryAr: 'عرض إصدار قاعدة البيانات والترحيلات المطبقة', authRequired: true, permission: 'service:read' });
    this.registerEndpointDoc({ method: 'POST', path: '/run', summary: 'Run any pending idempotent schema migrations', summaryAr: 'تشغيل الترحيلات المعلقة', authRequired: true, permission: 'backup:manage' });
  }

  protected override mountDomainRoutes(router: express.Router): void {
    router.get('/status', (req: ServiceAppRequest, res) => {
      try {
        this.ems.accessControl.assertPermission(req.actor!, 'service:read');
        const status = this.repos.engine.migrationManager.getStatus();
        res.json(status);
      } catch (err) {
        this.sendError(res, err);
      }
    });

    router.post('/run', (req: ServiceAppRequest, res) => {
      try {
        this.ems.accessControl.assertPermission(req.actor!, 'backup:manage');
        const outcome = this.repos.engine.migrationManager.runPendingMigrations();
        res.json(outcome);
      } catch (err) {
        this.sendError(res, err);
      }
    });
  }
}

/**
 * Independent Tenants & Organizations Management Application (`/api/v1/tenants/*`)
 */
export class TenantsServiceApp extends ServiceApplication {
  private readonly repos: PlatformRepositories;

  constructor(options: ServiceAppOptions, repos: PlatformRepositories) {
    super(options);
    this.repos = repos;
    this.registerEndpointDoc({ method: 'GET', path: '/list', summary: 'List tenants and organizations stored in SQLite', summaryAr: 'عرض المستأجرين والمنظمات المسجلة', authRequired: true, permission: 'service:read' });
    this.registerEndpointDoc({ method: 'POST', path: '/create', summary: 'Create a new tenant and default organization', summaryAr: 'إنشاء مستأجر ومنظمة جديدة', authRequired: true, permission: 'env:write', sampleBody: { slug: 'acme', name: 'Acme Corp', nameAr: 'شركة أكمي', plan: 'enterprise' } });
    this.registerEndpointDoc({ method: 'PATCH', path: '/:id', summary: 'Update tenant status or plan', summaryAr: 'تحديث خطة أو حالة المستأجر', authRequired: true, permission: 'env:write' });
    this.registerEndpointDoc({ method: 'DELETE', path: '/:id', summary: 'Soft-delete a tenant record', summaryAr: 'حذف مستأجر بأمان (حذف ناعم)', authRequired: true, permission: 'service:unregister' });
  }

  protected override mountDomainRoutes(router: express.Router): void {
    router.get('/list', (req: ServiceAppRequest, res) => {
      try {
        this.ems.accessControl.assertPermission(req.actor!, 'service:read');
        const tenants = this.repos.tenants.findAll({ limit: 100, sortBy: 'created_at', sortOrder: 'ASC' }).items;
        const organizations = this.repos.organizations.findAll({ limit: 200, sortBy: 'created_at', sortOrder: 'ASC' }).items;
        res.json({ tenants, organizations });
      } catch (err) {
        this.sendError(res, err);
      }
    });

    router.post('/create', async (req: ServiceAppRequest, res) => {
      try {
        this.ems.accessControl.assertPermission(req.actor!, 'env:write');
        const slug = String(req.body?.slug ?? '').trim().toLowerCase().replace(/[^a-z0-9-]/g, '-');
        const name = String(req.body?.name ?? '').trim();
        const nameAr = String(req.body?.nameAr ?? name).trim();
        const plan = String(req.body?.plan ?? 'standard').trim();
        if (!slug || slug.length < 2 || !name) {
          res.status(422).json({ error: 'Valid tenant slug and name are required.' });
          return;
        }
        if (this.repos.tenants.findBySlug(slug)) {
          res.status(409).json({ error: `Tenant slug "${slug}" already exists.` });
          return;
        }

        const now = new Date().toISOString();
        const tenantId = `ten_${crypto.randomBytes(5).toString('hex')}`;
        const orgId = `org_${crypto.randomBytes(5).toString('hex')}`;

        const created = this.repos.engine.runInTransaction(() => {
          const tenant = this.repos.tenants.create({
            id: tenantId,
            slug,
            name: name.slice(0, 120),
            name_ar: nameAr.slice(0, 120),
            plan: plan.slice(0, 40),
            status: 'active',
            isolation_mode: 'row_scoped',
            created_at: now,
            updated_at: now,
            deleted_at: null,
          });
          this.repos.organizations.create({
            id: orgId,
            tenant_id: tenantId,
            slug: `${slug}-main`,
            name: name.slice(0, 120),
            name_ar: nameAr.slice(0, 120),
            domain: `${slug}.stratum.local`,
            status: 'active',
            created_at: now,
            updated_at: now,
            deleted_at: null,
          });
          this.repos.billing.ensureTenantSubscription(tenantId, plan);
          this.repos.auditLogs.append({
            actorId: req.actor!.id,
            actorEmail: req.actor!.email,
            actorRole: req.actor!.role,
            area: 'tenants',
            action: 'CREATE_TENANT',
            targetType: 'tenant',
            targetId: tenantId,
            summary: `Provisioned tenant ${slug} (${plan})`,
          });
          return tenant;
        });

        await this.eventBus.publish({
          topic: 'tenants.created',
          sourceServiceId: this.id,
          correlationId: req.correlationId,
          payload: { tenantId: created.id, slug: created.slug },
        });
        res.status(201).json({ tenant: created });
      } catch (err) {
        this.sendError(res, err);
      }
    });

    router.patch('/:id', (req: ServiceAppRequest, res) => {
      try {
        this.ems.accessControl.assertPermission(req.actor!, 'env:write');
        const id = String(req.params.id).trim();
        const existing = this.repos.tenants.findById(id);
        if (!existing) {
          res.status(404).json({ error: `Tenant "${id}" not found.` });
          return;
        }
        const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
        if (typeof req.body?.name === 'string' && req.body.name.trim()) patch.name = req.body.name.trim().slice(0, 120);
        if (typeof req.body?.nameAr === 'string' && req.body.nameAr.trim()) patch.name_ar = req.body.nameAr.trim().slice(0, 120);
        if (typeof req.body?.plan === 'string' && req.body.plan.trim()) patch.plan = req.body.plan.trim().slice(0, 40);
        if (['active', 'suspended', 'archived'].includes(String(req.body?.status))) {
          patch.status = req.body.status;
        }
        const updated = this.repos.tenants.update(id, patch);
        this.repos.auditLogs.append({
          actorId: req.actor!.id,
          actorEmail: req.actor!.email,
          actorRole: req.actor!.role,
          area: 'tenants',
          action: 'UPDATE_TENANT',
          targetType: 'tenant',
          targetId: id,
          summary: `Updated tenant ${existing.slug}`,
        });
        res.json({ tenant: updated });
      } catch (err) {
        this.sendError(res, err);
      }
    });

    router.delete('/:id', (req: ServiceAppRequest, res) => {
      try {
        this.ems.accessControl.assertPermission(req.actor!, 'service:unregister');
        const id = String(req.params.id).trim();
        if (id === 'default') {
          res.status(400).json({ error: 'The default platform tenant cannot be deleted.' });
          return;
        }
        const deleted = this.repos.tenants.delete(id);
        if (!deleted) {
          res.status(404).json({ error: `Tenant "${id}" not found.` });
          return;
        }
        this.repos.auditLogs.append({
          actorId: req.actor!.id,
          actorEmail: req.actor!.email,
          actorRole: req.actor!.role,
          area: 'tenants',
          action: 'DELETE_TENANT',
          targetType: 'tenant',
          targetId: id,
          summary: `Soft-deleted tenant ${id}`,
        });
        res.json({ deleted: true, id });
      } catch (err) {
        this.sendError(res, err);
      }
    });
  }
}

/**
 * Independent Subscriptions & Billing Data Application (`/api/v1/subscriptions-billing/*`)
 */
export class BillingServiceApp extends ServiceApplication {
  private readonly repos: PlatformRepositories;

  constructor(options: ServiceAppOptions, repos: PlatformRepositories) {
    super(options);
    this.repos = repos;
    this.registerEndpointDoc({ method: 'GET', path: '/subscriptions', summary: 'List tenant subscriptions stored in SQLite', summaryAr: 'عرض اشتراكات المستأجرين', authRequired: true, permission: 'service:read' });
    this.registerEndpointDoc({ method: 'GET', path: '/invoices', summary: 'List invoices for a tenant', summaryAr: 'عرض الفواتير المسجلة', authRequired: true, permission: 'service:read' });
  }

  protected override mountDomainRoutes(router: express.Router): void {
    router.get('/subscriptions', (req: ServiceAppRequest, res) => {
      try {
        this.ems.accessControl.assertPermission(req.actor!, 'service:read');
        const subscriptions = this.repos.billing.findAll({ limit: 100 }).items;
        res.json({ subscriptions });
      } catch (err) {
        this.sendError(res, err);
      }
    });

    router.get('/invoices', (req: ServiceAppRequest, res) => {
      try {
        this.ems.accessControl.assertPermission(req.actor!, 'service:read');
        const tenantId = typeof req.query.tenantId === 'string' ? req.query.tenantId : 'default';
        const invoices = this.repos.billing.listInvoicesForTenant(tenantId);
        res.json({ tenantId, invoices });
      } catch (err) {
        this.sendError(res, err);
      }
    });
  }
}

/**
 * Independent Authorization & RBAC Application (`/api/v1/rbac/*`)
 */
export class AuthorizationRbacServiceApp extends ServiceApplication {
  private readonly repos: PlatformRepositories;

  constructor(options: ServiceAppOptions, repos: PlatformRepositories) {
    super(options);
    this.repos = repos;
    this.registerEndpointDoc({ method: 'GET', path: '/roles', summary: 'List SQLite RBAC roles and mapped permissions', summaryAr: 'عرض الأدوار والصلاحيات من قاعدة البيانات', authRequired: true, permission: 'service:read' });
    this.registerEndpointDoc({ method: 'GET', path: '/permissions', summary: 'List granular platform permissions', summaryAr: 'عرض الصلاحيات التفصيلية للمنصة', authRequired: true, permission: 'service:read' });
  }

  protected override mountDomainRoutes(router: express.Router): void {
    router.get('/roles', (req: ServiceAppRequest, res) => {
      try {
        this.ems.accessControl.assertPermission(req.actor!, 'service:read');
        const roles = this.repos.roles.findAll({ limit: 50, sortBy: 'hierarchy_level', sortOrder: 'DESC' }).items.map((r) => ({
          ...r,
          permissions: this.repos.roles.getPermissionsForRole(r.id),
        }));
        res.json({ roles });
      } catch (err) {
        this.sendError(res, err);
      }
    });

    router.get('/permissions', (req: ServiceAppRequest, res) => {
      try {
        this.ems.accessControl.assertPermission(req.actor!, 'service:read');
        const permissions = this.repos.permissions.findAll({ limit: 200, sortBy: 'domain', sortOrder: 'ASC' }).items;
        res.json({ permissions });
      } catch (err) {
        this.sendError(res, err);
      }
    });
  }
}
