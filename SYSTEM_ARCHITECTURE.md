# GMC-HR (Shahd-HR) System Architecture Blueprint
> **Living technical blueprint — update this file whenever a structural change, invariant, route, or schema change is merged.**
> Replaces `FRONTEND_ARCHITECTURE_RULES.md`.

---

## ⚠️ MANDATORY AI PRE-FLIGHT CHECKLIST

Before editing **any** file in this repository, verify these invariants:

1. **Zero-Error Builds**: Run `npm --prefix server run build` after backend edits and `npm run build` after frontend edits; fix all TypeScript errors before finishing.
2. **Baghdad Timezone (`UTC+3`)**: Never use host-local midnight, raw `new Date()` date slicing, or UTC day boundaries for attendance, shifts, payroll, or leave filters. Always use `Asia/Baghdad` helpers (`baghdadDayStart`, `baghdadDateKey`, `rosterDayFilter`, `addBaghdadDays`, `baghdadWallMinutes`).
3. **Shift Cutoff & Auto-Checkout**: All overdue shift checks across `active-session`, `clock-in`, `clock-out`, and the 2-minute cron MUST go through `closeIfOverdue()` (`server/src/services/attendanceAutomation.ts`). Never set `checkOut = now` on an expired shift.
4. **Virtual Attendance Safety**: `'ON_LEAVE'` is NOT in Prisma's `AttendanceStatus` enum. Never query `prisma.attendance.findMany({ where: { status: 'ON_LEAVE' } })` directly and never insert virtual `ABSENT`/`ON_LEAVE` rows into the DB.
5. **Payroll Single-Deduction & Calendar Scope**: Query attendance/shifts/leaves by strict calendar month (`YYYY-MM-01` → last day). Exclude `latePenalty` from `netPay` subtraction (already deducted inside `earnedBaseSalary`), preserve `!fridayAsRest` inversion (`includeFridays`), and clamp `netPay >= 0`.
6. **Kurdish RTL & Print Integrity**: Keep `dir="rtl"`, `Rudaw` / `Vazirmatn` fonts, logical CSS, and `.cashier-receipt-card` / `#cashier-thermal-print-area` / `@media print` rules intact.
7. **CSRF & Auth**: Never replace `apiFetch()` (`src/services/api.ts`) with raw `fetch()` for API mutations; `X-CSRF-Token` + `Authorization: Bearer <token>` + `credentials: 'include'` must remain intact.
8. **Offline Queue Integrity**: Never bypass or wipe `offlineQueue.ts` / `syncService.ts` (`hris-db` / `offline-queue`) without draining queued punches.
9. **Route & Permission Guards**: All frontend pages use `lazyWithRetry()`, `<ProtectedRoute>`, and `<FeatureGuard>`; all backend routes enforce `requireAuth`, `csrfProtection`, and RBAC/permission guards.

---

## 1. Tech Stack & Project Structure

### Core Stack
- **Frontend**: React 19, TypeScript ~5.8, Vite 6, React Router v7 (`BrowserRouter`), TanStack Query v5, MUI v7 + Emotion (`stylis-plugin-rtl`), Tailwind CSS v4 (`@tailwindcss/vite`), Motion (`motion/react`), Recharts, jsPDF + `jspdf-autotable`, `xlsx`, `sonner`, `vite-plugin-pwa`.
- **Backend**: Node.js (ESM `"type": "module"`), Express 5, TypeScript ~5.8, Prisma ORM v7 (`@prisma/client` + `@prisma/adapter-pg` + `pg`), PostgreSQL, `node-cron`, `jsonwebtoken`, `bcryptjs`, `otplib`, `zod`, `helmet`, `express-rate-limit`.
- **Hosting / Process Manager**: Unified Express server serves both `/api/*` and the compiled Vite SPA (`dist/`) on Windows Server behind a reverse proxy (`https://gmc-kalar.com`), managed by **PM2**. Backend also preserves mobile-ready API support (`Authorization: Bearer`, CORS, and CSRF exemptions for field routes) for a future standalone mobile app.

### Folder Map

```text
GMC-HR/
├── SYSTEM_ARCHITECTURE.md          # ★ This architectural blueprint
├── index.html                      # <html lang="ku" dir="rtl"> entry
├── package.json                    # Frontend + root workspace scripts & deps
├── vite.config.ts                  # Vite + Tailwind v4 + PWA + ES2017/Chrome64 target + /api proxy
├── prisma.config.ts                # Root Prisma CLI config -> server/prisma/schema.prisma
│
├── src/                            # Frontend React + TypeScript application
│   ├── main.tsx                    # ReactDOM root, QueryClient, top ErrorBoundary
│   ├── App.tsx                     # Routes, lazyWithRetry, KillSwitchGate, ForceUpdateGate, sync boot
│   ├── index.css                   # @font-face Rudaw, Vazirmatn/Inter import, dark variant, @media print
│   ├── types.ts                    # Shared frontend TypeScript models & UserRole enum
│   ├── config/
│   │   ├── pages.ts                # PAGE_REGISTRY, role defaults, hasPageAccess()
│   │   ├── permissions.ts          # Permission key constants
│   │   └── featurePermissions.ts   # Feature-flag to permission mapping
│   ├── contexts/
│   │   ├── AuthContext.tsx         # JWT user state, login/logout, session heartbeat
│   │   ├── ThemeContext.tsx        # Light/dark + MUI RTL/LTR stylis Emotion cache
│   │   ├── LanguageContext.tsx     # useLanguage() -> Kurdish ('ku') RTL & translations
│   │   ├── LeaveContext.tsx        # Leave counts/state
│   │   ├── NotificationContext.tsx # App notifications
│   │   ├── ConfirmContext.tsx      # Global confirmation modal
│   │   └── ViewAsContext.tsx       # Admin/HR view-as impersonation context
│   ├── services/
│   │   ├── api.ts                  # ★ Central API client, global window.fetch interceptor, CSRF, 401/503 hooks
│   │   ├── offlineQueue.ts         # IndexedDB ('hris-db' / 'offline-queue') clock punch persistence
│   │   ├── syncService.ts          # Online/visibility/60s background queue flusher with auth-epoch safety
│   │   ├── maintenanceStore.ts     # Global maintenance-mode pub/sub
│   │   ├── sessionStore.ts         # 401/403 session expiration signal bus
│   │   ├── loadingStore.ts         # Global loading overlay store
│   │   └── vehiclesApi.ts          # Fleet API helpers
│   ├── hooks/
│   │   ├── useOfflineClock.ts      # Online-first / offline-fallback clock-in, clock-out, pause, resume
│   │   ├── useDriverLiveTracking.ts # Shared watchPosition (10s/20m), Wake Lock & localStorage GPS queue
│   │   ├── useGeofence.ts          # Geofence check helper hook
│   │   ├── useLeavesData.ts        # Leave data fetching hook
│   │   └── usePermission.tsx       # usePermission(), useCanSeeMenu(), <PermissionGate>
│   ├── components/                 # ProtectedRoute, FeatureGuard, GpsGuard, Header (active nav), BottomNav, Legacy Sidebar (unmounted), PayslipModal, etc.
│   ├── layouts/
│   │   ├── MainLayout.tsx          # App shell (Header + Outlet + mobile staff BottomNav; does NOT mount Sidebar.tsx)
│   │   └── DriverLayout.tsx        # Isolated mobile-first shell for DRIVER role (/driver)
│   ├── pages/                      # Admin/HR/Ops pages + pages/driver/DriverPortal.tsx + pages/staff/* + pages/super-admin/*
│   └── utils/
│       ├── attendanceStatus.ts     # Canonical status predicates & Kurdish label map
│       ├── getPosition.ts          # GPS helper with high-accuracy fallback
│       ├── geo.ts                  # Haversine distance + fallback coordinates
│       ├── lazyWithRetry.ts        # Code-split lazy() with chunk retry
│       ├── pdfUtils.ts             # jsPDF Arabic/Kurdish font & page header/footer helpers
│       ├── auth.ts                 # Role/admin checks
│       └── tenant.ts               # Tenant slug helper
│
├── server/                         # Backend Express + TypeScript + Prisma server
│   ├── package.json                # Backend build (tsc), Jest ESM test runner, tsx scripts
│   ├── prisma.config.ts            # Server Prisma datasource config
│   ├── prisma/schema.prisma        # PostgreSQL schema (42 models, 15 enums)
│   ├── uploads/                    # Static uploads served under /api/uploads
│   ├── scripts/                    # Operational/simulation scripts (e.g. fix-corrupted-shifts.ts)
│   └── src/
│       ├── index.ts                # HTTP server bootstrap, port binding, cron schedulers, HR flag sanitizer
│       ├── app.ts                  # Express app, Helmet, CORS, CSRF, rate-limits, route mounts, SPA fallback
│       ├── prisma.ts               # Singleton PrismaClient using @prisma/adapter-pg Pool
│       ├── businessLogic.ts        # ★ Core Baghdad time, attendance scoring, overtime & payroll engine
│       ├── config/featurePermissions.ts
│       ├── middleware/             # auth.ts, rbac.ts, requireFeature.ts, csrf.ts, audit.ts, maintenance.ts, rateLimit.ts, validate.ts, superAdmin.ts
│       ├── routes/                 # 29 Express route modules mounted under /api/* (and /iclock)
│       ├── services/
│       │   ├── attendanceAutomation.ts # ★ Shift schedule cutoff, closeIfOverdue(), */2 auto-checkout cron
│       │   └── backupScheduler.ts  # Daily Baghdad-time ZIP backup + retention cleanup cron
│       ├── lib/
│       │   ├── serverClock.ts      # serverNow(), stripClientTimestamps(), resolvePunchTime()
│       │   ├── recalculatePayrollMonth.ts # Monthly payroll recalculation service
│       │   ├── snapshotPayrollHistory.ts  # Immutable PayrollHistory snapshot writer
│       │   ├── ensureAttendanceSettings.ts# Safe column check for AttendanceSetting
│       │   ├── ensureSchoolTransport.ts   # Idempotent DDL for enabledFeatures, school-transport & TransportAlert
│       │   ├── attendancePunch.ts  # Shared clock-in/out punch pairing helper
│       │   ├── haversine.ts        # Server-side geofence distanceMetres()
│       │   └── backupCore.ts       # Full DB JSON export helper
│       ├── utils/payrollCalculator.ts     # Clean separation of bonuses (otherAllowances) vs overtimePay
│       ├── schemas/index.ts        # Zod validation schemas
│       └── tests/                  # Jest E2E & unit suites (schoolTransport.test.ts, iclock.test.ts, shift24h.test.ts, overdueShift.test.ts, etc.)
```

