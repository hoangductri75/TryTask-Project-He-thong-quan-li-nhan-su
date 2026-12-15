import { useCallback, useEffect, useState } from 'react';
import { MapPin, Trash2 } from 'lucide-react';
import { ApiError } from '../api/http';
import {
  createOffice,
  deleteOffice,
  getAttendanceSettings,
  saveAttendanceSettings,
  updateOffice,
} from '../api/attendance';
import type { AttendanceSettings, Office } from '../api/attendance';
import { getPosition } from '../utils/geo';
import OfficeMap from './OfficeMap';
import './AttendanceSettingsPanel.css';

const texts: Record<string, string> = {
  'Hay them it nhat mot van phong truoc khi bat kiem tra vi tri': 'Hãy thêm ít nhất một văn phòng trước khi bật kiểm tra vị trí.',
  'Khong the xoa van phong cuoi cung khi dang bat kiem tra vi tri': 'Không thể xóa văn phòng cuối cùng khi đang bật kiểm tra vị trí.',
};

function msg(err: unknown): string {
  if (err instanceof ApiError) return texts[err.serverMessage ?? ''] ?? err.message;
  return 'Đã xảy ra lỗi không xác định.';
}

type Draft = { id: string | null; name: string; latitude: number; longitude: number; radiusM: number };

const DEFAULT_CENTER = { latitude: 21.0285, longitude: 105.8542 }; // Hà Nội

export default function AttendanceSettingsPanel() {
  const [settings, setSettings] = useState<AttendanceSettings | null>(null);
  const [offices, setOffices] = useState<Office[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await getAttendanceSettings();
      setSettings(r.settings);
      setOffices(r.offices);
    } catch (err) {
      setError(msg(err));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const toggle = async (key: keyof AttendanceSettings) => {
    if (!settings) return;
    const next = { ...settings, [key]: !settings[key] };
    setError(null);
    try {
      await saveAttendanceSettings(next);
      setSettings(next);
    } catch (err) {
      setError(msg(err));
    }
  };

  const startNew = async () => {
    let center = offices[0] ? { latitude: offices[0].latitude, longitude: offices[0].longitude } : DEFAULT_CENTER;
    try {
      const p = await getPosition();
      center = { latitude: p.lat, longitude: p.lng };
    } catch {
      /* dùng vị trí mặc định */
    }
    setDraft({ id: null, name: '', ...center, radiusM: 100 });
  };

  const useHere = async () => {
    try {
      const p = await getPosition();
      setDraft((d) => (d ? { ...d, latitude: p.lat, longitude: p.lng } : d));
    } catch {
      setError('Không lấy được vị trí hiện tại. Hãy bấm trực tiếp lên bản đồ để chọn.');
    }
  };

  const save = async () => {
    if (!draft) return;
    if (draft.name.trim().length < 1) return setError('Hãy đặt tên cho văn phòng.');
    setBusy(true);
    setError(null);
    const body = { name: draft.name.trim(), latitude: draft.latitude, longitude: draft.longitude, radiusM: draft.radiusM };
    try {
      if (draft.id) await updateOffice(draft.id, body);
      else await createOffice(body);
      setDraft(null);
      await load();
    } catch (err) {
      setError(msg(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (o: Office) => {
    if (!window.confirm(`Xóa văn phòng "${o.name}"?`)) return;
    setError(null);
    try {
      await deleteOffice(o.id);
      await load();
    } catch (err) {
      setError(msg(err));
    }
  };

  if (!settings) return error ? <div className="alert-error">{error}</div> : null;

  const switches: { key: keyof AttendanceSettings; label: string }[] = [
    { key: 'requireLocation', label: 'Kiểm tra vị trí khi chấm công' },
    { key: 'requirePhoto', label: 'Chụp ảnh khi chấm công' },
    { key: 'allowWfh', label: 'Cho phép đăng ký làm việc tại nhà' },
  ];

  return (
    <section className="section att-settings">
      <div className="section-head">
        <h2 className="section-title">Cài đặt chấm công</h2>
      </div>
      <div className="att-switches">
        {switches.map((s) => (
          <label key={s.key} className="att-switch">
            <input type="checkbox" checked={settings[s.key]} onChange={() => void toggle(s.key)} />
            <span>{s.label}</span>
          </label>
        ))}
      </div>

      {error && (
        <div className="alert-error" role="alert">
          {error}
        </div>
      )}

      <div className="section-head" style={{ marginTop: 16 }}>
        <h3 className="section-title">Văn phòng</h3>
        <button className="btn-outline" onClick={() => void startNew()}>
          Thêm văn phòng
        </button>
      </div>

      {offices.length === 0 && !draft && <div className="empty-state">Chưa có văn phòng nào.</div>}

      <ul className="office-list">
        {offices.map((o) => (
          <li key={o.id}>
            <MapPin size={16} />
            <span className="office-name">
              {o.name} · {o.radiusM} m
            </span>
            <button
              className="btn-outline"
              onClick={() => setDraft({ id: o.id, name: o.name, latitude: o.latitude, longitude: o.longitude, radiusM: o.radiusM })}
            >
              Sửa
            </button>
            <button className="btn-outline" aria-label="Xóa" onClick={() => void remove(o)}>
              <Trash2 size={14} />
            </button>
          </li>
        ))}
      </ul>

      {draft && (
        <div className="office-editor">
          <label>
            Tên văn phòng
            <input className="input" value={draft.name} maxLength={80} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
          </label>
          <label>
            Bán kính cho phép (m)
            <input
              className="input"
              type="number"
              min={20}
              max={1000}
              value={draft.radiusM}
              onChange={(e) => setDraft({ ...draft, radiusM: Math.min(1000, Math.max(20, Number(e.target.value) || 100)) })}
            />
          </label>
          <OfficeMap
            lat={draft.latitude}
            lng={draft.longitude}
            radiusM={draft.radiusM}
            onPick={(latitude, longitude) => setDraft((d) => (d ? { ...d, latitude, longitude } : d))}
          />
          <div className="office-editor-actions">
            <button className="btn-outline" onClick={() => void useHere()}>
              Dùng vị trí hiện tại
            </button>
            <button className="btn-outline" onClick={() => setDraft(null)}>
              Hủy
            </button>
            <button className="btn-primary btn-primary--inline" onClick={() => void save()} disabled={busy}>
              {busy ? 'Đang lưu...' : 'Lưu'}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
