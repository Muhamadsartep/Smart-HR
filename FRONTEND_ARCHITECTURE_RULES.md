# GMC-HR Frontend Architecture Rules
> **Living document — update this file whenever a structural change is merged.**
> Current as of: 2026-10-03

---

## ⚠️ MANDATORY AI PRE-FLIGHT CHECKLIST

Before touching **any** frontend file, an AI assistant MUST:

1. **Run `npm run build` (Vite) after every edit** and fix all TypeScript errors.
2. **Never break RTL/Kurdish layout.** The app uses `dir="rtl"` and the `Vazirmatn` font. All flex/grid layouts must be RTL-aware. Never hard-code `left`/`right` CSS properties without RTL counterparts.
3. **Never break `@media print` CSS.** The payslip batch-print layout is pixel-precise for A4 thermal/POS printers. Do not add margin, padding, or `overflow:hidden` to elements inside `.payslip-page`.
4. **Never break the CSRF flow.** Every non-GET request from `api.ts` must send the `X-CSRF-Token` header. Do not replace `apiFetch()` calls with raw `fetch()`.
5. **Never break the offline queue.** Attendance clock-in/out punches that fail due to network are enqueued in `syncService.ts`. Do not clear or bypass this queue.
6. **The `fridayAsRest` toggle in `Payroll.tsx` is inverted before sending.** `includeFridays` sent to the backend = `!fridayAsRest`. Never change this inversion.
7. **`latePenalty` ('پاشەکەوتی دواکەوتن') column displays exact shortfall & minutes.** The backend returns `latePenalty: roundCurrency(partialDayShortfall)` and `totalLateMinutes`. The table displays `-IQD {latePenalty}` and `{totalLateMinutes} خولەک`. **CRITICAL:** `latePenalty` is excluded from the backend `netPay` formula (already deducted inside `earnedBaseSalary`), ensuring the employee is strictly deducted ONLY ONCE.
8. **All date inputs to the bonus/deduction API must be ISO strings** (`"YYYY-MM-DD"`). Both Deductions and Bonuses modals require an explicit date field defaulting to today in `Asia/Baghdad` (`baghdadToday()`). Date range filters default to the current calendar month (`baghdadCurrentMonthRange()`). Never send JavaScript `Date` objects or locale-formatted strings.
9. **Protected routes use `<ProtectedRoute>` and `<FeatureGuard>` wrappers.** Never add a new page without the appropriate guard.
10. **Run `npm run build` one final time** before considering any frontend change complete.

---

## 1. Project Structure

