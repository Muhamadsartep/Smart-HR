# Kalar HR — Standalone HR & Payroll System

## Overview
Full-stack HR & Payroll ERP running as a **Single-Tenant standalone** application. Built with React 19 + Vite + TypeScript + MUI v7 + Tailwind CSS v4 (frontend) and Node.js + Express + Prisma ORM (backend), connected to Replit PostgreSQL.

## Architecture Mode: Pure Single-Tenant
- **Client-facing**: Completely standalone HR system — no organisation codes, no slugs, no multi-tenant UI whatsoever.
- **No TenantContext**: `TenantContext.tsx` has been deleted. No branding fetch, no `enabledFeatures` gates. All features are always enabled.
- **No Super Admin panel**: `SuperAdminLogin.tsx` and `SuperAdminDashboard.tsx` have been deleted. `/super-admin` and `/system-admin-door` routes do not exist — unknown URLs redirect to `/login`.
- **No `isPlatformAdmin` / `isTenantAdmin`**: Removed from the `User` type, `AuthContext`, and `auth.ts`. Admin access is determined purely by role name (`SUPER_ADMIN` / `ADMIN`).
- **FeatureGuard**: Now a transparent passthrough — `<FeatureGuard feature="...">` always renders its children.
- **Sidebar**: Shows all menu items based solely on the user's role permissions; no feature-key filtering.
- **Login**: Email + password only. Backend auto-finds the first active tenant.

### Login Credentials
- **Email**: `admin@admin.com` | **Password**: `password`

### Composite Unique Keys (important for upsert where clauses)
- Attendance: `tenantId_employeeId_date`
- Payroll: `tenantId_employeeId_periodMonth_periodYear`
- Shift: `tenantId_employeeId_date`
- Department: `tenantId_name`, `tenantId_code`
- Role: `tenantId_name`
- ShiftTemplate: `tenantId_name`
- Employee: `tenantId_email`, `tenantId_employeeId`

### JWT Payload
`sub, tenantId, email, name, roleName, roleId, isTenantAdmin, departmentId, avatar, annualLeaveBalance, sickLeaveBalance, allowedPages, permissions[]`

### Re-seeding
```bash
cd server && npm run seed
```

## Security: Cookie Auth + CSRF + 2FA (COMPLETE)

### Authentication
- JWT lives in an **httpOnly `auth_token` cookie** (Secure in prod, SameSite=Strict, 8h). Never returned in any response body.
- Frontend: every fetch sends `credentials: 'include'`. No token in localStorage.
- `GET /api/auth/me` rebuilds session on app boot. `POST /api/auth/logout` clears both cookies.
- `POST /api/auth/refresh` rotates the auth + CSRF cookies; **requires CSRF**.

### CSRF (double-submit cookie)
- `csrf_token` cookie (non-httpOnly, 24h, SameSite=Strict) issued by `GET /api/csrf-token` (body returns only `{ok:true}` — token value is in the cookie only).
- All POST/PUT/PATCH/DELETE on `/api` must echo it back as `X-CSRF-Token` header. `crypto.timingSafeEqual` compare in `server/src/middleware/csrf.ts`.
- Exempt: `/api/auth/login`, `/api/auth/2fa/verify`, `/api/csrf-token` (no session yet).

### Two-Factor Authentication (TOTP)
- Schema: `Employee.twoFactorSecret` (String?) + `twoFactorEnabled` (Boolean default false).
- Library: `otplib@^11` (`authenticator`), `qrcode` for QR data URLs. Issuer label: `Shahd HR`.
- Endpoints (all under `/api/auth`):
  - `POST /2fa/generate` (auth, CSRF) — fresh secret + otpauth URL + QR data URL. Persists secret with enabled=false.
  - `POST /2fa/enable` (auth, CSRF, sensitive-rate-limited) — verifies first 6-digit code, flips enabled=true.
  - `POST /2fa/verify` (CSRF-exempt, login-rate-limited) — body `{tempToken, code}`. On success, sets auth + CSRF cookies via the shared `issueSession()` helper.
- Login flow (`POST /auth/login`): if `twoFactorEnabled`, returns `{requires2Fa: true, tempToken}` (5-min JWT with `purpose: '2fa-pending'`) **without** setting any cookies. Step 2 must POST that tempToken + 6-digit code to `/2fa/verify`.
- Frontend: `AuthContext.login` returns `{ok: true}` or `{ok: false, requires2Fa, tempToken}`; `AuthContext.verify2Fa(tempToken, code)` completes step 2. Login page renders a 2-step form. Settings page has a "Security" card with QR scan + code entry to enable 2FA. `User.twoFactorEnabled` is exposed via `/me`.

### Audit Log
- `AuditLog` Prisma model + `server/src/middleware/audit.ts` mounted on `/employees`, `/payroll`, `/leaves`. Path-based entityId extraction, recursive sensitive-key redaction, old/new diffs.

## Phase 2: SaaS Configuration & Super Admin APIs (COMPLETE)

### New Middleware
- **`server/src/middleware/superAdmin.ts`** — `requireSuperAdmin` reads `PLATFORM_ADMIN_EMAILS` env var (comma-separated). Only users whose JWT email matches a platform-admin email can access super-admin routes.

### New Route Files
| File | Mount Point | Auth | Purpose |
|------|-------------|------|---------|
| `super-admin.ts` | `/api/super-admin` | JWT + `requireSuperAdmin` | CRUD for Tenants — register, list, update, suspend/unsuspend, platform stats |
| `tenant-settings.ts` | `/api/tenant` | Public (GET branding) / JWT + tenant admin (PUT branding) | Tenant branding: `logoUrl`, `primaryColor`, `accentColor`, `industry` |
| `roles.ts` | `/api/roles` | JWT (reads) / JWT + `requireTenantAdmin` (writes) | Full CRUD for the `Role` model; permission catalogue at `/api/roles/permissions` |

### Tenant Model (updated)
Added branding fields: `logoUrl`, `primaryColor` (default `#111827`), `accentColor` (default `#3B82F6`), `industry`

### Env Vars
- `PLATFORM_ADMIN_EMAILS` — comma-separated list of emails that can access `/api/super-admin/*`

