# GMC-HR Backend Architecture Rules
> **Living document — update this file whenever a structural change is merged.**
> Current as of: 2026-10-03

---

## ⚠️ MANDATORY AI PRE-FLIGHT CHECKLIST

Before touching **any** backend file, an AI assistant MUST:

1. **Run `npm run build` (tsc) after every edit** and fix all TypeScript errors before declaring the task done.
2. **Never use `new Date().getMonth()` for period derivation.** Always parse the ISO string prefix (`/^(\d{4})-(\d{2})/`) to get `periodYear`/`periodMonth`. Using `.getMonth()` silently shifts months when the server runs in UTC.
3. **Never cross month boundaries in DB queries.** Attendance, bonus, deduction, shift, and leave queries that feed payroll calculations MUST be scoped to the strict calendar month (`YYYY-MM-01T00:00:00.000Z` → `YYYY-MM-{lastDay}T23:59:59.999Z`), completely ignoring `cycleStartDay`/`cycleEndDay` for data fetching.
4. **Always filter `Bonus` and `RecurringDeduction` by `{ periodMonth, periodYear }`** — not by `date`, `createdAt`, or any date range. When creating `RecurringDeduction`, explicitly set `createdAt: new Date(date)` so the record date matches the user-selected date instead of the server timestamp. These fields are the schema's authoritative indexed period tags (`@@index([periodYear, periodMonth])`).
5. **Never bypass RBAC.** Every mutating route must have at minimum `requireAuth`. Compensation routes (bonus/deduction/salary-increase mutations) require `requireStrictAdmin`.
6. **Always respect `Asia/Baghdad` (+03:00, no DST).** Use `baghdadDateKey()` for calendar-day keys, `baghdadDayStart()` for UTC-midnight anchors, and `baghdadWallMinutes()` for wall-clock math.
7. **Never alter `Payroll.@@unique([employeeId, periodMonth, periodYear])`** or the upsert logic that relies on it.
8. **Preserve `isDeductionForgiven`.** Recalculate flows must read this flag and zero out `absencePenalty`, `latePenalty`, and `otherDeductions` for forgiven rows instead of overwriting them with recalculated values.
9. **`latePenalty` returned from `calculatePayroll()` is `roundCurrency(partialDayShortfall)`** (and `totalLateMinutes`/`lateMinutes` carries the unworked shortfall minutes) so the frontend 'پاشەکەوتی دواکەوتن' column displays the exact IQD amount and minutes. **CRITICAL:** `latePenalty` is EXCLUDED from the `netPay` subtraction formula because `partialDayShortfall` is already deducted inside `earnedBaseSalary` (pay-per-minute model). Never subtract `latePenalty` in `netPay` — this ensures the employee is strictly deducted ONLY ONCE.
10. **Run `npm run build` one final time** before considering any backend change complete.

---

## 1. Project Structure