---

## 2. Database Schema & Core Models

Defined in `server/prisma/schema.prisma` (PostgreSQL via `@prisma/adapter-pg`).

### Key Models & Relationships
| Model | Purpose | Critical Fields & Relations |
|---|---|---|
| `Employee` | Core user/staff entity | `employeeId` (unique), `biometricEnrollId` (unique, optional ZKTeco PIN), `email` (unique), `baseSalary`, `status` (`EmployeeStatus`), `isActive`, `isAttendanceExempt`, `canDriveFleet`, `twoFactorEnabled`, `customPermissions` (Json), `permissions` (`String[]`). Belongs to `Department`, `Role`, `PermissionGroup`. Owns `attendances`, `shifts`, `leaveRequests`, `payrolls`, `bonuses`, `recurringDeductions`, `salaryIncreases`, `licenses`, `documents`, `vehicleAssignments`. |
| `Department` | Org units / sites | `name`, `code`, `headId`. Has many `Employee`s and a 1:1 optional `AttendanceSetting`. |
| `Role` & `PermissionGroup` | Access control | `Role.isTenantAdmin` (automatically stripped from HR roles at server boot in `server/src/index.ts`). `PermissionGroup.permissions` holds reusable `Json` permission maps. |
| `Attendance` | Daily work & punch record | `employeeId`, `date` (`@db.Date`, midnight UTC representing Baghdad date, `@@unique([employeeId, date])`), `checkIn`, `checkOut`, `shiftType` (`DAY` \| `NIGHT`), `status` (`AttendanceStatus`), `hoursWorked`, `breakMinutes`, `excessBreakMinutes`, `lateMinutes`, `earlyLeaveMinutes`, `isOfflineRecord`, `isEarlyLeaveApproved`, `projectSiteId`, `notes`. Has many `AttendanceBreak` rows (`onDelete: Cascade`). Indexed on `[employeeId, date]`, `[date]`, `[isOfflineRecord]`. |
| `AttendanceBreak` | In-shift pause intervals | `attendanceId`, `startTime`, `endTime`, `latitude`, `longitude`. Closed automatically when a shift auto-closes. |
| `ProjectSite` | GPS geofence zones | `name`, `latitude`, `longitude`, `radius` (metres), `isActive`. Linked from `Attendance`. |
| `Shift` & `ShiftTemplate` | Rostered schedules | `Shift` (`@@unique([employeeId, date])`) stores `type` (matches `ShiftTemplate.name` or `'OFF'`), `approvalStatus` (`ShiftApprovalStatus`). `ShiftTemplate` stores `startTime`, `endTime` (`"HH:mm"`), `color`, `isDefault`. Referenced by `ShiftSwap`. |
| `ShiftSwap` | Multi-step shift exchanges | Links `requester`, `targetEmployee`, `requestedShift`, `targetShift`. Workflow: `PENDING_COLLEAGUE` → `PENDING_DEPT_HEAD` → `PENDING_HR` → `APPROVED` \| `REJECTED`. |
| `Leave` | Time-off requests | `employeeId`, `type` (`ANNUAL`, `SICK`, `MATERNITY`, `EMERGENCY`, `UNPAID`, `HOURLY`), `startDate`, `endDate` (`@db.Date`), `isHourly`, `startTime`, `endTime`, `durationHours`, `status` (`PENDING_HEAD` → `PENDING_HR` → `APPROVED` \| `REJECTED`). |
| `AttendanceSetting` | Per-department rules | 1:1 with `Department` (`departmentId` unique). Controls `autoCheckOut` (default `true`), `autoCheckOutHours` (default `1`), `overtimeRules`, `overtimeThresholdHours` (default `8`), `lateGracePeriod` (default `15`), `lateDeductionsEnabled`, `earlyLeavePenaltiesEnabled`, `fridayRestDayExclusion` (default `true`), `allowedBreakMinutes` (default `0`, `0–240`), `deductExcessBreakOnly` (default `false`). |
| `BiometricDevice` | ZKTeco ADMS hardware | `serialNumber` (unique), `name`, `location`, `ipAddress`, `isActive`, `lastSeenAt`. Auto-registered on `/iclock/cdata` handshake (tracks normalized client IP). |
| `BiometricRawPunch` | Raw biometric punch log | `deviceSn`, `enrollId`, `punchTime`, `inOutState`, `verifyMode`, `processed`, `employeeId`, `error`. `@@unique([deviceSn, enrollId, punchTime])`, `@@index([deviceSn, createdAt])`. |
| `Payroll` & `PayrollHistory` | Monthly pay & snapshots | `Payroll` (`@@unique([employeeId, periodMonth, periodYear])`) stores `baseSalary`, `absentDays`, `absencePenalty`, `latePenalty`, `totalLateMinutes`, `overtimeHours`, `overtimePay`, `nightShiftAllowance`, `hazardAllowance`, `otherAllowances`, `otherDeductions`, `grossPay`, `netPay`, `status` (`DRAFT` \| `READY` \| `REVIEW_NEEDED` \| `PROCESSED`), plus `isDeductionForgiven` + `originalLatePenalty` / `originalAbsencePenalty`. `PayrollHistory` + `PayrollHistoryItem` hold immutable processed period snapshots. |
| `Bonus`, `RecurringDeduction`, `SalaryIncrease` | Period payroll adjustments | All tagged with `periodMonth` + `periodYear` for strict period scoping. `RecurringDeduction` uses `active` toggle. |
| `SystemSettings` | Global singleton (`id="global"`) | `isMaintenanceMode` (kill-switch), `enabledFeatures` (`String[]`, DB-backed `FeatureGuard` & `requireFeature` flags), `backupDirectoryPath`, `backupTime` (default `"00:00"` Baghdad), `retentionDays`. |
| `AuditLog` | Immutable mutation trail | `userId`, `action` (`CREATE`/`UPDATE`/`DELETE`), `entityName`, `entityId`, `oldValues`, `newValues`, `ipAddress`, `path`, `statusCode`. |
| Domain Modules | Hospital & Ops models | `Candidate`, `Document`, `Announcement`, `PerformanceReview`, `License`, `Vehicle`, `VehicleAssignment`, `VehicleExpense`, `Material`, `InventoryCategory`, `InventoryItem`, `InventoryMovement`, `SchoolRoute` (incl. `autoStartEnabled`, `shiftStart`, `shiftEnd`, `shiftDays`, `startMinDistanceMeters`, `startMinSpeedKmh`, `anchorLat`/`Lng`/`At`, `motionHits`), `BusStop` (incl. `radiusMeters` default `150`), `StudentPassenger`, `TransportTrip` (incl. `startedVia` `'MANUAL' \| 'AUTO_GPS'` + partial unique index `transport_trip_one_active_per_vehicle` via `ensureSchoolTransport.ts`), `TransportLocationLog` (incl. `accuracy`), `TransportBoardingLog` (`BoardingEventType`: `BOARDED` \| `DROPPED` \| `DROPPED_OFF` \| `ABSENT`, `busStopId`, `note`, `updatedAt`, `@@unique([tripId, studentId])` upsert), `DriverReward`, `TransportAlert` (nullable `routeId`, `OFF_ROUTE` \| `SIGNAL_LOST`, `WARNING` \| `CRITICAL`, `isRead`, `resolvedAt`, indexed on `[tripId, type, createdAt]`, `[tripId, type, resolvedAt]`, `[isRead, createdAt]`). |

