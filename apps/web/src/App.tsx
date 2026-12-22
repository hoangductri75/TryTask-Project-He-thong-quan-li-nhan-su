import { Navigate, Route, Routes, useLocation } from 'react-router';
import AuthProvider from './auth/AuthProvider';
import OrgProvider from './org/OrgProvider';
import RequireAuth from './components/RequireAuth';
import RequirePermission from './components/RequirePermission';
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
import JoinPage from './pages/JoinPage';
import MyProfilePage from './pages/MyProfilePage';
import MyPayslipsPage from './pages/MyPayslipsPage';
import AnnouncementsPage from './pages/AnnouncementsPage';
import AttendancePage from './pages/AttendancePage';
import AttendanceManagePage from './pages/AttendanceManagePage';
import AttendanceSettingsPage from './pages/AttendanceSettingsPage';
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
import ChatApp from './components/chat/ChatApp';
import ChatPage from './pages/ChatPage';
import { useAuth } from './auth/useAuth';

function GlobalWidgets() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  // Khu quản trị ứng dụng không có trợ lý; ở giao diện người dùng thì chủ ứng dụng vẫn dùng bình thường
  if (!user || pathname.startsWith('/admin')) return null;
  // Bong bóng chat nội bộ ở góc dưới phải; trợ lý mở từ biểu tượng trên thanh đầu trang
  // Trang Tin nhắn đã có khung chat đầy đủ nên không hiện thêm bong bóng
  if (pathname.startsWith('/chat')) return null;
  return <ChatApp variant="panel" />;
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
              <Route path="/admin/audit" element={<AuditLogPage scope="platform" />} />
            </Route>
          </Route>
            <Route element={<AppLayout />}>
              <Route path="/dashboard" element={<DashboardPage />} />
              <Route path="/me" element={<MyProfilePage />} />
              <Route path="/organization" element={<OrganizationPage />} />
              <Route path="/join" element={<JoinPage />} />
              <Route path="/billing" element={<BillingPage />} />
              <Route path="/support" element={<SupportPage />} />
              <Route path="/payslips" element={<MyPayslipsPage />} />
              <Route path="/org-chart" element={<OrgChartPage />} />
              <Route path="/attendance" element={<AttendancePage />} />
              <Route path="/leave" element={<LeavePage />} />
              <Route path="/tasks" element={<TasksPage />} />
              <Route path="/chat" element={<ChatPage />} />
              <Route path="/announcements" element={<AnnouncementsPage />} />

              {/* Các trang quản lý: phân quyền theo vai trò trong tổ chức đang chọn */}
              <Route element={<RequirePermission anyOf={['employees.view_all', 'employees.manage']} />}>
                <Route path="/employees" element={<EmployeesPage />} />
              </Route>
              <Route element={<RequirePermission anyOf={['payroll.view', 'payroll.manage', 'payroll.finalize']} />}>
                <Route path="/payroll" element={<PayrollPage />} />
              </Route>
              <Route
                element={
                  <RequirePermission
                    anyOf={[
                      'employees.view_all',
                      'employees.manage',
                      'departments.manage',
                      'attendance.view_team',
                      'attendance.view_all',
                      'leave.approve_team',
                      'leave.approve_all',
                    ]}
                  />
                }
              >
                <Route path="/departments" element={<DepartmentsPage />} />
              </Route>
              <Route
                element={
                  <RequirePermission
                    anyOf={['attendance.view_team', 'attendance.view_all', 'employees.view_all', 'employees.manage']}
                  />
                }
              >
                <Route path="/attendance/manage" element={<AttendanceManagePage />} />
              </Route>
              <Route element={<RequirePermission anyOf={['attendance.view_team', 'attendance.view_all', 'employees.manage']} />}>
                <Route path="/attendance/manage/settings" element={<AttendanceSettingsPage />} />
              </Route>
              <Route element={<RequirePermission anyOf={['leave.approve_team', 'leave.approve_all']} />}>
                <Route path="/approvals" element={<ApprovalsPage />} />
              </Route>

              {/* Nhật ký thao tác: chỉ chủ sở hữu tổ chức */}
              <Route element={<RequirePermission ownerOnly />}>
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