```
server/
├── prisma/
│   └── schema.prisma          # Single source of truth for all DB models
├── src/
│   ├── app.ts                 # Express app setup, middleware stack, route mounting
│   ├── index.ts               # HTTP server bootstrap
│   ├── businessLogic.ts       # ★ Core payroll/attendance math engine
│   ├── prisma.ts              # PrismaClient singleton
│   ├── config/                # Environment config (JWT_SECRET, etc.)
│   ├── middleware/
│   │   ├── auth.ts            # requireAuth (JWT), requireTenantAdmin, requirePermission
│   │   ├── rbac.ts            # isStrictAdmin, isHrManager, requireAdmin, requirePermissionOrAdmin
│   │   ├── audit.ts           # AuditLog writer middleware
│   │   ├── csrf.ts            # Double-submit CSRF protection
│   │   ├── rateLimit.ts       # express-rate-limit configs
│   │   ├── maintenance.ts     # 503 kill-switch gate
│   │   └── validate.ts        # Zod schema validation middleware
│   ├── lib/
│   │   ├── recalculatePayrollMonth.ts  # ★ Bulk payroll recalculation
│   │   ├── haversine.ts               # GPS great-circle distance (metres)
│   │   ├── serverClock.ts             # Server-authoritative clock for attendance
│   │   ├── snapshotPayrollHistory.ts  # PayrollHistory snapshot writer
│   │   ├── ensureAttendanceSettings.ts # Schema migration safety helper
│   │   ├── cache.ts                   # In-memory TTL cache
│   │   └── backupCore.ts              # Database backup utilities
│   ├── routes/
│   │   ├── auth.ts                    # Login, logout, JWT, 2FA
│   │   ├── payroll.ts                 # Payroll calculate, process-all, forgive
│   │   ├── payrollAdjustments.ts      # Bonuses, deductions, salary increases
│   │   ├── attendance.ts              # Clock-in/out, GPS, active-session
│   │   ├── employees.ts               # Employee CRUD
│   │   ├── departments.ts             # Department CRUD
│   │   ├── shifts.ts                  # Shift assignment
│   │   ├── shiftTypes.ts              # ShiftTemplate CRUD
│   │   ├── shiftSwaps.ts              # Shift swap request workflow
│   │   ├── leaves.ts                  # Leave requests & approvals
│   │   ├── announcements.ts           # Announcements
│   │   ├── reports.ts                 # Aggregated reports
│   │   ├── dashboard.ts               # Dashboard summary metrics
│   │   ├── vehicles.ts                # Fleet / vehicle management
│   │   ├── settings.ts                # System settings, GPS radius
│   │   ├── backup.ts                  # Backup download
│   │   ├── audit-logs.ts              # Audit log queries
│   │   └── ...                        # licenses, documents, performance, etc.
│   ├── schemas/               # Zod validation schemas for all routes
│   ├── services/              # Thin service helpers
│   ├── utils/                 # Utility functions
│   └── tests/                 # Jest test suite
```

---

## 2. Database & Prisma Schema

**Provider:** PostgreSQL via Prisma ORM.

### Core Models

#### `Employee`
- Primary entity. Central FK target for almost every other model.
- `isAttendanceExempt: Boolean` — when true, `calculatePayroll()` skips ALL absence/late penalties.
- `isActive: Boolean` + `status: EmployeeStatus` — only `ACTIVE` employees are processed in payroll.
- `baseSalary: Decimal(12,2)` — the gross monthly salary; daily rate = `baseSalary / daysInMonth`.
- `customPermissions: Json` — granular per-user permissions beyond role (e.g. `"view:attendance": true`).
- `canDriveFleet: Boolean` — fleet-management access gate.
- Indexes: `[departmentId]`, `[roleId]`, `[status]`, `[createdAt]`.

#### `Attendance`
- `date: DateTime @db.Date` — Baghdad calendar day (UTC midnight). **Always use `baghdadDayStart()` to write/read this column.**
- `checkIn` / `checkOut: DateTime?` — wall-clock timestamps in UTC, displayed in Baghdad (+03:00).
- `lateMinutes` / `earlyLeaveMinutes: Int` — grace-thresholded at punch time, stored separately so a checkout cannot wipe a clock-in late score.
- `isOfflineRecord: Boolean` — punches submitted from the offline queue; flaggable for HR audit.
- `isEarlyLeaveApproved: Boolean` — when true, `earlyLeaveMinutes` is excluded from penalty accumulation.
- `status: AttendanceStatus` — `ON_TIME | LATE | ABSENT | EARLY_LEAVE | LATE_AND_EARLY_LEAVE | DAY_OFF | EARLY | COMPLETED | OVERTIME`.
- Indexes: `[employeeId, date]`, `[date]`, `[isOfflineRecord]`.

#### `Payroll`
- `@@unique([employeeId, periodMonth, periodYear])` — one row per employee per month. All upserts use this composite key.
- `isDeductionForgiven: Boolean @map("is_deduction_forgiven")` — when true, `absencePenalty`, `latePenalty`, `otherDeductions` are stored as `0`. Recalculation MUST preserve this.
- `originalLatePenalty` / `originalAbsencePenalty: Decimal?` — the pre-forgiveness values for HR audit.
- `status: PayrollStatus` — `DRAFT → READY → PROCESSED`. `PROCESSED` rows are locked and cannot be recalculated.
- Indexes: `[employeeId]`, `[periodYear, periodMonth]`.

#### `Bonus`
- `date: DateTime @db.Date` — the display date entered by HR.
- `periodMonth: Int` + `periodYear: Int` — **authoritative period tags** (`@@index([periodYear, periodMonth])`).
- **RULE:** All payroll queries must filter bonuses by `{ periodMonth, periodYear }`, not by `date` range.