### Prisma Enums to Respect
- `AttendanceStatus`: `ON_TIME`, `LATE`, `ABSENT`, `EARLY_LEAVE`, `LATE_AND_EARLY_LEAVE`, `DAY_OFF`, `EARLY`, `COMPLETED`, `OVERTIME`. *(Note: `ON_LEAVE` is an `EmployeeStatus` enum value, NOT an `AttendanceStatus` enum value).*

---

## 3. Backend Architecture & API Routes

### Request Pipeline (`server/src/app.ts`)
1. **Security & Parsing**: `trust proxy = 1`, `helmet` (with `crossOriginResourcePolicy: 'cross-origin'`, `contentSecurityPolicy: false`), `cors` (allows `gmc-kalar.com`, localhost, `capacitor://localhost`, `https://localhost`, and private LAN IPs), `compression`, `cookieParser`, `express.json({ limit: '10mb' })`.
2. **Static Uploads & Health**: `/api/uploads` (static), `GET /api/health`, `GET /api/csrf-token`.
3. **CSRF Protection (`server/src/middleware/csrf.ts`)**: `csrfProtection` runs globally on `/api` for mutating methods (`POST`/`PUT`/`PATCH`/`DELETE`), enforcing double-submit (`csrf_token` cookie == `X-CSRF-Token` header via `crypto.timingSafeEqual`).
   - Exempt paths: `/api/auth/login`, `/api/auth/2fa/verify`, `/api/auth/change-initial-password`, `/api/auth/super-admin-recovery`, `/api/csrf-token`, `/api/auth/logout`, `/api/auth/refresh`, plus mobile/field prefixes `/api/attendance`, `/api/project-sites`, `/api/vehicles`.
4. **Rate Limiting (`server/src/middleware/rateLimit.ts`)**: `loginLimiter` (`/login`, `/2fa/verify`), `sensitiveAuthLimiter` (`/refresh`, `/change-password`, `/2fa/enable`), `recoveryLimiter`, and global `apiLimiter`.
5. **Kill Switch (`server/src/middleware/maintenance.ts`)**: `maintenanceGuard` runs BEFORE `requireAuth` (cached 5s TTL from `SystemSettings.isMaintenanceMode`), returning `503 + { maintenance: true }` on non-exempt routes.
6. **Authentication (`server/src/middleware/auth.ts`)**: `requireAuth` reads JWT from `auth_token` httpOnly cookie OR `Authorization: Bearer <token>` header (mobile/API client fallback) and populates `req.user`.
7. **SPA Fallback**: Serves compiled `dist/` assets (`max-age=31536000` for hashed assets; `no-store` for `index.html`, `sw.js`, `version.json`, `workbox-*.js`) and falls back to `dist/index.html`.

### Authorization & Audit Middleware (`server/src/middleware/*`)
- **`rbac.ts`**:
  - `isStrictAdmin(req)` — `true` for `isTenantAdmin`/`isPlatformAdmin` or `ADMIN`/`SUPER_ADMIN` roles, **explicitly excluding HR roles**.
  - `isHrManager(req)` / `isDeptHead(req)` — role helpers (`DEPT_HEAD` controllers must scope queries by `req.user.departmentId`).
  - `isDriverRole(req)` / `enforceDriverIsolation` — mounted globally after `requireAuth` in `server/src/app.ts`; isolates `DRIVER` accounts strictly to `/api/auth/*`, `/api/csrf-token`, `GET /api/settings/features`, and scoped `/api/school-transport/*` (`403 DRIVER_RESTRICTED` on all HR/admin routes). `ensureSchoolTransportSchema()` seeds the `DRIVER` row in the `Role` table.
  - `requirePermissionOrAdmin(keys)` — real-time DB lookup merging `HR_DEFAULT_PERMISSIONS` (for HR roles) + `PermissionGroup.permissions` + `Employee.customPermissions`.
  - `requireAdmin`, `requireStrictAdmin`, `requireSelfOrAdmin`, `requireAdminOrDeptHead`.
- **`auth.ts`**: `requirePermission(keys)` — real-time DB permission check (checks explicit `false` denials before grants).
- **`superAdmin.ts`**: `requireSuperAdmin` — checks `PLATFORM_ADMIN_EMAILS`.
- **`validate.ts`**: `validate(zodSchema, source)` — validates `body` / `query` / `params` against `server/src/schemas/index.ts`.
- **`audit.ts`**: `auditMiddleware(entityName)` — diffs `oldValues` vs `newValues` for `Employee`, `Payroll`, `Leave` mutations while stripping sensitive keys (`password`, `token`, `secret`, etc.).

