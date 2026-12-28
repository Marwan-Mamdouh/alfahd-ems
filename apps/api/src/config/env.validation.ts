import { z } from 'zod';

export const migrationEnvFields = {
  MIGRATION_DATABASE_URL: z.string().url().optional(),
  RUN_MIGRATIONS_ON_BOOT: z.enum(['true', 'false']).optional(),
  DRIZZLE_MIGRATIONS_FOLDER: z.string().min(1).optional(),
};

export const envSchema = z
  .object({
    DATABASE_URL: z.string().url(),
    ...migrationEnvFields,
    REDIS_URL: z.string().url().optional(),
    REDIS_HOST: z.string().optional(),
    REDIS_PORT: z.coerce.number().int().positive().optional(),
    JWT_ACCESS_SECRET: z.string().min(32),
    JWT_REFRESH_SECRET: z.string().min(32),
    JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
    JWT_REFRESH_EXPIRES_IN: z.string().default('7d'),
    PORT: z.coerce.number().int().positive().default(3000),
    NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
    EMAIL_PROVIDER: z.enum(['smtp']),
    EMAIL_FROM: z.string().email(),
    SMTP_HOST: z.string().optional(),
    SMTP_PORT: z.coerce.number().int().positive().optional(),
    SMTP_USER: z.string().optional(),
    SMTP_PASS: z.string().optional(),
    SMTP_FROM: z.string().email().optional(),
    FRONTEND_URL: z.string().url().default('http://localhost:3001'),
    // Comma-separated allowlist for credentialed CORS. Never use '*': browsers
    // reject a wildcard origin on credentialed requests, which silently breaks
    // the refresh cookie.
    CORS_ORIGINS: z.string().optional(),
    // Refresh-cookie attributes. Both default from NODE_ENV so local HTTP dev
    // and production cross-origin deploys each get a valid policy.
    REFRESH_COOKIE_SAME_SITE: z.enum(['lax', 'none']).optional(),
    // Not z.coerce.boolean(): Boolean("false") === true, so "false" would parse as true.
    REFRESH_COOKIE_SECURE: z
      .enum(['true', 'false'])
      .transform((v) => v === 'true')
      .optional(),
    // Cloudinary configuration (optional in test environments where FakeStorageService is used)
    CLOUDINARY_CLOUD_NAME: z.string().optional(),
    CLOUDINARY_API_KEY: z.string().optional(),
    CLOUDINARY_API_SECRET: z.string().optional(),
    REPORT_STORAGE_PROVIDER: z.enum(['cloudinary', 'local']).optional(),
    REPORT_STORAGE_DIR: z.string().min(1).optional(),
    // Attendance configuration
    ATTENDANCE_CUTOFF_TIME: z
      .string()
      .regex(/^\d{2}:\d{2}$/, 'Must be HH:MM format')
      .default('09:00'),
    ATTENDANCE_RADIUS_M: z.coerce.number().positive().default(150),
    APP_TIMEZONE: z
      .string()
      .refine((value) => {
        if (/^[+-]/.test(value)) return false;
        try {
          new Intl.DateTimeFormat('en', { timeZone: value });
          return true;
        } catch {
          return false;
        }
      }, 'Must be a valid IANA timezone')
      .default('Africa/Cairo'),
    // Push notifications (defaults to noop in development/test; fcm required in production)
    PUSH_PROVIDER: z.enum(['fcm', 'noop']).optional(),
    FIREBASE_PROJECT_ID: z.string().trim().min(1).optional(),
    FIREBASE_CLIENT_EMAIL: z.string().trim().min(1).optional(),
    FIREBASE_PRIVATE_KEY: z
      .string()
      .trim()
      .min(1)
      .transform((value) => value.replace(/\\n/g, '\n'))
      .optional(),
    // Socket.io multi-replica adapter (opt-in only for >1 API replica; ADR 0002).
    // Not z.coerce.boolean(): Boolean("false") === true.
    SOCKETIO_REDIS_ADAPTER_ENABLED: z
      .enum(['true', 'false'])
      .optional()
      .transform((v) => v === 'true'),
    // Live GPS tracking (M3c)
    GPS_OFFLINE_THRESHOLD_SEC: z.coerce.number().int().positive().default(180),
    // Locked at 90 days per OI-12 (PLAN.md §2b, docs/contracts/ping-schema.md §6,
    // specs/009-m3c-tracking-notifications/spec.md FR-002). Applies only to raw
    // ticket_routes GPS breadcrumbs — never deletes customers, tickets, or history.
    GPS_RETENTION_DAYS: z.coerce.number().int().positive().default(90),
    // Intraday nearest+load-aware suggestions (M3b / #156, feature-flagged off by default)
    // Not z.coerce.boolean(): Boolean("false") === true.
    ENABLE_INTRADAY_SUGGESTIONS: z
      .enum(['true', 'false'])
      .optional()
      .transform((v) => v === 'true'),
    WORK_HOURS_START: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Must be HH:MM format (00:00–23:59)')
      .default('09:00'),
    WORK_HOURS_END: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Must be HH:MM format (00:00–23:59)')
      .default('17:00'),
  })
  .refine((data) => data.REDIS_URL || (data.REDIS_HOST && data.REDIS_PORT), {
    message: 'Either REDIS_URL or both REDIS_HOST and REDIS_PORT are required',
  })
  .refine(
    (data) => data.REFRESH_COOKIE_SAME_SITE !== 'none' || data.REFRESH_COOKIE_SECURE !== false,
    {
      message:
        'REFRESH_COOKIE_SAME_SITE=none requires REFRESH_COOKIE_SECURE=true — browsers reject SameSite=None without Secure',
    },
  )
  .refine((data) => data.WORK_HOURS_START <= data.WORK_HOURS_END, {
    error: 'WORK_HOURS_START must not be later than WORK_HOURS_END',
    path: ['WORK_HOURS_END'],
  })
  .superRefine((data, ctx) => {
    if (data.REPORT_STORAGE_PROVIDER === 'local' && !data.REPORT_STORAGE_DIR) {
      ctx.addIssue({
        code: 'custom',
        path: ['REPORT_STORAGE_DIR'],
        message: 'REPORT_STORAGE_DIR is required for local report storage',
      });
    }
    if (data.EMAIL_PROVIDER === 'smtp') {
      for (const key of ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS'] as const) {
        if (!data[key]) {
          ctx.addIssue({
            code: 'custom',
            path: [key],
            message: `${key} is required when EMAIL_PROVIDER is smtp`,
          });
        }
      }
    }
    if (data.NODE_ENV === 'production' && data.PUSH_PROVIDER !== 'fcm') {
      ctx.addIssue({
        code: 'custom',
        path: ['PUSH_PROVIDER'],
        message: 'PUSH_PROVIDER=fcm is required when NODE_ENV is production',
      });
    }
    if (data.PUSH_PROVIDER === 'fcm' || data.NODE_ENV === 'production') {
      for (const key of [
        'FIREBASE_PROJECT_ID',
        'FIREBASE_CLIENT_EMAIL',
        'FIREBASE_PRIVATE_KEY',
      ] as const) {
        if (!data[key]) {
          ctx.addIssue({
            code: 'custom',
            path: [key],
            message: `${key} is required when PUSH_PROVIDER is fcm`,
          });
        }
      }
    }
    // Production must fail fast when Cloudinary is unconfigured: otherwise
    // StorageModule silently falls back to FakeStorageService and photos /
    // reports are written to ephemeral memory, lost on every restart.
    if (data.NODE_ENV === 'production') {
      for (const key of [
        'CLOUDINARY_CLOUD_NAME',
        'CLOUDINARY_API_KEY',
        'CLOUDINARY_API_SECRET',
      ] as const) {
        if (!data[key]) {
          ctx.addIssue({
            code: 'custom',
            path: [key],
            message: `${key} is required when NODE_ENV is production`,
          });
        }
      }
    }
  })
  .transform((data) => ({
    ...data,
    PUSH_PROVIDER: data.PUSH_PROVIDER ?? ('noop' as const),
  }));

export type EnvConfig = z.infer<typeof envSchema>;