#### `RecurringDeduction`
- `active: Boolean` — deactivated deductions are excluded.
- `periodMonth: Int` + `periodYear: Int` — **authoritative period tags** (`@@index([periodYear, periodMonth])`).
- `createdAt: DateTime` — represents the deduction date. When creating a deduction, `createdAt` is explicitly set to `new Date(date)` (from the submitted date string) rather than the server timestamp so that the frontend display table (`d.createdAt`) displays the exact chosen date.
- **RULE:** Filter by `{ active: true, periodMonth, periodYear }` in payroll calculations, or `{ periodMonth, periodYear }` in adjustments listings. **Never** filter by `createdAt` range in DB queries.

#### `SalaryIncrease`
- `effectiveDate: DateTime @db.Date` — the date the new salary takes effect.
- `periodMonth` / `periodYear` — derived from `effectiveDate` via ISO regex in `periodFromDate()`.

#### `Leave`
- `startDate` / `endDate: DateTime @db.Date`.
- `isHourly: Boolean` — hourly leaves don't consume full-day leave credit.
- `status: LeaveStatus` — `PENDING_HEAD → PENDING_HR → APPROVED | REJECTED`.
- Only `APPROVED` + `!isHourly` leaves feed `approvedFullDayLeaves` in payroll.

#### `Shift` + `ShiftTemplate`
- `Shift.type: String` — matches a `ShiftTemplate.name` (e.g. `"DAY_8_17"`, `"NIGHT_20_06"`, `"OFF"`).
- `ShiftTemplate.startTime` / `endTime: String` — `"HH:mm"` format, parsed by `parseTimeOfDay()`.
- `@@unique([employeeId, date])` — one shift per employee per day.

#### `AttendanceSetting`
- `@@unique([departmentId])` — one settings row per department.
- `lateGracePeriod: Int` (minutes) — default 15. Threshold gate: if late ≤ grace → no penalty.
- `fridayRestDayExclusion: Boolean` — department default for the Friday paid-holiday toggle.
- `lateDeductionsEnabled` / `earlyLeavePenaltiesEnabled: Boolean`.

#### `ProjectSite`
- `latitude, longitude, radius` — GPS geofence parameters for attendance check-in validation.

#### Other Models
- `Role` — `isTenantAdmin: Boolean` is the source of truth for admin bypass, not role name strings.
- `PermissionGroup` — JSON bundle of permissions assignable to employees.
- `AuditLog` — every `CREATE`/`UPDATE`/`DELETE` on sensitive entities.
- `PayrollHistory` / `PayrollHistoryItem` — immutable snapshots written when payroll is processed.
- `Vehicle` / `VehicleAssignment` / `VehicleExpense` — fleet management.
- `InventoryItem` / `InventoryMovement` — stock/asset tracking.
- `ShiftSwap` — multi-step approval workflow (`PENDING_COLLEAGUE → PENDING_DEPT_HEAD → PENDING_HR → APPROVED`).

---

## 3. Authentication, Roles & Permissions

### JWT Auth (`middleware/auth.ts`)

- JWT stored in `httpOnly` cookie (`auth_token`). Falls back to `Authorization: Bearer <token>` header for Capacitor native mobile.
- `requireAuth` middleware: verifies JWT, attaches `req.user: AuthUser` with `id, email, roleName, isTenantAdmin, isPlatformAdmin, permissions[], customPermissions{}`.
- Expired/invalid tokens: cookie is cleared, client receives `{ code: 'INVALID_TOKEN' }` or `{ code: 'NO_SESSION' }`.

### Admin Hierarchy (`middleware/rbac.ts`)

