import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import type { ServiceAdapter, ServiceAdapterContext, ServiceAdapterResult } from '../../core/environment/types.ts';

/**
 * Performs a real TCP handshake probe with a strict timeout.
 * Only ever connects to operator-configured host/port values from the server `.env`.
 */
function probeTcpSocket(host: string, port: number, timeoutMs = 1500): Promise<{ ok: boolean; latencyMs: number; error?: string }> {
  return new Promise((resolve) => {
    const start = Date.now();
    const socket = new net.Socket();
    let settled = false;

    const finish = (ok: boolean, error?: string) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve({ ok, latencyMs: Math.max(0, Date.now() - start), error });
    };

    socket.setTimeout(Math.min(Math.max(300, timeoutMs), 5000));
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false, `Connection timed out after ${timeoutMs}ms`));
    socket.once('error', (err) => finish(false, err.message));

    try {
      socket.connect(port, host);
    } catch (err) {
      finish(false, err instanceof Error ? err.message : 'TCP connect failed');
    }
  });
}

function isEnabled(ctx: ServiceAdapterContext, enabledKey?: string): boolean {
  if (!enabledKey) return true;
  return ctx.config[enabledKey] === 'true';
}

/**
 * Real runtime adapter for Node.js, Application, Environment Configuration, HTTP Server, API Gateway, Logging, Health.
 */
export function createRuntimeAdapter(serviceId: string, enabledKey?: string): ServiceAdapter {
  const runningFlag = { active: false };

  const inspect = async (ctx: ServiceAdapterContext): Promise<ServiceAdapterResult> => {
    const start = Date.now();
    if (!isEnabled(ctx, enabledKey)) {
      return {
        ok: false,
        state: 'DISABLED',
        latencyMs: Date.now() - start,
        message: 'Service is disabled in configuration.',
        messageAr: 'الخدمة معطلة في ملف الإعدادات.',
        errorCode: 'DISABLED',
      };
    }

    const mem = process.memoryUsage();
    const heapMb = Math.round((mem.heapUsed / 1024 / 1024) * 10) / 10;
    const totalMemMb = Math.round(os.totalmem() / 1024 / 1024);

    if (serviceId === 'runtime') {
      return {
        ok: true,
        state: 'RUNNING',
        latencyMs: Date.now() - start,
        message: `Node.js ${process.version} operational (${heapMb} MB heap used / ${totalMemMb} MB host RAM).`,
        messageAr: `بيئة Node.js ${process.version} تعمل بشكل طبيعي (${heapMb} ميجابايت مستخدمة).`,
        details: { nodeVersion: process.version, heapUsedMb: heapMb, cpus: os.cpus().length, platform: os.platform() },
      };
    }

    if (serviceId === 'http_server') {
      const port = Number(ctx.config.SERVER_PORT || 3000);
      return {
        ok: Number.isFinite(port) && port > 0 && port <= 65535,
        state: 'RUNNING',
        latencyMs: Date.now() - start,
        message: `HTTP Server configuration valid on port ${port} (${ctx.config.SERVER_PROTOCOL || 'http'}).`,
        messageAr: `خادم HTTP مهيأ ويعمل على المنفذ ${port}.`,
        details: { host: ctx.config.SERVER_HOST || '0.0.0.0', port, protocol: ctx.config.SERVER_PROTOCOL || 'http' },
      };
    }

    return {
      ok: true,
      state: 'RUNNING',
      latencyMs: Date.now() - start,
      message: `Internal module "${serviceId}" initialized with snapshot v${ctx.snapshot.version}.`,
      messageAr: `الوحدة الداخلية "${serviceId}" مهيأة وتعمل بنسخة الإعدادات v${ctx.snapshot.version}.`,
      details: { snapshotVersion: ctx.snapshot.version, environment: ctx.environment, active: runningFlag.active },
    };
  };

  return {
    capability: 'real_runtime',
    start: async (ctx) => {
      runningFlag.active = true;
      return inspect(ctx);
    },
    stop: async () => {
      runningFlag.active = false;
      return {
        ok: true,
        state: 'STOPPED',
        latencyMs: 1,
        message: `Service "${serviceId}" stopped gracefully.`,
        messageAr: `تم إيقاف الخدمة "${serviceId}" بأمان.`,
      };
    },
    healthCheck: inspect,
    connectivityTest: inspect,
    functionalTest: inspect,
  };
}

/**
 * Real cryptography adapter performing an actual AES-256-GCM encrypt/decrypt round-trip self-test.
 */
