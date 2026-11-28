import nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';
import { env } from '../config/env.js';

type Mail = { to: string; subject: string; text: string };

let transporter: Transporter | null = null;

// Tạo "người đưa thư" SMTP một lần; trả null nếu chưa cấu hình SMTP
function getTransporter(): Transporter | null {
  if (!env.SMTP_HOST) return null;

  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_PORT === 465, // cổng 465: mã hóa ngay từ đầu
      requireTLS: env.SMTP_PORT !== 465, // các cổng khác (587): bắt buộc nâng lên mã hóa TLS
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS ?? '' } : undefined,
    });
  }
  return transporter;
}

// Địa chỉ người gửi mặc định: no-reply@<tên miền của APP_URL>
function defaultFrom(): string {
  return `TryTask <no-reply@${new URL(env.APP_URL).hostname}>`;
}

export async function sendMail(mail: Mail): Promise<void> {
  const smtp = getTransporter();

  if (smtp) {
    await smtp.sendMail({
      from: env.MAIL_FROM ?? defaultFrom(),
      to: mail.to,
      subject: mail.subject,
      text: mail.text,
    });
    return;
  }

  // Chưa cấu hình SMTP:
  // - môi trường thật: TỪ CHỐI, để liên kết xác minh không bao giờ bị in vào log
  if (env.NODE_ENV === 'production') {
    throw new Error('Chua cau hinh dich vu gui email (SMTP) cho moi truong production');
  }

  // - môi trường phát triển: in thư ra terminal thay vì gửi thật
  console.log(
    [
      '',
      '========== EMAIL (chỉ hiện ở môi trường phát triển) ==========',
      `Đến: ${mail.to}`,
      `Tiêu đề: ${mail.subject}`,
      '',
      mail.text,
      '==============================================================',
      '',
    ].join('\n'),
  );
}