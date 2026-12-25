import crypto from 'node:crypto';
import type { SecretAuditEntry, ServiceDefinition } from './types.ts';

const SENSITIVE_NAME_PATTERN =
  /(SECRET|PASSWORD|PASSCODE|TOKEN|API[_-]?KEY|PRIVATE[_-]?KEY|ACCESS[_-]?KEY|CREDENTIAL|CLIENT[_-]?SECRET|WEBHOOK[_-]?SECRET|ENCRYPTION[_-]?KEY|DSN|SIGNING[_-]?KEY)/i;

const KNOWN_EXPOSED_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'Potential hardcoded AWS key prefix', regex: /\bAKIA[0-9A-Z]{16}\b/ },
  { label: 'Potential hardcoded Stripe live key', regex: /\bsk_live_[0-9a-zA-Z]{16,}\b/ },
  { label: 'Potential hardcoded GitHub token', regex: /\bgh[pousr]_[A-Za-z0-9_]{20,}\b/ },
  { label: 'Potential private PEM key block', regex: /-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
  { label: 'Placeholder default password detected', regex: /^(password|admin|123456|changeme|secret|test)$/i },
];

/**
 * Handles secret classification, masking, strength analysis, AES-256-GCM encryption
 * at rest for history/backups, and secret exposure detection.
 */
export class EnvSecurityManager {
  private readonly encryptionKey: Buffer;
  private readonly rotationDates = new Map<string, string>();

  constructor(masterKey?: string) {
    if (masterKey && masterKey.trim().length >= 16) {
      this.encryptionKey = crypto.createHash('sha256').update(masterKey.trim()).digest();
    } else {
      // Safe ephemeral in-memory key when no persistent key env var is set
      this.encryptionKey = crypto.randomBytes(32);
    }
  }

  /**
   * Determines whether a variable key holds sensitive credentials.
   */
  public isSensitiveKey(key: string, schemaSensitive = false): boolean {
    if (schemaSensitive) return true;
    // Exclude clearly non-secret metadata fields
    if (/(HASH_ALGORITHM|EXPIRATION_DAYS|ROTATION|AUDIT|MASKING|PREFIX|HEADER|TTL|ALGORITHM|LENGTH|ROUNDS|TOLERANCE|PATH|ENABLED|PROVIDER|MODE)$/i.test(key)) {
      return false;
    }
    return SENSITIVE_NAME_PATTERN.test(key);
  }

  /**
   * Produces a safe display mask that never reveals sensitive secret contents.
   */
  public maskValue(key: string, value: string, schemaSensitive = false): string {
    if (!this.isSensitiveKey(key, schemaSensitive)) {
      return value;
    }
    if (!value || value.trim().length === 0) {
      return '';
    }
    if (value.length <= 6) {
      return '••••••••';
    }
    return `${value.slice(0, 2)}••••••••${value.slice(-2)}`;
  }