| Predicate | Who passes | Use on |
|---|---|---|
| `isStrictAdmin(req)` | `isTenantAdmin=true` OR `isPlatformAdmin=true` OR role name in `{ADMIN, SUPER_ADMIN, TENANT_ADMIN, سەرپەرشتیار, بەڕێوەبەری گشتی}` | Internal helper |
| `requireAdmin` | Strict admin OR HR Manager | Employee CRUD, shift writes, leave management |
| `requireStrictAdmin` | Strict admin only | All compensation mutations (bonus/deduction/salary) |
| `requireAdminOrDeptHead` | Admin, HR_MANAGER, DEPT_HEAD | Shift/roster writes, leave approvals |
| `requireSelfOrAdmin(param)` | Own resource OR admin | Profile, personal data endpoints |
| `requirePermissionOrAdmin(key)` | Admin bypass OR `customPermissions[key]=true` | Granular feature gates (e.g. `action:payroll:edit`) |
| `requirePermission(key)` | Admin bypass OR `permissions[]` includes key | Standard permission strings |

**Key rule:** `HR_MANAGER` is NOT automatically a `isTenantAdmin`. The Role record must explicitly set `isTenantAdmin=true` for the HR_MANAGER role to gain admin bypass. `requireAdmin` and `requireStrictAdmin` treat HR_MANAGER as admin-equivalent by name check in the current codebase.

### Custom Permissions
- Stored as `Employee.customPermissions: Json` object (e.g. `{ "view:attendance": true, "action:payroll:edit": true }`).
- Checked in real time from DB (not JWT payload alone) to prevent stale permission issues.

---

## 4. Employee & Department Management

### Routes: `routes/employees.ts`, `routes/departments.ts`

- Employee creation requires `staff:create` permission.
- `isAttendanceExempt: Boolean` — when true, the employee is completely excluded from absence counting, late penalties, and early-leave penalties in `calculatePayroll()`. Hazard pay, overtime, and bonuses still apply.
- `baseSalary` is the monthly gross; daily rate = `baseSalary / daysInMonth` (not `/ 30` — always uses the real calendar month length).
- Department assignment creates an `AttendanceSetting` row with defaults on first use (`ensureAttendanceSettings.ts`).
- Salary increases are tracked in `SalaryIncrease` and simultaneously update `Employee.baseSalary`.

---

## 5. Attendance, Shifts & Geofencing Engine

### Timezone Law
**ALL** date/time logic is pinned to `Asia/Baghdad` (+03:00 fixed, no DST since 2008):
- `baghdadDateKey(date: Date): string` → `"YYYY-MM-DD"` as read off a Baghdad wall clock.
- `baghdadDayStart(date: Date): Date` → UTC midnight of the Baghdad calendar day.
- `baghdadWallMinutes(date: Date): number` → minutes past Baghdad midnight.
- `stripTimeToZero(d: Date): Date` → strips 23:59:59 without rolling over.
- `isBaghdadFriday(date: Date): boolean` → weekday check using `Asia/Baghdad` locale.

### Clock-In / Clock-Out (`routes/attendance.ts`)
1. Client sends GPS coordinates.
2. Backend calls `distanceMetres()` (Haversine, `lib/haversine.ts`) against all active `ProjectSite` records.
3. If closest site distance > `site.radius`, rejects with GPS error (unless admin override or `alter_location` custom permission).
4. Uses **server clock** (`lib/serverClock.ts`) for timestamps, not the client's device clock, to prevent fraud.
5. `checkIn` writes a new `Attendance` row with `date = baghdadDayStart(now)`.
6. `checkOut` updates the existing row: calculates `hoursWorked`, `lateMinutes`, `earlyLeaveMinutes`, sets status.

### Shift Duration Math
- Standard shift = 480 minutes (8h).
- Overnight shifts: `endMins < startMins → duration = (1440 - startMins) + endMins`.
- `calculateAttendance()` in `businessLogic.ts` handles all punch scoring against a ShiftTemplate window.

### Grace Period
- `graceThresholdMinutes(missedMinutes, grace)` — if `missedMinutes ≤ grace`, penalty = 0. Otherwise penalty = the FULL miss (not `miss - grace`).
- Default grace: 15 minutes (configurable per department via `AttendanceSetting.lateGracePeriod`).

### Overtime
- Triggered when `hoursWorked > overtimeThreshold` (default 8h, per `AttendanceSetting.overtimeThresholdHours`).
- Friday/rest-day work is always overtime, regardless of hours.

### Active Session Endpoint
- `GET /api/attendance/active-session?employeeId=X` — returns the attendance row where `checkOut IS NULL` for today, used to restore clock-in state on app reload.

---

## 6. Leaves & Holidays Management

### Routes: `routes/leaves.ts`