```
src/
├── App.tsx                    # Root router, context providers, kill-switch gate
├── main.tsx                   # Vite entry, React DOM root
├── index.css                  # Global styles, CSS variables, print rules, RTL
├── types.ts                   # Shared TypeScript interfaces (Employee, Payroll, etc.)
├── contexts/
│   ├── AuthContext.tsx         # useAuth() — user identity, login, logout
│   ├── ThemeContext.tsx        # Dark/light mode toggle
│   ├── LanguageContext.tsx     # Kurdish RTL language pack
│   ├── LeaveContext.tsx        # Leave request state
│   ├── NotificationContext.tsx # Toast/badge notification system
│   ├── ConfirmContext.tsx      # Global confirmation dialog
│   └── ViewAsContext.tsx       # HR "view as employee" impersonation
├── services/
│   ├── api.ts                  # ★ Central API client — ALL backend calls go here
│   ├── maintenanceStore.ts     # Observable maintenance-mode flag
│   ├── sessionStore.ts         # 401/403 signal bus → triggers logout
│   └── syncService.ts          # Offline punch queue sync
├── components/
│   ├── ProtectedRoute.tsx      # Route auth + permission guard
│   ├── FeatureGuard.tsx        # Feature-flag gate
│   ├── GpsGuard.tsx            # GPS permission prompt wall
│   ├── Header.tsx              # Top navigation bar
│   ├── Sidebar.tsx             # Left (RTL: right) navigation
│   ├── PayslipModal.tsx        # Individual payslip print modal
│   ├── PayrollHistoryTab.tsx   # Historical payroll snapshots table
│   └── ui/                    # Reusable UI primitives
├── pages/
│   ├── Login.tsx
│   ├── Dashboard.tsx
│   ├── StaffDirectory.tsx      # /staff
│   ├── AddEmployee.tsx         # /staff/add
│   ├── Departments.tsx         # /departments
│   ├── ShiftManagement.tsx     # /shifts
│   ├── ShiftRoster.tsx         # /roster (admin view)
│   ├── ShiftSwaps.tsx          # /shift-swaps
│   ├── Attendance.tsx          # /attendance (admin view)
│   ├── AttendanceAutomation.tsx# /attendance/automation
│   ├── Payroll.tsx             # /payroll ★ largest file (130KB)
│   ├── PayrollAdjustments.tsx  # /payroll/adjustments
│   ├── Bonuses.tsx             # /bonuses
│   ├── Deductions.tsx          # /deductions
│   ├── Leaves.tsx              # /leave + /leaves
│   ├── LeaveDashboard.tsx      # /leave-dashboard
│   ├── LeaveAnalytics.tsx      # /leave-analytics
│   ├── Reports.tsx             # /reports
│   ├── Performance.tsx         # /performance
│   ├── Announcements.tsx       # /announcements
│   ├── AccountingMessages.tsx  # /accounting-messages
│   ├── FleetManagement.tsx     # /fleet
│   ├── Inventory.tsx           # /inventory
│   ├── ProjectSites.tsx        # /project-sites (GPS admin)
│   ├── Settings.tsx            # /settings
│   ├── PrintSettings.tsx       # /settings/print
│   ├── SystemBackup.tsx        # /system-backup
│   ├── AuditLogs.tsx           # /audit-logs
│   ├── UserManagement.tsx      # /user-management
│   └── staff/
│       ├── StaffDashboard.tsx  # / (staff role)
│       ├── StaffAttendance.tsx # /attendance (staff role) — GPS clock-in
│       ├── StaffSchedule.tsx   # /roster (personal view)
│       ├── StaffProfile.tsx    # /profile
│       └── LeaveManagement.tsx # Leave submission for staff
└── utils/
    └── lazyWithRetry.ts        # lazy() wrapper with network-retry logic
```

---

## 2. Core Routing, Auth & API Client

### Routing (`App.tsx`)
- `react-router-dom` v6 with `BrowserRouter`.
- All pages are **code-split** via `lazyWithRetry()` — never import pages directly.
- Route tree is wrapped in `<GpsGuard>` (blocks app until GPS permission is granted on mobile) and `<MainLayout>` (sidebar + header shell).
- `<KillSwitchGate>` polls `/api/system/maintenance` every 30s and unmounts the app on `503 + { maintenance: true }`.
- `<ForceUpdateGate>` polls `/version.json` hourly and forces a hard reload + cache-bust if the version changes.

#### Role-Based Route Dispatch
| Component | Logic |
|---|---|
| `DashboardRouter` | `STAFF` → `<StaffDashboard>`, others → `<Dashboard>` |
| `AttendanceRouter` | ADMIN/HR/DEPT_HEAD or `view:attendance` custom permission → `<Attendance>`, else → `<StaffAttendance>` |
| `ScheduleRouter` | STAFF/MANAGER/DEPT_HEAD → `<StaffSchedule>`, else → `<ShiftRoster>` |
| `SuperAdminGuard` | `isPlatformAdmin=true` → `<SuperAdminDashboard>`, else → redirect to `/` |

#### `<ProtectedRoute>` Props
| Prop | Effect |
|---|---|
| `permission="staff:view"` | Checks `requirePermission` string |
| `permissionKey="page:user-management"` | Checks `customPermissions[key]` |
| `allowedRoles={[...]}` | Additional role whitelist |
| `adminOnly` | `isStrictAdmin` only |
| `pageKey="staff"` | Used for sidebar active-state highlighting |

