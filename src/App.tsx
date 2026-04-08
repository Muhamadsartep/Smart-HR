/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { CssBaseline, CircularProgress, Box } from '@mui/material';
import { ThemeModeProvider } from './contexts/ThemeContext';
import { LanguageProvider } from './contexts/LanguageContext';
import { AuthProvider } from './contexts/AuthContext';
import { ViewAsProvider } from './contexts/ViewAsContext';
import { LeaveProvider } from './contexts/LeaveContext';
import { NotificationProvider } from './contexts/NotificationContext';
import ProtectedRoute from './components/ProtectedRoute';
import { UserRole } from './types';
import MainLayout from './layouts/MainLayout';
import { useAuth } from './contexts/AuthContext';

const Login = lazy(() => import('./pages/Login'));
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

function PageLoader() {
  return (
    <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '60vh' }}>
      <CircularProgress size={32} sx={{ color: '#6B7280' }} />
    </Box>
  );
}

function DashboardRouter() {
  const { user } = useAuth();
  if (user?.role === UserRole.STAFF) return <StaffDashboard />;
  return <Dashboard />;
}

function PayrollRouter() {
  const { user } = useAuth();
  if (user?.role === UserRole.STAFF) return <StaffPayroll />;
  return <Payroll />;
}

function ScheduleRouter() {
  const { user } = useAuth();
  if (user?.role === UserRole.STAFF) return <StaffSchedule />;
  return <ShiftRoster />;
}

function AttendanceRouter() {
  const { user } = useAuth();
  if (user?.role === UserRole.STAFF) return <StaffAttendance />;
  return <Attendance />;
}

