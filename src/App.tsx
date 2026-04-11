import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { CssBaseline, CircularProgress, Box } from '@mui/material';
import { ThemeModeProvider } from './contexts/ThemeContext';
import { LanguageProvider } from './contexts/LanguageContext';
import { TenantProvider } from './contexts/TenantContext';
import { AuthProvider } from './contexts/AuthContext';
import { ViewAsProvider } from './contexts/ViewAsContext';
import { LeaveProvider } from './contexts/LeaveContext';
import { NotificationProvider } from './contexts/NotificationContext';
import { ConfirmProvider } from './contexts/ConfirmContext';
import { Toaster } from 'sonner';
import ProtectedRoute from './components/ProtectedRoute';
import FeatureGuard from './components/FeatureGuard';
import MainLayout from './layouts/MainLayout';
import { useAuth } from './contexts/AuthContext';

const Login = lazy(() => import('./pages/Login'));
const SuperAdminLogin = lazy(() => import('./pages/SuperAdminLogin'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const StaffDashboard = lazy(() => import('./pages/staff/StaffDashboard'));
const StaffDirectory = lazy(() => import('./pages/StaffDirectory'));
const ShiftRoster = lazy(() => import('./pages/ShiftRoster'));
const StaffSchedule = lazy(() => import('./pages/staff/StaffSchedule'));
const AddEmployee = lazy(() => import('./pages/AddEmployee'));
const Departments = lazy(() => import('./pages/Departments'));
const Attendance = lazy(() => import('./pages/Attendance'));
const AttendanceAutomation = lazy(() => import('./pages/AttendanceAutomation'));
const StaffAttendance = lazy(() => import('./pages/staff/StaffAttendance'));
const Payroll = lazy(() => import('./pages/Payroll'));
const StaffPayroll = lazy(() => import('./pages/staff/StaffPayroll'));
const PayrollAdjustments = lazy(() => import('./pages/PayrollAdjustments'));
const Settings = lazy(() => import('./pages/Settings'));
const AccessControl = lazy(() => import('./pages/AccessControl'));
const LeaveManagement = lazy(() => import('./pages/staff/LeaveManagement'));
const LeaveDashboard = lazy(() => import('./pages/LeaveDashboard'));
const LeaveAnalytics = lazy(() => import('./pages/LeaveAnalytics'));
const StaffProfile = lazy(() => import('./pages/staff/StaffProfile'));
const Compliance = lazy(() => import('./pages/Compliance'));
const ShiftManagement = lazy(() => import('./pages/ShiftManagement'));
const Recruitment = lazy(() => import('./pages/Recruitment'));
const Reports = lazy(() => import('./pages/Reports'));
const OrganizationChart = lazy(() => import('./pages/OrganizationChart'));
const Performance = lazy(() => import('./pages/Performance'));
const Announcements = lazy(() => import('./pages/Announcements'));
const AccountingMessages = lazy(() => import('./pages/AccountingMessages'));
const Permissions = lazy(() => import('./pages/Permissions'));
const SuperAdminDashboard = lazy(() => import('./pages/SuperAdminDashboard'));
const NotSubscribed = lazy(() => import('./pages/NotSubscribed'));

function PageLoader() {
  return (
    <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '60vh' }}>
      <CircularProgress size={32} sx={{ color: '#6B7280' }} />
    </Box>
  );
}

function DashboardRouter() {
  const { user } = useAuth();
  if (user?.roleName === 'STAFF') return <StaffDashboard />;
  return <Dashboard />;
}

function PayrollRouter() {
  const { user } = useAuth();
  if (user?.roleName === 'STAFF') return <StaffPayroll />;
  return <Payroll />;
}

function ScheduleRouter() {
  const { user } = useAuth();
  if (user?.roleName === 'STAFF') return <StaffSchedule />;
  return <ShiftRoster />;
}

function AttendanceRouter() {
  const { user } = useAuth();
  if (user?.roleName === 'STAFF') return <StaffAttendance />;
  return <Attendance />;
}