### Auth Context (`contexts/AuthContext.tsx`)
- `user` — the decoded JWT payload (includes `id, roleName, isTenantAdmin, isPlatformAdmin, customPermissions`).
- `login(email, password)` — calls `POST /api/auth/login`, stores token in `localStorage` as `auth_token`, updates context.
- `logout()` — calls `POST /api/auth/logout`, clears `localStorage`, redirects to `/login`.
- `updateSession()` — called on every route change to keep the session heartbeat alive.

### API Client (`services/api.ts`)
- **Base URL:** `import.meta.env.VITE_API_URL || '/api'` (relative path preferred — avoids CORS on unified server).
- **Auth header:** Every request injects `Authorization: Bearer <token>` via a global `window.fetch` interceptor.
- **CSRF:** Non-GET requests read the `csrf_token` cookie (or `localStorage.__csrf_token__` for Capacitor) and send it as `X-CSRF-Token` header. `primeCsrfToken()` fetches one if missing.
- **Error interception:** `401 → sessionStore.signalExpired()`, `503 + maintenance → maintenanceStore.set(true)`.
- **Maintenance detection:** Every response is checked via `detectMaintenance(res)` before being returned.
- All API methods follow the pattern: `async getX(...) { const res = await apiFetch('/path'); return res.json(); }`.

#### Key API Namespaces in `api.ts`
| Export | Routes covered |
|---|---|
| `authApi` | login, logout, profile, 2FA, change-password |
| `employeeApi` | CRUD, avatar, salary, permissions |
| `departmentApi` | CRUD, attendance settings |
| `attendanceApi` | clock-in/out, active-session, history, admin CRUD |
| `payrollApi` | calculate, process-all, recalculate, forgive |
| `payrollAdjustmentsApi` | bonuses, deductions, salary-increases |
| `leaveApi` | submit, approve, reject, balance |
| `shiftApi` | assign, roster, templates |
| `shiftSwapApi` | request, approve, reject |
| `reportApi` | download Excel/PDF reports |
| `settingsApi` | GPS config, system settings |
| `systemApi` | maintenance toggle, version |
| `vehicleApi` | fleet management |
| `inventoryApi` | items, movements |

---

## 3. Dashboard & Analytics (`pages/Dashboard.tsx`)

- Fetches summary metrics from `GET /api/dashboard/summary` on mount.
- Displays: total employees, today's attendance count, absent count, pending leaves, recent announcements.
- Uses MUI charts (or recharts) for attendance trend sparklines.
- Staff variant (`StaffDashboard.tsx`) shows personal clock-in status, schedule, and leave balance.

---

## 4. Employees, Departments & Shifts

### Staff Directory (`pages/StaffDirectory.tsx` — `/staff`)
- Server-paginated employee list with search, department filter, status filter.
- Row actions: view profile, edit, deactivate.
- Permission gate: `staff:view`.

### Add/Edit Employee (`pages/AddEmployee.tsx` — `/staff/add`)
- Multi-step form: personal info → department/role → salary → permissions.
- `isAttendanceExempt` toggle — disables all absence/late penalties in payroll (e.g. for doctors on call rosters).
- Permission: `staff:create` / `staff:edit`.

### Departments (`pages/Departments.tsx` — `/departments`)
- Department CRUD + per-department `AttendanceSetting` editor.
- Settings include: `fridayRestDayExclusion` (default), `lateGracePeriod`, `overtimeThresholdHours`, `lateDeductionsEnabled`.
- Changes to `fridayRestDayExclusion` here set the department default; the Payroll page UI toggle overrides it at calculation time.

### Shift Management (`pages/ShiftManagement.tsx` — `/shifts`)
- Bulk shift assignment by department + date range.
- Template selector (DAY / NIGHT / OFF / custom templates from `ShiftTemplate`).
- Approval status: shifts start as `PENDING_HR` or `APPROVED` depending on admin level.