### Route Map (`server/src/routes/*` mounted in `server/src/app.ts`)
| Mount Path | File | Purpose & Key Guards |
|---|---|---|
| `/api/system` | `system.ts` | Public maintenance status read; Super Admin maintenance toggle (`requireSuperAdmin`) |
| `/api/auth` | `auth.ts` | Login, initial password rotation, 2FA TOTP (`otplib`), JWT refresh, `/me`, logout, super-admin recovery |
| `/api/settings` | `settings.ts` | System & print configuration |
| `/api/roles` | `roles.ts` | Role CRUD & permissions |
| `/api/permission-groups` | `permissionGroups.ts` | Reusable permission group templates |
| `/api/departments` | `departments.ts` | Department CRUD & per-department settings |
| `/api/employees` | `employees.ts` | Staff CRUD, `?all=true` / `?limit=` up to 5000 (never truncate active roster lists), avatar upload, `isAttendanceExempt` |
| `/api/attendance` | `attendance.ts` | `GET /` (`view:attendance`, enriches daily rows with `BiometricRawPunch` multi-punch `punchCount`, `source`/`method` `BIOMETRIC`\|`MANUAL`, first/last punch `checkIn`/`checkOut`, intermediate `breaks`, `excessBreakMinutes`, `netWorkMinutes`, optional `source` filter), `GET /history`, `GET /stats/today`, `GET/PUT /automation-settings`, employee self-service GPS/offline routes disabled (`403 BIOMETRIC_ONLY` on `/clock-in`, `/check-in`, `/clock-out`, `/check-out`, `/pause`, `/resume`, `/offline-sync`; `/active-session` & `/geofence` removed), manual HR CRUD (`action:attendance:edit`), early-leave approval. Top nav (`Header.tsx`) places `/attendance` at the top of the `پەنجەمۆر` dropdown. |
| `/iclock` | `iclock.ts` | Unauthenticated ZKTeco ADMS Push router (mounted before CSRF & `requireAuth`): `GET /cdata` (handshake + IP), `GET /getrequest` (heartbeat + dispatches up to 5 `PENDING` `DeviceCommand` rows as `C:<seq>:<cmd>`), `POST /devicecmd` (records `ACK_OK`/`ACK_ERROR` + `returnCode`), `POST /cdata` (`ATTLOG` Baghdad `+03:00` pairing + `OPERLOG`/`BIODATA`/`USERPIC` sync into `EmployeeBiometric`) |
| `/api/biometric` | `biometric.ts` | Admin/HR (`requireAdmin`): `GET /devices` (exposes `ipAddress` + `lastIp` alias), `PATCH /devices/:id`, `GET /punches`, `GET /commands`, `GET /employee-biometrics`, `POST /sync-users` (bulk push users + FP/Face/UserPic), `POST /delete-user`, `POST /devices/command` (`SYNC_TIME`/`REBOOT`/`CLEAR_LOG`/`CLEAR_DATA` with mandatory `confirmClearData: true` guard) |
| `/api/shifts` | `shifts.ts` | Roster queries, single/bulk shift assignment (`?all=true` employee lists), team colleagues |
| `/api/shift-types` | `shiftTypes.ts` | `ShiftTemplate` CRUD (DAY, NIGHT, 24h, OFF, custom) |
| `/api/shift-swaps` | `shiftSwaps.ts` | Colleague → Dept Head → HR shift swap workflow |
| `/api/leaves` | `leaves.ts` | Leave submission, balances, Dept Head / HR approval workflow |
| `/api/payroll` | `payroll.ts` | Monthly payroll list, `/latest-period`, `/calculate`, `/process-all`, `/recalculate`, `/forgive`, `/history`, status updates (`page:payroll`, `action:payroll:edit`) |
| `/api/adjustments` | `payrollAdjustments.ts` | Period-scoped `Bonus`, `RecurringDeduction` (with `/toggle`), and `SalaryIncrease` |
| `/api/dashboard` | `dashboard.ts` | Aggregated HR/Staff dashboard KPIs & expiring license counts |
| `/api/reports` | `reports.ts` | Analytical reports & exports |
| `/api/documents` | `documents.ts` | Employee document uploads & expiry alerts |
| `/api/licenses` | `licenses.ts` | Medical/professional license tracking |
| `/api/candidates` | `candidates.ts` | Recruitment pipeline (`page:recruitment`) |
| `/api/performance` | `performance.ts` | Performance reviews |
| `/api/announcements` | `announcements.ts` | Department/company announcements & read status |
| `/api/project-sites` | `projectSites.ts` | GPS geofence sites (`latitude`, `longitude`, `radius`) |
| `/api/vehicles` | `vehicles.ts` | Fleet vehicles, QR check-in/out assignments, expenses |
| `/api/parent` | `parentPortal.ts` | Public Single-URL Parent Portal (isolated from HR/admin `requireAuth` & CSRF-exempt): rate-limited `POST /login` (normalized Iraqi phone + `studentCode`/`biometricEnrollId` → 180d `role: 'PARENT'` JWT), `GET /children` (`requireParentAuth`: children, route/stop, `todayStatus`, live trip position/heading, `vapidPublicKey`), `POST /subscribe` (`ParentPushSubscription` upsert) |
| `/api/school-transport` | `schoolTransport.ts` | `requireFeature('school-transport')`: `GET /driver/me` (assigned route/stops/students/activeTrip/boardingStatuses/recentTrips/rewards), `GET /trips/:id/details` (playback path, ordered stops, boarding details & counts), school routes (incl. auto-start schedule fields), bus stops (incl. `radiusMeters` & `PUT /stops/:id`), students, `POST /driver/ping` (anchor + 2-hit Baghdad-window auto-start), idempotent upsert `POST /trips/:id/boarding` (`BOARDED` \| `ALIGHTED`/`DROPPED_OFF` \| `ABSENT`, stop geofence check + `GEOFENCE_OVERRIDE` alert + fire-and-forget parent Web Push), `POST /trips/:id/end` (blocks drivers with `409 STUDENTS_STILL_ONBOARD` if children remain onboard; Admin/HR force-end allowed), active trip GPS tracking (`accuracy <= 100`, speed km/h, newer-timestamp guard), 2-hit `OFF_ROUTE` & 3m `SIGNAL_LOST` alerts |
| `/api/students/attendance` | `studentAttendance.ts` | Dedicated student check-in/out (`DRIVER` strictly `403`): `GET /` (active `Student`s matched to `BiometricRawPunch` by `studentId` or `10001+` `biometricEnrollId`, 60s dedupe, Baghdad `+03:00` day bounds, `StudentAttendanceRecord` manual overrides, summary counts & pagination), `POST /manual` (upsert override) |
| `/api/students` | `students.ts` | Admin/HR/Accounting (`DRIVER` strictly `403` via `enforceDriverIsolation` + guard): `SchoolClass` CRUD (delete blocked if non-empty), `Student` CRUD with automatic single-source-of-truth upsert/delete sync to `StudentPassenger`, `POST /:studentId/fee-plan` (exact 1–12 installment split), `GET /:studentId/installments`, transactional `POST /installments/:id/pay` (partial/full + overpayment reject), `GET /finance/summary` (KPIs + auto `OVERDUE`) |
| `/api/inventory` | `inventory.ts` | Warehouse items, categories, stock movements (`controllers/inventoryController.ts`) |
| `/api/backup` | `backup.ts` | Manual ZIP export, backup list/download (`page:system-backup`) |
| `/api/audit-logs` | `audit-logs.ts` | Read-only audit trail (`page:audit-logs`) |

### Core Backend Services & Schedulers
- **`server/src/businessLogic.ts`**: Timezone primitives, `resolveTemplateWindow()`, `shiftDurationMinutes()`, attendance scoring (`calculateAttendance`, `resolveCombinedAttendanceStatus`, `graceThresholdMinutes`), attendance payroll aggregation (`summarizeAttendanceForPayroll`), and `calculatePayroll()`.
- **`server/src/services/attendanceAutomation.ts`**: `startAttendanceAutomation()` runs on server boot (`runAutoCheckOutCheck()`) and every 2 minutes (`*/2 * * * *`) via `node-cron`. Exports `closeIfOverdue()`, `getShiftCutoffTime()`, `getEmployeeShiftSchedule()`, `autoCloseAttendanceRecord()`, and `resolveShiftWindowAbsolute()`.
- **`server/src/services/backupScheduler.ts`**: `startBackupScheduler()` runs daily at `SystemSettings.backupTime` in `timezone: 'Asia/Baghdad'`, archives `database.json` + `uploads/` into ZIP, and prunes archives older than `retentionDays`.
- **`server/src/lib/serverClock.ts`**: Punch-time authority (`serverNow()`, `stripClientTimestamps()`, `resolvePunchTime()`).
- **`server/src/routes/schoolTransport.ts` alert & retention monitor**: `checkStaleActiveTrips()` flags any `ACTIVE` trip with no GPS update for > **3 minutes** as `CRITICAL` `SIGNAL_LOST` (runs **only** on the 60s `setInterval` with `.unref()` started via `startSchoolTransportAlertsMonitor()` in `server/src/index.ts`, guarded by `isCheckingStale` mutex and batched employee name lookups — no longer called inside `GET /buses` or `GET /alerts`). `cleanupOldTransportLogs()` runs daily (24h `setInterval` with `.unref()`), deleting `TransportLocationLog` older than 45 days and resolved `TransportAlert` older than 90 days. `recordTripLocation()` filters `accuracy > 100` (while keeping `OFF_ROUTE` strict at `accuracy <= 50`), standardizes speed in **km/h**, guards `Vehicle` live position against older offline timestamps, auto-resolves open `SIGNAL_LOST`, and runs 2-consecutive-hit `OFF_ROUTE` detection (`>= 2` stops, `accuracy <= 50`, corridor tolerance `Math.max(radiusMeters, 200)` m, 3m cooldown). Boot DDL (`ensureSchoolTransport.ts`) auto-cancels any legacy duplicate `ACTIVE` trips per vehicle before creating `transport_trip_one_active_per_vehicle`.
- **`server/src/middleware/csrf.ts` exemptions & Parent Portal isolation**: `/api/parent` is CSRF-exempt (uses dedicated 180-day `Bearer` JWT, no cookies). `requireAuth` (`auth.ts`) strictly rejects `role === 'PARENT'` tokens from all admin/HR/driver routes (`403 PARENT_RESTRICTED`). `ParentPushSubscription` and `Student.studentCode` backfill live in `ensureStudents.ts`; fire-and-forget VAPID push lives in `server/src/lib/parentWebPush.ts`.
- **`server/src/index.ts` boot tasks**: Runs `ensureAttendanceSettingColumns()`, `ensureSchoolTransportSchema()`, `startBackupScheduler()`, `startAttendanceAutomation()`, `startSchoolTransportAlertsMonitor()`, and sanitizes `isTenantAdmin` from HR roles.

