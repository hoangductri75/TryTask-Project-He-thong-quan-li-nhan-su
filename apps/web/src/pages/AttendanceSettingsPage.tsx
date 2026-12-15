import { Link } from 'react-router';
import { ArrowLeft } from 'lucide-react';
import AttendanceSettingsPanel from '../components/AttendanceSettingsPanel';

export default function AttendanceSettingsPage() {
  return (
    <div>
      <Link to="/attendance/manage" className="person-link" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
        <ArrowLeft size={16} /> Chấm công nhân viên
      </Link>
      <div className="page-header">
        <h1>Cài đặt chấm công</h1>
        <p>Bật tắt kiểm tra vị trí, chụp ảnh, làm việc tại nhà và đặt vị trí các văn phòng</p>
      </div>
      <AttendanceSettingsPanel />
    </div>
  );
}
