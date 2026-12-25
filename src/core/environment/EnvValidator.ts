import type {
  EnvironmentProfile,
  ParsedEnvDocument,
  ValidationIssue,
  ValidationReport,
} from './types.ts';
import { EnvSchemaRegistry } from './EnvSchemaRegistry.ts';
import { EnvSecurityManager } from './EnvSecurityManager.ts';

/**
 * Validates parsed environment variables against schemas, types, ranges,
 * duplicate keys, syntax warnings, and cross-variable conflict rules.
 */
export class EnvValidator {
  private readonly schemaRegistry: EnvSchemaRegistry;
  private readonly security: EnvSecurityManager;

  constructor(
    schemaRegistry: EnvSchemaRegistry,
    security: EnvSecurityManager = new EnvSecurityManager()
  ) {
    this.schemaRegistry = schemaRegistry;
    this.security = security;
  }

  /**
   * Validates a single value against its schema (or inferred type).
   */
  public validateValue(
    key: string,
    value: string,
    allValues: Readonly<Record<string, string>>,
    environment: EnvironmentProfile
  ): ValidationIssue | null {
    const schema = this.schemaRegistry.get(key);
    if (!schema) return null;

    const trimmed = value.trim();

    if ((schema.required || (environment === 'production' && schema.productionRequired)) && trimmed === '') {
      return {
        key,
        serviceId: schema.serviceId,
        severity: 'error',
        code: 'MISSING_REQUIRED',
        message: `Required variable "${key}" is empty for ${environment}.`,
        messageAr: `المتغير المطلوب "${key}" فارغ في بيئة ${environment}.`,
        recommendation: `Provide a valid value for ${key}.`,
        recommendationAr: `أدخل قيمة صالحة للمتغير ${key}.`,
      };
    }

    if (trimmed === '') {
      return null;
    }

    switch (schema.type) {
      case 'boolean': {
        if (trimmed !== 'true' && trimmed !== 'false') {
          return {
            key,
            serviceId: schema.serviceId,
            severity: 'error',
            code: 'INVALID_BOOLEAN',
            message: `Variable "${key}" must be "true" or "false".`,
            messageAr: `يجب أن تكون قيمة "${key}" إما "true" أو "false".`,
          };
        }
        break;
      }
      case 'number': {
        const num = Number(trimmed);
        if (!Number.isFinite(num)) {
          return {
            key,
            serviceId: schema.serviceId,
            severity: 'error',
            code: 'INVALID_NUMBER',
            message: `Variable "${key}" must be a valid finite number.`,
            messageAr: `يجب أن تكون قيمة "${key}" رقماً صحيحاً أو عشرياً صالحاً.`,
          };
        }
        if (schema.min !== undefined && num < schema.min) {
          return {
            key,
            serviceId: schema.serviceId,
            severity: 'error',
            code: 'OUT_OF_RANGE',
            message: `Variable "${key}" (${num}) must be >= ${schema.min}.`,
            messageAr: `قيمة "${key}" (${num}) يجب أن تكون أكبر من أو تساوي ${schema.min}.`,
          };
        }
        if (schema.max !== undefined && num > schema.max) {
          return {
            key,
            serviceId: schema.serviceId,
            severity: 'error',
            code: 'OUT_OF_RANGE',
            message: `Variable "${key}" (${num}) must be <= ${schema.max}.`,
            messageAr: `قيمة "${key}" (${num}) يجب أن تكون أقل من أو تساوي ${schema.max}.`,
          };
        }
        break;
      }
      case 'url': {
        try {
          const parsed = new URL(trimmed);
          if (!['http:', 'https:', 'redis:', 'rediss:', 'postgres:', 'postgresql:', 'ws:', 'wss:'].includes(parsed.protocol)) {
            return {
              key,
              serviceId: schema.serviceId,
              severity: 'warning',
              code: 'INVALID_URL',
              message: `Variable "${key}" uses an uncommon URL scheme (${parsed.protocol}).`,
              messageAr: `المتغير "${key}" يستخدم بروتوكول رابط غير معتاد (${parsed.protocol}).`,
            };
          }
        } catch {
          return {
            key,
            serviceId: schema.serviceId,
            severity: 'error',
            code: 'INVALID_URL',
            message: `Variable "${key}" must be a valid URL.`,
            messageAr: `يجب أن تكون قيمة "${key}" رابطاً (URL) صالحاً.`,
          };
        }
        break;
      }
      case 'enum': {
        if (schema.enumValues && !schema.enumValues.includes(trimmed)) {
          return {
            key,
            serviceId: schema.serviceId,
            severity: 'error',
            code: 'INVALID_ENUM',
            message: `Variable "${key}" must be one of: ${schema.enumValues.join(', ')}.`,
            messageAr: `يجب أن تكون قيمة "${key}" واحدة من: ${schema.enumValues.join('، ')}.`,
          };
        }
        break;
      }
      case 'secret': {
        const strength = this.security.assessStrength(trimmed);
        if (strength === 'weak') {
          return {
            key,
            serviceId: schema.serviceId,
            severity: environment === 'production' ? 'error' : 'warning',
            code: 'WEAK_SECRET',
            message: `Secret "${key}" has weak entropy (fewer than 12 chars or low character variety).`,
            messageAr: `المفتاح السري "${key}" ضعيف (أقل من 12 حرفاً أو تنوع ضعيف).`,
            recommendation: `Rotate ${key} using a 32-byte cryptographically random generator.`,
            recommendationAr: `قم بتدوير ${key} باستخدام مولد عشوائي آمن بطول 32 بايت.`,
          };
        }
        break;
      }
      default:
        break;
    }

    if (schema.validator) {
      const customErr = schema.validator(trimmed, allValues);
      if (customErr) {
        return {
          key,
          serviceId: schema.serviceId,
          severity: 'error',
          code: 'INVALID_TYPE',
          message: customErr,
          messageAr: customErr,
        };
      }
    }

    return null;
  }