---

## 4. Critical Business Logic & Invariants (DO NOT BREAK)

### A. Strict Baghdad Timezone (`UTC+3`) Alignment
- `ATTENDANCE_TIMEZONE = 'Asia/Baghdad'` (`+03:00`, no DST since 2008).
- **Storage Convention**: `@db.Date` columns (`Attendance.date`, `Shift.date`, `Leave.startDate`/`endDate`) key the Baghdad calendar day as UTC midnight (`YYYY-MM-DDT00:00:00.000Z`) via `baghdadDayStart(date)`.
- **Roster Matching**: Always match shifts/dates using `rosterDayFilter(day)` (`{ gte: baghdadDayStart(day), lt: +24h }`) instead of strict `===` Date equality (protects against legacy `+03:00` local-midnight rows sitting at `21:00Z` the prior day).
- **Time-of-Day Math**: Arrival lateness compares `baghdadWallMinutes(now)` against `scheduledStart` (never host `getHours()`).
- **Tamper-Proof Clock (`serverClock.ts`)**: `stripClientTimestamps` deletes client-supplied `timestamp`, `clientTime`, `date`, `checkIn`, `checkOut`, `lateMinutes`, and `offlineTimestamp` on live punches. Only when `offlineSync === true` is `offlineTimestamp` accepted — and bounded to `[now - 24h, now + 60s]`.

### B. Auto-Checkout & Overdue Shifts
- **Note Marker**: `AUTO_CHECKOUT_SCHEDULE_NOTE = 'Auto-checkout applied based on shift schedule.'` — appended cleanly to `Attendance.notes` when auto-closed.
- **Unified Helper (`closeIfOverdue` in `attendanceAutomation.ts`)**:
  - Resolves shift window via `getEmployeeShiftSchedule()` → `resolveShiftWindowAbsolute()`.
  - **24-Hour & Overnight Shifts**:
    - Standard overnight (e.g., `20:00` → `08:00`): `scheduledEnd <= scheduledStart` wraps `+24h`. If check-in falls far outside the window (`±12h`), the window slides `±24h`.
    - **24-hour shift** (`startMins === endMins`, e.g., `08:00` → `08:00`): Detected explicitly via `is24HourShift` so `scheduledEnd = scheduledStart + 24h` (and NEVER slides `±24h`, preventing premature closure of live 24h shifts).
  - **Cutoff Math (`getShiftCutoffTime`)**: `cutoffTime = expectedShiftEnd + graceHours` (default `DEFAULT_GRACE_PERIOD_HOURS = 1`, overridable by `AUTO_CHECKOUT_GRACE_HOURS` env or department `AttendanceSetting.autoCheckOutHours`). Rest-day punches default `expectedShiftEnd` to `checkIn + (graceHours || 8)h` (or `checkIn + 8h` on close).
  - **Clamped Close (`autoCloseAttendanceRecord`)**: Closes any open `AttendanceBreak` rows at `checkOutTime` (`scheduledEnd`, floored at `checkInTime`), calculates `excessBreakMinutes` and `deductibleBreakMinutes` via `computeDeductibleBreakMinutes()`, sets `hoursWorked = max(0, (checkOut - checkIn) / 3600000 - deductibleBreakMinutes / 60)`, sets `earlyLeaveMinutes = 0`, preserves `LATE` status (otherwise `COMPLETED`), and appends `AUTO_CHECKOUT_SCHEDULE_NOTE`.
- **4-Point Enforcement (prevents "next-day 23h checkout" bug)**:
  1. `GET /api/attendance/active-session`: Queries the employee's latest open record regardless of date; calls `closeIfOverdue(record, serverNow())`. If closed, returns `{ record: null }` so the UI shows Clock-In for today instead of trapping the user on Clock-Out.
  2. `POST /api/attendance/clock-in`: Before creating today's punch, checks for any `openPastShift` (`date < today, checkOut: null`) and runs `closeIfOverdue(openPastShift, now)`.
  3. `POST /api/attendance/clock-out` (`/check-out`): Runs `closeIfOverdue(existing, now)` BEFORE stamping `checkOut: now`. If overdue, closes at `scheduledEnd` and returns `400 { autoClosed: true, record }` (or detects an already auto-closed recent record and returns `autoClosed: true`). **Never** stamp `checkOut = now` on an expired shift.
  4. `runAutoCheckOutCheck()` Cron (`*/2 * * * *`): Queries ALL open `Attendance` rows (`checkIn != null, checkOut: null` — no `date: today` filter!) and wraps each iteration inside its own `try { ... } catch` inside the `for` loop so one bad record never aborts closing the rest of the hospital. `AttendanceSetting.autoCheckOut` defaults to `true`.

### C. Virtual Attendance Rows (`GET /api/attendance` & `GET /api/attendance/stats/today`)
- Employees who did not punch in have no row in the `Attendance` table.
- When `GET /api/attendance` receives `date` or `startDate`/`endDate` (span `<= 31` days, and `offlineOnly` is not set):
  1. Fetches real `Attendance` rows + all active non-suspended `Employee`s (`isActive: true, status: { not: 'SUSPENDED' }`) + `Shift`s + `APPROVED` `Leave`s in the range.
  2. For each day and active employee with no existing `Attendance` record:
     - Skips if employee has an approved `OFF` shift (`isOffShiftType`) or if unscheduled on Friday (`isBaghdadFriday(day)`).
     - Checks approved `Leave`s covering `dayKey`: generates virtual row `status: 'ON_LEAVE'` (note `'مۆڵەتی پەسەندکراو'`) if covered, otherwise `status: 'ABSENT'`.
  3. Merges `[...realRecords, ...virtualRows]`, sorts by `date desc` then `firstName`, slices `[offset, offset + limit]`, and sets `X-Total-Count`, `X-Limit`, `X-Offset`.
- **Enum Protection**: If `?status=ON_LEAVE` is passed, `where.id = '__no_db_attendance_has_on_leave__'` prevents Prisma from throwing a PostgreSQL enum error on `AttendanceStatus`, while the JS filter emits only matching virtual `'ON_LEAVE'` rows.
- **`GET /api/attendance/stats/today`**: Computes `scheduledToWorkCount` (active employees minus `OFF` shifts / unscheduled Fridays) and adds `unclockedAbsent = max(0, scheduledToWorkCount - stats.present - onLeaveCount)` to `stats.absent`.

