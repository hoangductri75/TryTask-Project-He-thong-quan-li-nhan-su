import { Navigate, Route, Routes } from 'react-router';
import AuthProvider from './auth/AuthProvider';
import OrgProvider from './org/OrgProvider';
import RequireAuth from './components/RequireAuth';
import RequireRole from './components/RequireRole';
import AssistantWidget from './components/AssistantWidget';
import AppLayout from './components/layout/AppLayout';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import VerifyEmailPage from './pages/VerifyEmailPage';
import ForgotPasswordPage from './pages/ForgotPasswordPage';
import ResetPasswordPage from './pages/ResetPasswordPage';
import DashboardPage from './pages/DashboardPage';
import EmployeesPage from './pages/EmployeesPage';
import DepartmentsPage from './pages/DepartmentsPage';
import OrgChartPage from './pages/OrgChartPage';
import OrganizationPage from './pages/OrganizationPage';
import MyProfilePage from './pages/MyProfilePage';
import MyPayslipsPage from './pages/MyPayslipsPage';
import AttendancePage from './pages/AttendancePage';
import LeavePage from './pages/LeavePage';
import ApprovalsPage from './pages/ApprovalsPage';
import TasksPage from './pages/TasksPage';
import PayrollPage from './pages/PayrollPage';
import AuditLogPage from './pages/AuditLogPage';
import NotFoundPage from './pages/NotFoundPage';
import AdminOrgsPage from './pages/AdminOrgsPage';
import AdminPaymentsPage from './pages/AdminPaymentsPage';
import AdminSupportPage from './pages/AdminSupportPage';
import AdminLayout from './components/AdminLayout';
import BillingPage from './pages/BillingPage';
import SupportPage from './pages/SupportPage';
import RequirePlatformAdmin from './components/RequirePlatformAdmin';
import { useAuth } from './auth/useAuth';

function GlobalWidgets() {
  const { user } = useAuth();
  if (user?.isPlatformAdmin) return null;
  return <AssistantWidget />;
}

function App() {
  return (
    <AuthProvider>
      <OrgProvider>
        <Routes>
          {/* Trang công khai */}
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/verify-email" element={<VerifyEmailPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />

          {/* Các trang cần đăng nhập, hiển thị trong khung có sidebar + header */}
          <Route element={<RequireAuth />}>
            <Route element={<RequirePlatformAdmin />}>
            <Route element={<AdminLayout />}>
              <Route path="/admin" element={<AdminOrgsPage />} />
              <Route path="/admin/payments" element={<AdminPaymentsPage />} />
              <Route path="/admin/support" element={<AdminSupportPage />} />
            </Route>
          </Route>
            <Route element={<AppLayout />}>
              <Route path="/dashboard" element={<DashboardPage />} />
              <Route path="/me" element={<MyProfilePage />} />
              <Route path="/organization" element={<OrganizationPage />} />
              <Route path="/billing" element={<BillingPage />} />
              <Route path="/support" element={<SupportPage />} />
              <Route path="/payslips" element={<MyPayslipsPage />} />
              <Route path="/org-chart" element={<OrgChartPage />} />
              <Route path="/attendance" element={<AttendancePage />} />
              <Route path="/leave" element={<LeavePage />} />
              <Route path="/tasks" element={<TasksPage />} />

              {/* Trang chỉ dành cho ADMIN và HR */}
              <Route element={<RequireRole roles={['ADMIN', 'HR']} />}>
                <Route path="/employees" element={<EmployeesPage />} />
                <Route path="/payroll" element={<PayrollPage />} />
              </Route>

              {/* Phòng ban và duyệt đơn: Quản lý, HR, ADMIN */}
              <Route element={<RequireRole roles={['ADMIN', 'HR', 'MANAGER']} />}>
                <Route path="/departments" element={<DepartmentsPage />} />
                <Route path="/approvals" element={<ApprovalsPage />} />
              </Route>

              {/* Nhật ký thao tác: chỉ ADMIN */}
              <Route element={<RequireRole roles={['ADMIN']} />}>
                <Route path="/audit" element={<AuditLogPage />} />
              </Route>
            </Route>
          </Route>

          {/* Địa chỉ gốc "/" chuyển sang /dashboard */}
          <Route path="/" element={<Navigate to="/dashboard" replace />} />

          {/* Mọi địa chỉ khác */}
          <Route path="*" element={<NotFoundPage />} />
        </Routes>

        {/* Khung chat nổi, chỉ hiện khi đã đăng nhập */}
        <GlobalWidgets />
      </OrgProvider>
    </AuthProvider>
  );
}

export default App;