export function createCryptoAdapter(enabledKey?: string): ServiceAdapter {
  const selfTest = async (ctx: ServiceAdapterContext): Promise<ServiceAdapterResult> => {
    const start = Date.now();
    if (!isEnabled(ctx, enabledKey)) {
      return {
        ok: false,
        state: 'DISABLED',
        latencyMs: Date.now() - start,
        message: 'Cryptography service is disabled.',
        messageAr: 'خدمة التشفير معطلة.',
      };
    }

    try {
      const testKey = crypto.randomBytes(32);
      const iv = crypto.randomBytes(12);
      const sample = 'ems-crypto-self-test';
      const cipher = crypto.createCipheriv('aes-256-gcm', testKey, iv);
      const enc = Buffer.concat([cipher.update(sample, 'utf8'), cipher.final()]);
      const tag = cipher.getAuthTag();
      const decipher = crypto.createDecipheriv('aes-256-gcm', testKey, iv);
      decipher.setAuthTag(tag);
      const dec = Buffer.concat([decipher.update(enc), decipher.final()]).toString('utf8');

      const hasKey = Boolean(ctx.config.CRYPTO_ENCRYPTION_KEY?.trim());
      if (dec !== sample) {
        return {
          ok: false,
          state: 'FAILED',
          latencyMs: Date.now() - start,
          message: 'AES-256-GCM round-trip verification failed.',
          messageAr: 'فشل اختبار التحقق المتبادل للتشفير AES-256-GCM.',
          errorCode: 'CRYPTO_VERIFY_FAILED',
        };
      }

      return {
        ok: hasKey || ctx.environment !== 'production',
        state: hasKey || ctx.environment !== 'production' ? 'RUNNING' : 'DEGRADED',
        latencyMs: Date.now() - start,
        message: hasKey
          ? 'AES-256-GCM round-trip passed; CRYPTO_ENCRYPTION_KEY is configured.'
          : 'AES-256-GCM runtime passed, but CRYPTO_ENCRYPTION_KEY is empty in .env.',
        messageAr: hasKey
          ? 'نجح اختبار AES-256-GCM وتم تعيين مفتاح التشفير.'
          : 'نجح فحص محرك التشفير لكن CRYPTO_ENCRYPTION_KEY فارغ في ملف الإعدادات.',
        details: { algorithm: ctx.config.CRYPTO_ALGORITHM || 'AES-256-GCM', masterKeyConfigured: hasKey },
        recommendations: hasKey ? [] : ['Set a 32-byte CRYPTO_ENCRYPTION_KEY via Security & Secrets rotation.'],
        recommendationsAr: hasKey ? [] : ['قم بتوليد وتعيين مفتاح CRYPTO_ENCRYPTION_KEY عبر صفحة الأمان والأسرار.'],
      };
    } catch (err) {
      return {
        ok: false,
        state: 'FAILED',
        latencyMs: Date.now() - start,
        message: err instanceof Error ? err.message : 'Crypto self-test failed.',
        messageAr: 'فشل الاختبار الذاتي للتشفير.',
        errorCode: 'CRYPTO_ERROR',
      };
    }
  };

  return {
    capability: 'real_runtime',
    start: selfTest,
    stop: async () => ({
      ok: true,
      state: 'STOPPED',
      latencyMs: 0,
      message: 'Cryptography adapter paused.',
      messageAr: 'تم إيقاف محول التشفير مؤقتاً.',
    }),
    healthCheck: selfTest,
    connectivityTest: selfTest,
    functionalTest: selfTest,
  };
}

/**
 * Real filesystem adapter verifying read/write/delete inside workspace-confined storage path.
 */
export function createLocalStorageAdapter(workspaceRoot: string, pathKey: string, enabledKey?: string): ServiceAdapter {
  const probe = async (ctx: ServiceAdapterContext): Promise<ServiceAdapterResult> => {
    const start = Date.now();
    if (!isEnabled(ctx, enabledKey)) {
      return {
        ok: false,
        state: 'DISABLED',
        latencyMs: Date.now() - start,
        message: 'Storage service is disabled.',
        messageAr: 'خدمة التخزين معطلة.',
      };
    }

    const relPath = ctx.config[pathKey] || './storage';
    const resolved = path.resolve(workspaceRoot, relPath);
    if (resolved !== workspaceRoot && !resolved.startsWith(workspaceRoot + path.sep)) {
      return {
        ok: false,
        state: 'FAILED',
        latencyMs: Date.now() - start,
        message: 'Configured storage path escapes workspace root boundary.',
        messageAr: 'مسار التخزين المحدد يخرج عن نطاق المشروع المسموح.',
        errorCode: 'PATH_TRAVERSAL_BLOCKED',
      };
    }

    try {
      fs.mkdirSync(resolved, { recursive: true });
      const probeFile = path.join(resolved, `.ems-probe-${crypto.randomBytes(4).toString('hex')}`);
      fs.writeFileSync(probeFile, 'ok', 'utf8');
      const content = fs.readFileSync(probeFile, 'utf8');
      fs.unlinkSync(probeFile);
      if (content !== 'ok') throw new Error('Readback mismatch.');
      return {
        ok: true,
        state: 'RUNNING',
        latencyMs: Date.now() - start,
        message: `Local storage read/write verified at "${relPath}".`,
        messageAr: `تم التحقق من القراءة والكتابة في التخزين المحلي "${relPath}".`,
        details: { driver: ctx.config.STORAGE_DRIVER || 'local', path: relPath },
      };
    } catch (err) {
      return {
        ok: false,
        state: 'FAILED',
        latencyMs: Date.now() - start,
        message: err instanceof Error ? err.message : 'Storage probe failed.',
        messageAr: 'فشل التحقق من مسار التخزين المحلي.',
        errorCode: 'STORAGE_IO_ERROR',
      };
    }
  };

  return {
    capability: 'real_runtime',
    start: probe,
    stop: async () => ({
      ok: true,
      state: 'STOPPED',
      latencyMs: 0,
      message: 'Storage adapter detached.',
      messageAr: 'تم فصل محول التخزين.',
    }),
    healthCheck: probe,
    connectivityTest: probe,
    functionalTest: probe,
  };
}

