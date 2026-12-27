import React, { Suspense, useEffect, useState } from 'react';
import MaintenanceScreen from './components/MaintenanceScreen';
import { maintenanceStore } from './services/maintenanceStore';
import { systemApi } from './services/api';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { CssBaseline, CircularProgress, Box } from '@mui/material';
import { ThemeModeProvider } from './contexts/ThemeContext';
import { LanguageProvider } from './contexts/LanguageContext';
import { AuthProvider } from './contexts/AuthContext';
import { ViewAsProvider } from './contexts/ViewAsContext';
import { LeaveProvider } from './contexts/LeaveContext';
import { NotificationProvider } from './contexts/NotificationContext';
import { ConfirmProvider } from './contexts/ConfirmContext';
import { Toaster } from 'sonner';
import LoadingOverlay from './components/ui/LoadingOverlay';
import ProtectedRoute from './components/ProtectedRoute';
import FeatureGuard from './components/FeatureGuard';
import { RouteErrorBoundary } from './components/ErrorBoundary';
import MainLayout from './layouts/MainLayout';
import DriverLayout from './layouts/DriverLayout';
import { UserRole } from './types';
import { useAuth } from './contexts/AuthContext';
import lazyWithRetry from './utils/lazyWithRetry';
import SplashScreen from './components/SplashScreen';

const Login               = lazyWithRetry(() => import('./pages/Login'));
const SuperAdminLogin      = lazyWithRetry(() => import('./pages/super-admin/SuperAdminLogin'));
const SuperAdminDashboard  = lazyWithRetry(() => import('./pages/super-admin/SuperAdminDashboard'));
const Dashboard           = lazyWithRetry(() => import('./pages/Dashboard'));
const StaffDashboard      = lazyWithRetry(() => import('./pages/staff/StaffDashboard'));
const StaffDirectory      = lazyWithRetry(() => import('./pages/StaffDirectory'));
const ShiftRoster         = lazyWithRetry(() => import('./pages/ShiftRoster'));
const StaffSchedule       = lazyWithRetry(() => import('./pages/staff/StaffSchedule'));
const AddEmployee         = lazyWithRetry(() => import('./pages/AddEmployee'));
const Departments         = lazyWithRetry(() => import('./pages/Departments'));
const Attendance          = lazyWithRetry(() => import('./pages/Attendance'));
const AttendanceAutomation= lazyWithRetry(() => import('./pages/AttendanceAutomation'));
const BiometricDevices    = lazyWithRetry(() => import('./pages/BiometricDevices'));
const BiometricHistory    = lazyWithRetry(() => import('./pages/BiometricHistory'));
const StaffAttendance     = lazyWithRetry(() => import('./pages/staff/StaffAttendance'));
const Payroll             = lazyWithRetry(() => import('./pages/Payroll'));
const PayrollAdjustments  = lazyWithRetry(() => import('./pages/PayrollAdjustments'));
const Bonuses             = lazyWithRetry(() => import('./pages/Bonuses'));
const Deductions          = lazyWithRetry(() => import('./pages/Deductions'));
const Overtime            = lazyWithRetry(() => import('./pages/Overtime'));
const Settings            = lazyWithRetry(() => import('./pages/Settings'));
const UserManagement      = lazyWithRetry(() => import('./pages/UserManagement'));
const LeaveManagement     = lazyWithRetry(() => import('./pages/staff/LeaveManagement'));
const LeaveDashboard      = lazyWithRetry(() => import('./pages/LeaveDashboard'));
const LeaveAnalytics      = lazyWithRetry(() => import('./pages/LeaveAnalytics'));
const Leaves              = lazyWithRetry(() => import('./pages/Leaves'));
const StaffProfile        = lazyWithRetry(() => import('./pages/staff/StaffProfile'));
const Compliance          = lazyWithRetry(() => import('./pages/Compliance'));
const ShiftManagement     = lazyWithRetry(() => import('./pages/ShiftManagement'));
const ShiftSwaps          = lazyWithRetry(() => import('./pages/ShiftSwaps'));
const Recruitment         = lazyWithRetry(() => import('./pages/Recruitment'));
const Reports             = lazyWithRetry(() => import('./pages/Reports'));
const DailyPunchReport    = lazyWithRetry(() => import('./pages/DailyPunchReport'));
const OrganizationChart   = lazyWithRetry(() => import('./pages/OrganizationChart'));
const Performance         = lazyWithRetry(() => import('./pages/Performance'));
const Announcements       = lazyWithRetry(() => import('./pages/Announcements'));
const AccountingMessages  = lazyWithRetry(() => import('./pages/AccountingMessages'));
const NotSubscribed       = lazyWithRetry(() => import('./pages/NotSubscribed'));
const PrintSettings       = lazyWithRetry(() => import('./pages/PrintSettings'));
const AuditLogs           = lazyWithRetry(() => import('./pages/AuditLogs'));
const SystemBackup        = lazyWithRetry(() => import('./pages/SystemBackup'));
const ProjectSites        = lazyWithRetry(() => import('./pages/ProjectSites'));
const FleetManagement     = lazyWithRetry(() => import('./pages/FleetManagement'));
const SchoolTransport     = lazyWithRetry(() => import('./pages/SchoolTransport'));
const Students            = lazyWithRetry(() => import('./pages/Students'));
const StudentAttendance   = lazyWithRetry(() => import('./pages/StudentAttendance'));
const DriverPortal        = lazyWithRetry(() => import('./pages/driver/DriverPortal'));
const ParentPortal        = lazyWithRetry(() => import('./pages/ParentPortal'));
const YardInventory       = lazyWithRetry(() => import('./pages/YardInventory'));
const AddMaterial         = lazyWithRetry(() => import('./pages/AddMaterial'));
const Inventory           = lazyWithRetry(() => import('./pages/Inventory'));
const InventoryItemView   = lazyWithRetry(() => import('./pages/InventoryItemView'));