### Shift Roster (`pages/ShiftRoster.tsx` — `/roster`)
- Calendar grid view of all shifts, color-coded by template.
- Admin: edit/reassign shifts. Staff: read-only personal schedule (`StaffSchedule.tsx`).

### Shift Swaps (`pages/ShiftSwaps.tsx` — `/shift-swaps`)
- Multi-step approval: colleague accept → dept head → HR.
- Status chips: `PENDING_COLLEAGUE | PENDING_DEPT_HEAD | PENDING_HR | APPROVED | REJECTED`.

---

## 5. Attendance & GPS Check-In (`pages/staff/StaffAttendance.tsx`)

### State Variables (critical)
| State | Purpose |
|---|---|
| `isClockedIn` | Whether current user has an open (no checkout) attendance record |
| `clockInTime` | ISO string of the original clock-in timestamp (from `getActiveSession`) |
| `attendanceId` | DB id of the current attendance row |
| `isOnBreak` | Break state toggle |
| `elapsedText` | `HH:MM:SS` live timer string (recalculated every second from `clockInTime`) |
| `isFetchingLocation` | GPS fetch in-progress flag |
| `elapsedSeconds` | GPS-fetch timer counter (increments while `isFetchingLocation=true`) |

### Session Restoration (on mount and after login)
```
useEffect → getActiveSession(employeeId)
  → if record found: isClockedIn=true, clockInTime=record.checkIn, attendanceId=record.id, isOnBreak=record.breaks...
  → if not found: isClockedIn=false
```
The `GET /api/attendance/active-session?employeeId=X` endpoint returns the open attendance record (where `checkOut IS NULL`).

### Live Elapsed Timer
```
useEffect([clockInTime]) {
  if (!clockInTime) return;
  const interval = setInterval(() => {
    const ms = Date.now() - new Date(clockInTime).getTime();
    setElapsedText(formatHHMMSS(ms));
  }, 1000);
  return () => clearInterval(interval);
}
```
**Key rule:** The timer is computed from `clockInTime` (a server-backed ISO timestamp), NOT from an incrementing counter. This ensures the elapsed time is always correct after app restarts or logouts.

### GPS Fetch Timer & Button State
```
useEffect([isFetchingLocation]) {
  if (isFetchingLocation) {
    const id = setInterval(() => setElapsedSeconds(s => s + 1), 1000);
    return () => { clearInterval(id); setElapsedSeconds(0); };
  }
}
```
- Button shows `MM:SS` elapsed while fetching.
- Button turns red (`!bg-red-600`) while `isFetchingLocation=true`.

### GPS Clock-In Flow
1. `navigator.geolocation.getCurrentPosition()` called over HTTPS.
2. Coordinates sent to `POST /api/attendance/clock-in` with `{ latitude, longitude }`.
3. Server validates distance against all `ProjectSite` geofences (Haversine).
4. On success: `isClockedIn=true`, `clockInTime` set from response.
5. On failure (out of range): error toast shown; state unchanged.

---

## 6. Leaves, Bonuses & Deductions Pages

### Leaves (`pages/Leaves.tsx`, `pages/LeaveDashboard.tsx`)
- Date pickers output ISO strings: `"YYYY-MM-DD"` — passed directly to `POST /api/leaves`.
- Status filter: pending / approved / rejected.
- `isHourly` toggle: shows time-of-day range pickers (`startTime`, `endTime`, `durationHours`).
- Approval actions visible only to ADMIN/HR/DEPT_HEAD.

