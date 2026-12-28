import { describe, it, expect } from 'vitest';
import { envSchema } from '../../src/config/env.validation.js';

const validEnv = {
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
  REDIS_HOST: 'localhost',
  REDIS_PORT: '6379',
  JWT_ACCESS_SECRET: 'a'.repeat(32),
  JWT_REFRESH_SECRET: 'b'.repeat(32),
  EMAIL_PROVIDER: 'smtp',
  EMAIL_FROM: 'test@example.com',
  SMTP_HOST: 'localhost',
  SMTP_PORT: '1025',
  SMTP_USER: 'test',
  SMTP_PASS: 'test',
};

describe('envSchema validation', () => {
  it('rejects fixed-offset timezones and accepts named IANA zones', () => {
    expect(envSchema.safeParse({ ...validEnv, APP_TIMEZONE: '+02:00' }).success).toBe(false);
    expect(envSchema.safeParse({ ...validEnv, APP_TIMEZONE: 'Africa/Cairo' }).success).toBe(true);
    expect(envSchema.safeParse({ ...validEnv, APP_TIMEZONE: 'UTC' }).success).toBe(true);
  });

  it('parses valid env with REDIS_HOST/PORT', () => {
    const result = envSchema.parse(validEnv);
    expect(result.DATABASE_URL).toBe(validEnv.DATABASE_URL);
    expect(result.REDIS_HOST).toBe('localhost');
    expect(result.REDIS_PORT).toBe(6379);
    expect(result.PORT).toBe(3000);
    expect(result.NODE_ENV).toBe('development');
  });

  it('parses valid env with REDIS_URL', () => {
    const result = envSchema.parse({
      ...validEnv,
      REDIS_URL: 'redis://localhost:6379',
      REDIS_HOST: undefined,
      REDIS_PORT: undefined,
    });
    expect(result.REDIS_URL).toBe('redis://localhost:6379');
  });

  it('throws on missing DATABASE_URL', () => {
    expect(() => envSchema.parse({ ...validEnv, DATABASE_URL: undefined })).toThrow();
  });

  it('throws on missing JWT_ACCESS_SECRET', () => {
    expect(() => envSchema.parse({ ...validEnv, JWT_ACCESS_SECRET: undefined })).toThrow();
  });

  it('throws on short JWT_ACCESS_SECRET', () => {
    expect(() => envSchema.parse({ ...validEnv, JWT_ACCESS_SECRET: 'short' })).toThrow();
  });

  it('throws on invalid EMAIL_FROM', () => {
    expect(() => envSchema.parse({ ...validEnv, EMAIL_FROM: 'not-an-email' })).toThrow();
  });

  it('throws on invalid EMAIL_PROVIDER', () => {
    expect(() => envSchema.parse({ ...validEnv, EMAIL_PROVIDER: 'invalid' })).toThrow();
  });

  it('throws when neither REDIS_URL nor REDIS_HOST/PORT provided', () => {
    expect(() =>
      envSchema.parse({
        ...validEnv,
        REDIS_URL: undefined,
        REDIS_HOST: undefined,
        REDIS_PORT: undefined,
      }),
    ).toThrow('Either REDIS_URL or both REDIS_HOST and REDIS_PORT are required');
  });

  it('throws on invalid DATABASE_URL', () => {
    expect(() => envSchema.parse({ ...validEnv, DATABASE_URL: 'not-a-url' })).toThrow();
  });

  it('throws on invalid REDIS_URL', () => {
    expect(() =>
      envSchema.parse({
        ...validEnv,
        REDIS_URL: 'not-a-url',
        REDIS_HOST: undefined,
        REDIS_PORT: undefined,
      }),
    ).toThrow();
  });

  it('coerces PORT to number', () => {
    const result = envSchema.parse({ ...validEnv, PORT: '4000' });
    expect(result.PORT).toBe(4000);
  });

  it('defaults JWT_EXPIRES_IN values', () => {
    const result = envSchema.parse(validEnv);
    expect(result.JWT_ACCESS_EXPIRES_IN).toBe('15m');
    expect(result.JWT_REFRESH_EXPIRES_IN).toBe('7d');
  });

  it('defaults FRONTEND_URL', () => {
    const result = envSchema.parse(validEnv);
    expect(result.FRONTEND_URL).toBe('http://localhost:3001');
  });

  it('throws when EMAIL_PROVIDER=smtp but SMTP vars are missing', () => {
    expect(() =>
      envSchema.parse({
        ...validEnv,
        SMTP_HOST: undefined,
        SMTP_PORT: undefined,
        SMTP_USER: undefined,
        SMTP_PASS: undefined,
      }),
    ).toThrow('SMTP_HOST is required when EMAIL_PROVIDER is smtp');
  });

  it('rejects EMAIL_PROVIDER values other than smtp', () => {
    expect(() =>
      envSchema.parse({
        ...validEnv,
        EMAIL_PROVIDER: 'sendgrid',
        SMTP_HOST: undefined,
        SMTP_PORT: undefined,
        SMTP_USER: undefined,
        SMTP_PASS: undefined,
      }),
    ).toThrow();
  });

  it("parses REFRESH_COOKIE_SECURE 'false' as boolean false", () => {
    const result = envSchema.parse({ ...validEnv, REFRESH_COOKIE_SECURE: 'false' });
    expect(result.REFRESH_COOKIE_SECURE).toBe(false);
  });

  it("parses REFRESH_COOKIE_SECURE 'true' as boolean true", () => {
    const result = envSchema.parse({ ...validEnv, REFRESH_COOKIE_SECURE: 'true' });
    expect(result.REFRESH_COOKIE_SECURE).toBe(true);
  });

  it("rejects REFRESH_COOKIE_SECURE 'yes'", () => {
    expect(() => envSchema.parse({ ...validEnv, REFRESH_COOKIE_SECURE: 'yes' })).toThrow();
  });

  it('allows missing Cloudinary vars outside production', () => {
    const result = envSchema.parse({
      ...validEnv,
      CLOUDINARY_CLOUD_NAME: undefined,
      CLOUDINARY_API_KEY: undefined,
      CLOUDINARY_API_SECRET: undefined,
    });
    expect(result.NODE_ENV).toBe('development');
  });

  const validProductionFirebaseEnv = {
    PUSH_PROVIDER: 'fcm',
    FIREBASE_PROJECT_ID: 'alfahd-ems-prod',
    FIREBASE_CLIENT_EMAIL: 'firebase-adminsdk@alfahd-ems-prod.iam.gserviceaccount.com',
    FIREBASE_PRIVATE_KEY: '-----BEGIN PRIVATE KEY-----\\nkey-line\\n-----END PRIVATE KEY-----\\n',
  };

  it('defaults PUSH_PROVIDER to noop in development and test', () => {
    expect(envSchema.parse(validEnv).PUSH_PROVIDER).toBe('noop');
    expect(envSchema.parse({ ...validEnv, NODE_ENV: 'test' }).PUSH_PROVIDER).toBe('noop');
  });

  it('rejects unsupported PUSH_PROVIDER values', () => {
    expect(() => envSchema.parse({ ...validEnv, PUSH_PROVIDER: 'apns' })).toThrow();
  });

  it('requires all three Firebase vars when PUSH_PROVIDER=fcm', () => {
    for (const key of [
      'FIREBASE_PROJECT_ID',
      'FIREBASE_CLIENT_EMAIL',
      'FIREBASE_PRIVATE_KEY',
    ] as const) {
      expect(() =>
        envSchema.parse({
          ...validEnv,
          ...validProductionFirebaseEnv,
          [key]: undefined,
        }),
      ).toThrow(`${key} is required when PUSH_PROVIDER is fcm`);
    }
  });

  it('converts escaped newlines in FIREBASE_PRIVATE_KEY', () => {
    const result = envSchema.parse({
      ...validEnv,
      ...validProductionFirebaseEnv,
    });
    expect(result.PUSH_PROVIDER).toBe('fcm');
    expect(result.FIREBASE_PRIVATE_KEY).toBe(
      '-----BEGIN PRIVATE KEY-----\nkey-line\n-----END PRIVATE KEY-----\n',
    );
  });

  it('requires PUSH_PROVIDER=fcm when NODE_ENV=production', () => {
    expect(() =>
      envSchema.parse({
        ...validEnv,
        NODE_ENV: 'production',
        CLOUDINARY_CLOUD_NAME: 'alfahd',
        CLOUDINARY_API_KEY: '123456789',
        CLOUDINARY_API_SECRET: 'secret',
        FIREBASE_PROJECT_ID: 'alfahd-ems-prod',
        FIREBASE_CLIENT_EMAIL: 'firebase-adminsdk@alfahd-ems-prod.iam.gserviceaccount.com',
        FIREBASE_PRIVATE_KEY: '-----BEGIN PRIVATE KEY-----\\nkey\\n-----END PRIVATE KEY-----\\n',
      }),
    ).toThrow('PUSH_PROVIDER=fcm is required when NODE_ENV is production');

    expect(() =>
      envSchema.parse({
        ...validEnv,
        NODE_ENV: 'production',
        CLOUDINARY_CLOUD_NAME: 'alfahd',
        CLOUDINARY_API_KEY: '123456789',
        CLOUDINARY_API_SECRET: 'secret',
        PUSH_PROVIDER: 'noop',
      }),
    ).toThrow('PUSH_PROVIDER=fcm is required when NODE_ENV is production');
  });

  it('requires all three Firebase vars when NODE_ENV=production', () => {
    for (const key of [
      'FIREBASE_PROJECT_ID',
      'FIREBASE_CLIENT_EMAIL',
      'FIREBASE_PRIVATE_KEY',
    ] as const) {
      expect(() =>
        envSchema.parse({
          ...validEnv,
          NODE_ENV: 'production',
          CLOUDINARY_CLOUD_NAME: 'alfahd',
          CLOUDINARY_API_KEY: '123456789',
          CLOUDINARY_API_SECRET: 'secret',
          ...validProductionFirebaseEnv,
          [key]: undefined,
        }),
      ).toThrow(`${key} is required when PUSH_PROVIDER is fcm`);
    }
  });

  it('requires all three Cloudinary vars when NODE_ENV=production', () => {
    for (const key of [
      'CLOUDINARY_CLOUD_NAME',
      'CLOUDINARY_API_KEY',
      'CLOUDINARY_API_SECRET',
    ] as const) {
      expect(() =>
        envSchema.parse({
          ...validEnv,
          NODE_ENV: 'production',
          ...validProductionFirebaseEnv,
          CLOUDINARY_CLOUD_NAME: 'alfahd',
          CLOUDINARY_API_KEY: '123456789',
          CLOUDINARY_API_SECRET: 'secret',
          [key]: undefined,
        }),
      ).toThrow(`${key} is required when NODE_ENV is production`);
    }
  });

  it('parses a fully configured production env', () => {
    const result = envSchema.parse({
      ...validEnv,
      NODE_ENV: 'production',
      ...validProductionFirebaseEnv,
      CLOUDINARY_CLOUD_NAME: 'alfahd',
      CLOUDINARY_API_KEY: '123456789',
      CLOUDINARY_API_SECRET: 'secret',
    });
    expect(result.NODE_ENV).toBe('production');
    expect(result.CLOUDINARY_CLOUD_NAME).toBe('alfahd');
    expect(result.PUSH_PROVIDER).toBe('fcm');
  });

  it('validates MIGRATION_DATABASE_URL, RUN_MIGRATIONS_ON_BOOT, and DRIZZLE_MIGRATIONS_FOLDER', () => {
    expect(
      envSchema.safeParse({
        ...validEnv,
        MIGRATION_DATABASE_URL: 'postgresql://owner:pass@db.example.com:5432/db',
        RUN_MIGRATIONS_ON_BOOT: 'false',
        DRIZZLE_MIGRATIONS_FOLDER: '/app/drizzle',
      }).success,
    ).toBe(true);

    expect(envSchema.safeParse({ ...validEnv, MIGRATION_DATABASE_URL: '' }).success).toBe(false);
    expect(envSchema.safeParse({ ...validEnv, MIGRATION_DATABASE_URL: 'not-a-url' }).success).toBe(
      false,
    );
    expect(envSchema.safeParse({ ...validEnv, RUN_MIGRATIONS_ON_BOOT: 'False' }).success).toBe(
      false,
    );
    expect(envSchema.safeParse({ ...validEnv, RUN_MIGRATIONS_ON_BOOT: '0' }).success).toBe(false);
    expect(envSchema.safeParse({ ...validEnv, DRIZZLE_MIGRATIONS_FOLDER: '' }).success).toBe(false);
  });

  it('validates SOCKETIO_REDIS_ADAPTER_ENABLED as strict boolean string', () => {
    expect(envSchema.parse(validEnv).SOCKETIO_REDIS_ADAPTER_ENABLED).toBe(false);
    expect(
      envSchema.parse({ ...validEnv, SOCKETIO_REDIS_ADAPTER_ENABLED: 'false' })
        .SOCKETIO_REDIS_ADAPTER_ENABLED,
    ).toBe(false);
    expect(
      envSchema.parse({ ...validEnv, SOCKETIO_REDIS_ADAPTER_ENABLED: 'true' })
        .SOCKETIO_REDIS_ADAPTER_ENABLED,
    ).toBe(true);
    expect(
      envSchema.safeParse({ ...validEnv, SOCKETIO_REDIS_ADAPTER_ENABLED: 'yes' }).success,
    ).toBe(false);
  });

  it('validates ENABLE_INTRADAY_SUGGESTIONS as strict boolean string defaulting to false', () => {
    expect(envSchema.parse(validEnv).ENABLE_INTRADAY_SUGGESTIONS).toBe(false);
    expect(
      envSchema.parse({ ...validEnv, ENABLE_INTRADAY_SUGGESTIONS: 'false' })
        .ENABLE_INTRADAY_SUGGESTIONS,
    ).toBe(false);
    expect(
      envSchema.parse({ ...validEnv, ENABLE_INTRADAY_SUGGESTIONS: 'true' })
        .ENABLE_INTRADAY_SUGGESTIONS,
    ).toBe(true);
    expect(envSchema.safeParse({ ...validEnv, ENABLE_INTRADAY_SUGGESTIONS: 'yes' }).success).toBe(
      false,
    );
  });

  it('validates WORK_HOURS_START and WORK_HOURS_END as 24-hour HH:MM strings', () => {
    const defaults = envSchema.parse(validEnv);
    expect(defaults.WORK_HOURS_START).toBe('09:00');
    expect(defaults.WORK_HOURS_END).toBe('17:00');

    expect(
      envSchema.parse({ ...validEnv, WORK_HOURS_START: '00:00', WORK_HOURS_END: '23:59' }),
    ).toMatchObject({ WORK_HOURS_START: '00:00', WORK_HOURS_END: '23:59' });

    for (const bad of ['25:00', '09:60', '9:00', 'invalid']) {
      expect(envSchema.safeParse({ ...validEnv, WORK_HOURS_START: bad }).success).toBe(false);
      expect(envSchema.safeParse({ ...validEnv, WORK_HOURS_END: bad }).success).toBe(false);
    }

    expect(
      envSchema.safeParse({ ...validEnv, WORK_HOURS_START: '09:00', WORK_HOURS_END: '09:00' })
        .success,
    ).toBe(true);
    const inverted = envSchema.safeParse({
      ...validEnv,
      WORK_HOURS_START: '18:00',
      WORK_HOURS_END: '09:00',
    });
    expect(inverted.success).toBe(false);
    if (!inverted.success) {
      expect(inverted.error.issues[0]?.message).toBe(
        'WORK_HOURS_START must not be later than WORK_HOURS_END',
      );
      expect(inverted.error.issues[0]?.path).toEqual(['WORK_HOURS_END']);
    }
  });
});