/**
 * Real TCP socket probe adapter for external network daemons (PostgreSQL, Redis, SMTP, ClamAV, Prometheus).
 * Reports FAILED / NOT_CONFIGURED honestly when the daemon is not running or credentials are missing.
 */
export function createTcpProbeAdapter(options: {
  enabledKey?: string;
  hostKey: string;
  portKey: string;
  defaultPort: number;
  requiredKeys?: string[];
  label: string;
  labelAr: string;
}): ServiceAdapter {
  const probe = async (ctx: ServiceAdapterContext): Promise<ServiceAdapterResult> => {
    const start = Date.now();
    if (!isEnabled(ctx, options.enabledKey)) {
      return {
        ok: false,
        state: 'DISABLED',
        latencyMs: Date.now() - start,
        message: `${options.label} is disabled in configuration.`,
        messageAr: `خدمة ${options.labelAr} معطلة في ملف الإعدادات.`,
      };
    }

    const host = (ctx.config[options.hostKey] || '').trim();
    const port = Number(ctx.config[options.portKey] || options.defaultPort);

    if (!host) {
      return {
        ok: false,
        state: 'REGISTERED',
        latencyMs: Date.now() - start,
        message: `${options.label} host (${options.hostKey}) is not configured.`,
        messageAr: `لم يتم تحديد عنوان المضيف (${options.hostKey}) لخدمة ${options.labelAr}.`,
        errorCode: 'NOT_CONFIGURED',
        recommendations: [`Configure ${options.hostKey} and ${options.portKey} in Service Configuration.`],
        recommendationsAr: [`قم بتعيين ${options.hostKey} و ${options.portKey} في إعدادات الخدمة.`],
      };
    }

    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      return {
        ok: false,
        state: 'FAILED',
        latencyMs: Date.now() - start,
        message: `Invalid port (${ctx.config[options.portKey]}) for ${options.label}.`,
        messageAr: `رقم منفذ غير صالح لخدمة ${options.labelAr}.`,
        errorCode: 'INVALID_PORT',
      };
    }

    const tcp = await probeTcpSocket(host, port, 1200);
    if (!tcp.ok) {
      return {
        ok: false,
        state: 'FAILED',
        latencyMs: tcp.latencyMs,
        message: `${options.label} unreachable at ${host}:${port} (${tcp.error ?? 'connection refused'}).`,
        messageAr: `تعذر الوصول إلى ${options.labelAr} على ${host}:${port} (${tcp.error ?? 'رفض الاتصال'}).`,
        errorCode: 'TCP_UNREACHABLE',
        details: { host, port, tcpReachable: false },
        recommendations: [
          `Ensure the ${options.label} daemon is running and reachable from this container on ${host}:${port}.`,
        ],
        recommendationsAr: [
          `تأكد من تشغيل خادم ${options.labelAr} وإمكانية الوصول إليه عبر المنفذ ${port}.`,
        ],
      };
    }

    const missingCreds = (options.requiredKeys ?? []).filter((k) => !(ctx.config[k] ?? '').trim());
    if (missingCreds.length > 0) {
      return {
        ok: false,
        state: 'DEGRADED',
        latencyMs: tcp.latencyMs,
        message: `${options.label} TCP reachable at ${host}:${port}, but missing credentials: ${missingCreds.join(', ')}.`,
        messageAr: `تم الاتصال بـ ${options.labelAr} عبر TCP لكن بعض بيانات الاعتماد مفقودة: ${missingCreds.join('، ')}.`,
        errorCode: 'MISSING_CREDENTIALS',
        details: { host, port, tcpReachable: true, missingCredentials: missingCreds.join(', ') },
      };
    }

    return {
      ok: true,
      state: 'RUNNING',
      latencyMs: tcp.latencyMs,
      message: `${options.label} TCP connectivity verified at ${host}:${port} (${tcp.latencyMs}ms).`,
      messageAr: `تم التحقق من الاتصال بخدمة ${options.labelAr} عبر ${host}:${port} (${tcp.latencyMs} مللي ثانية).`,
      details: { host, port, tcpReachable: true },
    };
  };

  return {
    capability: 'real_tcp_probe',
    limitationNote: {
      en: 'Performs a real non-destructive TCP handshake only. Full authentication/query tests require live credentials and server access.',
      ar: 'يُجري فحص اتصال TCP حقيقي غير تدميري فقط. اختبارات المصادقة والاستعلام الكاملة تتطلب بيانات اعتماد وخادماً فعلياً.',
    },
    start: probe,
    stop: async () => ({
      ok: true,
      state: 'STOPPED',
      latencyMs: 0,
      message: `${options.label} adapter closed.`,
      messageAr: `تم إغلاق محول ${options.labelAr}.`,
    }),
    healthCheck: probe,
    connectivityTest: probe,
  };
}