- Approval workflow: `PENDING_HEAD → PENDING_HR → APPROVED`.
- Only `APPROVED` full-day leaves feed `approvedFullDayLeaves` in `calculatePayroll()`.
- `countLeaveWeekdays(start, end, excludeFridays, rosteredOffKeys)` — counts working days in a leave range, skipping Fridays and rostered days off to avoid double-docking.
- Hourly leaves (`isHourly: true`) are tracked for display but do NOT consume a full day from payroll's absence counter.
- Leave balances (`annualLeaveBalance`, `sickLeaveBalance`) are decremented on approval.

---

## 7. Financial Adjustments — Bonuses & Deductions

### Routes: `routes/payrollAdjustments.ts`

### `periodFromDate(input?: string | Date)` — THE SAFE PERIOD PARSER
```typescript
const iso = typeof input === 'string' ? input : date.toISOString();
const match = iso.match(/^(\d{4})-(\d{2})/);
const periodYear  = match ? parseInt(match[1], 10) : date.getFullYear();
const periodMonth = match ? parseInt(match[2], 10) : date.getMonth() + 1;
```
**Must be used everywhere** a submitted date must map to a payroll period. Parses the ISO prefix directly to avoid UTC midnight shifting the month.

### Bonus Creation (`POST /api/payroll-adjustments/bonuses`)
1. Frontend submits `{ employeeId, amount, reason, date }`.
2. `periodFromDate(date)` derives `periodMonth`/`periodYear` from the ISO prefix.
3. `Bonus` row is created with both `date` (display) and `periodMonth`/`periodYear` (authoritative).
4. `syncActivePayroll()` is called in the same transaction to update the live payroll row.

### Deduction Creation (`POST /api/payroll-adjustments/deductions`)
1. Frontend submits `{ employeeId, name, amount, date }` where `date` is a required ISO string (`YYYY-MM-DD`).
2. `periodFromDate(date)` derives `periodMonth`/`periodYear` from the ISO prefix.
3. `RecurringDeduction` row is created with `createdAt: new Date(date)` (explicitly using the submitted date so the frontend table displays the exact selected date rather than the DB insertion timestamp) and `periodMonth`/`periodYear` (authoritative).
4. `active: Boolean` — deactivating a deduction stops it appearing in future payroll without deleting the record.
5. `syncActivePayroll()` is called in the same transaction to update the live payroll row.