function PageLoader() {
  return (
    <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '60vh' }}>
      <CircularProgress size={32} sx={{ color: '#6B7280' }} />
    </Box>
  );
}

function DashboardRouter() {
  const { user } = useAuth();
  const role = user?.role || user?.roleName || '';
  const isStaff = role === 'STAFF';
  if (isStaff) return <StaffDashboard />;
  return <Dashboard />;
}

function PayrollRouter() {
  return <Payroll />;
}

function ScheduleRouter() {
  const { user } = useAuth();
  const isPersonalView = ['STAFF', 'MANAGER', 'ADMIN', 'DEPT_HEAD', 'HR_MANAGER'].includes(user?.roleName || '');
  if (isPersonalView && !window.location.search.includes('view=team')) return <StaffSchedule />;
  return <ShiftRoster />;
}

function AttendanceRouter() {
  const { user } = useAuth();
  const roleName = (user?.roleName || '').toUpperCase();
  const origRole = user?.roleName || '';
  const isSuper = ['SUPER_ADMIN', 'ADMIN', 'TENANT_ADMIN', 'سەرپەرشتیار', 'بەڕێوەبەری گشتی'].includes(roleName) || ['سەرپەرشتیار', 'بەڕێوەبەری گشتی'].includes(origRole);
  let canView = isSuper;
  if (!isSuper) {
    if (user?.customPermissions?.['view:attendance'] === false) {
      canView = false;
    } else if (user?.customPermissions?.['view:attendance'] === true) {
      canView = true;
    } else {
      canView = ['HR_MANAGER', 'HR MANAGER', 'HR', 'DEPT_HEAD', 'DEPARTMENT_HEAD', 'سەرۆک بەش', 'بەڕێوەبەری سەرچاوە مرۆییەکان', 'سەرچاوە مرۆییەکان'].includes(roleName) || ['سەرۆک بەش', 'بەڕێوەبەری سەرچاوە مرۆییەکان', 'سەرچاوە مرۆییەکان'].includes(origRole);
    }
  }
  if (canView) return <Attendance />;
  return <StaffAttendance />;
}

// Gate the master console strictly behind platform-admin status. Tenant
// admins are bounced to the regular app — they should never even see the
// kill-switch UI (and the backend would reject their POST anyway).
function SuperAdminGuard() {
  const { user } = useAuth();
  if (!user?.isPlatformAdmin) return <Navigate to="/" replace />;
  return <SuperAdminDashboard />;
}