### Bonuses (`pages/Bonuses.tsx` — `/bonuses`)
- Submit form: `{ employeeId, amount, reason, date }`.
- `date` is a required ISO string (`"YYYY-MM-DD"`) defaulting to today in `Asia/Baghdad` via `baghdadToday()` — backend derives `periodMonth`/`periodYear` via `periodFromDate()`.
- Date range filter defaults to the current calendar month in `Asia/Baghdad` (`baghdadCurrentMonthRange()`), ensuring the list opens scoped strictly to the current month (empty/0 IQD on day 1).
- Clear filter button restores `MONTH_START` and `MONTH_END`.
- Table displays the `date` column formatted as `DD/MM/YYYY`.
- **RULE:** If a bonus is dated `2026-09-30`, it will be tagged as September and appear in September's payroll only.

### Deductions (`pages/Deductions.tsx` — `/deductions`)
- Form structure: `{ employeeId, name, amount, date }` creating `RecurringDeduction`.
- `date` is a required input field (بەروار) defaulting to today in `Asia/Baghdad` via `baghdadToday()`.
- Backend stores `createdAt: new Date(date)` using the submitted date, allowing the frontend table's Date (`بەروار`) column (`d.createdAt`) to accurately display the exact user-selected deduction date.
- Date range filter defaults to the current calendar month in `Asia/Baghdad` (`baghdadCurrentMonthRange()`), auto-resetting the list monthly.
- Toggle button to `active/inactive` — calls `PATCH /api/payroll-adjustments/deductions/:id/toggle`.
- Month/year filter maps to `{ periodMonth, periodYear }`.
- An inactive deduction still shows in the list but is excluded from payroll calculations.

### Payroll Adjustments (`pages/PayrollAdjustments.tsx` — `/payroll/adjustments`)
- Combined view of bonuses + deductions + salary increases for a selected period.
- History tab shows all adjustments with effective dates.

---

## 7. Payroll & Printing Engine

### `pages/Payroll.tsx` — Core State

| State | Default | Description |
|---|---|---|
| `selectedMonth` | current month | `1–12` |
| `selectedYear` | current year | `YYYY` |
| `fridayAsRest` | `true` | UI toggle label: "احتساب يوم الجمعة كإجازة" |
| `cycleStartDay` | `26` | Custom cycle start |
| `cycleEndDay` | `25` | Custom cycle end |
| `payrollData` | `[]` | Array of payroll rows |

#### Friday Toggle Inversion — CRITICAL
```typescript
const includeFridays = !fridayAsRest;
// sent to backend as: { includeFridays }
```
The backend receives `includeFridays` and internally converts: `excludeFridays = !includeFridays`.
**NEVER remove or reverse this inversion.**

#### Recalculation Flow
```
onClick "Recalculate" →
  POST /api/payroll/recalculate {
    month: selectedMonth,
    year: selectedYear,
    includeFridays: !fridayAsRest,
    cycleStartDay,
    cycleEndDay
  }
```

### Forgive Deductions (لێخۆشبوون) Workflow
1. Admin selects employees → clicks "Forgive Deductions".
2. Calls `POST /api/payroll/forgive { month, year, employeeIds }`.
3. Backend: saves `originalAbsencePenalty`, `originalLatePenalty`, sets `absencePenalty=0`, `latePenalty=0`, `otherDeductions=0`, `isDeductionForgiven=true`, recalculates `netPay` as gross - taxes.
4. Frontend: re-fetches payroll list and shows ✓ chip on forgiven rows.
5. A subsequent "Recalculate" call will NOT overwrite the forgiveness — `recalculatePayrollMonth.ts` preserves `isDeductionForgiven`.

### `latePenalty` Column ('پاشەکەوتی دواکەوتن')
The backend returns `latePenalty: roundCurrency(partialDayShortfall)` and `totalLateMinutes: timeShortfallMinutes` (unworked shortfall from arrival lateness + early leave).
- The table column 'پاشەکەوتی دواکەوتن' displays `-IQD {latePenalty}` and `{totalLateMinutes} خولەک`.
- The `totalDeductions` summary card at the top of `Payroll.tsx` sums `otherDeductions + latePenalty + absencePenalty` (unless forgiven) across the filtered employees so it reflects total deductions accurately.
- **CRITICAL:** `latePenalty` is EXCLUDED from the backend `netPay` subtraction formula (it is already embedded in `earnedBaseSalary` via the pay-per-minute model). Never subtract `latePenalty` a second time on the client or server.

