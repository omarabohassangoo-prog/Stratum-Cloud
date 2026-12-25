import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { AccessRole, ActorContext } from '../../core/environment/types.ts';
import { DatabaseEngine } from '../../core/database/index.ts';
import { createRepositories, type PlatformRepositories } from '../../repositories/index.ts';

export interface PublicAccountRecord {
  id: string;
  email: string;
  name: string;
  role: AccessRole;
  createdAt: string;
}

interface LegacyStoredAccount extends PublicAccountRecord {
  salt: string;
  hash: string;
}

interface LegacyAuthStoreState {
  claimed: boolean;
  accounts: LegacyStoredAccount[];
}

export interface SessionTokenPayload {
  jti?: string;
  sub: string;
  email: string;
  name: string;
  role: AccessRole;
  iat: number;
  exp: number;
}

const VALID_ROLES = new Set<AccessRole>([
  'super_admin',
  'admin',
  'manager',
  'developer',
  'accountant',
  'support',
  'operator',
  'auditor',
  'viewer',
  'user',
]);

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function generateBase32Secret(bytesLen = 20): string {
  const bytes = crypto.randomBytes(bytesLen);
  let bits = 0;
  let value = 0;
  let output = '';
  for (const b of bytes) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function decodeBase32(secret: string): Buffer {
  const clean = secret.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function generateTotpCode(secret: string, counterOffset = 0): string {
  const key = decodeBase32(secret);
  const step = Math.floor(Date.now() / 1000 / 30) + counterOffset;
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(step));
  const hmac = crypto.createHmac('sha1', key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    (((hmac[offset] & 0x7f) << 24) |
      ((hmac[offset + 1] & 0xff) << 16) |
      ((hmac[offset + 2] & 0xff) << 8) |
      (hmac[offset + 3] & 0xff)) %
    1_000_000;
  return String(code).padStart(6, '0');
}

function verifyTotpCode(secret: string, code: string): boolean {
  const clean = code.replace(/\s+/g, '');
  if (!/^\d{6}$/.test(clean)) return false;
  for (const offset of [-1, 0, 1]) {
    const expected = generateTotpCode(secret, offset);
    if (crypto.timingSafeEqual(Buffer.from(clean, 'utf8'), Buffer.from(expected, 'utf8'))) {
      return true;
    }
  }
  return false;
}

export function sanitizeRedirectPath(requested?: string | null, fallback = '/admin'): string {
  if (!requested) return fallback;
  const trimmed = requested.trim();
  // Prevent open redirects (must start with single '/' and never '//' or contain scheme)
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || /^[a-zA-Z]+:/.test(trimmed)) {
    return fallback;
  }
  return trimmed;
}

/**
 * Server-side authentication store backed by the SQLite Database Engine.
 * Uses `scrypt` password hashing, timing-safe comparisons, `EMS_ADMIN_PASSCODE`
 * override support, persistent hashed session revocation, lockout enforcement,
 * TOTP MFA, privacy-conscious device registry, configurable dashboard redirects,
 * and HMAC-SHA256 tokens held strictly in client memory or HttpOnly cookies.
 */
export class EmsAuthStore {
  private readonly legacyStorePath: string;
  private readonly signingKey: Buffer;
  private readonly repos: PlatformRepositories;
  private readonly ownsEngine: boolean;
  private readonly sessionLastActivity = new Map<string, number>();
  private readonly failedAttempts = new Map<string, { count: number; lockedUntil: number }>();
  private readonly idleTimeoutMs = 2 * 3600 * 1000; // 2 hours idle timeout
  private readonly absoluteTimeoutSec = 8 * 3600; // 8 hours absolute timeout

  constructor(dataDir: string, signingKeySecret?: string, repos?: PlatformRepositories) {
    fs.mkdirSync(dataDir, { recursive: true });
    this.legacyStorePath = path.resolve(dataDir, 'admin.json');
    this.signingKey =
      signingKeySecret && signingKeySecret.trim().length >= 16
        ? crypto.createHash('sha256').update(signingKeySecret.trim()).digest()
        : crypto.randomBytes(32);

    if (repos) {
      this.repos = repos;
      this.ownsEngine = false;
    } else {
      const engine = new DatabaseEngine({ dataDir, dbFileName: 'auth.db' });
      engine.initialize();
      this.repos = createRepositories(engine);
      this.ownsEngine = true;
    }

    this.migrateLegacyJsonIfNeeded();
  }

  public close(): void {
    if (this.ownsEngine) {
      this.repos.engine.close();
    }
  }

  public isEnvPasscodeConfigured(): boolean {
    return Boolean(process.env.EMS_ADMIN_PASSCODE && process.env.EMS_ADMIN_PASSCODE.trim().length >= 4);
  }

  public isSetupRequired(): boolean {
    if (this.isEnvPasscodeConfigured()) return false;
    const row = this.repos.engine.connection.get<{ c: number }>(
      "SELECT COUNT(*) AS c FROM users WHERE id != 'env_super_admin' AND deleted_at IS NULL",
      [],
      'users'
    );
    return Number(row?.c ?? 0) === 0;
  }

  /**
   * One-time atomic first-run administrator setup. Locks itself once claimed
   * or whenever `EMS_ADMIN_PASSCODE` is set in the environment.
   */
  public claimInitialAdmin(email: string, name: string, password: string): { actor: ActorContext; token: string } {
    if (!this.isSetupRequired()) {
      const err = new Error('Initial administrator setup is already locked.');
      (err as Error & { statusCode?: number }).statusCode = 409;
      throw err;
    }

    const cleanEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      throw new Error('Please provide a valid email address.');
    }
    if (password.length < 8) {
      throw new Error('Administrator password must be at least 8 characters long.');
    }

    const { salt, hash } = this.hashPassword(password);
    const now = new Date().toISOString();
    const userId = `usr_${crypto.randomBytes(6).toString('hex')}`;
    const cleanName = (name || 'System Administrator').trim().slice(0, 80);

    this.repos.engine.runInTransaction(() => {
      this.repos.users.create({
        id: userId,
        tenant_id: 'default',
        organization_id: 'org_stratum',
        email: cleanEmail,
        name: cleanName,
        primary_role: 'super_admin',
        password_salt: salt,
        password_hash: hash,
        email_verified: 1,
        phone_verified: 0,
        status: 'active',
        mfa_enabled: 0,
        last_login_at: now,
        created_at: now,
        updated_at: now,
        deleted_at: null,
      });
      this.repos.users.assignRole(userId, 'super_admin', 'default', 'initial_setup');
      this.repos.authSecurity.recordSecurityEvent({
        userId,
        email: cleanEmail,
        eventType: 'INITIAL_ADMIN_CLAIMED',
        severity: 'info',
        details: { role: 'super_admin' },
      });
    });

    const actor: ActorContext = { id: userId, email: cleanEmail, name: cleanName, role: 'super_admin' };
    return { actor, token: this.issueToken(actor) };
  }

  /**
   * Authenticates using `process.env.EMS_ADMIN_PASSCODE` (override) or a SQLite `scrypt` account.
   * Enforces failed-attempt lockout and optional TOTP MFA verification.
   */
  public authenticate(
    email: string,
    password: string,
    clientIp?: string,
    mfaCode?: string
  ): { actor: ActorContext; token: string; redirectPath: string; mfaRequired?: boolean } | null {
    const envPass = process.env.EMS_ADMIN_PASSCODE?.trim();
    const cleanEmail = (email || 'admin@platform.local').trim().toLowerCase();

    const lockEntry = this.failedAttempts.get(cleanEmail);
    if (lockEntry && lockEntry.lockedUntil > Date.now()) {
      const err = new Error('Account temporarily locked due to repeated failed sign-in attempts.');
      (err as Error & { statusCode?: number; code?: string }).statusCode = 423;
      (err as Error & { statusCode?: number; code?: string }).code = 'ACCOUNT_LOCKED';
      throw err;
    }

    if (envPass && envPass.length >= 4) {
      const a = Buffer.from(password, 'utf8');
      const b = Buffer.from(envPass, 'utf8');
      if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
        this.failedAttempts.delete(cleanEmail);
        this.ensureEnvOverrideUser(cleanEmail || 'admin@platform.local');
        const actor: ActorContext = {
          id: 'env_super_admin',
          email: cleanEmail || 'admin@platform.local',
          name: 'Platform Administrator',
          role: 'super_admin',
        };
        this.repos.authSecurity.recordLoginAttempt({ email: actor.email, ip: clientIp, success: true });
        return {
          actor,
          token: this.issueToken(actor),
          redirectPath: this.resolveDashboardRoute(actor.role),
        };
      }
      this.recordFailedAttempt(cleanEmail, clientIp, 'invalid_env_passcode');
      return null;
    }

    const account = this.repos.users.findByEmail(cleanEmail);
    if (!account || account.status !== 'active') {
      this.recordFailedAttempt(cleanEmail, clientIp, account ? 'account_inactive' : 'account_not_found');
      return null;
    }

    if (!this.verifyPassword(password, account.password_salt, account.password_hash)) {
      this.recordFailedAttempt(cleanEmail, clientIp, 'invalid_password');
      return null;
    }

    if (account.mfa_enabled) {
      if (!mfaCode || !this.verifyMfaChallenge(account.id, mfaCode)) {
        const err = new Error('Two-factor authentication code is required or invalid.');
        (err as Error & { statusCode?: number; code?: string }).statusCode = 403;
        (err as Error & { statusCode?: number; code?: string }).code = 'MFA_REQUIRED';
        throw err;
      }
    }

    this.failedAttempts.delete(cleanEmail);
    const now = new Date().toISOString();
    this.repos.users.update(account.id, { last_login_at: now, updated_at: now });
    this.repos.authSecurity.recordLoginAttempt({ email: cleanEmail, ip: clientIp, success: true });

    const role = VALID_ROLES.has(account.primary_role as AccessRole) ? (account.primary_role as AccessRole) : 'viewer';
    const actor: ActorContext = {
      id: account.id,
      email: account.email,
      name: account.name,
      role,
    };
    return {
      actor,
      token: this.issueToken(actor),
      redirectPath: this.resolveDashboardRoute(role),
    };
  }

  private recordFailedAttempt(email: string, ip: string | undefined, reason: string): void {
    this.repos.authSecurity.recordLoginAttempt({ email, ip, success: false, failureReason: reason });
    const prev = this.failedAttempts.get(email) ?? { count: 0, lockedUntil: 0 };
    const nextCount = prev.count + 1;
    this.failedAttempts.set(email, {
      count: nextCount,
      lockedUntil: nextCount >= 5 ? Date.now() + 5 * 60 * 1000 : 0,
    });
  }

  /**
   * Allows a super_admin (or self-registration portal as `viewer`/`user`) to provision a scoped account.
   */
  public createUser(params: { email: string; name: string; role: AccessRole; password: string }): PublicAccountRecord {
    if (!VALID_ROLES.has(params.role)) {
      throw new Error(`Invalid role: ${params.role}`);
    }
    const cleanEmail = params.email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      throw new Error('Invalid email address.');
    }
    if (params.password.length < 8) {
      throw new Error('Password must be at least 8 characters long.');
    }
    if (this.repos.users.findByEmail(cleanEmail)) {
      throw new Error('An account with this email already exists.');
    }

    const { salt, hash } = this.hashPassword(params.password);
    const now = new Date().toISOString();
    const userId = `usr_${crypto.randomBytes(6).toString('hex')}`;
    const cleanName = params.name.trim().slice(0, 80) || cleanEmail;

    this.repos.engine.runInTransaction(() => {
      this.repos.users.create({
        id: userId,
        tenant_id: 'default',
        organization_id: 'org_stratum',
        email: cleanEmail,
        name: cleanName,
        primary_role: params.role,
        password_salt: salt,
        password_hash: hash,
        email_verified: 0,
        phone_verified: 0,
        status: 'active',
        mfa_enabled: 0,
        last_login_at: null,
        created_at: now,
        updated_at: now,
        deleted_at: null,
      });
      this.repos.users.assignRole(userId, params.role, 'default', 'admin');
      this.repos.authSecurity.recordSecurityEvent({
        userId,
        email: cleanEmail,
        eventType: 'USER_CREATED',
        severity: 'info',
        details: { role: params.role },
      });
    });

    return {
      id: userId,
      email: cleanEmail,
      name: cleanName,
      role: params.role,
      createdAt: now,
    };
  }

  public listUsers(): PublicAccountRecord[] {
    return this.repos.users
      .listSafeUsers()
      .filter((u) => u.id !== 'env_super_admin')
      .map((u) => ({
        id: u.id,
        email: u.email,
        name: u.name,
        role: (VALID_ROLES.has(u.primary_role as AccessRole) ? u.primary_role : 'viewer') as AccessRole,
        createdAt: u.created_at,
      }));
  }

  public requestPasswordReset(email: string): { queued: boolean } {
    const cleanEmail = email.trim().toLowerCase();
    const user = this.repos.users.findByEmail(cleanEmail);
    if (!user) return { queued: false };
    this.repos.authSecurity.createPasswordResetToken(user.id, 30);
    this.repos.authSecurity.recordSecurityEvent({
      userId: user.id,
      email: cleanEmail,
      eventType: 'PASSWORD_RESET_REQUESTED',
      severity: 'info',
    });
    return { queued: true };
  }

  /**
   * Issues a signed HMAC-SHA256 Bearer token valid for 8 hours and records
   * only its SHA-256 hash inside the SQLite `sessions` table.
   */
  public issueToken(actor: ActorContext): string {
    const nowSec = Math.floor(Date.now() / 1000);
    const ttlSeconds = this.absoluteTimeoutSec;
    const jti = crypto.randomBytes(8).toString('hex');
    const payload: SessionTokenPayload = {
      jti,
      sub: actor.id,
      email: actor.email,
      name: actor.name ?? actor.email,
      role: actor.role,
      iat: nowSec,
      exp: nowSec + ttlSeconds,
    };
    const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const sig = crypto.createHmac('sha256', this.signingKey).update(encoded).digest('base64url');
    const token = `${encoded}.${sig}`;
    this.sessionLastActivity.set(jti, Date.now());

    try {
      const userExists = this.repos.users.findById(actor.id);
      if (userExists) {
        this.repos.sessions.recordSession({
          userId: actor.id,
          tenantId: 'default',
          rawToken: token,
          ttlSeconds,
        });
      }
    } catch {
      // Do not fail token issuance if synthetic test actor lacks row
    }
    return token;
  }

  public rotateSession(oldToken: string, actor: ActorContext): string {
    this.revokeToken(oldToken);
    return this.issueToken(actor);
  }

  /**
   * Verifies a Bearer token signature, expiration, idle timeout, and SQLite revocation state.
   */
  public verifyToken(token: string): ActorContext | null {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [encoded, sig] = parts;
    const expected = crypto.createHmac('sha256', this.signingKey).update(encoded).digest('base64url');
    const a = Buffer.from(sig, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

    try {
      const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionTokenPayload;
      if (typeof payload.exp !== 'number' || payload.exp < Math.floor(Date.now() / 1000)) {
        return null;
      }
      if (!VALID_ROLES.has(payload.role)) return null;
      if (this.repos.sessions.isTokenRevoked(token)) {
        return null;
      }
      if (payload.jti) {
        const lastActive = this.sessionLastActivity.get(payload.jti);
        if (lastActive && Date.now() - lastActive > this.idleTimeoutMs) {
          this.revokeToken(token);
          return null;
        }
        this.sessionLastActivity.set(payload.jti, Date.now());
      }
      return {
        id: payload.sub,
        email: payload.email,
        name: payload.name,
        role: payload.role,
      };
    } catch {
      return null;
    }
  }

  public revokeToken(token: string): boolean {
    if (!token) return false;
    return this.repos.sessions.revokeByToken(token);
  }

  public revokeAllUserSessions(userId: string): number {
    const now = new Date().toISOString();
    const res = this.repos.engine.connection.run(
      'UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL',
      [now, userId],
      'sessions',
      'REVOKE_ALL'
    );
    this.repos.sessions.invalidateCache();
    this.repos.engine.connection.run(
      'UPDATE user_devices SET revoked = 1 WHERE user_id = ?',
      [userId],
      'user_devices',
      'REVOKE_DEVICES'
    );
    return res.changes;
  }

  public listSessions(userId?: string) {
    if (userId) {
      return this.repos.engine.connection.all<Record<string, unknown>>(
        'SELECT id, user_id, tenant_id, revoked_at, CASE WHEN revoked_at IS NOT NULL THEN 1 ELSE 0 END AS revoked, expires_at, created_at FROM sessions WHERE user_id = ? ORDER BY created_at DESC LIMIT 100',
        [userId],
        'sessions'
      );
    }
    return this.repos.engine.connection.all<Record<string, unknown>>(
      'SELECT s.id, s.user_id, u.email, u.primary_role, s.revoked_at, CASE WHEN s.revoked_at IS NOT NULL THEN 1 ELSE 0 END AS revoked, s.expires_at, s.created_at FROM sessions s LEFT JOIN users u ON u.id = s.user_id ORDER BY s.created_at DESC LIMIT 100',
      [],
      'sessions'
    );
  }

  // ── PRIVACY-CONSCIOUS DEVICE MANAGEMENT ──────────────────────────────────
  public registerDevice(params: {
    userId: string;
    userAgent: string;
    ip?: string;
    consentGranted: boolean;
  }) {
    const ua = params.userAgent || 'Unknown Browser';
    const browserFamily = ua.includes('Chrome') ? 'Chrome' : ua.includes('Firefox') ? 'Firefox' : ua.includes('Safari') ? 'Safari' : 'Browser';
    const osFamily = ua.includes('Windows') ? 'Windows' : ua.includes('Mac') ? 'macOS' : ua.includes('Android') ? 'Android' : ua.includes('iPhone') ? 'iOS' : 'Linux/Unix';
    const deviceType = ua.includes('Mobile') || ua.includes('Android') || ua.includes('iPhone') ? 'mobile' : 'desktop';
    const fingerprintHash = crypto
      .createHash('sha256')
      .update(`${params.userId}:${browserFamily}:${osFamily}:${params.consentGranted ? ua.slice(0, 60) : 'minimal'}`)
      .digest('hex');

    const ipParts = (params.ip || '127.0.0.1').split('.');
    const maskedIp = ipParts.length === 4 ? `${ipParts[0]}.${ipParts[1]}.*.*` : 'masked';
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString();
    const id = `dev_${crypto.randomBytes(5).toString('hex')}`;

    const existing = this.repos.engine.connection.get<{ id: string }>(
      'SELECT id FROM user_devices WHERE user_id = ? AND fingerprint_hash = ? AND revoked = 0 LIMIT 1',
      [params.userId, fingerprintHash],
      'user_devices'
    );
    if (existing) {
      this.repos.engine.connection.run(
        'UPDATE user_devices SET last_seen_at = ?, last_ip_masked = ?, consent_granted = ? WHERE id = ?',
        [now, maskedIp, params.consentGranted ? 1 : 0, existing.id],
        'user_devices',
        'TOUCH'
      );
      return existing.id;
    }

    this.repos.engine.connection.run(
      `INSERT INTO user_devices (id, user_id, tenant_id, device_name, browser_family, os_family, device_type, fingerprint_hash, consent_granted, trusted, revoked, last_ip_masked, last_seen_at, expires_at, created_at)
       VALUES (?, ?, 'default', ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?)`,
      [id, params.userId, `${browserFamily} on ${osFamily}`, browserFamily, osFamily, deviceType, fingerprintHash, params.consentGranted ? 1 : 0, maskedIp, now, expiresAt, now],
      'user_devices',
      'INSERT'
    );
    return id;
  }

  public listDevices(userId?: string) {
    if (userId) {
      return this.repos.engine.connection.all<Record<string, unknown>>(
        'SELECT id, user_id, device_name, browser_family, os_family, device_type, consent_granted, trusted, revoked, last_ip_masked, last_seen_at, expires_at, created_at FROM user_devices WHERE user_id = ? ORDER BY last_seen_at DESC',
        [userId],
        'user_devices'
      );
    }
    return this.repos.engine.connection.all<Record<string, unknown>>(
      'SELECT d.id, d.user_id, u.email, d.device_name, d.browser_family, d.os_family, d.device_type, d.consent_granted, d.trusted, d.revoked, d.last_ip_masked, d.last_seen_at, d.expires_at FROM user_devices d LEFT JOIN users u ON u.id = d.user_id ORDER BY d.last_seen_at DESC LIMIT 100',
      [],
      'user_devices'
    );
  }

  public revokeDevice(deviceId: string): boolean {
    const res = this.repos.engine.connection.run('UPDATE user_devices SET revoked = 1 WHERE id = ?', [deviceId], 'user_devices', 'REVOKE');
    return res.changes > 0;
  }

  // ── TOTP MFA LIFECYCLE ───────────────────────────────────────────────────
  public enrollMfa(userId: string, email: string): { secret: string; otpauthUrl: string; recoveryCodes: string[] } {
    const secret = generateBase32Secret(20);
    const now = new Date().toISOString();
    const encrypted = crypto.createCipheriv('aes-256-gcm', this.signingKey, Buffer.alloc(12, 1));
    const encSecret = Buffer.concat([encrypted.update(secret, 'utf8'), encrypted.final()]).toString('hex') + ':' + encrypted.getAuthTag().toString('hex');

    const recoveryCodes = Array.from({ length: 6 }, () => crypto.randomBytes(4).toString('hex').toUpperCase());

    this.repos.engine.runInTransaction(() => {
      this.repos.engine.connection.run(
        `INSERT INTO mfa_configurations (id, user_id, method, secret_encrypted, enabled, updated_at)
         VALUES (?, ?, 'totp', ?, 0, ?)
         ON CONFLICT(user_id) DO UPDATE SET secret_encrypted = excluded.secret_encrypted, updated_at = excluded.updated_at`,
        [`mfa_${crypto.randomBytes(5).toString('hex')}`, userId, encSecret, now],
        'mfa_configurations',
        'ENROLL'
      );
      this.repos.engine.connection.run('DELETE FROM mfa_recovery_codes WHERE user_id = ?', [userId], 'mfa_recovery_codes', 'CLEAR');
      for (const rc of recoveryCodes) {
        this.repos.engine.connection.run(
          'INSERT INTO mfa_recovery_codes (id, user_id, code_hash, used, created_at) VALUES (?, ?, ?, 0, ?)',
          [`mrc_${crypto.randomBytes(4).toString('hex')}`, userId, crypto.createHash('sha256').update(rc).digest('hex'), now],
          'mfa_recovery_codes',
          'INSERT'
        );
      }
    });

    const otpauthUrl = `otpauth://totp/StratumCloud:${encodeURIComponent(email)}?secret=${secret}&issuer=StratumCloud`;
    return { secret, otpauthUrl, recoveryCodes };
  }

  private decryptMfaSecret(encValue: string): string | null {
    const [cipherHex, tagHex] = encValue.split(':');
    if (!cipherHex || !tagHex) return null;
    try {
      const decipher = crypto.createDecipheriv('aes-256-gcm', this.signingKey, Buffer.alloc(12, 1));
      decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
      return Buffer.concat([decipher.update(Buffer.from(cipherHex, 'hex')), decipher.final()]).toString('utf8');
    } catch {
      return null;
    }
  }

  public verifyAndEnableMfa(userId: string, code: string): boolean {
    const row = this.repos.engine.connection.get<{ secret_encrypted: string }>(
      'SELECT secret_encrypted FROM mfa_configurations WHERE user_id = ?',
      [userId],
      'mfa_configurations'
    );
    if (!row) return false;
    const secret = this.decryptMfaSecret(row.secret_encrypted);
    if (!secret || !verifyTotpCode(secret, code)) return false;

    const now = new Date().toISOString();
    this.repos.engine.runInTransaction(() => {
      this.repos.engine.connection.run('UPDATE mfa_configurations SET enabled = 1, updated_at = ? WHERE user_id = ?', [now, userId], 'mfa_configurations', 'ENABLE');
      this.repos.users.update(userId, { mfa_enabled: 1, updated_at: now });
    });
    return true;
  }

  public verifyMfaChallenge(userId: string, code: string): boolean {
    const row = this.repos.engine.connection.get<{ secret_encrypted: string; enabled: number }>(
      'SELECT secret_encrypted, enabled FROM mfa_configurations WHERE user_id = ?',
      [userId],
      'mfa_configurations'
    );
    if (!row || !row.enabled) return true;
    const secret = this.decryptMfaSecret(row.secret_encrypted);
    if (secret && verifyTotpCode(secret, code)) return true;

    // Fallback check single-use recovery code
    const codeHash = crypto.createHash('sha256').update(code.trim().toUpperCase()).digest('hex');
    const rc = this.repos.engine.connection.get<{ id: string }>(
      'SELECT id FROM mfa_recovery_codes WHERE user_id = ? AND code_hash = ? AND used = 0 LIMIT 1',
      [userId, codeHash],
      'mfa_recovery_codes'
    );
    if (rc) {
      this.repos.engine.connection.run(
        'UPDATE mfa_recovery_codes SET used = 1, used_at = ? WHERE id = ?',
        [new Date().toISOString(), rc.id],
        'mfa_recovery_codes',
        'CONSUME'
      );
      return true;
    }
    return false;
  }

  public disableMfa(userId: string): void {
    const now = new Date().toISOString();
    this.repos.engine.runInTransaction(() => {
      this.repos.engine.connection.run('UPDATE mfa_configurations SET enabled = 0, updated_at = ? WHERE user_id = ?', [now, userId], 'mfa_configurations', 'DISABLE');
      this.repos.users.update(userId, { mfa_enabled: 0, updated_at: now });
    });
  }

  // ── CONFIGURABLE DASHBOARD ROUTE REGISTRY ────────────────────────────────
  public listDashboardRoutes() {
    return this.repos.engine.connection.all<Record<string, unknown>>(
      'SELECT * FROM dashboard_routes ORDER BY priority DESC',
      [],
      'dashboard_routes'
    );
  }

  public resolveDashboardRoute(role: AccessRole, requestedRedirect?: string | null): string {
    if (requestedRedirect) {
      return sanitizeRedirectPath(requestedRedirect, '/admin');
    }
    try {
      const row = this.repos.engine.connection.get<{ route_path: string }>(
        'SELECT route_path FROM dashboard_routes WHERE role_id = ? AND active = 1',
        [role],
        'dashboard_routes'
      );
      if (row?.route_path) {
        return sanitizeRedirectPath(row.route_path, '/admin');
      }
    } catch {
      // Fallback safely
    }
    return role === 'user' || role === 'viewer' ? '/panel/user' : '/admin';
  }

  public updateDashboardRoute(roleId: AccessRole, routePath: string, labelEn?: string, labelAr?: string) {
    if (!VALID_ROLES.has(roleId)) throw new Error(`Invalid role "${roleId}"`);
    const safePath = sanitizeRedirectPath(routePath, '/admin');
    const now = new Date().toISOString();
    this.repos.engine.connection.run(
      `INSERT INTO dashboard_routes (id, role_id, route_path, panel_key, label_en, label_ar, priority, active, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 50, 1, ?)
       ON CONFLICT(role_id) DO UPDATE SET route_path = excluded.route_path, label_en = COALESCE(?, label_en), label_ar = COALESCE(?, label_ar), updated_at = excluded.updated_at`,
      [`dr_${roleId}`, roleId, safePath, `panel_${roleId}`, labelEn || roleId, labelAr || roleId, now, labelEn ?? null, labelAr ?? null],
      'dashboard_routes',
      'UPSERT'
    );
    return this.repos.engine.connection.get<Record<string, unknown>>('SELECT * FROM dashboard_routes WHERE role_id = ?', [roleId], 'dashboard_routes');
  }

  private ensureEnvOverrideUser(email: string): void {
    const now = new Date().toISOString();
    this.repos.users.upsert('id', {
      id: 'env_super_admin',
      tenant_id: 'default',
      organization_id: 'org_stratum',
      email,
      name: 'Platform Administrator',
      primary_role: 'super_admin',
      password_salt: 'env_override',
      password_hash: 'disabled_direct_login',
      email_verified: 1,
      phone_verified: 0,
      status: 'active',
      mfa_enabled: 0,
      last_login_at: now,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    });
  }

  private hashPassword(password: string): { salt: string; hash: string } {
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(password, salt, 64).toString('hex');
    return { salt, hash };
  }

  private verifyPassword(password: string, salt: string, expectedHash: string): boolean {
    if (!/^[a-f0-9]+$/i.test(expectedHash)) return false;
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHash, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  }

  private migrateLegacyJsonIfNeeded(): void {
    const count = this.repos.engine.connection.get<{ c: number }>(
      "SELECT COUNT(*) AS c FROM users WHERE id != 'env_super_admin' AND deleted_at IS NULL",
      [],
      'users'
    );
    if (Number(count?.c ?? 0) > 0) return;

    try {
      if (!fs.existsSync(this.legacyStorePath)) return;
      const parsed = JSON.parse(fs.readFileSync(this.legacyStorePath, 'utf8')) as LegacyAuthStoreState;
      if (!parsed || !Array.isArray(parsed.accounts) || parsed.accounts.length === 0) return;

      this.repos.engine.runInTransaction(() => {
        for (const acc of parsed.accounts) {
          const now = acc.createdAt || new Date().toISOString();
          this.repos.users.upsert('id', {
            id: acc.id,
            tenant_id: 'default',
            organization_id: 'org_default',
            email: acc.email.trim().toLowerCase(),
            name: acc.name,
            primary_role: acc.role,
            password_salt: acc.salt,
            password_hash: acc.hash,
            email_verified: 1,
            phone_verified: 0,
            status: 'active',
            mfa_enabled: 0,
            last_login_at: null,
            created_at: now,
            updated_at: now,
            deleted_at: null,
          });
          this.repos.users.assignRole(acc.id, acc.role, 'default', 'legacy_migration');
        }
      });
    } catch {
      // Skip corrupted legacy JSON safely
    }
  }
}
