import { useCallback, useEffect, useRef, useState } from 'react';
import { sendSignal } from '../../api/chat';
import { ApiError } from '../../api/http';
import type { CallEvent } from '../../api/chat';

// Chỉ dùng máy chủ STUN công cộng (miễn phí). Mạng công ty chặn nghiêm ngặt có thể cần thêm máy chủ TURN.
const ICE_SERVERS: RTCConfiguration = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };

export type CallState = {
  conversationId: string;
  peerId: string;
  peerName: string;
  video: boolean;
  phase: 'calling' | 'incoming' | 'connecting' | 'connected';
};

// Báo đúng nguyên nhân thay vì một câu chung chung
function callStartError(err: unknown, video: boolean): string {
  if (err instanceof DOMException) {
    if (err.name === 'NotAllowedError') return 'Bạn chưa cho phép dùng micro hoặc camera. Hãy bật quyền trong cài đặt trang web rồi gọi lại.';
    if (err.name === 'NotFoundError') return video ? 'Máy này không tìm thấy micro hoặc camera.' : 'Máy này không tìm thấy micro.';
    if (err.name === 'NotReadableError') return 'Micro hoặc camera đang được ứng dụng khác sử dụng.';
  }
  if (err instanceof ApiError) {
    if (err.status === 409) return 'Người này hiện không trực tuyến, chưa thể gọi.';
    if (err.status === 404) return 'Chỉ gọi được trong cuộc trò chuyện riêng giữa hai người.';
    if (err.status === 429) return 'Bạn thao tác quá nhanh, hãy thử lại sau ít phút.';
  }
  return 'Không thể bắt đầu cuộc gọi. Hãy tải lại trang rồi thử lại.';
}

