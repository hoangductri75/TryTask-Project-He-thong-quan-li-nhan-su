import { useEffect, useRef } from 'react';
import { Mic, MicOff, Phone, PhoneOff, Video, VideoOff } from 'lucide-react';
import type { CallState } from './useCall';

type Props = {
  call: CallState;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  muted: boolean;
  cameraOff: boolean;
  onAccept: () => void;
  onReject: () => void;
  onHangup: () => void;
  onToggleMute: () => void;
  onToggleCamera: () => void;
};

function StreamVideo({ stream, muted, className }: { stream: MediaStream | null; muted?: boolean; className?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream;
  }, [stream]);
  return <video ref={ref} className={className} autoPlay playsInline muted={muted} />;
}

const phaseText = {
  calling: 'Đang gọi...',
  incoming: 'Cuộc gọi đến',
  connecting: 'Đang kết nối...',
  connected: 'Đang trò chuyện',
} as const;

export default function CallOverlay(p: Props) {
  const { call } = p;
  return (
    <div className="call-overlay" role="dialog" aria-label="Cuộc gọi">
      <div className="call-card">
        <div className="call-top">
          <strong>{call.peerName}</strong>
          <span>
            {phaseText[call.phase]} · {call.video ? 'Video' : 'Thoại'}
          </span>
        </div>

        <div className="call-stage">
          {/* Luôn có phần tử phát âm thanh của người kia, kể cả cuộc gọi thoại */}
          <StreamVideo stream={p.remoteStream} className={call.video ? 'call-remote' : 'call-remote call-remote--audio'} />
          {call.video && p.localStream && <StreamVideo stream={p.localStream} muted className="call-local" />}
          {!call.video && <div className="call-avatar">{call.peerName.charAt(0).toUpperCase()}</div>}
        </div>

        <div className="call-actions">
          {call.phase === 'incoming' ? (
            <>
              <button type="button" className="call-btn call-btn--accept" onClick={p.onAccept} aria-label="Trả lời">
                <Phone size={22} />
              </button>
              <button type="button" className="call-btn call-btn--end" onClick={p.onReject} aria-label="Từ chối">
                <PhoneOff size={22} />
              </button>
            </>
          ) : (
            <>
              <button type="button" className="call-btn" onClick={p.onToggleMute} aria-label={p.muted ? 'Bật micro' : 'Tắt micro'}>
                {p.muted ? <MicOff size={22} /> : <Mic size={22} />}
              </button>
              {call.video && (
                <button type="button" className="call-btn" onClick={p.onToggleCamera} aria-label={p.cameraOff ? 'Bật camera' : 'Tắt camera'}>
                  {p.cameraOff ? <VideoOff size={22} /> : <Video size={22} />}
                </button>
              )}
              <button type="button" className="call-btn call-btn--end" onClick={p.onHangup} aria-label="Kết thúc">
                <PhoneOff size={22} />
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