function RouteWatcher() {
  const { updateSession, isAuthenticated } = useAuth();
  const location = useLocation();

  useEffect(() => {
    if (location.pathname.startsWith('/parent')) return;
    if (isAuthenticated) {
      updateSession();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname, isAuthenticated]);

  return null;
}

function AppRoutes() {
  const { isAuthenticated, user } = useAuth();
  const isDriver =
    user?.role === UserRole.DRIVER ||
    (user?.roleName || '').toUpperCase() === 'DRIVER' ||
    user?.roleName === 'شۆفێر';

  if (!isAuthenticated) {
    return (
      <RouteErrorBoundary>
        <Suspense fallback={<PageLoader />}>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/parent" element={<ParentPortal />} />
            <Route path="/super-admin" element={<SuperAdminLogin />} />
            <Route path="*" element={<Navigate to="/login" replace />} />
          </Routes>
        </Suspense>
      </RouteErrorBoundary>
    );
  }

  // Strictly isolated Driver Portal — drivers never mount MainLayout, Header, or HR pages
  if (isDriver) {
    return (
      <RouteErrorBoundary>
        <Suspense fallback={<PageLoader />}>
          <Routes>
            <Route path="/driver" element={<DriverLayout />}>
              <Route index element={<DriverPortal />} />
            </Route>
            <Route path="/parent" element={<ParentPortal />} />
            <Route path="*" element={<Navigate to="/driver" replace />} />
          </Routes>
        </Suspense>
      </RouteErrorBoundary>
    );
  }

  return (
    <LeaveProvider>
      <NotificationProvider>
        <RouteErrorBoundary>
          <Suspense fallback={<PageLoader />}>
            <Routes>
              <Route path="/login" element={<Navigate to="/" replace />} />
              <Route path="/parent" element={<ParentPortal />} />
              {/* Authenticated /super-admin: render the master console for
                  platform admins, otherwise bounce to the regular app. */}
              <Route path="/super-admin" element={<SuperAdminGuard />} />

              <Route path="/" element={<MainLayout />}>
                <Route index element={<DashboardRouter />} />
                <Route path="not-subscribed" element={<NotSubscribed />} />
                
                <Route path="fleet" element={
                  <FeatureGuard feature="fleet"><ProtectedRoute pageKey="fleet"><FleetManagement /></ProtectedRoute></FeatureGuard>
                } />
                <Route path="school-transport" element={
                  <FeatureGuard feature="school-transport"><ProtectedRoute pageKey="school-transport"><SchoolTransport /></ProtectedRoute></FeatureGuard>
                } />
                <Route path="students" element={
                  <ProtectedRoute pageKey="students"><Students /></ProtectedRoute>
                } />
                <Route path="student-attendance" element={
                  <ProtectedRoute pageKey="student_attendance"><StudentAttendance /></ProtectedRoute>
                } />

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
                <Route path="settings/print" element={
                  <ProtectedRoute pageKey="print-settings"><PrintSettings /></ProtectedRoute>
                } />
                <Route path="system-backup" element={
                  <ProtectedRoute pageKey="system-backup"><SystemBackup /></ProtectedRoute>
                } />
                <Route path="user-management" element={
                  <ProtectedRoute permissionKey="page:user-management"><UserManagement /></ProtectedRoute>
                } />
                <Route path="inventory" element={
                  <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'ADMIN', 'TENANT_ADMIN']} pageKey="inventory"><Inventory /></ProtectedRoute>
                } />
                <Route path="inventory/view/:id" element={
                  <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'ADMIN', 'TENANT_ADMIN']} pageKey="inventory"><InventoryItemView /></ProtectedRoute>
                } />
                <Route path="shifts" element={
                  <FeatureGuard feature="attendance"><ProtectedRoute permission="shifts:view" pageKey="shifts"><ShiftManagement /></ProtectedRoute></FeatureGuard>
                } />
                <Route path="shift-swaps" element={
                  <FeatureGuard feature="attendance"><ProtectedRoute pageKey="shift-swaps"><ShiftSwaps /></ProtectedRoute></FeatureGuard>
                } />
                <Route path="roster" element={
                  <FeatureGuard feature="attendance"><ProtectedRoute permission="roster:view" pageKey="roster"><ScheduleRouter /></ProtectedRoute></FeatureGuard>
                } />
                <Route path="attendance" element={
                  <FeatureGuard feature="attendance"><ProtectedRoute><AttendanceRouter /></ProtectedRoute></FeatureGuard>
                } />
                <Route path="attendance/automation" element={
                  <FeatureGuard feature="attendance"><ProtectedRoute permission="attendance:manage" pageKey="attendance-automation"><AttendanceAutomation /></ProtectedRoute></FeatureGuard>
                } />
                <Route path="biometric" element={
                  <ProtectedRoute pageKey="biometric"><BiometricDevices /></ProtectedRoute>
                } />
                <Route path="biometric-history" element={
                  <ProtectedRoute pageKey="biometric"><BiometricHistory /></ProtectedRoute>
                } />
                <Route path="payroll" element={
                  <FeatureGuard feature="payroll"><ProtectedRoute permission="payroll:view" pageKey="payroll"><PayrollRouter /></ProtectedRoute></FeatureGuard>
                } />

                <Route path="payroll/adjustments" element={
                  <FeatureGuard feature="payroll"><ProtectedRoute permission="payroll:manage" pageKey="payroll-adjustments"><PayrollAdjustments /></ProtectedRoute></FeatureGuard>
                } />
                <Route path="bonuses" element={
                  <FeatureGuard feature="payroll"><ProtectedRoute permission="payroll:manage" pageKey="payroll"><Bonuses /></ProtectedRoute></FeatureGuard>
                } />
                <Route path="deductions" element={
                  <FeatureGuard feature="payroll"><ProtectedRoute permission="payroll:manage" pageKey="payroll"><Deductions /></ProtectedRoute></FeatureGuard>
                } />
                <Route path="overtime" element={
                  <ProtectedRoute pageKey="overtime"><Overtime /></ProtectedRoute>
                } />
                <Route path="compliance" element={
                  <FeatureGuard feature="compliance"><ProtectedRoute permission="compliance:view" pageKey="compliance"><Compliance /></ProtectedRoute></FeatureGuard>
                } />
                <Route path="recruitment" element={
                  <FeatureGuard feature="recruitment"><ProtectedRoute permission="recruitment:view" pageKey="recruitment"><Recruitment /></ProtectedRoute></FeatureGuard>
                } />
                <Route path="leave" element={
                  <FeatureGuard feature="leave"><ProtectedRoute permission="leave:request" pageKey="leave"><Leaves /></ProtectedRoute></FeatureGuard>
                } />
                <Route path="leave-dashboard" element={
                  <FeatureGuard feature="leave"><ProtectedRoute permission="leave:view" pageKey="leave-dashboard"><LeaveDashboard /></ProtectedRoute></FeatureGuard>
                } />
                <Route path="leave-analytics" element={
                  <FeatureGuard feature="leave"><ProtectedRoute permission="leave:view" pageKey="leave-analytics"><LeaveAnalytics /></ProtectedRoute></FeatureGuard>
                } />
                <Route path="leaves" element={
                  <FeatureGuard feature="leave"><ProtectedRoute permission="leave:request" pageKey="leaves"><Leaves /></ProtectedRoute></FeatureGuard>
                } />
                <Route path="profile" element={
                  <ProtectedRoute pageKey="profile"><StaffProfile /></ProtectedRoute>
                } />
                <Route path="reports" element={
                  <FeatureGuard feature="reports"><ProtectedRoute permission="reports:view" pageKey="reports"><Reports /></ProtectedRoute></FeatureGuard>
                } />
                <Route path="reports/daily-punches" element={
                  <ProtectedRoute><DailyPunchReport /></ProtectedRoute>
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

                <Route path="project-sites" element={
                  <ProtectedRoute permissionKey="page:project-sites"><ProjectSites /></ProtectedRoute>
                } />
                <Route path="yard-inventory" element={
                  <ProtectedRoute pageKey="yard-inventory"><YardInventory /></ProtectedRoute>
                } />
                <Route path="add-material" element={
                  <ProtectedRoute adminOnly><AddMaterial /></ProtectedRoute>
                } />
                <Route path="audit-logs" element={
                  <ProtectedRoute permissionKey="page:audit-logs"><AuditLogs /></ProtectedRoute>
                } />
              </Route>

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </RouteErrorBoundary>
      </NotificationProvider>
    </LeaveProvider>
  );
}