function AppRoutes() {
  const { isAuthenticated } = useAuth();

  if (!isAuthenticated) {
    return (
      <Suspense fallback={<PageLoader />}>
        <Routes>
          <Route path="*" element={<Login />} />
        </Routes>
      </Suspense>
    );
  }

  return (
    <Routes>
      {/* Redirect authenticated users away from /login back to their dashboard */}
      <Route path="/login" element={<Navigate to="/" replace />} />

      <Route path="/" element={<MainLayout />}>
        <Route index element={
          <Suspense fallback={<PageLoader />}><DashboardRouter /></Suspense>
        } />
        
        <Route path="staff" element={
          <ProtectedRoute allowedRoles={[UserRole.SUPER_ADMIN, UserRole.HR_MANAGER]} pageKey="staff">
            <Suspense fallback={<PageLoader />}><StaffDirectory /></Suspense>
          </ProtectedRoute>
        } />
        
        <Route path="staff/add" element={
          <ProtectedRoute allowedRoles={[UserRole.SUPER_ADMIN, UserRole.HR_MANAGER]} pageKey="staff">
            <Suspense fallback={<PageLoader />}><AddEmployee /></Suspense>
          </ProtectedRoute>
        } />

        <Route path="departments" element={
          <ProtectedRoute allowedRoles={[UserRole.SUPER_ADMIN]} pageKey="departments">
            <Suspense fallback={<PageLoader />}><Departments /></Suspense>
          </ProtectedRoute>
        } />

        <Route path="settings" element={
          <ProtectedRoute allowedRoles={[UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.DEPT_HEAD, UserRole.STAFF]} pageKey="settings">
            <Suspense fallback={<PageLoader />}><Settings /></Suspense>
          </ProtectedRoute>
        } />

        <Route path="access-control" element={
          <ProtectedRoute allowedRoles={[UserRole.SUPER_ADMIN]} pageKey="access-control">
            <Suspense fallback={<PageLoader />}><AccessControl /></Suspense>
          </ProtectedRoute>
        } />

        <Route path="shifts" element={
          <ProtectedRoute allowedRoles={[UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.DEPT_HEAD]} pageKey="shifts">
            <Suspense fallback={<PageLoader />}><ShiftManagement /></Suspense>
          </ProtectedRoute>
        } />
        <Route path="roster" element={
          <ProtectedRoute pageKey="roster">
            <Suspense fallback={<PageLoader />}><ScheduleRouter /></Suspense>
          </ProtectedRoute>
        } />
        <Route path="attendance" element={
          <ProtectedRoute pageKey="attendance">
            <Suspense fallback={<PageLoader />}><AttendanceRouter /></Suspense>
          </ProtectedRoute>
        } />
        <Route path="attendance/automation" element={
          <ProtectedRoute allowedRoles={[UserRole.SUPER_ADMIN, UserRole.HR_MANAGER]} pageKey="attendance-automation">
            <Suspense fallback={<PageLoader />}><AttendanceAutomation /></Suspense>
          </ProtectedRoute>
        } />
        <Route path="payroll" element={
          <ProtectedRoute pageKey="payroll">
            <Suspense fallback={<PageLoader />}><PayrollRouter /></Suspense>
          </ProtectedRoute>
        } />
        <Route path="payroll/adjustments" element={
          <ProtectedRoute allowedRoles={[UserRole.SUPER_ADMIN, UserRole.HR_MANAGER]} pageKey="payroll-adjustments">
            <Suspense fallback={<PageLoader />}><PayrollAdjustments /></Suspense>
          </ProtectedRoute>
        } />
        <Route path="compliance" element={
          <ProtectedRoute allowedRoles={[UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.DEPT_HEAD]} pageKey="compliance">
            <Suspense fallback={<PageLoader />}><Compliance /></Suspense>
          </ProtectedRoute>
        } />

        <Route path="recruitment" element={
          <ProtectedRoute allowedRoles={[UserRole.SUPER_ADMIN, UserRole.HR_MANAGER]} pageKey="recruitment">
            <Suspense fallback={<PageLoader />}><Recruitment /></Suspense>
          </ProtectedRoute>
        } />

        <Route path="leave" element={
          <ProtectedRoute allowedRoles={[UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.DEPT_HEAD, UserRole.STAFF]} pageKey="leave">
            <Suspense fallback={<PageLoader />}><LeaveManagement /></Suspense>
          </ProtectedRoute>
        } />
        <Route path="leave-dashboard" element={
          <ProtectedRoute allowedRoles={[UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.DEPT_HEAD, UserRole.STAFF]} pageKey="leave-dashboard">
            <Suspense fallback={<PageLoader />}><LeaveDashboard /></Suspense>
          </ProtectedRoute>
        } />
        <Route path="leave-analytics" element={
          <ProtectedRoute allowedRoles={[UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.DEPT_HEAD]} pageKey="leave-analytics">
            <Suspense fallback={<PageLoader />}><LeaveAnalytics /></Suspense>
          </ProtectedRoute>
        } />
        <Route path="profile" element={
          <ProtectedRoute pageKey="profile">
            <Suspense fallback={<PageLoader />}><StaffProfile /></Suspense>
          </ProtectedRoute>
        } />

        <Route path="reports" element={
          <ProtectedRoute allowedRoles={[UserRole.SUPER_ADMIN, UserRole.HR_MANAGER]} pageKey="reports">
            <Suspense fallback={<PageLoader />}><Reports /></Suspense>
          </ProtectedRoute>
        } />
        <Route path="org-chart" element={
          <ProtectedRoute allowedRoles={[UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.DEPT_HEAD]} pageKey="orgchart">
            <Suspense fallback={<PageLoader />}><OrganizationChart /></Suspense>
          </ProtectedRoute>
        } />
        <Route path="performance" element={
          <ProtectedRoute allowedRoles={[UserRole.SUPER_ADMIN, UserRole.HR_MANAGER]} pageKey="performance">
            <Suspense fallback={<PageLoader />}><Performance /></Suspense>
          </ProtectedRoute>
        } />
        <Route path="announcements" element={
          <ProtectedRoute allowedRoles={[UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.DEPT_HEAD, UserRole.STAFF, UserRole.ACCOUNTING]} pageKey="announcements">
            <Suspense fallback={<PageLoader />}><Announcements /></Suspense>
          </ProtectedRoute>
        } />
        <Route path="accounting-messages" element={
          <ProtectedRoute allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ACCOUNTING]} pageKey="accounting">
            <Suspense fallback={<PageLoader />}><AccountingMessages /></Suspense>
          </ProtectedRoute>
        } />

        <Route path="permissions" element={
          <ProtectedRoute allowedRoles={[UserRole.SUPER_ADMIN]} pageKey="permissions">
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
        <AuthProvider>
          <ViewAsProvider>
            <LeaveProvider>
              <NotificationProvider>
                <BrowserRouter>
                  <AppRoutes />
                </BrowserRouter>
              </NotificationProvider>
            </LeaveProvider>
          </ViewAsProvider>
        </AuthProvider>
      </ThemeModeProvider>
    </LanguageProvider>
  );
}
