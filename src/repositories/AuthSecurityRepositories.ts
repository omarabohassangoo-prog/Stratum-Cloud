import crypto from 'node:crypto';
import { DatabaseRepository, type DatabaseEngine } from '../core/database/index.ts';

function repoDeps(engine: DatabaseEngine) {
  return {
    conn: engine.connection,
    qb: engine.queryBuilder,
    tx: engine.tx,
    validator: engine.validator,
    perf: engine.perf,
    cacheTtlMs: engine.configuration.config.readCacheTtlMs,
  };
}

/**
 * Manages hashed authentication security artifacts: login attempts, security events,
 * password reset tokens, email/phone verification tokens, and MFA configuration.
 * Never persists plaintext tokens or secrets.
 */
export class AuthSecurityRepository extends DatabaseRepository<{
  id: string;
  user_id: string | null;
  email: string;
  event_type: string;
  severity: string;
  details_json: string;
  created_at: string;
}> {
  constructor(engine: DatabaseEngine) {
    super({
      ...repoDeps(engine),
      table: 'account_security_events',
      columns: ['id', 'user_id', 'email', 'event_type', 'severity', 'details_json', 'created_at'],
    });
    engine.registerCacheHook(() => this.invalidateCache());
  }

  public recordLoginAttempt(params: { email: string; ip?: string; success: boolean; failureReason?: string }): void {
    const ipHash = crypto.createHash('sha256').update(params.ip || 'local').digest('hex').slice(0, 12);
    this.conn.run(
      `INSERT INTO login_attempts (id, email, ip_hash, success, failure_reason, attempted_at) VALUES (?, ?, ?, ?, ?, ?)`,
      [`la_${crypto.randomBytes(5).toString('hex')}`, params.email.toLowerCase().slice(0, 160), ipHash, params.success ? 1 : 0, (params.failureReason || '').slice(0, 120), new Date().toISOString()],
      'login_attempts',
      'RECORD_ATTEMPT'
    );
  }

  public recordSecurityEvent(params: { userId?: string; email: string; eventType: string; severity?: 'info' | 'warning' | 'critical'; details?: Record<string, unknown> }): void {
    this.create({
      id: `ase_${crypto.randomBytes(5).toString('hex')}`,
      user_id: params.userId ?? null,
      email: params.email.toLowerCase().slice(0, 160),
      event_type: params.eventType,
      severity: params.severity ?? 'info',
      details_json: JSON.stringify(params.details ?? {}),
      created_at: new Date().toISOString(),
    });
  }

  public createPasswordResetToken(userId: string, ttlMinutes = 30): { rawToken: string; expiresAt: string } {
    const rawToken = crypto.randomBytes(24).toString('base64url');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const now = new Date();
    const expiresAt = new Date(now.getTime() + ttlMinutes * 60_000).toISOString();
    this.conn.run(
      `INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)`,
      [`prt_${crypto.randomBytes(5).toString('hex')}`, userId, tokenHash, expiresAt, now.toISOString()],
      'password_reset_tokens',
      'ISSUE_RESET'
    );
    return { rawToken, expiresAt };
  }

  public createEmailVerificationToken(userId: string, email: string, ttlHours = 24): { rawToken: string; expiresAt: string } {
    const rawToken = crypto.randomBytes(24).toString('base64url');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const now = new Date();
    const expiresAt = new Date(now.getTime() + ttlHours * 3600_000).toISOString();
    this.conn.run(
      `INSERT INTO email_verification_tokens (id, user_id, email, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
      [`evt_${crypto.randomBytes(5).toString('hex')}`, userId, email.toLowerCase(), tokenHash, expiresAt, now.toISOString()],
      'email_verification_tokens',
      'ISSUE_EMAIL_VERIFY'
    );
    return { rawToken, expiresAt };
  }
}