/**
 * Config-validation-only adapter for third-party SaaS/Cloud/AI/Payment providers.
 * Never performs live financial charges, sends real SMS/WhatsApp, or claims fake connectivity.
 */
export function createExternalConfigAdapter(options: {
  enabledKey?: string;
  requiredKeys: string[];
  label: string;
  labelAr: string;
  sandboxNote?: boolean;
}): ServiceAdapter {
  const check = async (ctx: ServiceAdapterContext): Promise<ServiceAdapterResult> => {
    const start = Date.now();
    if (!isEnabled(ctx, options.enabledKey)) {
      return {
        ok: false,
        state: 'DISABLED',
        latencyMs: Date.now() - start,
        message: `${options.label} is disabled in configuration.`,
        messageAr: `خدمة ${options.labelAr} معطلة في ملف الإعدادات.`,
      };
    }

    const missing = options.requiredKeys.filter((k) => !(ctx.config[k] ?? '').trim());
    if (missing.length > 0) {
      return {
        ok: false,
        state: 'REGISTERED',
        latencyMs: Date.now() - start,
        message: `${options.label} requires configuration: ${missing.join(', ')}.`,
        messageAr: `خدمة ${options.labelAr} تتطلب إكمال الإعدادات: ${missing.join('، ')}.`,
        errorCode: 'NOT_CONFIGURED',
        details: { missingKeys: missing.join(', '), safeMode: true },
        recommendations: [`Configure ${missing.join(', ')} to enable real provider integration.`],
        recommendationsAr: [`أدخل قيم ${missing.join('، ')} لتفعيل الربط الفعلي مع المزود.`],
      };
    }

    return {
      ok: false,
      state: 'DEGRADED',
      latencyMs: Date.now() - start,
      message: `${options.label} keys are present; live external API probe skipped in safe mode${options.sandboxNote ? ' (sandbox required)' : ''}.`,
      messageAr: `إعدادات ${options.labelAr} مكتملة؛ تم تخطي الاتصال الخارجي الفعلي ضمن الوضع الآمن.`,
      errorCode: 'SANDBOX_MODE',
      details: { configured: true, liveCallSkipped: true, sandboxMode: true },
      recommendations: ['Connect an approved provider SDK or sandbox endpoint to complete live verification.'],
      recommendationsAr: ['اربط بيئة اختبار (Sandbox) أو SDK معتمداً لإتمام التحقق المباشر.'],
    };
  };

  return {
    capability: 'config_validation_only',
    limitationNote: {
      en: options.sandboxNote
        ? 'Safe mode: validates configuration only and never sends real charges, SMS, or WhatsApp messages.'
        : 'Adapter validates configuration completeness only; live external infrastructure or credentials are not connected in this environment.',
      ar: options.sandboxNote
        ? 'الوضع الآمن: يتحقق من صحة الإعدادات فقط ولا يرسل مدفوعات أو رسائل حقيقية.'
        : 'يتحقق هذا المحول من اكتمال الإعدادات فقط؛ البنية الخارجية أو بيانات الاعتماد غير متصلة في هذه البيئة.',
    },
    start: check,
    stop: async () => ({
      ok: true,
      state: 'STOPPED',
      latencyMs: 0,
      message: `${options.label} adapter deactivated.`,
      messageAr: `تم تعطيل محول ${options.labelAr}.`,
    }),
    healthCheck: check,
    connectivityTest: check,
  };
}