### D. Payroll Rules (`businessLogic.ts`, `recalculatePayrollMonth.ts`, `payroll.ts`, `payrollCalculator.ts`)
- **Strict Calendar-Month Queries**: `recalculatePayrollMonth()` and `/process-all` query `Attendance`, `Shift`, and `Leave` strictly between `YYYY-MM-01T00:00:00.000Z` and the last day of `periodMonth`. `Bonus` and `RecurringDeduction` (`active: true`) are queried strictly by `{ periodMonth, periodYear }` (prevents cross-month leaks from `26 → 25` cycle dates).
- **Daily Rate Formula**: `dailyRate = baseSalary / Math.max(1, daysInMonth)` where `daysInMonth = new Date(periodYear, periodMonth, 0).getDate()`.
- **Mid-Month Future-Date Cap**: `calculatePayroll()` caps expected working days at `min(now, cycleEnd)` so future days in the current month never generate absence penalties.
- **Pay-Per-Minute & Single-Deduction Invariant**:
  - `latePenalty` (`partialDayShortfall`) is already subtracted inside `earnedBaseSalary`.
  - **NEVER** subtract `latePenalty` again in `netPay`: `netPay = Math.max(0, earnedBaseSalary + bonuses + allowances - deductions - taxes)`.
- **Strict Separation (`payrollCalculator.ts`)**: `overtimePay` is stored strictly in its own field and NEVER mixed into `otherAllowances` (explicit manual bonuses only).
- **Payroll Forgiveness (`POST /api/payroll/forgive`)**: Saves `originalLatePenalty` / `originalAbsencePenalty`, zeroes `absencePenalty`, `latePenalty`, `otherDeductions`, sets `isDeductionForgiven = true`. Subsequent `/recalculate` runs preserve `isDeductionForgiven`.
- **Rest Day Exemptions**: `isAttendanceExempt === true` sets `absentDays = 0`, `absencePenalty = 0`, `latePenalty = 0`. `OVERTIME` (rest-day voluntary work) never accrues lateness penalties.

### E. Biometric-Only Employee Attendance (GPS Check-In Removed)
- **Strict Biometric Policy**: Employee attendance is recorded strictly through ZKTeco ADMS / USB biometric fingerprint devices (`iclock.ts` / `biometricSync.ts`). All employee self-service GPS/offline punch UI and backend routes (`/clock-in`, `/check-in`, `/clock-out`, `/check-out`, `/pause`, `/resume`, `/offline-sync` return `403 BIOMETRIC_ONLY`; `/active-session` & `/geofence` removed) plus legacy files (`GpsGuard.tsx`, `useGeofence.ts`, `useOfflineClock.ts`, `offlineQueue.ts`, `syncService.ts`) have been removed.
- **School Transport GPS Unchanged**: `DriverPortal.tsx`, `SchoolTransport.tsx`, `useDriverLiveTracking.ts`, `getPosition.ts`, and `schoolTransport.ts` remain completely untouched and continue using live browser geolocation.
- **Read-Only Employee View (`src/pages/staff/StaffAttendance.tsx`)**: Employees view their own biometric attendance history (read-only); HR/Admin retain manual override CRUD (`POST`/`PUT`/`DELETE /api/attendance`).
- **Shared Sprintly Minimal UI (`src/components/ui/SprintlyTable.tsx`)**: Reusable RTL + Dark-Mode + Print-safe primitives (`SprintlyPageShell`, `SprintlyUnderlineTabs`, `SprintlyFilterBar`, `SprintlyTable`, `SprintlyThead`, `SprintlyRow`, `SprintlyTd`, `SprintlyDotBadge`). Batch 1 migrated: `DailyPunchReport.tsx`, `BiometricHistory.tsx`, `Overtime.tsx`. Batch 2 migrated: `StaffDirectory.tsx`, `LeaveDashboard.tsx`, `Departments.tsx`. Batch 3 migrated: `Payroll.tsx` (compact inline summary strip, status filter pills, floating row cards, totals row; all print modals & calculations untouched). Batch 4 migrated: `Students.tsx` (compact finance summary strip, flat class cards with emerald progress bars, floating student/installment rows; all modals & biometric enrollment untouched) and `SchoolTransport.tsx` (flat emerald/slate bus cards, floating routes/history/rewards/alerts rows, compact history strip; Leaflet live map, 60fps playback, geofence picker, and force-end untouched).
- **Admin Attendance UI (`src/pages/Attendance.tsx`)**: Redesigned in the minimal "Sprintly" style (`bg-[#f4f8f6]` surface, breadcrumb `پەنجەمۆر / کات و ئامادەبوون`, emerald `#0d6e4f` `چاپکردن` button, underline status tabs with live counts, flat `rounded-lg` RTL filters, and floating row cards with dot-indicator pills and multi-punch break chips).

---

## 5. Frontend Architecture & UI Rules

### Critical Rules (Preserved & Updated)
1. **Code-Splitting**: All pages in `src/App.tsx` must be imported with `lazyWithRetry()` — never statically import pages.
2. **Kurdish RTL Typography & Direction**:
   - `<html lang="ku" dir="rtl">` in `index.html`; `LanguageProvider` sets `document.dir = 'rtl'` and `lang = 'ku'`.
   - `ThemeContext.tsx` pairs MUI `direction: "rtl"` with `@emotion/cache` + `stylis-plugin-rtl`.
   - `src/index.css` imports `Vazirmatn` + `Inter` from Google Fonts and declares `@font-face 'Rudaw'` (`/Rudaw.ttf`) as primary `[lang="ku"]` / body font (`--font-sans: "Rudaw", "Inter", "Vazirmatn", ...`), with `Vazirmatn` used in MUI/toasts/print.
   - Use logical CSS (`margin-inline-start`, `padding-inline-end`) and avoid hardcoded `left`/`right`. Use `t('key')` via `useLanguage()` (`contexts/LanguageContext.tsx`).
3. **API & CSRF (`src/services/api.ts`)**:
   - `API_BASE` = `import.meta.env.VITE_API_BASE_URL || '/api'` (relative path avoids CORS on the unified server).
   - Global `window.fetch` interceptor injects `Authorization: Bearer <auth_token>` and emits `sessionStore.signalExpired()` (`401`) / `signalForbidden()` (`403`).
   - `apiFetch` enforces `X-CSRF-Token` from `csrf_token` cookie (with `localStorage.__csrf_token__` fallback) via `primeCsrfToken()`, and calls `detectMaintenance(res)` (`503 + { maintenance: true }`).
4. **Friday Toggle Inversion (`src/pages/Payroll.tsx`)**:
   - `fridayAsRest` (default `true`) is inverted before sending to the backend: `includeFridays = !fridayAsRest`. Never reverse this inversion.
5. **Payroll Table & Print CSS (`src/pages/Payroll.tsx`, `src/components/PayslipModal.tsx`, `src/index.css`)**:
   - `latePenalty` ('پاشەکەوتی دواکەوتن') displays `-IQD {latePenalty}` + `{totalLateMinutes} خولەک` (for informational breakdown; never re-subtracted from `netPay`).
   - Batch printing sorts receipts by department and renders `#cashier-thermal-print-area` with `.cashier-receipt-card` (`76mm` thermal or A4 `15mm` page) using `@media print` — do not break `page-break-after: always` or add clipping `overflow: hidden` inside receipt cards.
6. **ISO Dates in Adjustments (`src/pages/Bonuses.tsx`, `src/pages/Deductions.tsx`)**:
   - Both modals require an explicit `"YYYY-MM-DD"` date defaulting to `baghdadToday()`. List date filters default to `baghdadCurrentMonthRange()`.
7. **Live Elapsed Timer (`src/pages/staff/StaffAttendance.tsx`)**:
   - Elapsed `HH:MM:SS` text is always derived from `Date.now() - clockInTime.getTime()` (where `clockInTime` comes from `GET /api/attendance/active-session`), never from an accumulating tick counter.
8. **Kill Switch & Forced Updates (`src/App.tsx`)**:
   - `<KillSwitchGate>` polls `/api/system/maintenance` every 30s and renders `<MaintenanceScreen>` (keeping `/super-admin` reachable).
   - `<ForceUpdateGate>` checks `/version.json` hourly against `CLIENT_VERSION` and unregisters service workers + clears caches on mismatch.