### Adjustments Listings (`GET /api/payroll-adjustments/deductions` & `GET /api/payroll-adjustments/bonuses`)
- Both endpoints strictly filter by `{ periodMonth, periodYear }` derived from query params (`month`/`year` or `startDate`'s ISO prefix).
- When no date range is provided, both default to the current calendar month in `Asia/Baghdad` (`periodMonth = currentMonth`, `periodYear = currentYear`).
- This ensures lists start empty (0 IQD) at the start of every new month unless the user explicitly filters for past months.

### `syncActivePayroll()` — Post-Mutation Payroll Sync
Runs inside the same transaction after any bonus/deduction/salary change:
1. Derives period from ISO prefix (NOT `new Date(dateStr).getMonth()`).
2. Queries `Bonus` via `{ employeeId, periodMonth, periodYear }`.
3. Queries `RecurringDeduction` via `{ employeeId, active: true, periodMonth, periodYear }`.
4. Queries `Attendance` and `Shift` via strict calendar-month date range.
5. Calls `calculatePayroll()` and updates the existing `Payroll` row (skips if status = `PROCESSED`).

---

## 8. Core Payroll Engine

### `businessLogic.ts` — `calculatePayroll(params)`

#### Period Scoping (Calendar Month Anchoring)
```
elapsedStart  = first day of periodMonth (always)
clampedElapsedEnd = min(effectiveCycleEnd, last day of periodMonth)
```
- `cycleStartDay`/`cycleEndDay` are used ONLY for `totalCycleDays` (daily rate denominator) and `effectiveCycleEnd` cap.
- Prior-month days (e.g. Sep 26-30 in a 26→25 cycle) are NEVER counted toward October's absence tally.

#### Key Variables
| Variable | Description |
|---|---|
| `daysInMonth` | Exact calendar days (28–31). ALWAYS the daily-rate denominator. |
| `totalCycleDays` | Working days in the full cycle (minus Fridays if excluded). Used for `hourlyWage` only. |
| `elapsedWorkingDays` | Working days from `periodMonth day 1` → `today` (or cycle end). Capped at `totalCycleDays` and `daysInMonth`. |
| `expectedDaysToDate` | Days the employee was expected to work up to today. `= elapsedWorkingDays` when `excludeFridays=true`, `= elapsedCalendarDays` otherwise. NEVER exceeds `daysInMonth`. |
| `workedDays` | Distinct days with a clock-in. If `uniqueAttendanceDays` is not provided, defaults to `elapsedWorkingDays` (no false absences). |
| `absentDays` | `max(0, expectedDaysToDate - workedDays - approvedFullDayLeaves)`. Clamped to `[0, daysInMonth]`. |

#### Friday Toggle (`excludeFridays`)
- Source: `params.includeFridays !== undefined ? !params.includeFridays : params.excludeFridays !== false`.
- When `true`: Fridays are excluded from `expectedDaysToDate`. An unworked Friday NEVER increments `absentDays`.
- When `false`: Fridays count as mandatory work days.

#### Partial Day / Pay-Per-Minute Model
```typescript
// Per-day unworked minutes clamping (in summarizeAttendanceForPayroll):
// For any single attended day, total unworked minutes (lateMinutes + earlyLeaveMinutes)
// must never exceed the shift duration (480 minutes minus actual worked minutes, clamped at [0, 480]).
maxUnworkedMinutes = max(0, min(480, 480 - actualWorkedMinutes))
if (dayLate + dayEarly > maxUnworkedMinutes) clamp(dayLate, dayEarly to maxUnworkedMinutes)

// In calculatePayroll:
maxAllowedMinutes = workedDays * 480
effectiveTimeShortfallMinutes = min(timeShortfallMinutes, maxAllowedMinutes)
maxAllowedShortfall = workedDays * dailyRate
partialDayShortfall = min((effectiveTimeShortfallMinutes / 480) * dailyRate, maxAllowedShortfall)
totalWorkedDaysEarnings = max(0, workedDays * dailyRate - partialDayShortfall)
latePenalty = roundCurrency(partialDayShortfall)
```
- `partialDayShortfall` for a day cannot exceed `dailyRate` (and across all worked days cannot exceed `workedDays * dailyRate`).
- `latePenalty` equals the exact IQD amount actually subtracted from `earnedBaseSalary` so the red -IQD number in the table matches the netPay math to the exact dinar.
- `latePenalty` is returned as `roundCurrency(partialDayShortfall)` along with `totalLateMinutes: effectiveTimeShortfallMinutes` and `lateMinutes: effectiveTimeShortfallMinutes`.
- **CRITICAL:** `latePenalty` is EXCLUDED from the `netPay` subtraction formula below because `partialDayShortfall` is already deducted inside `earnedBaseSalary`. This ensures the employee is strictly deducted ONLY ONCE in netPay.

#### Net Pay Formula
```
earnedBaseSalary = max(0, min(baseSalary, totalWorkedDaysEarnings + paidNonWorkingDaysEarnings))
netPay = max(0, earnedBaseSalary + bonuses + allowances - deductions - taxes)
```
- `latePenalty` is NOT subtracted from `netPay` (deducted once via `earnedBaseSalary`).
- `absencePenalty` is NOT subtracted from `netPay` either — it's embedded in `earnedBaseSalary` via the worked-days math.
- `TAX_RATE = 0`, `INSURANCE_RATE = 0` (hospital policy; constants zeroed, not removed).

#### In-Progress Shift Adjustment
When `isCurrentMonth && !todayHasClockIn && shiftStillOngoing`:
- `absentDays -= 1` (don't charge a full absent day while shift is still running).
- `provisionalLateMinutes = elapsed since shift start` (proportional late penalty instead).

#### Forgiveness Preservation
- `calculatePayroll()` does not know about forgiveness. The caller (`recalculatePayrollMonth.ts`) checks `existingRecord?.isDeductionForgiven` and zeroes out `finalAbsencePenalty`, `finalLatePenalty`, `finalOtherDeductions` before the upsert.

### `recalculatePayrollMonth.ts` — Bulk Recalculation

**DB Query Rule:** All queries use strict calendar month bounds (`queryStart`, `queryEnd`):
```typescript
const queryStart = new Date(`${periodYear}-${MM}-01T00:00:00.000Z`);
const queryEnd   = new Date(`${periodYear}-${MM}-${lastDay}T23:59:59.999Z`);
```
- `Attendance`, `Shift`: filtered by date range `[queryStart, queryEnd]`.
- `Bonus`: filtered by `{ periodMonth, periodYear }`.
- `RecurringDeduction`: filtered by `{ active: true, periodMonth, periodYear }`.
- `Leave`: filtered by overlap `startDate ≤ queryEnd && endDate ≥ queryStart`.
- `cycleStartDay`/`cycleEndDay` forwarded to `calculatePayroll()` for math only.
- PROCESSED payroll rows are NEVER overwritten.
- `isDeductionForgiven` is read from `existingPayrollsByEmp` and used to zero out final penalties.

---

## 9. Route Table (Key Endpoints)

| Method | Path | Auth | Purpose |
|---|---|---|---|
| `POST` | `/api/auth/login` | — | Login, sets JWT cookie |
| `POST` | `/api/auth/logout` | requireAuth | Clears JWT cookie |
| `GET` | `/api/attendance/active-session` | requireAuth | Fetch today's open clock-in |
| `POST` | `/api/attendance/clock-in` | requireAuth | GPS-validated clock-in |
| `POST` | `/api/attendance/clock-out` | requireAuth | Clock-out, calculates hours |
| `GET` | `/api/employees` | requireAdmin | List all employees |
| `POST` | `/api/employees` | requireAdmin | Create employee |
| `POST` | `/api/payroll/calculate` | requirePermissionOrAdmin('action:payroll:edit') | Single-employee payroll |
| `POST` | `/api/payroll/process-all` | requirePermissionOrAdmin('action:payroll:edit') | Bulk payroll processing |
| `POST` | `/api/payroll/recalculate` | requirePermissionOrAdmin('action:payroll:edit') | Recalculate all for month |
| `POST` | `/api/payroll/forgive` | requirePermissionOrAdmin('action:payroll:edit') | Forgive deductions |
| `POST` | `/api/payroll-adjustments/bonuses` | requireStrictAdmin | Create bonus |
| `DELETE` | `/api/payroll-adjustments/bonuses/:id` | requireStrictAdmin | Delete bonus |
| `POST` | `/api/payroll-adjustments/deductions` | requireStrictAdmin | Create deduction |
| `PATCH` | `/api/payroll-adjustments/deductions/:id/toggle` | requireStrictAdmin | Activate/deactivate |
| `POST` | `/api/payroll-adjustments/salary-increases` | requireStrictAdmin | Salary increase |
| `GET` | `/api/leaves` | requireAdmin | List leaves |
| `POST` | `/api/leaves` | requireAuth | Submit leave request |
| `PATCH` | `/api/leaves/:id/approve` | requireAdminOrDeptHead | Approve leave |

---

## 10. Critical Constants (`businessLogic.ts`)

```typescript
GRACE_PERIOD_MINUTES         = 15    // Default late-grace threshold
EARLY_LEAVE_GRACE_MINUTES    = 15    // Default early-leave grace
OVERTIME_RATE                = 1.5   // Overtime pay multiplier
TAX_RATE                     = 0     // Income tax (zeroed per hospital policy)
INSURANCE_RATE               = 0     // Social insurance (zeroed per hospital policy)
NIGHT_SHIFT_ALLOWANCE_RATE   = 0.15  // 15% of base salary per night-shift day
HAZARD_ALLOWANCE_RATE        = 0.10  // 10% of base salary for hazard departments
HOURLY_OVERTIME_DIVISOR      = 160   // Monthly hours = 20 days × 8h
HAZARD_DEPARTMENTS           = ['Emergency', 'ICU', 'Pediatrics', 'Surgery']
DEFAULT_PAYROLL_CYCLE_START  = 26    // Default cycle: 26th of prev month
DEFAULT_PAYROLL_CYCLE_END    = 25    // Default cycle: 25th of current month
ATTENDANCE_TIMEZONE          = 'Asia/Baghdad'
BAGHDAD_OFFSET               = '+03:00'
```