function AppRoutes() {
  const { isAuthenticated, user } = useAuth();

  // ── Not authenticated ──────────────────────────────────────────────────────
  if (!isAuthenticated) {
    return (
      <Suspense fallback={<PageLoader />}>
        <Routes>
          <Route path="/" element={<Navigate to="/login" replace />} />
          <Route path="/login" element={<Login />} />
          <Route path="/system-admin-door" element={<SuperAdminLogin />} />
          {/* Redirect direct /super-admin hits to the correct login door */}
          <Route path="/super-admin" element={<Navigate to="/system-admin-door" replace />} />
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </Suspense>
    );
  }

  // ── Platform admin ─────────────────────────────────────────────────────────
  // Has access to BOTH the super-admin panel AND all regular tenant routes so
  // they can inspect/test any tenant page without being forcefully redirected.
  if (user?.isPlatformAdmin) {
    return (
      <Routes>
        {/* Super-admin panel (standalone, no MainLayout) */}
        <Route path="/super-admin" element={
          <Suspense fallback={<PageLoader />}><SuperAdminDashboard /></Suspense>
        } />
        <Route path="/system-admin-door" element={<Navigate to="/super-admin" replace />} />
        <Route path="/login" element={<Navigate to="/super-admin" replace />} />

        {/* All regular tenant routes — platform admin can browse freely */}
        <Route path="/" element={<MainLayout />}>
          <Route index element={
            <Suspense fallback={<PageLoader />}><DashboardRouter /></Suspense>
          } />
          <Route path="not-subscribed" element={
            <Suspense fallback={<PageLoader />}><NotSubscribed /></Suspense>
          } />
          <Route path="staff" element={<Suspense fallback={<PageLoader />}><StaffDirectory /></Suspense>} />
          <Route path="staff/add" element={<Suspense fallback={<PageLoader />}><AddEmployee /></Suspense>} />
          <Route path="departments" element={<Suspense fallback={<PageLoader />}><Departments /></Suspense>} />
          <Route path="settings" element={<Suspense fallback={<PageLoader />}><Settings /></Suspense>} />
          <Route path="access-control" element={<Suspense fallback={<PageLoader />}><AccessControl /></Suspense>} />
          <Route path="shifts" element={<Suspense fallback={<PageLoader />}><ShiftManagement /></Suspense>} />
          <Route path="roster" element={<Suspense fallback={<PageLoader />}><ScheduleRouter /></Suspense>} />
          <Route path="attendance" element={<Suspense fallback={<PageLoader />}><AttendanceRouter /></Suspense>} />
          <Route path="attendance/automation" element={<Suspense fallback={<PageLoader />}><AttendanceAutomation /></Suspense>} />
          <Route path="payroll" element={<Suspense fallback={<PageLoader />}><PayrollRouter /></Suspense>} />
          <Route path="payroll/adjustments" element={<Suspense fallback={<PageLoader />}><PayrollAdjustments /></Suspense>} />
          <Route path="compliance" element={<Suspense fallback={<PageLoader />}><Compliance /></Suspense>} />
          <Route path="recruitment" element={<Suspense fallback={<PageLoader />}><Recruitment /></Suspense>} />
          <Route path="leave" element={<Suspense fallback={<PageLoader />}><LeaveManagement /></Suspense>} />
          <Route path="leave-dashboard" element={<Suspense fallback={<PageLoader />}><LeaveDashboard /></Suspense>} />
          <Route path="leave-analytics" element={<Suspense fallback={<PageLoader />}><LeaveAnalytics /></Suspense>} />
          <Route path="profile" element={<Suspense fallback={<PageLoader />}><StaffProfile /></Suspense>} />
          <Route path="reports" element={<Suspense fallback={<PageLoader />}><Reports /></Suspense>} />
          <Route path="org-chart" element={<Suspense fallback={<PageLoader />}><OrganizationChart /></Suspense>} />
          <Route path="performance" element={<Suspense fallback={<PageLoader />}><Performance /></Suspense>} />
          <Route path="announcements" element={<Suspense fallback={<PageLoader />}><Announcements /></Suspense>} />
          <Route path="accounting-messages" element={<Suspense fallback={<PageLoader />}><AccountingMessages /></Suspense>} />
          <Route path="permissions" element={<Suspense fallback={<PageLoader />}><Permissions /></Suspense>} />
        </Route>

        {/* No catch-all: unmatched paths fall through to the browser naturally */}
      </Routes>
    );
  }

  // ── Regular tenant user ────────────────────────────────────────────────────
  return (
    <Routes>
      <Route path="/login" element={<Navigate to="/" replace />} />
      <Route path="/system-admin-door" element={<Navigate to="/" replace />} />
      {/* Non-platform users have no business on /super-admin */}
      <Route path="/super-admin" element={<Navigate to="/" replace />} />

      <Route path="/" element={<MainLayout />}>
        <Route index element={
          <Suspense fallback={<PageLoader />}><DashboardRouter /></Suspense>
        } />
        
        <Route path="not-subscribed" element={
          <Suspense fallback={<PageLoader />}><NotSubscribed /></Suspense>
        } />

        <Route path="staff" element={
          <FeatureGuard feature="staff">
            <ProtectedRoute permission="staff:view" pageKey="staff">
              <Suspense fallback={<PageLoader />}><StaffDirectory /></Suspense>
            </ProtectedRoute>
          </FeatureGuard>
        } />
        
        <Route path="staff/add" element={
          <FeatureGuard feature="staff">
            <ProtectedRoute permission="staff:create" pageKey="staff">
              <Suspense fallback={<PageLoader />}><AddEmployee /></Suspense>
            </ProtectedRoute>
          </FeatureGuard>
        } />

        <Route path="departments" element={
          <FeatureGuard feature="departments">
            <ProtectedRoute permission="departments:view" pageKey="departments">
              <Suspense fallback={<PageLoader />}><Departments /></Suspense>
            </ProtectedRoute>
          </FeatureGuard>
        } />

        <Route path="settings" element={
          <ProtectedRoute pageKey="settings">
            <Suspense fallback={<PageLoader />}><Settings /></Suspense>
          </ProtectedRoute>
        } />

        <Route path="access-control" element={
          <ProtectedRoute permission="access-control:manage" pageKey="access-control">
            <Suspense fallback={<PageLoader />}><AccessControl /></Suspense>
          </ProtectedRoute>
        } />

        <Route path="shifts" element={
          <FeatureGuard feature="attendance">
            <ProtectedRoute permission="shifts:view" pageKey="shifts">
              <Suspense fallback={<PageLoader />}><ShiftManagement /></Suspense>
            </ProtectedRoute>
          </FeatureGuard>
        } />
        <Route path="roster" element={
          <FeatureGuard feature="attendance">
            <ProtectedRoute permission="roster:view" pageKey="roster">
              <Suspense fallback={<PageLoader />}><ScheduleRouter /></Suspense>
            </ProtectedRoute>
          </FeatureGuard>
        } />
        <Route path="attendance" element={
          <FeatureGuard feature="attendance">
            <ProtectedRoute permission="attendance:view" pageKey="attendance">
              <Suspense fallback={<PageLoader />}><AttendanceRouter /></Suspense>
            </ProtectedRoute>
          </FeatureGuard>
        } />
        <Route path="attendance/automation" element={
          <FeatureGuard feature="attendance">
            <ProtectedRoute permission="attendance:manage" pageKey="attendance-automation">
              <Suspense fallback={<PageLoader />}><AttendanceAutomation /></Suspense>
            </ProtectedRoute>
          </FeatureGuard>
        } />
        <Route path="payroll" element={
          <FeatureGuard feature="payroll">
            <ProtectedRoute permission="payroll:view" pageKey="payroll">
              <Suspense fallback={<PageLoader />}><PayrollRouter /></Suspense>
            </ProtectedRoute>
          </FeatureGuard>
        } />
        <Route path="payroll/adjustments" element={
          <FeatureGuard feature="payroll">
            <ProtectedRoute permission="payroll:manage" pageKey="payroll-adjustments">
              <Suspense fallback={<PageLoader />}><PayrollAdjustments /></Suspense>
            </ProtectedRoute>
          </FeatureGuard>
        } />
        <Route path="compliance" element={
          <FeatureGuard feature="compliance">
            <ProtectedRoute permission="compliance:view" pageKey="compliance">
              <Suspense fallback={<PageLoader />}><Compliance /></Suspense>
            </ProtectedRoute>
          </FeatureGuard>
        } />

        <Route path="recruitment" element={
          <FeatureGuard feature="recruitment">
            <ProtectedRoute permission="recruitment:view" pageKey="recruitment">
              <Suspense fallback={<PageLoader />}><Recruitment /></Suspense>
            </ProtectedRoute>
          </FeatureGuard>
        } />

        <Route path="leave" element={
          <FeatureGuard feature="leave">
            <ProtectedRoute permission="leave:request" pageKey="leave">
              <Suspense fallback={<PageLoader />}><LeaveManagement /></Suspense>
            </ProtectedRoute>
          </FeatureGuard>
        } />
        <Route path="leave-dashboard" element={
          <FeatureGuard feature="leave">
            <ProtectedRoute permission="leave:view" pageKey="leave-dashboard">
              <Suspense fallback={<PageLoader />}><LeaveDashboard /></Suspense>
            </ProtectedRoute>
          </FeatureGuard>
        } />
        <Route path="leave-analytics" element={
          <FeatureGuard feature="leave">
            <ProtectedRoute permission="leave:view" pageKey="leave-analytics">
              <Suspense fallback={<PageLoader />}><LeaveAnalytics /></Suspense>
            </ProtectedRoute>
          </FeatureGuard>
        } />
        <Route path="profile" element={
          <ProtectedRoute pageKey="profile">
            <Suspense fallback={<PageLoader />}><StaffProfile /></Suspense>
          </ProtectedRoute>
        } />

        <Route path="reports" element={
          <FeatureGuard feature="reports">
            <ProtectedRoute permission="reports:view" pageKey="reports">
              <Suspense fallback={<PageLoader />}><Reports /></Suspense>
            </ProtectedRoute>
          </FeatureGuard>
        } />
        <Route path="org-chart" element={
          <FeatureGuard feature="orgchart">
            <ProtectedRoute permission="orgchart:view" pageKey="orgchart">
              <Suspense fallback={<PageLoader />}><OrganizationChart /></Suspense>
            </ProtectedRoute>
          </FeatureGuard>
        } />
        <Route path="performance" element={
          <FeatureGuard feature="performance">
            <ProtectedRoute permission="performance:view" pageKey="performance">
              <Suspense fallback={<PageLoader />}><Performance /></Suspense>
            </ProtectedRoute>
          </FeatureGuard>
        } />
        <Route path="announcements" element={
          <FeatureGuard feature="announcements">
            <ProtectedRoute permission="announcements:view" pageKey="announcements">
              <Suspense fallback={<PageLoader />}><Announcements /></Suspense>
            </ProtectedRoute>
          </FeatureGuard>
        } />
        <Route path="accounting-messages" element={
          <FeatureGuard feature="accounting">
            <ProtectedRoute permission="accounting:view" pageKey="accounting">
              <Suspense fallback={<PageLoader />}><AccountingMessages /></Suspense>
            </ProtectedRoute>
          </FeatureGuard>
        } />

        <Route path="permissions" element={
          <ProtectedRoute permission="roles:manage" pageKey="permissions">
            <Suspense fallback={<PageLoader />}><Permissions /></Suspense>
          </ProtectedRoute>
        } />
      </Route>
    </Routes>
  );
}

export default function App() {
  return (
    <LanguageProvider>
      <ThemeModeProvider>
        <CssBaseline />
        <TenantProvider>
          <AuthProvider>
            <ViewAsProvider>
              <LeaveProvider>
                <NotificationProvider>
                  <ConfirmProvider>
                    <BrowserRouter>
                      <AppRoutes />
                    </BrowserRouter>
                    <Toaster
                      position="top-center"
                      richColors={false}
                      toastOptions={{
                        style: {
                          fontFamily: 'Vazirmatn, sans-serif',
                          fontSize: 14,
                          fontWeight: 600,
                          borderRadius: 10,
                        },
                      }}
                    />
                  </ConfirmProvider>
                </NotificationProvider>
              </LeaveProvider>
            </ViewAsProvider>
          </AuthProvider>
        </TenantProvider>
      </ThemeModeProvider>
    </LanguageProvider>
  );
}