### Navigation & Theme Styling Gotchas (`Header.tsx`, `ThemeContext.tsx`, `index.css`)
- **Active Navigation**: `MainLayout.tsx` renders **`Header.tsx`** (top dropdown navigation bar for all users) and **`BottomNav.tsx`** (mobile staff only). `Sidebar.tsx` is NOT mounted. `Header.tsx` filters links by `enabledFeatures`, RBAC permissions, and `canDriveFleet === true` (for `/school-transport`), mounts a dedicated **`خوێندکاران`** top-level dropdown (between `خشتەکان` and `دارایی و مووچە`) containing `/students`, `/student-attendance`, and `/school-transport`, and mounts `/biometric` in `پەنجەمۆر` and `/fleet` in `خشتەکان`.
- **MUI vs Tailwind Styling Rules**:
  - `src/contexts/ThemeContext.tsx` overrides `MuiPaper.rounded` → `borderRadius: 20`, `elevation2` → `24`, `elevation3` → `28`, `MuiDialog.paper` → `28`, and `MuiTableCell.head` → `0.7rem`, muted `#94A3B8`/`#64748B`, `backgroundColor: 'transparent'`.
  - `src/index.css` forces `border-radius: 20px !important` on `.rounded-lg.shadow`, `.rounded-lg.shadow-sm`, `.rounded-xl.shadow`, `.rounded-xl.shadow-sm`, and softens `.border-slate-200` / `.border-gray-200` to `rgba(15,23,42,0.06) !important`.
  - Pages matching `FleetManagement.tsx` and `StaffDirectory.tsx` (including the rebuilt `SchoolTransport.tsx`) use pure Tailwind HTML tables (`#F8FAFC` header, `#0F172A` text, `border-[#E2E8F0]`, explicit `rounded-[12px]` without pairing `rounded-xl` + `shadow-sm`) and override MUI `Dialog` `PaperProps.sx.borderRadius` to `'12px'`.
- **`/fleet` ↔ `/school-transport` Integration**:
  - `FleetManagement.tsx` fetches `schoolTransportApi.getRoutes()` when `school-transport` is enabled and renders a clickable `پاسی مەکتەب` chip on vehicles linked to a `SchoolRoute` navigating to `/school-transport`.
  - `SchoolTransport.tsx` provides a 4-tab segmented switcher (`پاسەکان و خوێندکاران`, `مێژووی ورد`, `خەڵات و تۆمارەکان`, `ئاگادارییەکان` with red unread badge), a Bus Cards Grid (live map button + pulsing dot ONLY on `ACTIVE` trips, `خۆکار - GPS` badge when `startedVia === 'AUTO_GPS'`), a mobile-friendly **`دۆخی شۆفێر`** modal using `navigator.geolocation.watchPosition` (`enableHighAccuracy: true`, throttled 10s / 20m, drops `accuracy > 100`, converts `m/s` → `km/h`), **Screen Wake Lock** with `visibilitychange` re-acquire, and a **`localStorage` offline GPS queue** (max 200 items, chronological flush on `online` / before next ping), supporting both active-trip streaming and `POST /driver/ping` auto-start watching; plus a **Step-by-Step Trip Playback Map** (dashed full path, solid traversed path, start/end/stop pins, `1x/2x/5x/10x`, timeline slider) + student attendance inside `مێژووی ورد -> بینین`, a slide-over Student Drawer, interactive Leaflet Map Location Picker with geofence `<Circle>`, and RTL `کم` distance formatting. All Leaflet maps use `https://tile.openstreetmap.org/{z}/{x}/{y}.png`.

### Attendance Statuses & Badges (`src/utils/attendanceStatus.ts` & `src/pages/Attendance.tsx`)
| Status | Kurdish Label | Badge Color | Notes / Behavior |
|---|---|---|---|
| `EARLY` | `زوو هاتووە` | Green (`#10b981`) | Counted in `isPresentStatus()` |
| `ON_TIME` | `لە کاتی خۆیەتی` | Green (`#10b981`) | Counted in `isPresentStatus()` (`StaffAttendance` shows `لە دەوامە`) |
| `COMPLETED` | `کاتەکەی تەواو کردووە` | Green (`#10b981`) | In `Attendance.tsx` status dropdown |
| *(Auto-closed)* | `بەسمەی کۆتایی نەکردووە` | Amber (`#f59e0b`) | Triggered in UI whenever `record.notes?.includes('Auto-checkout applied based on shift schedule')`; overrides green `COMPLETED` badge + adds warning icon next to `checkOut` |
| `LATE` | `درەنگ هاتووە` | Amber (`#f59e0b`) | Counted in both `isLateStatus()` and `isPresentStatus()` |
| `EARLY_LEAVE` | `زوو ڕۆیشتووە` | Amber (`#f59e0b`) | Approvable by HR manager (`approve-early-leave`) |
| `LATE_AND_EARLY_LEAVE` | `درەنگ هاتووە - زوو ڕۆیشتووە` | Amber (`#f59e0b`) | Preserves both `lateMinutes` and `earlyLeaveMinutes` |
| `OVERTIME` | `کاری زیادە` | Violet (`#8b5cf6`) | Rest-day work; counted in `isPresentStatus()` |
| `ABSENT` | `نەهاتوو` | Red (`#ef4444`) | Virtual or DB row; `—` dashes for times/hours in table; bound to "Absent" StatCard & dropdown |
| `ON_LEAVE` | `لە مۆڵەتدایە` | Purple (`#8b5cf6`) | Virtual row from approved `Leave`; `—` dashes for times/hours; bound to "On Leave" StatCard & dropdown |
| `DAY_OFF` | `ڕۆژی پشوو` | Indigo (`#6366f1`) | Scheduled day off; tallied alongside `ON_LEAVE` in "On Leave" StatCard |

