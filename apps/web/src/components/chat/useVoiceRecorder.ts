import { useCallback, useEffect, useRef, useState } from 'react';

function pickMime(): string {
  const options = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
  return options.find((m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)) ?? '';
}

// Ghi âm tin nhắn thoại bằng micro. stop() trả về tệp để gửi như một tệp đính kèm.
export function useVoiceRecorder() {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const chunks = useRef<Blob[]>([]);
  const timer = useRef<number | null>(null);
  const supported = typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;

  const cleanup = useCallback(() => {
    if (timer.current) window.clearInterval(timer.current);
    timer.current = null;
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    recorder.current = null;
    setRecording(false);
    setSeconds(0);
  }, []);

  useEffect(() => cleanup, [cleanup]);

  const start = useCallback(async () => {
    setError(null);
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.current = s;
      const mime = pickMime();
      const r = new MediaRecorder(s, mime ? { mimeType: mime } : undefined);
      chunks.current = [];
      r.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.current.push(e.data);
      };
      r.start();
      recorder.current = r;
      setRecording(true);
      setSeconds(0);
      timer.current = window.setInterval(() => setSeconds((n) => n + 1), 1000);
    } catch {
      cleanup();
      setError('Chưa được phép dùng micro. Hãy bấm biểu tượng ổ khóa cạnh địa chỉ trang, chọn Micro rồi Cho phép (iPhone: Cài đặt → Safari → Micro).');
    }
  }, [cleanup]);

  const cancel = useCallback(() => {
    const r = recorder.current;
    if (r && r.state !== 'inactive') {
      r.onstop = null;
      r.stop();
    }
    cleanup();
  }, [cleanup]);

  const stop = useCallback((): Promise<File | null> => {
    const r = recorder.current;
    if (!r) return Promise.resolve(null);
    return new Promise((resolve) => {
      r.onstop = () => {
        const type = (r.mimeType || 'audio/webm').split(';')[0];
        const ext = type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm';
        const blob = new Blob(chunks.current, { type });
        cleanup();
        resolve(blob.size > 0 ? new File([blob], `voice-${Date.now()}.${ext}`, { type }) : null);
      };
      r.stop();
    });
  }, [cleanup]);

  return { supported, recording, seconds, error, start, stop, cancel };
}
