import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import nodemailer, { type Transporter } from 'nodemailer';

export interface SendEmailOptions {
  to: string | string[];
  subject: string;
  text: string;
  html?: string;
}

export const EMAIL_TRANSPORTER = 'EMAIL_TRANSPORTER';

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);
  private readonly transporter: Transporter;
  private readonly from: string;

  constructor(
    private readonly configService: ConfigService,
    @Optional() @Inject(EMAIL_TRANSPORTER) transporter?: Transporter,
  ) {
    this.from =
      this.configService.get<string>('SMTP_FROM') ??
      this.configService.getOrThrow<string>('EMAIL_FROM');

    if (transporter) {
      this.transporter = transporter;
    } else {
      const port = this.configService.getOrThrow<number>('SMTP_PORT');
      this.transporter = nodemailer.createTransport({
        host: this.configService.getOrThrow<string>('SMTP_HOST'),
        port,
        secure: port === 465,
        auth: {
          user: this.configService.getOrThrow<string>('SMTP_USER'),
          pass: this.configService.getOrThrow<string>('SMTP_PASS'),
        },
      });
    }
  }

  async send(options: SendEmailOptions): Promise<void> {
    const providerName = this.configService.get<string>('EMAIL_PROVIDER') ?? 'unknown';
    const recipients = Array.isArray(options.to) ? options.to.join(',') : options.to;
    try {
      await this.transporter.sendMail({
        from: this.from,
        to: options.to,
        subject: options.subject,
        text: options.text,
        ...(options.html !== undefined ? { html: options.html } : {}),
      });
      this.logger.log(
        `Email sent via ${providerName} to ${recipients} subject="${options.subject}"`,
      );
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `Email send via ${providerName} to ${recipients} subject="${options.subject}" failed: ${reason}`,
      );
      throw error;
    }
  }
}
