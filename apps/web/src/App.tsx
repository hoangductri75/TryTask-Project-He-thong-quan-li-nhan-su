import { useState } from 'react';

// Mô tả hình dạng dữ liệu Backend trả về
type HealthResponse = {
  status: string;
  message: string;
};

function App() {
  // state = "bộ nhớ" của component; khi đổi giá trị, giao diện tự cập nhật
  const [data, setData] = useState<HealthResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const checkApi = async () => {
    setLoading(true);
    setError(null);
    try {
      // Gửi request GET tới Backend
      const res = await fetch('http://localhost:3000/health');
      if (!res.ok) {
        throw new Error(`Server tra ve ma loi ${res.status}`);
      }
      const json: HealthResponse = await res.json();
      setData(json);
    } catch (err) {
      setData(null);
      setError(err instanceof Error ? err.message : 'Khong ket noi duoc Backend');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ padding: 32, fontFamily: 'sans-serif' }}>
      <h1>HRM System</h1>

      <button onClick={checkApi} disabled={loading}>
        {loading ? 'Dang kiem tra...' : 'Kiem tra Backend'}
      </button>

      {data && (
        <p style={{ color: 'green' }}>
          ✔ {data.message} (status: {data.status})
        </p>
      )}
      {error && <p style={{ color: 'red' }}>✘ {error}</p>}
    </div>
  );
}

export default App;