import React, { Suspense } from 'react';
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
import { RouteErrorBoundary } from './components/ErrorBoundary';
import MainLayout from './layouts/MainLayout';
import { useAuth } from './contexts/AuthContext';
import lazyWithRetry from './utils/lazyWithRetry';

const Login = lazyWithRetry(() => import('./pages/Login'));
const SuperAdminLogin = lazyWithRetry(() => import('./pages/SuperAdminLogin'));
const Dashboard = lazyWithRetry(() => import('./pages/Dashboard'));
const StaffDashboard = lazyWithRetry(() => import('./pages/staff/StaffDashboard'));
const StaffDirectory = lazyWithRetry(() => import('./pages/StaffDirectory'));
const ShiftRoster = lazyWithRetry(() => import('./pages/ShiftRoster'));
const StaffSchedule = lazyWithRetry(() => import('./pages/staff/StaffSchedule'));
const AddEmployee = lazyWithRetry(() => import('./pages/AddEmployee'));
const Departments = lazyWithRetry(() => import('./pages/Departments'));
const Attendance = lazyWithRetry(() => import('./pages/Attendance'));
const AttendanceAutomation = lazyWithRetry(() => import('./pages/AttendanceAutomation'));
const StaffAttendance = lazyWithRetry(() => import('./pages/staff/StaffAttendance'));
const Payroll = lazyWithRetry(() => import('./pages/Payroll'));
const StaffPayroll = lazyWithRetry(() => import('./pages/staff/StaffPayroll'));
const PayrollAdjustments = lazyWithRetry(() => import('./pages/PayrollAdjustments'));
const Settings = lazyWithRetry(() => import('./pages/Settings'));
const AccessControl = lazyWithRetry(() => import('./pages/AccessControl'));
const LeaveManagement = lazyWithRetry(() => import('./pages/staff/LeaveManagement'));
const LeaveDashboard = lazyWithRetry(() => import('./pages/LeaveDashboard'));
const LeaveAnalytics = lazyWithRetry(() => import('./pages/LeaveAnalytics'));
const StaffProfile = lazyWithRetry(() => import('./pages/staff/StaffProfile'));
const Compliance = lazyWithRetry(() => import('./pages/Compliance'));
const ShiftManagement = lazyWithRetry(() => import('./pages/ShiftManagement'));
const Recruitment = lazyWithRetry(() => import('./pages/Recruitment'));
const Reports = lazyWithRetry(() => import('./pages/Reports'));
const OrganizationChart = lazyWithRetry(() => import('./pages/OrganizationChart'));
const Performance = lazyWithRetry(() => import('./pages/Performance'));
const Announcements = lazyWithRetry(() => import('./pages/Announcements'));
const AccountingMessages = lazyWithRetry(() => import('./pages/AccountingMessages'));
const Permissions = lazyWithRetry(() => import('./pages/Permissions'));
const SuperAdminDashboard = lazyWithRetry(() => import('./pages/SuperAdminDashboard'));
const NotSubscribed = lazyWithRetry(() => import('./pages/NotSubscribed'));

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
      <RouteErrorBoundary>
        <Suspense fallback={<PageLoader />}>
          <Routes>
            <Route path="/" element={<Navigate to="/login" replace />} />
            <Route path="/login" element={<Login />} />
            <Route path="/system-admin-door" element={<SuperAdminLogin />} />
            <Route path="/super-admin" element={<Navigate to="/system-admin-door" replace />} />
            <Route path="*" element={<Navigate to="/login" replace />} />
          </Routes>
        </Suspense>
      </RouteErrorBoundary>
    );
  }

  // ── Platform admin ─────────────────────────────────────────────────────────
  if (user?.isPlatformAdmin) {
    return (
      <RouteErrorBoundary>
        <Suspense fallback={<PageLoader />}>
          <Routes>
            <Route path="/super-admin" element={<SuperAdminDashboard />} />
            <Route path="/system-admin-door" element={<Navigate to="/super-admin" replace />} />
            <Route path="/login" element={<Navigate to="/super-admin" replace />} />

            <Route path="/" element={<MainLayout />}>
              <Route index element={<DashboardRouter />} />
              <Route path="not-subscribed" element={<NotSubscribed />} />
              <Route path="staff" element={<StaffDirectory />} />
              <Route path="staff/add" element={<AddEmployee />} />
              <Route path="departments" element={<Departments />} />
              <Route path="settings" element={<Settings />} />
              <Route path="access-control" element={<AccessControl />} />
              <Route path="shifts" element={<ShiftManagement />} />
              <Route path="roster" element={<ScheduleRouter />} />
              <Route path="attendance" element={<AttendanceRouter />} />
              <Route path="attendance/automation" element={<AttendanceAutomation />} />
              <Route path="payroll" element={<PayrollRouter />} />
              <Route path="payroll/adjustments" element={<PayrollAdjustments />} />
              <Route path="compliance" element={<Compliance />} />
              <Route path="recruitment" element={<Recruitment />} />
              <Route path="leave" element={<LeaveManagement />} />
              <Route path="leave-dashboard" element={<LeaveDashboard />} />
              <Route path="leave-analytics" element={<LeaveAnalytics />} />
              <Route path="profile" element={<StaffProfile />} />
              <Route path="reports" element={<Reports />} />
              <Route path="org-chart" element={<OrganizationChart />} />
              <Route path="performance" element={<Performance />} />
              <Route path="announcements" element={<Announcements />} />
              <Route path="accounting-messages" element={<AccountingMessages />} />
              <Route path="permissions" element={<Permissions />} />
            </Route>
          </Routes>
        </Suspense>
      </RouteErrorBoundary>
    );
  }

  // ── Regular tenant user ────────────────────────────────────────────────────
  return (
    <RouteErrorBoundary>
      <Suspense fallback={<PageLoader />}>
        <Routes>
          <Route path="/login" element={<Navigate to="/" replace />} />
          {/* Keep secret owner routes accessible even while logged in as regular user */}
          <Route path="/system-admin-door" element={<SuperAdminLogin />} />
          <Route path="/super-admin" element={<Navigate to="/system-admin-door" replace />} />

          <Route path="/" element={<MainLayout />}>
            <Route index element={<DashboardRouter />} />
            <Route path="not-subscribed" element={<NotSubscribed />} />

            <Route path="staff" element={
              <FeatureGuard feature="staff"><ProtectedRoute permission="staff:view" pageKey="staff"><StaffDirectory /></ProtectedRoute></FeatureGuard>
            } />
            <Route path="staff/add" element={
              <FeatureGuard feature="staff"><ProtectedRoute permission="staff:create" pageKey="staff"><AddEmployee /></ProtectedRoute></FeatureGuard>
            } />
            <Route path="departments" element={
              <FeatureGuard feature="departments"><ProtectedRoute permission="departments:view" pageKey="departments"><Departments /></ProtectedRoute></FeatureGuard>
            } />
            <Route path="settings" element={
              <ProtectedRoute pageKey="settings"><Settings /></ProtectedRoute>
            } />
            <Route path="access-control" element={
              <ProtectedRoute permission="access-control:manage" pageKey="access-control"><AccessControl /></ProtectedRoute>
            } />
            <Route path="shifts" element={
              <FeatureGuard feature="attendance"><ProtectedRoute permission="shifts:view" pageKey="shifts"><ShiftManagement /></ProtectedRoute></FeatureGuard>
            } />
            <Route path="roster" element={
              <FeatureGuard feature="attendance"><ProtectedRoute permission="roster:view" pageKey="roster"><ScheduleRouter /></ProtectedRoute></FeatureGuard>
            } />
            <Route path="attendance" element={
              <FeatureGuard feature="attendance"><ProtectedRoute permission="attendance:view" pageKey="attendance"><AttendanceRouter /></ProtectedRoute></FeatureGuard>
            } />
            <Route path="attendance/automation" element={
              <FeatureGuard feature="attendance"><ProtectedRoute permission="attendance:manage" pageKey="attendance-automation"><AttendanceAutomation /></ProtectedRoute></FeatureGuard>
            } />
            <Route path="payroll" element={
              <FeatureGuard feature="payroll"><ProtectedRoute permission="payroll:view" pageKey="payroll"><PayrollRouter /></ProtectedRoute></FeatureGuard>
            } />
            <Route path="payroll/adjustments" element={
              <FeatureGuard feature="payroll"><ProtectedRoute permission="payroll:manage" pageKey="payroll-adjustments"><PayrollAdjustments /></ProtectedRoute></FeatureGuard>
            } />
            <Route path="compliance" element={
              <FeatureGuard feature="compliance"><ProtectedRoute permission="compliance:view" pageKey="compliance"><Compliance /></ProtectedRoute></FeatureGuard>
            } />
            <Route path="recruitment" element={
              <FeatureGuard feature="recruitment"><ProtectedRoute permission="recruitment:view" pageKey="recruitment"><Recruitment /></ProtectedRoute></FeatureGuard>
            } />
            <Route path="leave" element={
              <FeatureGuard feature="leave"><ProtectedRoute permission="leave:request" pageKey="leave"><LeaveManagement /></ProtectedRoute></FeatureGuard>
            } />
            <Route path="leave-dashboard" element={
              <FeatureGuard feature="leave"><ProtectedRoute permission="leave:view" pageKey="leave-dashboard"><LeaveDashboard /></ProtectedRoute></FeatureGuard>
            } />
            <Route path="leave-analytics" element={
              <FeatureGuard feature="leave"><ProtectedRoute permission="leave:view" pageKey="leave-analytics"><LeaveAnalytics /></ProtectedRoute></FeatureGuard>
            } />
            <Route path="profile" element={
              <ProtectedRoute pageKey="profile"><StaffProfile /></ProtectedRoute>
            } />
            <Route path="reports" element={
              <FeatureGuard feature="reports"><ProtectedRoute permission="reports:view" pageKey="reports"><Reports /></ProtectedRoute></FeatureGuard>
            } />
            <Route path="org-chart" element={
              <FeatureGuard feature="orgchart"><ProtectedRoute permission="orgchart:view" pageKey="orgchart"><OrganizationChart /></ProtectedRoute></FeatureGuard>
            } />
            <Route path="performance" element={
              <FeatureGuard feature="performance"><ProtectedRoute permission="performance:view" pageKey="performance"><Performance /></ProtectedRoute></FeatureGuard>
            } />
            <Route path="announcements" element={
              <FeatureGuard feature="announcements"><ProtectedRoute permission="announcements:view" pageKey="announcements"><Announcements /></ProtectedRoute></FeatureGuard>
            } />
            <Route path="accounting-messages" element={
              <FeatureGuard feature="accounting"><ProtectedRoute permission="accounting:view" pageKey="accounting"><AccountingMessages /></ProtectedRoute></FeatureGuard>
            } />
            <Route path="permissions" element={
              <ProtectedRoute permission="roles:manage" pageKey="permissions"><Permissions /></ProtectedRoute>
            } />
          </Route>
        </Routes>
      </Suspense>
    </RouteErrorBoundary>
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
