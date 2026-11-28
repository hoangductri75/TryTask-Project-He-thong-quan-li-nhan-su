import { Navigate, Route, Routes } from 'react-router';
import AuthProvider from './auth/AuthProvider';
import RequireAuth from './components/RequireAuth';
import RequireRole from './components/RequireRole';
import AppLayout from './components/layout/AppLayout';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import EmployeesPage from './pages/EmployeesPage';
import NotFoundPage from './pages/NotFoundPage';

function App() {
  return (
    <AuthProvider>
      <Routes>
        {/* Trang công khai */}
        <Route path="/login" element={<LoginPage />} />

        {/* Các trang cần đăng nhập, hiển thị trong khung có sidebar + header */}
        <Route element={<RequireAuth />}>
          <Route element={<AppLayout />}>
            <Route path="/dashboard" element={<DashboardPage />} />

            {/* Trang chỉ dành cho ADMIN và HR */}
            <Route element={<RequireRole roles={['ADMIN', 'HR']} />}>
              <Route path="/employees" element={<EmployeesPage />} />
            </Route>
          </Route>
        </Route>

        {/* Địa chỉ gốc "/" chuyển sang /dashboard */}
        <Route path="/" element={<Navigate to="/dashboard" replace />} />

        {/* Mọi địa chỉ khác */}
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </AuthProvider>
  );
}

export default App;