### Payroll Table Columns (displayed)
`# | کارمەند | بەش | مووچەی بنەڕەتی | پاداشت | لێبڕین | نەهاتوو (absencePenalty) | مۆڵەتی کاتژمێری | پاشەکەوتی دواکەوتن (latePenalty & totalLateMinutes) | زیادکردنی ساڵانە | کۆی گشتی مووچە (netPay) | کردارەکان`

### `components/PayslipModal.tsx` — Individual Payslip Print
- Rendered inside a `dialog` / `modal`.
- Triggered from payroll table row action → passes one `payroll` record.
- Print button calls `window.print()` with `@media print` styles that isolate just the payslip.

### Batch Payslip Printing (inside `Payroll.tsx`)
- "Print All" button renders all payslip rows as `.payslip-page` divs in DOM, then calls `window.print()`.
- **Sort order:** payslips are sorted by `departmentName` before rendering so all employees from the same department are grouped together in the print output.
- **CSS rules (DO NOT CHANGE):**
  ```css
  @media print {
    .payslip-page {
      page-break-after: always;
      width: 80mm;            /* POS/receipt paper width */
      padding: 4mm;
      font-size: 10px;
      font-family: Vazirmatn, sans-serif;
    }
    .no-print { display: none !important; }
    body > *:not(.print-target) { display: none !important; }
  }
  ```

### `components/PayrollHistoryTab.tsx`
- Fetches `GET /api/payroll/history` — the immutable `PayrollHistory` snapshots.
- Displays per-period totals: total net, total base, employee count, processed-by name.
- Drill-down to `PayrollHistoryItem[]` per period.

---

## 8. System Settings & Localization (`pages/Settings.tsx`)

### GPS / Location Settings
- Admin can configure `ProjectSite` records (name, lat, lon, radius in metres).
- These are the geofences used by the attendance clock-in GPS validation.
- Route: `/project-sites` (admin only).

### Print Settings (`pages/PrintSettings.tsx` — `/settings/print`)
- Configure paper size, header, logo, department grouping for batch printing.
- Changes are stored in `SystemSettings` or `localStorage` (depending on the setting).

### System Backup (`pages/SystemBackup.tsx` — `/system-backup`)
- Trigger manual database backup via `POST /api/backup`.
- Configure retention days and scheduled backup time via `SystemSettings`.

### User Management (`pages/UserManagement.tsx` — `/user-management`)
- CRUD for employees as users: reset password, toggle 2FA, grant custom permissions.
- Custom permission editor: JSON key-value toggle UI that writes to `Employee.customPermissions`.

### Audit Logs (`pages/AuditLogs.tsx` — `/audit-logs`)
- Read-only table of `AuditLog` records, filterable by action, entity, user, date range.
- Admin only.

---

## 9. Kurdish RTL Typography & Theme

### Font
**`Vazirmatn`** — loaded via Google Fonts in `index.html`. This font handles both Kurdish (Sorani) and Latin glyphs.
```html
<link href="https://fonts.googleapis.com/css2?family=Vazirmatn:wght@400;500;600;700&display=swap" rel="stylesheet">
```

### Direction
- Root `<html dir="rtl">` is set in `index.html`.
- MUI theme direction is set to `"rtl"` in `ThemeContext.tsx` with `rtlPlugin` cache adapter.
- **Rule:** All layout components must work in RTL. Use logical CSS properties (`margin-inline-start`, `padding-inline-end`) when possible. Avoid hardcoded `left`/`right` in new styles.

### Color Scheme & Theme
- Light/dark mode toggled via `ThemeContext`. Preference persisted in `localStorage`.
- MUI `createTheme` with `direction: "rtl"`.
- Toasts use `sonner` library; font matches Vazirmatn.