  /**
   * Redacts any secret keys found inside arbitrary metadata objects before logging.
   */
  public redactMetadata(meta: Record<string, unknown>): Record<string, string | number | boolean | null> {
    const clean: Record<string, string | number | boolean | null> = {};
    for (const [key, val] of Object.entries(meta)) {
      if (val === null || val === undefined) {
        clean[key] = null;
      } else if (this.isSensitiveKey(key)) {
        clean[key] = '[REDACTED]';
      } else if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
        clean[key] = typeof val === 'string' ? this.redactInlineSecrets(val) : val;
      } else {
        clean[key] = '[OBJECT]';
      }
    }
    return clean;
  }

  /**
   * Redacts embedded credential strings in URLs or log lines.
   */
  public redactInlineSecrets(text: string): string {
    return text
      .replace(/(postgres|postgresql|mysql|redis|mongodb|amqp)(\+srv)?:\/\/([^:@/\s]+):([^@/\s]+)@/gi, '$1$2://$3:[REDACTED]@')
      .replace(/\b(sk_live_|sk_test_|ghp_|AKIA)[A-Za-z0-9_-]{8,}\b/g, '[REDACTED_KEY]');
  }

  /**
   * Evaluates password/secret entropy strength without disclosing the value.
   */
  public assessStrength(value: string): 'missing' | 'weak' | 'moderate' | 'strong' {
    if (!value || value.trim().length === 0) return 'missing';
    const trimmed = value.trim();
    if (trimmed.length < 12) return 'weak';
    let classes = 0;
    if (/[a-z]/.test(trimmed)) classes++;
    if (/[A-Z]/.test(trimmed)) classes++;
    if (/[0-9]/.test(trimmed)) classes++;
    if (/[^a-zA-Z0-9]/.test(trimmed)) classes++;
    if (trimmed.length >= 24 && classes >= 3) return 'strong';
    if (trimmed.length >= 16 && classes >= 2) return 'moderate';
    return 'weak';
  }

  /**
   * Scans a secret value for known accidental exposure or weak default patterns.
   */
  public detectExposure(key: string, value: string): string[] {
    if (!value) return [];
    const findings: string[] = [];
    for (const pattern of KNOWN_EXPOSED_PATTERNS) {
      if (pattern.regex.test(value)) {
        findings.push(pattern.label);
      }
    }
    if (key.startsWith('VITE_') && this.isSensitiveKey(key)) {
      findings.push('Sensitive secret uses VITE_ prefix and would be exposed to browser bundles.');
    }
    return findings;
  }

  /**
   * Encrypts sensitive text using AES-256-GCM before storing in history or backups.
   */
  public encrypt(plaintext: string): string {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', this.encryptionKey, iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();
    return `${iv.toString('base64')}:${authTag.toString('base64')}:${encrypted.toString('base64')}`;
  }

  /**
   * Decrypts an AES-256-GCM payload produced by `encrypt()`.
   */
  public decrypt(payload: string): string {
    const parts = payload.split(':');
    if (parts.length !== 3) {
      throw new Error('Invalid encrypted payload format.');
    }
    const [ivB64, tagB64, dataB64] = parts;
    const iv = Buffer.from(ivB64, 'base64');
    const authTag = Buffer.from(tagB64, 'base64');
    const data = Buffer.from(dataB64, 'base64');
    const decipher = crypto.createDecipheriv('aes-256-gcm', this.encryptionKey, iv);
    decipher.setAuthTag(authTag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  }

  /**
   * Generates a cryptographically strong random secret value (hex or base64url).
   */
  public generateStrongSecret(bytes = 32): string {
    return crypto.randomBytes(Math.max(16, Math.min(64, bytes))).toString('base64url');
  }

  /**
   * Records when a secret was last rotated.
   */
  public recordRotation(key: string, isoDate = new Date().toISOString()): void {
    this.rotationDates.set(key, isoDate);
  }

  /**
   * Builds a safe metadata inventory of all secrets (never returning actual secret values).
   */
  public buildSecretInventory(
    values: Readonly<Record<string, string>>,
    services: ServiceDefinition[],
    expirationDays = 90
  ): SecretAuditEntry[] {
    const keyToService = new Map<string, ServiceDefinition>();
    for (const svc of services) {
      for (const k of svc.allKeys) {
        keyToService.set(k, svc);
      }
    }

    const entries: SecretAuditEntry[] = [];
    for (const [key, value] of Object.entries(values)) {
      if (!this.isSensitiveKey(key)) continue;
      const svc = keyToService.get(key);
      const lastRotatedAt = this.rotationDates.get(key) ?? null;
      const isSet = value.trim().length > 0;
      const daysUntilExpiry = expirationDays;
      const expirationStatus: SecretAuditEntry['expirationStatus'] = !isSet
        ? 'unset'
        : daysUntilExpiry <= 0
          ? 'expired'
          : daysUntilExpiry <= 14
            ? 'expiring_soon'
            : 'ok';

      entries.push({
        key,
        serviceId: svc?.id ?? 'application',
        serviceName: svc?.name ?? 'Application',
        serviceNameAr: svc?.nameAr ?? 'التطبيق',
        isSet,
        maskedValue: this.maskValue(key, value, true),
        strength: this.assessStrength(value),
        lastRotatedAt,
        expiresInDays: daysUntilExpiry,
        expirationStatus,
        requiredInProduction: Boolean(svc?.critical || key.includes('APP_SECRET') || key.includes('TOKEN_SECRET') || key.includes('ENCRYPTION_KEY')),
        exposureFindings: this.detectExposure(key, value),
      });
    }

    return entries.sort((a, b) => a.key.localeCompare(b.key));
  }

  /**
   * Computes a SHA-256 integrity checksum for snapshots and backups.
   */
  public computeChecksum(content: string): string {
    return crypto.createHash('sha256').update(content, 'utf8').digest('hex');
  }
}