export function useCall(myUserId: string | undefined) {
  const [call, setCall] = useState<CallState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);

  const pc = useRef<RTCPeerConnection | null>(null);
  const local = useRef<MediaStream | null>(null);
  const pending = useRef<RTCIceCandidateInit[]>([]);
  const callRef = useRef<CallState | null>(null);
  callRef.current = call;

  const cleanup = useCallback(() => {
    pc.current?.close();
    pc.current = null;
    local.current?.getTracks().forEach((t) => t.stop());
    local.current = null;
    pending.current = [];
    setLocalStream(null);
    setRemoteStream(null);
    setMuted(false);
    setCameraOff(false);
    setCall(null);
  }, []);

  const getMedia = useCallback(async (video: boolean) => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video });
    local.current = stream;
    setLocalStream(stream);
    return stream;
  }, []);

  const createPc = useCallback((conversationId: string, stream: MediaStream) => {
    const conn = new RTCPeerConnection(ICE_SERVERS);
    stream.getTracks().forEach((t) => conn.addTrack(t, stream));
    conn.ontrack = (e) => setRemoteStream(e.streams[0] ?? null);
    conn.onicecandidate = (e) => {
      if (e.candidate) void sendSignal(conversationId, 'ice', { data: e.candidate.toJSON() }).catch(() => undefined);
    };
    conn.onconnectionstatechange = () => {
      if (conn.connectionState === 'connected') setCall((c) => (c ? { ...c, phase: 'connected' } : c));
      if (conn.connectionState === 'failed') {
        setError('Không kết nối được cuộc gọi (mạng chặn kết nối trực tiếp).');
        cleanup();
      }
    };
    pc.current = conn;
    return conn;
  }, [cleanup]);

  // Bắt đầu gọi
  const start = useCallback(
    async (conversationId: string, peerId: string, peerName: string, video: boolean) => {
      if (callRef.current) return;
      setError(null);
      if (!navigator.mediaDevices?.getUserMedia) {
        setError('Trình duyệt không hỗ trợ gọi (cần mở bằng HTTPS).');
        return;
      }
      try {
        await getMedia(video);
        setCall({ conversationId, peerId, peerName, video, phase: 'calling' });
        await sendSignal(conversationId, 'invite', { video });
      } catch (err) {
        local.current?.getTracks().forEach((t) => t.stop());
        local.current = null;
        setLocalStream(null);
        setCall(null);
        setError(callStartError(err, video));
      }
    },
    [getMedia],
  );

  // Nhận cuộc gọi đến
  const accept = useCallback(async () => {
    const c = callRef.current;
    if (!c || c.phase !== 'incoming') return;
    try {
      const stream = await getMedia(c.video);
      createPc(c.conversationId, stream);
      setCall({ ...c, phase: 'connecting' });
      await sendSignal(c.conversationId, 'accept');
    } catch {
      setError('Không thể trả lời cuộc gọi (kiểm tra micro, camera).');
      void sendSignal(c.conversationId, 'reject').catch(() => undefined);
      cleanup();
    }
  }, [cleanup, createPc, getMedia]);

  const reject = useCallback(() => {
    const c = callRef.current;
    if (c) void sendSignal(c.conversationId, 'reject').catch(() => undefined);
    cleanup();
  }, [cleanup]);

  const hangup = useCallback(() => {
    const c = callRef.current;
    if (c) void sendSignal(c.conversationId, 'hangup').catch(() => undefined);
    cleanup();
  }, [cleanup]);

  const toggleMute = useCallback(() => {
    const next = !muted;
    local.current?.getAudioTracks().forEach((t) => (t.enabled = !next));
    setMuted(next);
  }, [muted]);

  const toggleCamera = useCallback(() => {
    const next = !cameraOff;
    local.current?.getVideoTracks().forEach((t) => (t.enabled = !next));
    setCameraOff(next);
  }, [cameraOff]);

  // Xử lý tín hiệu từ người kia
  const handleEvent = useCallback(
    async (e: CallEvent) => {
      if (!myUserId || e.from === myUserId) return;
      const c = callRef.current;

      if (e.type === 'invite') {
        if (c) {
          void sendSignal(e.conversationId, 'reject').catch(() => undefined); // đang bận cuộc gọi khác
          return;
        }
        setError(null);
        setCall({ conversationId: e.conversationId, peerId: e.from, peerName: e.fromName, video: e.video, phase: 'incoming' });
        return;
      }
      if (!c || c.conversationId !== e.conversationId) return;

      try {
        if (e.type === 'accept' && c.phase === 'calling' && local.current) {
          const conn = createPc(c.conversationId, local.current);
          setCall({ ...c, phase: 'connecting' });
          const offer = await conn.createOffer();
          await conn.setLocalDescription(offer);
          await sendSignal(c.conversationId, 'offer', { data: offer });
        } else if (e.type === 'offer' && pc.current) {
          await pc.current.setRemoteDescription(e.data as RTCSessionDescriptionInit);
          for (const cand of pending.current) await pc.current.addIceCandidate(cand);
          pending.current = [];
          const answer = await pc.current.createAnswer();
          await pc.current.setLocalDescription(answer);
          await sendSignal(c.conversationId, 'answer', { data: answer });
        } else if (e.type === 'answer' && pc.current) {
          await pc.current.setRemoteDescription(e.data as RTCSessionDescriptionInit);
          for (const cand of pending.current) await pc.current.addIceCandidate(cand);
          pending.current = [];
        } else if (e.type === 'ice') {
          const cand = e.data as RTCIceCandidateInit;
          if (pc.current?.remoteDescription) await pc.current.addIceCandidate(cand);
          else pending.current.push(cand);
        } else if (e.type === 'reject') {
          setError(`${c.peerName} đã từ chối cuộc gọi.`);
          cleanup();
        } else if (e.type === 'hangup') {
          cleanup();
        }
      } catch {
        setError('Cuộc gọi bị lỗi.');
        cleanup();
      }
    },
    [cleanup, createPc, myUserId],
  );

  // Rời trang thì kết thúc cuộc gọi
  useEffect(() => () => cleanup(), [cleanup]);

  return { call, error, setError, localStream, remoteStream, muted, cameraOff, start, accept, reject, hangup, toggleMute, toggleCamera, handleEvent };
}
