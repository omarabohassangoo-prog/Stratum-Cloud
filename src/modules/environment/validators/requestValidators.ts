import type { EnvironmentProfile, LogCategory, LogLevel } from '../../../core/environment/types.ts';

const VALID_PROFILES = new Set<EnvironmentProfile>(['development', 'testing', 'staging', 'production']);
const VALID_LOG_LEVELS = new Set<LogLevel>(['debug', 'info', 'warn', 'error']);
const VALID_LOG_CATEGORIES = new Set<LogCategory>([
  'system',
  'lifecycle',
  'config',
  'test',
  'health',
  'security',
  'connection',
  'validation',
]);

export function assertString(value: unknown, fieldName: string, maxLen = 4096): string {
  if (typeof value !== 'string') {
    throw new Error(`"${fieldName}" must be a string.`);
  }
  if (value.length > maxLen) {
    throw new Error(`"${fieldName}" exceeds maximum length of ${maxLen}.`);
  }
  return value;
}

export function assertEnvKey(value: unknown): string {
  const key = assertString(value, 'key', 128).trim();
  if (!/^[A-Z][A-Z0-9_]{0,127}$/.test(key)) {
    throw new Error(`Invalid environment variable key "${key}". Use UPPER_SNAKE_CASE.`);
  }
  return key;
}

export function assertServiceId(value: unknown): string {
  const id = assertString(value, 'serviceId', 64).trim();
  if (!/^[a-z][a-z0-9_]{1,63}$/.test(id)) {
    throw new Error(`Invalid service ID "${id}".`);
  }
  return id;
}

export function assertEnvironmentProfile(value: unknown): EnvironmentProfile {
  if (typeof value !== 'string' || !VALID_PROFILES.has(value as EnvironmentProfile)) {
    throw new Error('Environment profile must be development, testing, staging, or production.');
  }
  return value as EnvironmentProfile;
}

export function parseLogLevel(value: unknown): LogLevel | undefined {
  if (typeof value === 'string' && VALID_LOG_LEVELS.has(value as LogLevel)) {
    return value as LogLevel;
  }
  return undefined;
}

export function parseLogCategory(value: unknown): LogCategory | undefined {
  if (typeof value === 'string' && VALID_LOG_CATEGORIES.has(value as LogCategory)) {
    return value as LogCategory;
  }
  return undefined;
}