  /**
   * Runs full validation across an entire parsed `.env` document, including cross-key conflict detection.
   */
  public validateDocument(doc: ParsedEnvDocument, environment: EnvironmentProfile): ValidationReport {
    const issues: ValidationIssue[] = [];

    for (const dup of doc.duplicates) {
      issues.push({
        key: dup.key,
        severity: 'error',
        code: 'DUPLICATE_KEY',
        message: `Duplicate key "${dup.key}" found on lines ${dup.lines.join(', ')}.`,
        messageAr: `تم العثور على مفتاح مكرر "${dup.key}" في الأسطر ${dup.lines.join('، ')}.`,
      });
    }

    for (const warn of doc.syntaxWarnings) {
      issues.push({
        key: `LINE_${warn.lineNumber}`,
        severity: 'warning',
        code: 'SYNTAX_ERROR',
        message: warn.message,
        messageAr: `تحذير صياغة في السطر ${warn.lineNumber}: ${warn.message}`,
      });
    }

    for (const [key, value] of Object.entries(doc.values)) {
      const issue = this.validateValue(key, value, doc.values, environment);
      if (issue) issues.push(issue);
    }

    // Cross-variable conflict checks
    const v = doc.values;
    if (v.SERVER_HTTPS_ENABLED === 'true' && v.TLS_ENABLED !== 'true') {
      issues.push({
        key: 'SERVER_HTTPS_ENABLED',
        serviceId: 'http_server',
        severity: 'warning',
        code: 'CONFLICT',
        message: 'SERVER_HTTPS_ENABLED is true while TLS_ENABLED is false.',
        messageAr: 'تم تفعيل SERVER_HTTPS_ENABLED بينما TLS_ENABLED معطل.',
        recommendation: 'Enable TLS_ENABLED and provide valid certificate/key paths.',
        recommendationAr: 'فعّل TLS_ENABLED وحدد مسارات الشهادة والمفتاح الصالحة.',
      });
    }

    if (v.CACHE_DRIVER === 'redis' && v.REDIS_ENABLED !== 'true') {
      issues.push({
        key: 'CACHE_DRIVER',
        serviceId: 'cache',
        severity: 'error',
        code: 'CONFLICT',
        message: 'CACHE_DRIVER is set to "redis" but REDIS_ENABLED is false.',
        messageAr: 'مشغل التخزين المؤقت هو "redis" لكن خدمة Redis معطلة.',
      });
    }

    if (v.SESSION_DRIVER === 'redis' && v.REDIS_ENABLED !== 'true') {
      issues.push({
        key: 'SESSION_DRIVER',
        serviceId: 'session_management',
        severity: 'error',
        code: 'CONFLICT',
        message: 'SESSION_DRIVER is set to "redis" but REDIS_ENABLED is false.',
        messageAr: 'مشغل الجلسات هو "redis" لكن خدمة Redis معطلة.',
      });
    }

    if (v.DB_POOL_MIN && v.DB_POOL_MAX && Number(v.DB_POOL_MIN) > Number(v.DB_POOL_MAX)) {
      issues.push({
        key: 'DB_POOL_MIN',
        serviceId: 'database',
        severity: 'error',
        code: 'CONFLICT',
        message: 'DB_POOL_MIN cannot be greater than DB_POOL_MAX.',
        messageAr: 'لا يمكن أن يكون DB_POOL_MIN أكبر من DB_POOL_MAX.',
      });
    }

    if (v.AUTOSCALING_MIN_INSTANCES && v.AUTOSCALING_MAX_INSTANCES && Number(v.AUTOSCALING_MIN_INSTANCES) > Number(v.AUTOSCALING_MAX_INSTANCES)) {
      issues.push({
        key: 'AUTOSCALING_MIN_INSTANCES',
        serviceId: 'auto_scaling',
        severity: 'error',
        code: 'CONFLICT',
        message: 'AUTOSCALING_MIN_INSTANCES cannot exceed AUTOSCALING_MAX_INSTANCES.',
        messageAr: 'لا يمكن أن يتجاوز الحد الأدنى للنسخ الحد الأقصى للتوسع التلقائي.',
      });
    }

    if (v.AUTH_PASSWORD_MIN_LENGTH && v.AUTH_PASSWORD_MAX_LENGTH && Number(v.AUTH_PASSWORD_MIN_LENGTH) > Number(v.AUTH_PASSWORD_MAX_LENGTH)) {
      issues.push({
        key: 'AUTH_PASSWORD_MIN_LENGTH',
        serviceId: 'authentication',
        severity: 'error',
        code: 'CONFLICT',
        message: 'AUTH_PASSWORD_MIN_LENGTH cannot exceed AUTH_PASSWORD_MAX_LENGTH.',
        messageAr: 'الحد الأدنى لطول كلمة المرور أكبر من الحد الأقصى.',
      });
    }

    if (environment === 'production' && v.APP_DEBUG === 'true') {
      issues.push({
        key: 'APP_DEBUG',
        serviceId: 'application',
        severity: 'error',
        code: 'CONFLICT',
        message: 'APP_DEBUG must be false in production.',
        messageAr: 'يجب تعطيل وضع التصحيح APP_DEBUG في بيئة الإنتاج.',
      });
    }

    if (v.OBJECT_STORAGE_ENABLED === 'true' && (!v.OBJECT_STORAGE_BUCKET || !v.OBJECT_STORAGE_REGION)) {
      issues.push({
        key: 'OBJECT_STORAGE_BUCKET',
        serviceId: 'object_storage',
        severity: 'warning',
        code: 'MISSING_REQUIRED',
        message: 'Object Storage is enabled but bucket or region is not configured.',
        messageAr: 'تخزين الكائنات مفعّل لكن اسم الحاوية أو المنطقة غير محدد.',
      });
    }

    if (v.PAYMENTS_ENABLED === 'true' && v.PAYPAL_ENABLED === 'true' && v.PAYPAL_MODE === 'live' && environment !== 'production') {
      issues.push({
        key: 'PAYPAL_MODE',
        serviceId: 'payment_gateways',
        severity: 'warning',
        code: 'CONFLICT',
        message: 'PayPal is set to live mode outside production. Switch to sandbox for safe testing.',
        messageAr: 'وضع PayPal مضبوط على live خارج الإنتاج. استخدم sandbox للاختبار الآمن.',
      });
    }

    const errorCount = issues.filter((i) => i.severity === 'error').length;
    const warningCount = issues.filter((i) => i.severity === 'warning').length;

    return {
      valid: errorCount === 0,
      environment,
      checkedAt: new Date().toISOString(),
      totalVariables: Object.keys(doc.values).length,
      errorCount,
      warningCount,
      issues,
    };
  }
}
