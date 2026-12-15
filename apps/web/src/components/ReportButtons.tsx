import { useState } from 'react';
import { Download, FileText } from 'lucide-react';
import { ApiError } from '../api/http';
import { exportExcel, exportPdf } from '../utils/reportExport';
import type { Report } from '../utils/reportExport';

type Props = {
  load: () => Promise<Report>; // lấy dữ liệu báo cáo (gọi khi bấm nút)
  disabled?: boolean;
};

// Hai nút xuất báo cáo: Excel và PDF
export default function ReportButtons({ load, disabled }: Props) {
  const [busy, setBusy] = useState<'xlsx' | 'pdf' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (kind: 'xlsx' | 'pdf') => {
    setBusy(kind);
    setError(null);
    try {
      const report = await load();
      if (kind === 'xlsx') exportExcel(report);
      else exportPdf(report);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không xuất được báo cáo.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <span className="report-buttons">
      <button type="button" className="btn-outline btn-with-icon" disabled={disabled || busy !== null} onClick={() => void run('xlsx')}>
        <Download size={16} aria-hidden="true" /> Xuất Excel
      </button>
      <button type="button" className="btn-outline btn-with-icon" disabled={disabled || busy !== null} onClick={() => void run('pdf')}>
        <FileText size={16} aria-hidden="true" /> Xuất PDF
      </button>
      {error && (
        <span className="alert-error" role="alert">
          {error}
        </span>
      )}
    </span>
  );
}