### Super Admin Tenant Registration Flow
`POST /api/super-admin/tenants` — accepts `{ name, slug, industry, adminEmail, adminPassword, adminFirstName, adminLastName }`. Creates tenant + 4 default roles (ADMIN, HR_MANAGER, DEPT_HEAD, STAFF) + an Administration department + the first admin employee, all in a single transaction.

## Phase 3: Frontend Multi-Tenancy (COMPLETE)

### TenantContext (`src/contexts/TenantContext.tsx`)
- Resolves tenant branding via `GET /api/tenant/branding?slug=xxx`
- Stores branding (name, logo, colors, industry) in React context
- Injects CSS variables `--tenant-primary`, `--tenant-accent` into `:root`
- Slug persisted in `localStorage('tenant_slug')`

### AuthContext Changes
- `login(email, password, tenantSlug)` — tenantSlug is now **required**
- `mapRoleNameToEnum()` maps dynamic role names (ADMIN, HR_MANAGER, etc.) to legacy enum for backward compat
- JWT now includes `tenantId, roleName, isTenantAdmin, permissions[]`

### Two-Step Login Flow (`src/pages/Login.tsx`)
- Step 1: Enter organisation code (slug) → resolves tenant branding
- Step 2: Enter credentials with dynamic tenant name/logo displayed
- Tenant branding colors applied dynamically

### Permission-Based Access Control (Frontend)
- **Centralized `isAdminUser()`** in `src/utils/auth.ts`: case-insensitive, handles `isPlatformAdmin`, `isTenantAdmin`, `role` (string or object), `roleName`; imported by Sidebar, ProtectedRoute, FeatureGuard
- **Tenant feature ceiling**: Sidebar feature gate requires `tenant?.enabledFeatures` to be loaded before showing items; returns `false` (hides all) while tenant is loading — no flash of un-gated items
- **Login stores tenant slug**: `AuthContext.login()` persists `tenant_slug` in localStorage so `TenantContext` can resolve tenant branding on subsequent renders; `logout()` clears it
- `Sidebar.tsx`: `userHasAccess()` checks `user.permissions[]`; admin users (via `isAdminUser()`) bypass permission/page checks but NOT the tenant feature ceiling
- `ProtectedRoute.tsx`: accepts `permission` prop; admin users bypass; others checked via `user.permissions.includes(permission)`
- `FeatureGuard.tsx`: route-level guard; admin users still subject to tenant feature ceiling
- Unified permission keys: `dashboard:view`, `staff:view/create/edit/delete`, `departments:view/manage`, `recruitment:view/manage`, `compliance:view/manage`, `orgchart:view`, `performance:view/manage`, `announcements:view/create/delete`, `accounting:view`, `reports:view`, `shifts:view/manage`, `attendance:view/manage`, `roster:view`, `leave:view/request/approve`, `payroll:view/manage`, `access-control:manage`, `roles:manage`

### Security: Login Endpoint
- `POST /api/auth/login` now **requires** `tenantSlug` — no global email fallback
- Prevents cross-tenant authentication when emails overlap

