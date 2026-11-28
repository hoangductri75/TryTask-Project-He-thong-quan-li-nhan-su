import { env } from '../config/env.js';

type Mail = { to: string; subject: string; text: string };

// Môi trường phát triển: in thư ra terminal thay vì gửi thật.
// Môi trường thật: TỪ CHỐI, để liên kết xác minh không bao giờ bị in vào log.
// (Dịch vụ gửi email thật sẽ được gắn ở phần triển khai.)
export async function sendMail(mail: Mail): Promise<void> {
  if (env.NODE_ENV === 'production') {
    throw new Error('Chua cau hinh dich vu gui email cho moi truong production');
  }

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