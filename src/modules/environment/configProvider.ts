import type { EnvironmentManagementSystem } from '../../core/environment/EnvironmentManagementSystem.ts';

export interface DatabaseConfig {
  enabled: boolean;
  driver: string;
  host: string;
  port: number;
  name: string;
  username: string;
  ssl: boolean;
  poolMin: number;
  poolMax: number;
  connectionTimeoutMs: number;
  queryTimeoutMs: number;
}

export interface RedisConfig {
  enabled: boolean;
  host: string;
  port: number;
  database: number;
  tls: boolean;
  keyPrefix: string;
  connectTimeoutMs: number;
}

export interface EmailConfig {
  enabled: boolean;
  provider: string;
  host: string;
  port: number;
  secure: boolean;
  fromName: string;
  fromAddress: string;
  timeoutMs: number;
}

export interface StorageConfig {
  enabled: boolean;
  driver: string;
  localPath: string;
  maxFileSizeBytes: number;
  allowedExtensions: string[];
  privateByDefault: boolean;
}

export interface AuthenticationConfig {
  enabled: boolean;
  provider: string;
  accessTokenTtl: string;
  refreshTokenTtl: string;
  algorithm: string;
  passwordMinLength: number;
  twoFactor: boolean;
}

export interface PaymentConfig {
  enabled: boolean;
  provider: string;
  currency: string;
  idempotency: boolean;
  paypalMode: string;
}

/**
 * Typed configuration feed providing each application module with strictly
 * isolated, validated configuration slices — never unrelated environment keys.
 */
export class PlatformConfigProvider {
  private readonly ems: EnvironmentManagementSystem;

  constructor(ems: EnvironmentManagementSystem) {
    this.ems = ems;
  }

  public getDatabaseConfig(): Readonly<DatabaseConfig> {
    const c = this.ems.getModuleConfig('database');
    return Object.freeze({
      enabled: c.DB_ENABLED === 'true',
      driver: c.DB_DRIVER || 'postgres',
      host: c.DB_HOST || 'localhost',
      port: Number(c.DB_PORT || 5432),
      name: c.DB_NAME || 'cloud_platform',
      username: c.DB_USERNAME || 'postgres',
      ssl: c.DB_SSL === 'true',
      poolMin: Number(c.DB_POOL_MIN || 2),
      poolMax: Number(c.DB_POOL_MAX || 30),
      connectionTimeoutMs: Number(c.DB_CONNECTION_TIMEOUT || 10000),
      queryTimeoutMs: Number(c.DB_QUERY_TIMEOUT || 30000),
    });
  }

  public getRedisConfig(): Readonly<RedisConfig> {
    const c = this.ems.getModuleConfig('redis');
    return Object.freeze({
      enabled: c.REDIS_ENABLED === 'true',
      host: c.REDIS_HOST || 'localhost',
      port: Number(c.REDIS_PORT || 6379),
      database: Number(c.REDIS_DATABASE || 0),
      tls: c.REDIS_TLS === 'true',
      keyPrefix: c.REDIS_KEY_PREFIX || 'cloud:',
      connectTimeoutMs: Number(c.REDIS_CONNECT_TIMEOUT || 5000),
    });
  }

  public getEmailConfig(): Readonly<EmailConfig> {
    const c = this.ems.getModuleConfig('email_smtp');
    return Object.freeze({
      enabled: c.EMAIL_ENABLED === 'true',
      provider: c.EMAIL_PROVIDER || 'smtp',
      host: c.SMTP_HOST || '',
      port: Number(c.SMTP_PORT || 587),
      secure: c.SMTP_SECURE === 'true',
      fromName: c.EMAIL_FROM_NAME || 'Cloud Platform',
      fromAddress: c.EMAIL_FROM_ADDRESS || '',
      timeoutMs: Number(c.EMAIL_TIMEOUT || 10000),
    });
  }

  public getStorageConfig(): Readonly<StorageConfig> {
    const c = this.ems.getModuleConfig('file_storage');
    return Object.freeze({
      enabled: c.STORAGE_ENABLED === 'true',
      driver: c.STORAGE_DRIVER || 'local',
      localPath: c.STORAGE_LOCAL_PATH || './storage',
      maxFileSizeBytes: Number(c.STORAGE_MAX_FILE_SIZE || 52428800),
      allowedExtensions: (c.STORAGE_ALLOWED_EXTENSIONS || '').split(',').map((s) => s.trim()).filter(Boolean),
      privateByDefault: c.STORAGE_PRIVATE_BY_DEFAULT === 'true',
    });
  }

  public getAuthenticationConfig(): Readonly<AuthenticationConfig> {
    const c = this.ems.getModuleConfig('authentication');
    return Object.freeze({
      enabled: c.AUTH_ENABLED === 'true',
      provider: c.AUTH_PROVIDER || 'local',
      accessTokenTtl: c.AUTH_ACCESS_TOKEN_TTL || '15m',
      refreshTokenTtl: c.AUTH_REFRESH_TOKEN_TTL || '7d',
      algorithm: c.AUTH_TOKEN_ALGORITHM || 'HS256',
      passwordMinLength: Number(c.AUTH_PASSWORD_MIN_LENGTH || 12),
      twoFactor: c.AUTH_TWO_FACTOR === 'true',
    });
  }

  public getPaymentConfig(): Readonly<PaymentConfig> {
    const c = this.ems.getModuleConfig('payment_gateways');
    return Object.freeze({
      enabled: c.PAYMENTS_ENABLED === 'true',
      provider: c.PAYMENTS_PROVIDER || 'stripe',
      currency: c.PAYMENTS_CURRENCY || 'USD',
      idempotency: c.PAYMENTS_IDEMPOTENCY === 'true',
      paypalMode: c.PAYPAL_MODE || 'sandbox',
    });
  }
}