### Wildcard Subdomain Resolution
- `src/utils/tenant.ts` — `getTenantSlugFromUrl()` extracts tenant slug from subdomain (e.g. `gmc.kalar-hr.com` → `gmc`)
- Recognizes main domains: `localhost`, `replit.dev`, `replit.app`, `repl.co`, `kalar-hr.com`
- Falls back to manual slug entry portal when no subdomain detected (plain `localhost`, bare domain)
- `TenantContext.tsx` auto-detects subdomain on mount → calls `resolveTenant(subdomainSlug)` → applies branding
- Login page hides the "back to slug" arrow when in subdomain mode (user can't switch orgs via URL)
- `src/services/api.ts` sends `X-Tenant-Slug` header on every API request (read from `localStorage('tenant_slug')`)
- Backend `tenant-settings.ts` already reads `x-tenant-slug` header as fallback for branding endpoint

### White-Label / Dynamic Strings
- All hardcoded "GMC", "Garmyan", "Hospital" replaced with dynamic tenant name or generic text
- `Header.tsx` uses `useTenant()` for org name
- `InstallAppButton.tsx`, `Compliance.tsx`, `vite.config.ts`, `metadata.json` all use generic text
- i18n translations updated in both `en` and `ku` sections

### Final Generalization Polish (COMPLETE)
- **Icons**: All medical icons (Stethoscope, Heart, Brain, Baby, HeartPulse, BriefcaseMedical, Activity) replaced with generic business icons (Briefcase, Users, Building2, BarChart3, Layers, Cog, ClipboardCheck, TrendingUp, Star, ShieldCheck)
- **Terminology**: All user-facing medical terms replaced — "Hospital Wi-Fi" → "Office Wi-Fi", "Ward/Unit" → "Department", "Medical License" → "Professional License", "Hospital Allowances" → "Company Allowances", "HCPA Staff" → "Organisation Staff", department names (Cardiology→Finance, Neurology→Engineering, Surgery→Operations, etc.)
- **Job titles**: Generic business titles (Manager, Team Lead, Analyst, etc.) instead of medical roles (Doctor, Nurse, Surgeon)
- **Mock data**: All sample names use generic format (S. Johnson, R. Taylor) instead of "Dr. Sarah", "Nurse John"
- **Landing Page**: `src/pages/LandingPage.tsx` — neutral marketing page at root when no tenant slug detected; pitches "All-in-One HR & Attendance Solution for Businesses"; features grid, industry pills, CTA; forced LTR layout
- **Industry-Specific Role Seeding**: `INDUSTRY_ROLES` map in `server/src/routes/super-admin.ts` — 6 industries (healthcare, education, technology, retail, manufacturing, hospitality) with 3 extra roles each; `GET /api/super-admin/industries` lists available industries; `POST /api/super-admin/tenants` selects role set based on `industry` field
- **Internal code keys** (e.g. `hospital_hr_token`, `hospitalWifi`, `HCPA-CLOCK`) are NOT renamed — they are never user-visible and changing them would break existing sessions/data

## Location-Based Attendance (Geofencing)

### Schema
- `Tenant` model has `latitude` (Float?), `longitude` (Float?), `attendanceRadius` (Int?, default 100m)
- When all three fields are set, geofencing is enforced; when null, clock-in works without location

### Backend Enforcement
- `POST /api/attendance/clock-in` accepts `userLatitude`, `userLongitude` in body
- If tenant has geofence configured: coordinates are **required**, distance is calculated via Haversine formula (`server/src/utils/geo.ts`), rejects with 403 if outside radius
- If tenant has no geofence: coordinates are optional, clock-in proceeds normally
- `GET /api/attendance/geofence` — returns tenant's geofence settings (authenticated)
- `GET /api/tenant/geofence` — tenant admin reads geofence config
- `PUT /api/tenant/geofence` — tenant admin updates lat/lng/radius (validated: lat -90..90, lng -180..180, radius 10-10000m)

### Frontend
- `StaffAttendance.tsx` fetches geofence settings on mount via `attendanceApi.getGeofence()`
- If geofence enabled: uses `navigator.geolocation` → Haversine distance check → blocks UI if outside radius
- If geofence not configured: location check skipped, clock-in allowed
- Coordinates sent with every clock-in request for server-side validation
- `Attendance.tsx` (admin page) also requests geolocation before clock-in and sends coordinates
- Distance/radius messages in UI use dynamic tenant values (no hardcoded constants)

## UI Design System (Latest — Flat Minimalist SaaS)
- **Background**: Solid `#F9FAFB` — strictly NO gradients, no radial effects
- **Primary buttons**: Dark navy `#111827` with white text; NO gradient, NO colored accent buttons
- **Sidebar**: Pure white `#FFFFFF` with 1px solid `#E5E7EB` border, NO shadow; active item = `#F3F4F6` bg + bold dark `#111827` text (no accent color); uppercase gray `#9CA3AF` category headers with top margin
- **Header**: Flat white `#FFFFFF`, 56px height, 1px bottom border `#E5E7EB`, NO backdrop blur, NO shadow
- **Cards**: White `#FFFFFF`, `border-radius: 12px`, `border: 1px solid #E5E7EB`, micro-shadow `0 1px 2px rgba(0,0,0,0.05)` — NO heavy drop shadows
- **Tables**: Transparent header bg, small gray `#6B7280` header text, 12px 20px cell padding, no vertical dividers, row hover `#F9FAFB`
- **Inputs**: White bg, `#E5E7EB` border, dark `#111827` focus border (1.5px), no glow ring
- **Chips**: Pill shape `borderRadius: 999`; semantic colors (green `#DCFCE7`/`#166534`, red `#FEE2E2`/`#991B1B`, yellow `#FEF3C7`/`#92400E`, blue `#DBEAFE`/`#1E40AF`)
- **RTL**: MUI theme `direction: 'rtl'` + `stylis-plugin-rtl` + `@emotion/cache` CacheProvider for full CSS RTL flipping; LanguageProvider wraps ThemeModeProvider in App.tsx; MainLayout uses `dir="rtl"` + `flex-direction: row` (browser natively reverses row flow with RTL direction); Sidebar uses plain `borderRight` and stylis-plugin-rtl auto-flips it to `borderLeft` in RTL; Mobile Drawer uses `anchor={isRTL ? 'right' : 'left'}`; NEVER use `flex-direction: row-reverse` with `dir="rtl"` (double-reversal bug)
- **Sidebar icon colors**: Each nav item has a unique soft color — blue (#3B82F6) for Dashboard/Employees, green (#10B981) for Add Employee/Attendance/Payroll, purple (#8B5CF6) for Recruitment/Departments/Leave Dashboard, amber (#F59E0B) for Shifts/Performance/Leave, red (#EF4444) for Compliance/Access Control, pink (#EC4899) for Announcements, cyan (#06B6D4) for Reports, indigo (#6366F1) for Org Chart/Automation
- **Sidebar nav text**: All nav links font-weight 600 (inactive) / 700 (active), dark #374151 color
- **Animations**: Minimal — 0.2s page transitions, `scale(0.98)` button press, no translateY hover lifts
- **AnimatedState component**: `src/components/AnimatedState.tsx` — reusable illustrated state component; accepts `imageSrc, title, description, animationType ('float'|'bounce'|'pulse'), imageSize, action, py`; used for loading screens and empty states across all key pages
- **3D Illustration assets**: `src/assets/images/` — `loading.jpg` (hourglass), `empty.jpg` (red box), `search.jpg` (laptop/magnifier), `success.jpg` (green checkmark); `@assets` Vite alias maps to this directory
- **CSS state animations**: `src/index.css` defines `@keyframes float`, `gentle-bounce`, `pulse-glow` + utility classes `.animate-float`, `.animate-gentle-bounce`, `.animate-pulse-glow`
- **Pages with AnimatedState**: Dashboard (full-page load), Attendance (loading + empty), StaffDirectory (loading + grid empty), Announcements (empty + search empty state), StaffSchedule (my-shifts + colleague-shifts loading & empty)

## Shift Template Manager (Dynamic Shift Types)
- **ShiftTemplate Prisma model**: `id, name (unique), label (Kurdish), startTime, endTime, color, bgColor, isDefault, createdAt, updatedAt`
- **Backend**: `GET/POST/DELETE /api/shift-types` — auto-seeds 4 defaults (MORNING/EVENING/NIGHT/OFF) on first call; `isDefault=true` rows are delete-protected
- **Frontend API**: `shiftTypesApi.getAll/create/delete` in `src/services/api.ts`
- **ShiftManagement.tsx** — 3-tab UI:
  - Tab 0 (Weekly Grid): shift type dropdowns and filter both driven dynamically from `shiftTemplates` state
  - Tab 1 (Pending Approvals): for HR/SUPER_ADMIN roles; approve/reject buttons
  - Tab 2 (Template Manager): create form (code key, Kurdish label, start/end time, 8-color palette with preview chip), list of all templates with delete (guarded for isDefault)
- **Dynamic `getTemplateMeta(type)`**: checks `shiftTemplates` array first, falls back to `LEGACY_META` for old `DAY`/`NIGHT` enum data
- **Shift `type` field**: stored as `String` (not enum) — allows any custom template name

## Performance Optimizations
- **Chunk Retry + ErrorBoundary**: All 32 lazy pages use `lazyWithRetry()` (auto-retries 2x on chunk failures); `RouteErrorBoundary` catches unrecoverable errors, auto-resets on route change, shows "Reload" on chunk failures
- **Single Outer Suspense**: Replaced 30+ per-route `<Suspense>` wrappers with one outer `<Suspense>` per auth branch — cleaner, no nested fallback conflicts
- **AnimatePresence Removed**: `MainLayout` no longer uses `AnimatePresence mode="wait"` (which blocked navigation by forcing sequential exit→load→enter); replaced with simple `motion.div` opacity fade (150ms)
- **FeatureGuard Hardened**: Shows spinner while tenant is loading; redirects to `/login` on terminal tenant error instead of rendering blank
- **LeaveContext Auth Guard**: `refresh()` skips API call when `!isAuthenticated` — eliminates 401 spam on login page
- **NotificationContext Auth Guard**: Documents expiring fetch gated on `isAuthenticated`; uses `documentsApi.getExpiring()` (with auth header) instead of raw `fetch()`; clears tenant-specific expiry notifications on logout
- **Tenant Slug URL Fix**: `getTenantSlugFromUrl()` now returns `null` for all Replit domains (`replit.dev`, `replit.app`, `repl.co`) — prevents extracting Replit cluster names (e.g. "worf") as tenant slugs; only extracts subdomains from `TENANT_DOMAINS` list (`kalar-hr.com`)
- **Route Code Splitting**: All 28 page components use `React.lazy()` with `<Suspense>` boundaries — initial bundle loads only the active page
- **Dynamic Import for Heavy Libs**: `jspdf`, `jspdf-autotable`, `xlsx` are dynamically imported only when export buttons are clicked (Reports.tsx, Attendance.tsx) — prevents chunk-load conflicts with React context tree and reduces initial page load
- **Vite optimizeDeps**: `jspdf`, `jspdf-autotable`, `xlsx` added to `optimizeDeps.include` in vite.config.ts for stable dev-mode prebundling
- **Memoized Context**: `LanguageContext.t()` wrapped in `useCallback`, context value in `useMemo` — prevents cascading re-renders from context changes
- **Component Memoization**: `Sidebar` wrapped in `React.memo`; `MainLayout` handlers use `useCallback`
- **Table Pagination**: Attendance (15/page), Payroll (15/page), Reports HR + Payroll tabs (20/page) — all use `.slice()` with pagination controls; filters reset page to 1
- **Dashboard fetch fix**: `useEffect` dependency changed from `[t]` to `[]` — prevents re-fetching on every render
- **Backend Caching**: Dashboard stats (10s TTL), leave analytics (15s TTL), super-admin stats (15s TTL) — all tenant-scoped; cache invalidated on leave create/update/delete mutations
- **Backend Pagination**: Attendance and Leaves list endpoints support `limit`/`offset` query params; backward-compatible (returns full results when no limit specified)
- **Payroll N+1 Fix**: `process-all` fetches all employees + all monthly attendance in 2 parallel queries, then groups in-memory — eliminates per-employee attendance queries
- **Select over Include**: Dashboard, attendance, leaves, payroll list endpoints use explicit `select` instead of `include` to reduce payload size
- **Skeleton Loaders (full audit)**: All full-page blocking spinners replaced with MUI `Skeleton` shimmer loaders — Dashboard (stat cards + roster table rows), Payroll (summary cards + employee rows), StaffPayroll (no delay, static data), StaffDirectory (6 skeleton employee cards in grid layout), Recruitment (5 skeleton kanban columns), ShiftManagement (skeleton table with visible week-day headers + 8 skeleton rows). Zero pages now block navigation with a full-screen spinner.

## i18n (Kurdish Sorani Localization)
- **Translation file**: `src/i18n/translations.ts` — ~120+ keys in both `en` and `ku` sections
- **All pages use `t()` calls** from `useLanguage()` context — no hardcoded English in user-visible text
- **Pages fully translated**: Login, Dashboard, Attendance, AttendanceAutomation, ShiftManagement, ShiftRoster, LeaveDashboard, LeaveAnalytics, Compliance, Recruitment, AccessControl, OrganizationChart, Performance, AddEmployee, Departments, AccountingMessages, PayrollAdjustments, Payroll, Reports, Announcements
- **Chart labels**: Recharts Bar/Area/Legend `name` props use `t()` for Kurdish chart legends
- **Placeholders & tooltips**: All form placeholders, button labels, chip labels use translation keys

## Recent Features Added
- **Per-Employee Leave Balance**: `annualLeaveBalance Int @default(14)` + `sickLeaveBalance Int @default(7)` added to Employee schema; HR can set custom values per employee in Add Employee form (Step 2); values baked into JWT so no extra API call needed; LeaveManagement staff view shows two balance cards (مۆڵەتی ساڵانە / مۆڵەتی نەخۆشی) with remaining days, progress bar, and used/remaining caption; balance deducted by approved leave requests in the current calendar year
- **Leave Date Validation**: `todayStr` min constraint, `totalDays` inclusive useMemo, `dateError` guard, Submit button disabled on invalid dates; Kurdish error messages
- **Employee Archive/Offboarding**: `isActive` field on Employee; archive/restore endpoints; StaffDirectory with toggle between active/archived views, confirmation modal, ARCHIVED badge, role-gated to SUPER_ADMIN/HR_MANAGER
- **Performance Review Overhaul**: Department auto-fill based on selected employee, column filters (name search, dept dropdown, score range slider), exceptional performance bonus dialog
- **Recruitment ATS Dept Filter**: Department dropdown filter above Kanban board, filters candidates by `appliedDepartmentId`
- **Leave Analytics Employee Section**: Employee-specific leave analytics section at bottom of page — select employee → see year/month/week totals + leave breakdown by type + full history table
- **Department Details Modal (Staff Drill-Down)**: Clicking any department card opens a premium modal showing: department name/code/icon header with subtle colored background, Head of Department highlighted with Crown icon and amber badge styling, scrollable staff list with avatars (or initials), names, job titles, and Kurdish role badges. Backend GET /api/departments now includes full employee relations (firstName, lastName, jobTitle, role, avatar, email, status). Cards are fully clickable with cursor pointer

## Brand & Data
- **Brand**: "نەخۆشخانەی GMC" (Garmyan Medical City)
- **Login**: admin@gmc.com / password123 (SUPER_ADMIN)
- **Demo accounts**: sara@gmc.com (HR_MANAGER), rebaz@gmc.com (DEPT_HEAD), shilan@gmc.com (STAFF) — all use password123
- **Dashboard API**: GET /api/dashboard/stats — returns real Prisma metrics (active employees, today shifts, pending leaves, expiring licenses, roster, alerts)
- **Seed script**: `server/src/seed.ts` — 15 Kurdish employees, 4 departments (فریاکەوتن, نەشتەرگەری, چاودێری چڕ, کارگێڕی), 14 days attendance, 7 days shifts, 8 leave requests, payroll, performance reviews, announcements
- **Run seed**: `cd server && npx tsx src/seed.ts`

## Architecture

### Frontend (port 5000)
- React 19 + Vite 6 + TypeScript
- MUI v7 + Tailwind CSS v4 + Recharts + Framer Motion
- React Router v7 for navigation
- Vite proxy: `/api` → `localhost:3001`

### Backend (port 3001)
- Node.js + Express 5 + TypeScript (tsx watch)
- Prisma v5 ORM → Replit PostgreSQL
- 13 entities: Employee, Department, Attendance, Leave, Payroll, Bonus, RecurringDeduction, SalaryIncrease, Document, Candidate, Shift, PerformanceReview, Announcement
- JWT Auth: bcryptjs + jsonwebtoken; 8h tokens stored in localStorage; decoded client-side
- Dashboard stats endpoint: `/api/dashboard/stats`

### Auth System
- `POST /api/auth/login` → verifies bcrypt hash, returns JWT + user object
- JWT payload: `{sub, email, role, name, departmentId, avatar, annualLeaveBalance, sickLeaveBalance}`
- Token key: `hospital_hr_token` in localStorage
- Demo accounts (set via `cd server && npx tsx src/setPasswords.ts`):
  - `admin@medicore.com` / `admin123` (SUPER_ADMIN)
  - `sarah.jenkins@hospital.org` / `hr123` (HR_MANAGER)
  - `james.lee@medicore.com` / `dept123` (DEPT_HEAD)
  - `mark.wilson@hospital.org` / `staff123` (STAFF)
- New employees created with hashed password (min 6 chars required in AddEmployee form)

## Running the Project
Two workflows must both be running:
1. **Start application** — `npm run dev` (Vite frontend on port 5000)
2. **Backend API** — `cd server && npm run dev` (Express on port 3001)

## Database
- Replit PostgreSQL via `DATABASE_URL` env var
- Prisma schema: `server/prisma/schema.prisma`
- Seed: `cd server && npm run seed`

## Business Logic (server/src/businessLogic.ts)
- **Day shift (8H)**: 08:00–20:00, NO break deduction
- **Night shift (10H)**: 20:00–06:00, 60-min break deducted
- **Grace period**: 10 minutes. Staff marked LATE if 11+ min after shift start
- **NO financial late penalties** per hospital policy
- **Payroll formula**: 
  - Gross = BaseSalary + OT(1.5×) + NightAllowance(15% of daily × nights) + HazardAllowance(10% if ICU/Emergency/Surgery/Pediatrics) + Other
  - Net = Gross − Tax(7%) − Insurance(5%) − Deductions

## API Routes

| Method | Path | Description |
|--------|------|-------------|
| GET/POST/PUT/DELETE | `/api/employees` | Employee CRUD |
| GET/POST/PUT/DELETE | `/api/departments` | Department CRUD |
| GET/POST/PUT/DELETE | `/api/attendance` | Attendance CRUD + clock-in/out |
| POST | `/api/attendance/clock-in` | Clock in with shift type |
| POST | `/api/attendance/clock-out` | Clock out (calculates hours) |
| GET | `/api/attendance/stats/today` | Today's present/late/absent |
| GET/POST | `/api/payroll` | Payroll records |
| POST | `/api/payroll/calculate` | Calculate payroll for one employee |
| POST | `/api/payroll/process-all` | Bulk process all employees |
| PATCH | `/api/payroll/:id/status` | Update payroll status |
| GET/POST/DELETE | `/api/leaves` | Leave CRUD |
| PATCH | `/api/leaves/:id/status` | Approve/reject leave |
| GET | `/api/leaves/stats` | pending/approved/rejected counts |
| GET | `/api/leaves/analytics` | Monthly trends, dept breakdown, type pie |
| GET | `/api/leaves/balance/:employeeId` | Leave balance per employee |
| GET/POST/DELETE | `/api/adjustments/bonuses` | Bonus records per employee |
| GET/POST/DELETE | `/api/adjustments/deductions` | Recurring deductions per employee |
| PATCH | `/api/adjustments/deductions/:id/toggle` | Toggle deduction active/paused |
| GET/POST/DELETE | `/api/adjustments/salary-increases` | Salary increase history (transactional: also updates Employee.baseSalary) |
| GET/POST/PUT/DELETE | `/api/shifts` | Weekly shift assignments (upsert by employeeId+date) |
| GET/POST/PUT/DELETE | `/api/performance` | Performance reviews; GET /employee/:id |
| GET | `/api/reports/hr` | HR report: employees + departments + summary |
| GET | `/api/reports/payroll` | Payroll report for a given month/year |

## Key Files
```
server/
  src/
    index.ts                  — Express entry point (port 3001)
    businessLogic.ts          — Attendance & payroll calculation
    seed.ts                   — Database seeder (8 employees, 8 departments)
    routes/
      employees.ts            — CRUD + search/filter
      departments.ts          — CRUD
      attendance.ts           — clock-in/out, stats/today, CRUD
      payroll.ts              — calculate, process-all, update-status
      leaves.ts               — CRUD, stats, analytics, balance, status update
      payrollAdjustments.ts   — Bonus, RecurringDeduction, SalaryIncrease CRUD
  prisma/
    schema.prisma             — Prisma schema (8 models)

src/
  services/api.ts             — Typed API client (all entities + adjustmentsApi)
  contexts/
    AuthContext.tsx           — Auth with real DB employee IDs
    LeaveContext.tsx          — Real API-backed leave state (no mocks)
  pages/
    StaffDirectory.tsx        — Live employee grid/list with search
    AddEmployee.tsx           — 4-step onboarding form → POST /api/employees
    Attendance.tsx            — Real-time attendance + clock-in modal
    Payroll.tsx               — Payroll roster + process-all slide-over
    PayrollAdjustments.tsx    — Bonus/Deduction/SalaryIncrease CRUD + payroll history
    Departments.tsx           — Department management (fully wired)
    LeaveDashboard.tsx        — Live stats, trend charts, approve/reject
    LeaveAnalytics.tsx        — Year-selector + charts + filterable records table
    staff/LeaveManagement.tsx — Submit leave (staff) + approve/reject (admin)
```

## Seeded Data
- 8 Departments: Cardiology, Emergency, Pediatrics, ICU, Surgery, Neurology, Pathology, Administration
- 8 Employees with roles: SUPER_ADMIN (Alex Rivera), HR_MANAGER (Sarah Jenkins), DEPT_HEAD (Dr. James Lee), STAFF (Mark Wilson + 4 others)
- Attendance records, Leave requests (3 seeded), and Payroll records pre-created

## Auth Users (match DB IDs)
| Role | Name | DB ID |
|------|------|-------|
| SUPER_ADMIN | Alex Rivera | cmnemnlw9000jqk4rb9g5to5u |
| HR_MANAGER | Sarah Jenkins | cmnemnlvc0009qk4rfb1fwtcz |
| DEPT_HEAD | Dr. James Lee | cmnemnlwf000lqk4r1n6ehelf |
| STAFF | Mark Wilson | cmnemnlvm000bqk4r7z79z9p8 |

## New Features (Epic Drop)
- **Reports** (`/reports`) — HR + Payroll reports with PDF (jsPDF + autoTable) and Excel (xlsx) export
- **Shift Management** (`/shifts`) — Weekly grid: assign MORNING/EVENING/NIGHT/OFF per employee per day; persisted via /api/shifts
- **Organization Chart** (`/org-chart`) — Visual flexbox tree: Leadership → Departments → Staff; searchable, collapsible departments
- **Performance & Appraisals** (`/performance`) — Score 1-100 with slider; exceptional >90 triggers bonus popup; auto-creates bonus via /api/adjustments; full history table
- Client packages added: `jspdf`, `jspdf-autotable`, `xlsx`

## E2E Testing (Playwright)

### Setup
- `@playwright/test` v1.59 installed as a dev dependency
- System Chromium used instead of Playwright's downloaded headless shell (Replit sandbox restriction)
- `tests/global-setup.ts` auto-creates a symlink at the expected Playwright headless-shell path pointing to the Nix Chromium binary
- `playwright.config.ts` in project root: baseURL=http://localhost:5000, retries=1, chromium project

### Running Tests
```bash
npm run test:e2e         # run all E2E tests
npm run test:e2e:report  # open HTML report
```
Both workflows (Backend API + Start application) must be running first.

### RBAC Flow Test (`tests/rbac-flow.spec.ts`)
Tests the full tenant feature-toggling lifecycle:
1. **beforeAll (API)**: Creates a throwaway tenant (`e2erbac`) with ALL 22 features enabled
2. **Super Admin UI**: Logs in at `/system-admin-door` → opens the tenant edit dialog → unchecks the `shifts` feature → saves
3. **Tenant Admin UI**: Logs in to `e2erbac` → asserts `بەڕێوەبردنی شفتەکان` is NOT visible in the sidebar (even after expanding if collapsed)
4. **afterAll (API)**: Deletes the test tenant

### Auth Fix (platform admin login)
`POST /api/auth/login` was updated to support tenant-slug-free login for platform admins: if no slug is provided and the email matches `PLATFORM_ADMIN_EMAILS`, the employee record is located across all tenants. Regular users still require a slug.

### Platform Admin Employee
A seeded employee `admin@gmc.com` / `password123` exists in the `shyaw` tenant and is in `PLATFORM_ADMIN_EMAILS`, giving it full super-admin access.

## Pages Still Using Mock Data
- Dashboard.tsx — summary stats widgets and on-call roster

## Backend Security Hardening (Apr 2026)
Enterprise-grade security middleware now in place:

- **`server/src/middleware/rbac.ts`** — `requireAdmin` (tenant/platform admin OR role name ADMIN/SUPER_ADMIN/TENANT_ADMIN) and `requireSelfOrAdmin(paramName)` IDOR guard.
- **`server/src/middleware/rateLimit.ts`** — `loginLimiter` (10/15min, skipSuccessful), `apiLimiter` (300/min), `sensitiveAuthLimiter` (5/15min) using `express-rate-limit` v7.
- **`server/src/middleware/validate.ts`** — generic `validate(schema, source)` Zod payload validator that returns `400` with structured `details[]`.
- **`server/src/schemas/index.ts`** — Zod schemas for login, change-password, create/update employee, calculate/process-all/update-status payroll.
- **`app.ts`** — helmet hardened (HSTS, strict referrer policy), `app.set('trust proxy', 1)`, login limiter mounted on `/api/auth/login`, generic limiter on all `/api/*`.

Routes locked to ADMIN-only:
- `payroll`: POST /calculate, POST /process-all, PATCH /:id/status, PUT /:id
- `employees`: POST /, PATCH /:id/archive|/restore|/role|/page-access, DELETE /:id (PUT /:id and PATCH /:id/avatar use `requireSelfOrAdmin` for self-edit)
- `payrollAdjustments`: ALL non-GET routes (router.use guard)

IDOR-protected GETs / scoped reads:
- `payroll GET /:id` — non-admins may only fetch their own payslip.
- `payroll GET /` — non-admins are silently scoped to `where.employeeId = req.user.id`.
- `payrollAdjustments GET /bonuses|/deductions|/salary-increases` — non-admins are silently scoped to their own `employeeId`.

Self-service write paths (with server-side identity binding — never trust client IDs):
- `leaves POST /` — non-admins always create leaves for themselves; admins may file on behalf of others.
- `shiftSwaps POST /` — `requesterId` is forced to `req.user.id`; ownership of the requested shift is verified.
- `employees PUT /:id` — `requireSelfOrAdmin('id')`; non-admin self-edit strips `roleId`, `status`, `departmentId`, `baseSalary`, `jobTitle`, `employmentType`, `experience` to prevent privilege escalation.
- `employees PATCH /:id/avatar` — `requireSelfOrAdmin('id')`.

Routes additionally locked to ADMIN-only:
- `attendance`: POST /, PUT /:id, DELETE /:id (clock-in/out remain self-service).
- `leaves`: PATCH /:id/status, DELETE /:id.
- `shifts`: POST /, PUT /:id, PUT /:id/approve, PUT /:id/reject, DELETE /:id.
- `shiftSwaps`: PATCH /:id/status.
- `departments`, `documents`, `candidates`, `performance`, `licenses`, `shiftTypes`, `announcements`: all mutations.

## Security Fix — Geofencing Bypass on Attendance Clock-In

### Root Cause (two independent bypasses)

**Backend bypass** (`server/src/routes/attendance.ts`):
The geofence check was wrapped in `if (tenant.latitude != null && tenant.longitude != null && tenant.attendanceRadius != null)`. Any tenant that had not yet configured their GPS centre in Tenant Settings had all three fields as `null`, so the entire validation block was silently skipped — anyone could clock in from anywhere.

**Frontend fake success** (`src/pages/staff/StaffAttendance.tsx`):
`verifyAttendance()` began with `if (!geofenceEnabled) { setLocationStatus('success'); return; }`. Since `geofenceEnabled` was derived from the tenant's DB fields (which were null), the function returned immediately with a fake `'success'` state, showing "لە ناو مەودایە" without ever calling `navigator.geolocation.getCurrentPosition`.

**Frontend silent swallow** (`src/pages/Attendance.tsx`):
The admin clock-in handler called `getCurrentPosition` inside an empty `catch {}`, so if the user denied location the code continued and sent `undefined` coordinates — the backend accepted it because of the bypass above.

### Fixes Applied

**`server/src/routes/attendance.ts`**:
- Added hardcoded GMC fallback constants at the top:
  ```ts
  const GMC_LAT           = 34.6295;   // Kalar, Garmyan
  const GMC_LNG           = 45.3155;
  const MAX_RADIUS_METERS = 100;
  ```
- Removed the `if (tenant.latitude != null ...)` bypass entirely.
- **Coordinates are now ALWAYS required** — returns `400` if absent.
- Computes `effectiveLat/Lon/Radius` using tenant values when present, GMC fallback when not.
- Returns `403` with Kurdish message `"ناتوانیت دەوام دەستپێبکەیت. تۆ لە دەرەوەی نەخۆشخانەیت!"` when outside radius.

**`src/pages/staff/StaffAttendance.tsx`**:
- Added `GMC_LAT = 34.6295` / `GMC_LNG = 45.3155` constants.
- Removed the `if (!geofenceEnabled)` early return that faked success.
- Removed the inner `else { setLocationStatus('success') }` (another fake path when `tenantLat == null`).
- `verifyAttendance()` now **always** calls `getCurrentPosition` and computes Haversine distance against effective coordinates. `locationStatus = 'success'` is only reached when a real GPS fix is obtained AND the distance is within the effective radius.
- `performClockIn()` explicitly guards `if (!userCoords)` and always sends `userLatitude`/`userLongitude` (no more optional spread).

**`src/pages/Attendance.tsx`** (admin clock-in):
- Added `geoState: 'idle' | 'fetching' | 'granted' | 'denied' | 'unavailable'` state.
- Added `geoCoords: { lat, lng } | null` state.
- `useEffect` on `clockInOpen` immediately requests GPS when dialog opens, clears state on close.
- Clock-in circular button is **disabled and greyed** when `geoState !== 'granted'`.
- Shows live GPS status badge inside the dialog: spinner while fetching → green "شوێنگەکەت دیاری کرا" when granted → red "ڕێگە بە لۆکەیشن نەدراوە" when denied.
- Shows a red `Alert` with the Kurdish error message when location is denied or unavailable.
- `handleClockIn` sends pre-fetched `geoCoords` and guards against race conditions.

## UX Enhancement — Bilingual Notifications & Global Loading Overlay

### Notification System (`src/lib/toast.ts`)
- Built on **sonner** (already installed; no `react-hot-toast` added — avoids duplicate library).
- Exports `toast` object with five methods:
  - `toast.success(msg?)` — green styled toast (3.5 s).
  - `toast.error(msg?)` — red styled toast (4.5 s).
  - `toast.deleted(msg?)` — amber styled toast (3 s).
  - `toast.info(msg)` — blue styled toast.
  - **`toast.show(type, ku, en?)`** — bilingual toast: formats message as `"Kurdish / English"` and delegates to the appropriate method above.
- All toasts use Vazirmatn RTL font and border-coloured backgrounds consistent with the app design.

### Global Loading Overlay
- **`src/services/loadingStore.ts`** — tiny reference-counted pub/sub store (pattern mirrors `maintenanceStore`).
  - `loadingStore.show()` / `loadingStore.hide()` — reference-counted; nested calls resolve correctly.
  - `loadingStore.reset()` — force-clears for error recovery.
  - `withLoading(fn)` — convenience async wrapper exported from same file.
- **`src/components/ui/LoadingOverlay.tsx`** — subscribed to `loadingStore`. Renders:
  - Full-screen backdrop (`rgba(0,0,0,0.35)` + `backdrop-filter: blur(6px)`).
  - Glass card (`rgba(255,255,255,0.93)` + blur) with animated entrance via `motion`.
  - `CircularProgress` (indigo, `drop-shadow` glow) + static track ring.
  - Kurdish text **"تکایە چاوەڕوان بن..."** with three animated pulsing dots.
  - `AnimatePresence` fade-in/out so it never flashes abruptly.
- **Registered in `src/App.tsx`** — `<LoadingOverlay />` placed alongside `<Toaster />` outside the router so it is always available regardless of route.

### Integration Points

| Flow | Loading Overlay | Error Toast | Success Toast |
|------|----------------|-------------|---------------|
| **Login** (`Login.tsx` `handleSubmit`) | ✅ `loadingStore.show/hide` | ✅ `toast.show('error', msg, 'Login failed')` | — (navigate) |
| **Password change** (`Login.tsx` `handleChangeInitialPassword`) | ✅ | ✅ `toast.show('error', msg, 'Password change failed')` | — (navigate) |
| **2FA verify** (`Login.tsx` `handleVerify2Fa`) | ✅ | ✅ `toast.show('error', msg, 'Invalid 2FA code')` | — (navigate) |
| **2FA setup** (`Settings.tsx` `handleStart2FaSetup`) | ✅ | ✅ `libToast.show('error', ...)` | — |
| **2FA enable** (`Settings.tsx` `handleConfirm2Fa`) | ✅ | ✅ | ✅ `libToast.show('success', ..., '2FA enabled successfully')` |
| **Shift Swap approve/reject** (`ShiftSwaps.tsx`) | — (per-row button spinner already present) | ✅ bilingual | ✅ bilingual |
| **Leave request submit** (`Leaves.tsx`) | — (React Query `isPending`) | ✅ bilingual | ✅ bilingual |
| **Leave approve/advance/reject** (`Leaves.tsx`) | — | ✅ bilingual incl. INSUFFICIENT_BALANCE | ✅ bilingual |

### Leaf Changes
- `ShiftSwaps.tsx` — switched `import { toast } from 'sonner'` → `import { toast } from '../lib/toast'` so all calls get the styled, RTL-aware wrappers. All `act()` and `respondAsColleague()` calls updated to `toast.show()` bilingual format.
- `Leaves.tsx` — removed local MUI `Snackbar` + `snack` state + local `toast()` shadow function; now uses `libToast.show()` with bilingual strings everywhere.

## Multi-Tier Leave Request Workflow

### Schema (no migration needed — fields pre-existing)
- `Leave` model: `status` enum `PENDING_HEAD | PENDING_HR | APPROVED | REJECTED`.
- `Employee`: `annualLeaveBalance Int @default(14)`, `sickLeaveBalance Int @default(7)`.

### Backend (`server/src/routes/leaves.ts`)
- **Strict tier ladder** (`ALLOWED_TRANSITIONS` map):
  - `PENDING_HEAD → PENDING_HR | REJECTED`
  - `PENDING_HR → APPROVED | REJECTED`
  - `APPROVED / REJECTED` — terminal, no further transitions.
- **`PATCH /:id/status` — Approval with `prisma.$transaction`**:
  - Fetches leave row; validates transition against `ALLOWED_TRANSITIONS`; returns `409` on invalid.
  - On `APPROVED`: runs `prisma.$transaction` that:
    - (a) `updateMany` the leave to APPROVED (only if still PENDING_HR — guards races, throws `STALE_LEAVE_STATE` if concurrent).
    - (b) Reads `annualLeaveBalance` (ANNUAL) or `sickLeaveBalance` (SICK) from Employee.
    - (c) If `balance < days` → throws `INSUFFICIENT_BALANCE:<current>:<required>` → 400 response, tx rolled back.
    - (d) Atomically `decrement`s the balance field.
  - MATERNITY, EMERGENCY, UNPAID approved without balance deduction.
- **`GET /balance/:employeeId`** — returns live `{ annualLeaveBalance, sickLeaveBalance }` from Employee row.
- All existing endpoints (GET /, stats, analytics, POST /, DELETE) preserved unchanged.

### Frontend (`src/pages/Leaves.tsx` — route `/leaves`)
- **Balance cards** — show `annualLeaveBalance` / `sickLeaveBalance` live from API with progress bars.
- **Submit dialog** — type selector, date pickers, day count preview, real-time balance warning if request exceeds remaining.
- **Tab 0** — "داواکارییەکانم": employee's own request history table with status chips.
- **Tab 1** (Dept Head / HR) — "چاوەڕوانی سەرۆکی بەش": PENDING_HEAD queue; approve = advances to PENDING_HR.
- **Tab 2** (HR only) — "چاوەڕوانی HR": PENDING_HR queue; approve = final `APPROVED` + balance deduction.
- `INSUFFICIENT_BALANCE` errors surfaced as toast with readable message.
- Registered in `src/App.tsx` at `path="leaves"` with `permission="leave:request"`.

## System Backup & Restore (`/system-backup`, ADMIN-only)
- Backend `server/src/routes/backup.ts` — `requireAdmin` guard:
  - `GET /api/backup/export` → streams `HR_Backup_YYYY-MM-DD.json` of all 17 tenant tables (departments, roles, employees, attendance, leaves, payroll, bonuses, recurringDeductions, salaryIncreases, shiftTemplates, shifts, shiftSwaps, candidates, documents, announcements, performanceReviews, licenses).
  - `POST /api/backup/import` (multer memory, 50MB cap, Zod-validated) → atomic `prisma.$transaction`: wipes tenant rows then bulk-restores in dependency order, forcing `tenantId` from `req.user`.
- Frontend `src/pages/SystemBackup.tsx` — premium RTL UI: green Download card + red Restore card, danger modal requiring typed "دڵنیام" before file picker unlocks.
- Wired in `src/App.tsx` (`/system-backup` lazy route) and `src/components/Sidebar.tsx` (`menuSystem` group, gated via `pageKey: 'system-backup'`).
- `src/config/pages.ts` registers `system-backup` as `SUPER_ADMIN`-only; `src/utils/auth.ts#isAdminUser` extended to honor `isPlatformAdmin`/`isTenantAdmin` and `TENANT_ADMIN` role to align with backend `requireAdmin` semantics.