### Language Context (`contexts/LanguageContext.tsx`)
- Primary language: Kurdish Sorani (`.ku`).
- Fallback: Arabic or English depending on string key.
- `useTranslation()` hook provides `t(key)` function.
- **Rule:** All new UI strings MUST use `t('key')` — no hardcoded Arabic or English strings in JSX.

---

## 10. Offline Queue & Sync (`services/syncService.ts`)

- When clock-in/clock-out fails due to network error, the punch is serialized and stored in `localStorage` (`offlinePunchQueue`).
- `startSyncService()` registers a `window.addEventListener('online', ...)` handler.
- When the device comes back online, the queue is flushed: each stored punch is replayed against the API in order.
- If a punch succeeds during replay, it is removed from the queue.
- **Rule:** Never clear `localStorage` keys prefixed with `offlinePunch` without draining the queue first.

---

## 11. Maintenance Mode & Kill Switch

- `maintenanceStore.ts` — a simple pub/sub boolean store.
- When any API response returns `503 + { maintenance: true }`, `maintenanceStore.set(true)`.
- `<KillSwitchGate>` in `App.tsx` subscribes to this store and renders `<MaintenanceScreen>` when true.
- `<MaintenanceScreen>` allows the `/super-admin` route to remain accessible so the platform admin can turn the switch off.
- The super-admin console (`pages/super-admin/SuperAdminDashboard.tsx`) is only accessible when `isPlatformAdmin=true` (JWT flag).

---

## 12. Full Route Map

| Path | Component | Permission / Role |
|---|---|---|
| `/` | `DashboardRouter` (→ Dashboard or StaffDashboard) | Any authenticated |
| `/staff` | `StaffDirectory` | `staff:view` |
| `/staff/add` | `AddEmployee` | `staff:create` |
| `/departments` | `Departments` | `departments:view` |
| `/shifts` | `ShiftManagement` | `shifts:view` |
| `/shift-swaps` | `ShiftSwaps` | Authenticated |
| `/roster` | `ScheduleRouter` | `roster:view` |
| `/attendance` | `AttendanceRouter` | `view:attendance` custom OR admin/HR |
| `/attendance/automation` | `AttendanceAutomation` | `attendance:manage` |
| `/payroll` | `Payroll` | `payroll:view` |
| `/payroll/adjustments` | `PayrollAdjustments` | `payroll:manage`, HR_MANAGER |
| `/bonuses` | `Bonuses` | `payroll:manage`, HR_MANAGER |
| `/deductions` | `Deductions` | `payroll:manage`, HR_MANAGER |
| `/leave` | `Leaves` | `leave:request` |
| `/leave-dashboard` | `LeaveDashboard` | `leave:view` |
| `/leave-analytics` | `LeaveAnalytics` | `leave:view` |
| `/compliance` | `Compliance` | `compliance:view` |
| `/recruitment` | `Recruitment` | `recruitment:view` |
| `/reports` | `Reports` | `reports:view` |
| `/org-chart` | `OrganizationChart` | `orgchart:view` |
| `/performance` | `Performance` | `performance:view` |
| `/announcements` | `Announcements` | `announcements:view` |
| `/accounting-messages` | `AccountingMessages` | `accounting:view` |
| `/fleet` | `FleetManagement` | `fleet` page key |
| `/inventory` | `Inventory` | Admin/HR roles |
| `/project-sites` | `ProjectSites` | Admin only |
| `/settings` | `Settings` | Authenticated |
| `/settings/print` | `PrintSettings` | `print-settings` page key |
| `/system-backup` | `SystemBackup` | `system-backup` page key |
| `/user-management` | `UserManagement` | `page:user-management` custom perm |
| `/audit-logs` | `AuditLogs` | Admin only |
| `/profile` | `StaffProfile` | Own record |
| `/super-admin` | `SuperAdminDashboard` | `isPlatformAdmin=true` only |
