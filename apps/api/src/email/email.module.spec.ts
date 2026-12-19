import { Logger } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import nodemailer, { type Transporter } from 'nodemailer';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EmailModule } from './email.module.js';
import { EMAIL_TRANSPORTER, EmailService } from './email.service.js';

vi.mock('nodemailer', () => ({
  default: {
    createTransport: vi.fn(),
  },
}));

const smtpValues = {
  EMAIL_PROVIDER: 'smtp',
  EMAIL_FROM: 'noreply@alfahd.local',
  SMTP_HOST: 'smtp.alfahd.local',
  SMTP_PORT: 587,
  SMTP_USER: 'test-user',
  SMTP_PASS: 'test-pass',
};

function configService(values: Record<string, unknown>): ConfigService {
  return {
    get: (key: string, defaultValue?: unknown) => values[key] ?? defaultValue,
    getOrThrow: (key: string) => {
      const value = values[key];
      if (value === undefined || value === null) {
        throw new Error(`Configuration key "${key}" does not exist`);
      }
      return value;
    },
  } as unknown as ConfigService;
}

function mockTransporter(): Transporter & { sendMail: ReturnType<typeof vi.fn> } {
  return { sendMail: vi.fn().mockResolvedValue({}) } as unknown as Transporter & {
    sendMail: ReturnType<typeof vi.fn>;
  };
}

describe('EmailModule & EmailService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('delegates send to the injected transporter with correct payload', async () => {
    const transporter = mockTransporter();
    const service = new EmailService(configService({ ...smtpValues }), transporter);

    await service.send({
      to: 'user@example.com',
      subject: 'Password Reset',
      text: 'reset body',
      html: '<p>reset body</p>',
    });

    expect(transporter.sendMail).toHaveBeenCalledWith({
      from: 'noreply@alfahd.local',
      to: 'user@example.com',
      subject: 'Password Reset',
      text: 'reset body',
      html: '<p>reset body</p>',
    });
  });

  it('supports multiple recipients and omits html when absent', async () => {
    const transporter = mockTransporter();
    const service = new EmailService(configService({ ...smtpValues }), transporter);

    await service.send({
      to: ['a@example.com', 'b@example.com'],
      subject: 'Hello',
      text: 'hi',
    });

    expect(transporter.sendMail).toHaveBeenCalledWith({
      from: 'noreply@alfahd.local',
      to: ['a@example.com', 'b@example.com'],
      subject: 'Hello',
      text: 'hi',
    });
  });

  it('prefers SMTP_FROM over EMAIL_FROM when both are set', async () => {
    const transporter = mockTransporter();
    const service = new EmailService(
      configService({ ...smtpValues, SMTP_FROM: 'override@alfahd.local' }),
      transporter,
    );

    await service.send({ to: 'user@example.com', subject: 'Hi', text: 'body' });

    expect(transporter.sendMail).toHaveBeenCalledWith({
      from: 'override@alfahd.local',
      to: 'user@example.com',
      subject: 'Hi',
      text: 'body',
    });
  });

  it('creates a Nodemailer SMTP transporter with secure=false for non-465 ports', () => {
    const created = mockTransporter();
    vi.mocked(nodemailer.createTransport).mockReturnValue(created);

    new EmailService(configService({ ...smtpValues, SMTP_PORT: 587 }));

    expect(nodemailer.createTransport).toHaveBeenCalledWith({
      host: 'smtp.alfahd.local',
      port: 587,
      secure: false,
      auth: { user: 'test-user', pass: 'test-pass' },
    });
  });

  it('creates a Nodemailer SMTP transporter with secure=true for port 465', () => {
    const created = mockTransporter();
    vi.mocked(nodemailer.createTransport).mockReturnValue(created);

    new EmailService(configService({ ...smtpValues, SMTP_PORT: 465 }));

    expect(nodemailer.createTransport).toHaveBeenCalledWith({
      host: 'smtp.alfahd.local',
      port: 465,
      secure: true,
      auth: { user: 'test-user', pass: 'test-pass' },
    });
  });

  it('logs info with recipient and subject on success and never logs the body', async () => {
    const logSpy = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => {});
    const transporter = mockTransporter();
    const service = new EmailService(configService({ ...smtpValues }), transporter);

    await service.send({
      to: ['a@example.com', 'b@example.com'],
      subject: 'Password Reset',
      text: 'super-secret-body',
    });

    expect(logSpy).toHaveBeenCalledTimes(1);
    const message = String(logSpy.mock.calls[0]?.[0] ?? '');
    expect(message).toContain('smtp');
    expect(message).toContain('a@example.com,b@example.com');
    expect(message).toContain('Password Reset');
    expect(message).not.toContain('super-secret-body');
    logSpy.mockRestore();
  });

  it('logs warn and rethrows on failure without logging the body', async () => {
    const warnSpy = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
    const transporter = mockTransporter();
    transporter.sendMail.mockRejectedValue(new Error('SMTP unavailable'));
    const service = new EmailService(configService({ ...smtpValues }), transporter);

    await expect(
      service.send({ to: 'user@example.com', subject: 'Hi', text: 'super-secret-body' }),
    ).rejects.toThrow('SMTP unavailable');

    expect(warnSpy).toHaveBeenCalledTimes(1);
    const message = String(warnSpy.mock.calls[0]?.[0] ?? '');
    expect(message).toContain('user@example.com');
    expect(message).toContain('Hi');
    expect(message).toContain('SMTP unavailable');
    expect(message).not.toContain('super-secret-body');
    warnSpy.mockRestore();
  });

  it('wires EmailService through Nest DI and logs the provider on module init', async () => {
    const created = mockTransporter();
    vi.mocked(nodemailer.createTransport).mockReturnValue(created);
    const logSpy = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => {});

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          load: [() => ({ ...smtpValues })],
        }),
        EmailModule,
      ],
    }).compile();

    await moduleRef.init();
    expect(moduleRef.get(EmailService)).toBeInstanceOf(EmailService);
    expect(logSpy).toHaveBeenCalledWith('Using email provider: smtp');

    logSpy.mockRestore();
    await moduleRef.close();
  });

  it('allows injecting EMAIL_TRANSPORTER via Nest DI', async () => {
    const transporter = mockTransporter();

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          load: [() => ({ ...smtpValues })],
        }),
      ],
      providers: [{ provide: EMAIL_TRANSPORTER, useValue: transporter }, EmailService],
    }).compile();

    const service = moduleRef.get(EmailService);
    await service.send({ to: 'di@example.com', subject: 'DI Test', text: 'hello' });

    expect(nodemailer.createTransport).not.toHaveBeenCalled();
    expect(transporter.sendMail).toHaveBeenCalledWith({
      from: 'noreply@alfahd.local',
      to: 'di@example.com',
      subject: 'DI Test',
      text: 'hello',
    });
    await moduleRef.close();
  });
});