### Frontend Route & Page Map (`src/App.tsx` & `src/pages/*`)
| Route | Component | Guard / Role Dispatch |
|---|---|---|
| `/login` | `Login` | Public (unauthenticated) |
| `/super-admin` | `SuperAdminLogin` / `SuperAdminDashboard` | `isPlatformAdmin === true` (`SuperAdminGuard`) |
| `/` | `DashboardRouter` → `StaffDashboard` / `Dashboard` | `STAFF` → `StaffDashboard`, others → `Dashboard` |
| `/profile` | `StaffProfile` | `ProtectedRoute pageKey="profile"` |
| `/staff` | `StaffDirectory` | `FeatureGuard("staff")` + `permission="staff:view"` |
| `/staff/add` | `AddEmployee` | `FeatureGuard("staff")` + `permission="staff:create"` |
| `/departments` | `Departments` | `FeatureGuard("departments")` + `permission="departments:view"` |
| `/shifts` | `ShiftManagement` | `FeatureGuard("attendance")` + `permission="shifts:view"` |
| `/shift-swaps` | `ShiftSwaps` | `FeatureGuard("attendance")` + `pageKey="shift-swaps"` |
| `/roster` | `ScheduleRouter` → `StaffSchedule` / `ShiftRoster` | `permission="roster:view"` (`?view=team` shows team roster) |
| `/attendance` | `AttendanceRouter` → `Attendance` / `StaffAttendance` | Admin/HR/DeptHead or `view:attendance` → `Attendance`, else `StaffAttendance` |
| `/attendance/automation` | `AttendanceAutomation` | `FeatureGuard("attendance")` + `permission="attendance:manage"` |
| `/biometric` | `BiometricDevices` | `ProtectedRoute pageKey="biometric"` (Admin/HR — Devices table/toolbar, Command Queue, Bio-Photo comparison) |
| `/biometric-history` | `BiometricHistory` | `ProtectedRoute pageKey="biometric"` (Admin/HR — `پەنجەمۆر` dropdown: Employee Biometrics roster + full Punch History with search/device/status/date filters) |
| `/payroll` | `Payroll` | `FeatureGuard("payroll")` + `permission="payroll:view"` |
| `/payroll/adjustments` | `PayrollAdjustments` | `FeatureGuard("payroll")` + `permission="payroll:manage"` |
| `/bonuses`, `/deductions` | `Bonuses`, `Deductions` | `FeatureGuard("payroll")` + `permission="payroll:manage"` |
| `/leave`, `/leaves` | `Leaves` (uses `pages/staff/LeaveManagement`) | `FeatureGuard("leave")` + `permission="leave:request"` |
| `/leave-dashboard`, `/leave-analytics` | `LeaveDashboard`, `LeaveAnalytics` | `FeatureGuard("leave")` + `permission="leave:view"` |
| `/compliance`, `/recruitment`, `/reports`, `/org-chart`, `/performance`, `/announcements`, `/accounting-messages` | Matching pages | Respective `FeatureGuard` + `ProtectedRoute` permission |
| `/fleet` | `FleetManagement` | `FeatureGuard("fleet")` + `ProtectedRoute pageKey="fleet"` |
| `/inventory`, `/inventory/view/:id`, `/yard-inventory`, `/add-material` | `Inventory`, `InventoryItemView`, `YardInventory`, `AddMaterial` | `ProtectedRoute` role/page guards (`add-material` is `adminOnly`) |
| `/driver` | `DriverPortal` (in `DriverLayout`) | Isolated `DRIVER` role portal (redirects `/` & all non-`/driver` paths except `/parent` to `/driver`); full-bleed `#0d6e4f`/`#0f172a` mobile app (`نەخشە`, `خوێندکاران`, `هەژمار`), geofence override confirmation (`OUTSIDE_GEOFENCE`), and child-left-behind block (`STUDENTS_STILL_ONBOARD`) |
| `/parent` | `ParentPortal` | Public single-URL mobile portal (separate `parent_auth_token` in `localStorage`, no admin Header); phone + `studentCode` login, multi-child switcher, live bus Leaflet map (5s poll while live), `todayStatus` badge, and 1-tap Web Push subscription via `public/sw-push.js` (`importScripts` in `vite.config.ts`) |
| `/school-transport` | `SchoolTransport` | `FeatureGuard("school-transport")` + `ProtectedRoute pageKey="school-transport"` (Admin/HR monitoring & management only: routes/stops/history+60fps playback/rewards/alerts + emergency `داخستنی زۆرەملێ`; driver trip controls removed & moved to `/driver`; student links point to `/students?routeId=...`) |
| `/students` | `Students` | `ProtectedRoute pageKey="students"` (3 tabs: `خوێندکاران`, `پۆلەکان`, `قست و پارەدان`; supports `?routeId=` deep-link and auto-syncs `StudentPassenger` for bus transport) |
| `/student-attendance` | `StudentAttendance` | `ProtectedRoute pageKey="student_attendance"` (Sprintly UI: `هەمووی`/`هاتوو`/`نەهاتوو`/`درەنگکەوتوو` tabs, collapsible `فلتەر`, biometric 60s-dedupe + `StudentAttendanceRecord` manual override modal, numbered pagination & A4 print) |
| `/project-sites`, `/user-management`, `/audit-logs`, `/system-backup`, `/settings/print`, `/settings` | Matching admin/settings pages | `permissionKey` / `pageKey` guards |

---

## 6. Build, Test & Deployment Rules

### Dependency Installation
- Install root packages cleanly with:
  ```powershell
  npm install
  ```

### Prisma Client Generation
- After any edit to `server/prisma/schema.prisma`:
  ```powershell
  npx prisma generate
  ```
  *(Or `npm --prefix server run db:generate` from inside `server/`).*

### TypeScript & Vite Builds
- **Backend Build** (`tsc` → `server/dist/`):
  ```powershell
  npm --prefix server run build
  ```
- **Frontend Build** (Vite → `dist/`, targets `['es2017', 'chrome64']` for broad browser/WebView compatibility):
  ```powershell
  npm run build
  ```
- **Frontend Type Check**:
  ```powershell
  npm run lint
  ```

### Automated Tests (Jest ESM & Playwright)
- **Full Backend Jest Suite** (runs with Node `--experimental-vm-modules` + `ts-jest`):
  ```powershell
  npm --prefix server test
  ```
- **Critical Attendance / Shift E2E Jest Suites** (run from `server/`):
  ```powershell
  cd server
  node --experimental-vm-modules node_modules/jest/bin/jest.js src/tests/shift24h.test.ts src/tests/overdueShift.test.ts
  ```
  - `shift24h.test.ts`: Verifies 24h (`08:00–08:00`) shift recognition, break deduction, next-day clock-out, and cron protection while inside the shift window.
  - `overdueShift.test.ts`: Verifies that an unclosed yesterday shift (`14:00–20:00`) is auto-closed at `20:00` with `AUTO_CHECKOUT_SCHEDULE_NOTE` when `GET /api/attendance/active-session` is called the next day (`13:21`), returning `{ record: null }`.
- `schoolTransport.test.ts`: Verifies `enabledFeatures`, route/stop (`radiusMeters`)/student CRUD, trip lifecycle, history, rewards, `OFF_ROUTE` (3m cooldown) & `SIGNAL_LOST` alert detection, auto-resolution, `read` / `read-all`, and `requireFeature` blocking.
- `iclock.test.ts`: Verifies ZKTeco ADMS `/iclock/cdata` handshake, heartbeat, Baghdad `+03:00` punch pairing, and deduplication.
- **Frontend E2E (Playwright)**: `npm run test:e2e`.

### Windows Server Production Deployment (PM2)
1. Install dependencies & regenerate Prisma client (`npm install`, `npx prisma generate`, and `npm --prefix server install` if server deps changed).
2. Build both targets cleanly and confirm **0 errors**:
   - `npm --prefix server run build`
   - `npm run build`
3. Restart the backend process in PM2 (which serves both `/api/*` and the newly built `dist/` SPA from `server/dist/index.js`):
   ```powershell
   pm2 restart gmc-hr   # or exact PM2 process name / pm2 reload all
   pm2 save
   ```

---

## 7. Pending / Notes

- **Live GPS Transport Protocol & Background Limits**: Live bus tracking runs strictly inside the Smart-HR web app via shared `useDriverLiveTracking.ts` (`navigator.geolocation.watchPosition` with `ref`-stabilized callbacks, 15s stall watchdog + `visibilitychange` recovery, Wake Lock, and `localStorage` 200-point sequential offline queue) and HTTP REST polling (`10s`/`20s` TanStack Query polling; `FleetManagement.tsx` `15s` map refresh / `30s` legacy driver ping). Trip start/end ignore fallback fixes with `accuracy > 100m`, and `POST /trips/:id/end` computes `distanceKm` strictly from validated `TransportLocationLog` segments (`accuracy <= 100m`), filtering GPS teleport jumps (`impliedSpeedKmh > 140`). Playback (`TripPlaybackSection`) uses 60fps `requestAnimationFrame` linear interpolation, bearing-rotated directional pulsing bus marker (`zIndexOffset={1000}`), tight `maxZoom: 17` bounds fitting, throttled `panTo` follow (`شوێنکەوتنی پاس`), and row-linked GPS table highlighting. There is no WebSocket/SSE/MQTT broker or native mobile app background service yet (drivers must keep the screen open with HTTPS/charger during runs).
- **Single-Instance Alert Monitor**: `checkStaleActiveTrips()` runs on a 60s in-process `setInterval` guarded by `isCheckingStale` mutex (with 24h `cleanupOldTransportLogs()` retention cleanup). If the backend is scaled to multiple PM2 cluster workers, move deduplication to a DB unique constraint or distributed lock.
- **Legacy Unmounted `Sidebar.tsx`**: `src/components/Sidebar.tsx` still exists on disk but is unused; `MainLayout.tsx` uses `Header.tsx` + `BottomNav.tsx`.
- **Pre-existing Unrelated TypeScript Errors**: Running `npx tsc --noEmit --skipLibCheck` previously reported unrelated pre-existing errors in `server/scripts/simulate-24h-shift.ts`, `src/contexts/AuthContext.tsx`, `src/pages/staff/StaffAttendance.tsx`, and `src/services/api.ts`.
- **Working Tree State**: As of this update, the `TransportAlert` / `BusStop.radiusMeters` upgrade, Tailwind rebuild of `SchoolTransport.tsx`, and `FleetManagement.tsx` link are modified locally and not yet committed to Git.