/**
 * Top-level kill-switch gate. Subscribes to the maintenance store (flipped
 * by the api.ts interceptor on any 503 + maintenance:true) AND polls the
 * public /system/maintenance endpoint at boot + every 30s so an off-app
 * change is reflected without needing a failing request first.
 */
function KillSwitchGate({ children }: { children: React.ReactNode }) {
  const [on, setOn] = useState(maintenanceStore.get());
  useEffect(() => { maintenanceStore.subscribe(setOn); }, []);
  useEffect(() => {
    let cancelled = false;
    const tick = async () => {
      try {
        const r = await systemApi.getMaintenance();
        if (!cancelled) maintenanceStore.set(!!r.enabled);
      } catch { /* fail-open */ }
    };
    void tick();
    const id = window.setInterval(tick, 30_000);
    return () => { cancelled = true; window.clearInterval(id); };
  }, []);

  // Even when on, allow the super-admin login page to render so the admin
  // can still sign in and turn the switch back off.
  if (on && !window.location.pathname.startsWith('/super-admin')) {
    return <MaintenanceScreen />;
  }
  return <>{children}</>;
}

const CLIENT_VERSION = '1.0.1';

function ForceUpdateGate({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    const checkVersion = async () => {
      try {
        const response = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' });
        if (response.ok) {
          const data = await response.json();
          if (data.version && data.version !== CLIENT_VERSION) {
            console.log(`Version mismatch! Client: ${CLIENT_VERSION}, Server: ${data.version}. Forcing update...`);
            
            // Unregister all Service Workers to kill PWA caching
            if ('serviceWorker' in navigator) {
              try {
                const registrations = await navigator.serviceWorker.getRegistrations();
                for (const registration of registrations) {
                  await registration.unregister();
                }
              } catch (e) {
                console.warn('Failed to unregister service worker:', e);
              }
            }
            
            // Clear CacheStorage
            if ('caches' in window) {
              const keys = await caches.keys();
              for (const key of keys) {
                await caches.delete(key);
              }
            }

            // Clear localStorage and sessionStorage to ensure a clean state
            // Preserve parent_auth_token so parents are never logged out on app updates
            let savedParentToken: string | null = null;
            try {
              savedParentToken = localStorage.getItem('parent_auth_token');
            } catch {
              savedParentToken = null;
            }
            localStorage.clear();
            if (savedParentToken) {
              try {
                localStorage.setItem('parent_auth_token', savedParentToken);
              } catch {
                /* ignore storage write failure before reload */
              }
            }
            sessionStorage.clear();

            // Force hard reload
            window.location.reload();
          }
        }
      } catch (e) {
        console.error('Failed to check version:', e);
      }
    };
    
    checkVersion();
    // Also check version every hour if app stays open
    const interval = setInterval(checkVersion, 60 * 60 * 1000);
    return () => clearInterval(interval);
  }, []);

  return <>{children}</>;
}

export default function App() {
  const isParentRoute =
    typeof window !== 'undefined' && window.location.pathname.startsWith('/parent');
  const [showSplash, setShowSplash] = useState(!isParentRoute);

  useEffect(() => {
    if (isParentRoute) return;
    const timer = setTimeout(() => setShowSplash(false), 1200);
    return () => clearTimeout(timer);
  }, [isParentRoute]);

  if (showSplash) {
    return <SplashScreen />;
  }

  return (
    <BrowserRouter>
      <LanguageProvider>
        <ThemeModeProvider>
          <CssBaseline />
          <AuthProvider>
            <ViewAsProvider>
              <ConfirmProvider>
                <RouteWatcher />
                <KillSwitchGate>
                  <ForceUpdateGate>
                    <AppRoutes />
                  </ForceUpdateGate>
                </KillSwitchGate>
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
                <LoadingOverlay />
              </ConfirmProvider>
            </ViewAsProvider>
          </AuthProvider>
        </ThemeModeProvider>
      </LanguageProvider>
    </BrowserRouter>
  );
}
